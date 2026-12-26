'use strict';
// Valorar una combinada: lo que sale en los tickets de bet365 y no se recomienda nunca. De un equipo o del partido, remates, remates a
// puerta, faltas, córneres y paradas; de un jugador, tarjeta, gol, asistencia y gol o asistencia; y las paradas de un portero. Con las
// estadísticas de la temporada (season.js), sin pedir nada nuevo a ESPN.
// Medido con 1.373 partidos de la 2026-27 (ajuste hasta el 2-11, prueba con los 560 siguientes; backtest-tickets.js, cifras en
// docs/specs/11-futbol.md): todos mejoran la media de la liga y salen calibrados
const T = require('./totals');
const TL = require('./team-lines');

// k: partidos de media de la liga que se suman a cada equipo; r y rt: dispersión de un equipo y del total; home: ventaja de jugar en casa
const TEAM = {
  shots: { k: 8, r: 15, rt: 50, home: true, name: 'Remates', what: 'remates', one: 'remate', of: x => x[4] },
  sot: { k: 12, r: 15, rt: 15, home: true, name: 'Remates a puerta', what: 'remates a puerta', one: 'remate a puerta', of: x => x[5] },
  fouls: { k: 8, r: Infinity, rt: Infinity, home: false, name: 'Faltas', what: 'faltas', one: 'falta', of: x => x[8] },
  corners: { k: 12, r: 10, rt: 25, home: true, name: 'Córners', what: 'córners', one: 'córner', of: x => x[3] },
  // Paradas: lo que el rival tira a puerta y no entra (en 80 porterías, igual que las paradas de ESPN en 66 y a una como mucho en 78)
  saves: { k: 20, r: 10, rt: 10, home: true, name: 'Paradas', what: 'paradas', one: 'parada', of: (x, o, m) => Math.max(0, o[5] - m.p.reduce((s, p) => s + (p[2] === o[0] ? p[6] : 0), 0)) }
};
// k: partidos de titular de partida que se suman al jugador; rival: cuenta también lo que concede el rival; role: la partida no es la media
// de la liga a secas, sino según lo que remata (un delantero no parte de lo mismo que un central; mejora los tres claramente)
const PLAYER = {
  card: { k: 30, rival: false, of: x => x[10] + x[11] > 0, words: 've tarjeta' },
  goal: { k: 12, role: true, rival: true, of: x => x[6] > 0, words: 'marca' },
  assist: { k: 18, role: true, rival: false, of: x => x[7] > 0, words: 'da una asistencia' },
  ga: { k: 7.5, role: true, rival: true, of: x => x[6] + x[7] > 0, words: 'marca o asiste' }
};
const MIN_LEAGUE = 20, MIN_STARTS = 4, RIVAL_K = 150, SHOTS = 1.05, SHOTS_K = 4; // SHOTS: remates por partido de un titular
// Fiabilidad fija: calibrado, pero sin comparar nunca con las casas. Por debajo del listón de «Buena» (GOOD_REL de combo-check.ts)
const REL = 50;
const es = v => v.toFixed(1).replace('.', ',');
const cap = s => s[0].toUpperCase() + s.slice(1);

// Lo esperado de cada equipo en el partido: { a (local), b, games } o null. rows: los partidos de una liga
function teamMu(rows, stat, homeId, awayId, neutral = false) {
  // Remates, a puerta, faltas y córners: el mismo cálculo que la pestaña «Remates y faltas», para no dar dos números de lo mismo
  if (TL.STATS[stat]) return TL.expected(rows, stat, homeId, awayId, neutral);
  const S = TEAM[stat], valid = rows.filter(m => m.t?.length === 2 && m.t[0][4] + m.t[1][4] > 0);
  if (valid.length < MIN_LEAGUE) return null;
  const ex = T.expected(T.ratesOf(valid, S.of), homeId, awayId, S);
  if (!ex || ex.games < T.MIN_GAMES) return null;
  if (!S.home || neutral) return ex;
  const [h, a] = valid.reduce((s, m) => [s[0] + S.of(m.t[0], m.t[1], m), s[1] + S.of(m.t[1], m.t[0], m)], [0, 0]), k = h + a > 0 ? 2 * h / (h + a) : 1;
  return { ...ex, a: ex.a * k, b: ex.b * (2 - k), mu: ex.a * k + ex.b * (2 - k) };
}

// P de que un jugador que sale de titular lo haga. rows: los partidos de su liga, side: su equipo. null sin titularidades suficientes
function playerP(rows, stat, id, teamId, rivalId) {
  const S = PLAYER[stat];
  let n = 0, y = 0, own = 0, hit = 0, shots = 0, rn = 0, ry = 0;
  for (const m of rows) {
    const inIt = m.t?.length === 2 ? m.t.map(t => t[0]) : [];
    for (const x of m.p || []) {
      if (!x[3]) continue;
      const v = S.of(x) ? 1 : 0;
      n++; y += v;
      if (x[0] === id && x[2] === teamId) { own++; hit += v; shots += x[4]; }
      if (x[2] !== rivalId && inIt.includes(rivalId)) { rn++; ry += v; }
    }
  }
  if (n < 300 || own < MIN_STARTS) return null;
  const avg = y / n, rival = S.rival ? (ry + RIVAL_K * avg) / (rn + RIVAL_K) / avg : 1;
  const start = avg * (S.role ? Math.min(4, Math.max(0.25, (shots + SHOTS_K * SHOTS) / (own + SHOTS_K) / SHOTS)) : 1);
  return { p: Math.min(0.8, (hit + S.k * start) / (own + S.k) * rival), own, hit };
}

// Qué pide una selección, o null si no es de éstas
function readKey(l) {
  const k = l.key.split('|');
  const m = /^(team_)?(shots|sot|fouls|corners|saves)$/.exec(k[0]);
  if (m) {
    const line = Number(k[3]);
    // Por mitades no hay datos
    if (k[1] !== '0' || k[3] === '' || Math.abs(line * 2 % 2) !== 1 || !['over', 'under'].includes(l.out) || (m[1] ? !['a', 'b'].includes(k[2]) : k[2])) return null;
    return { team: m[1] ? k[2] : 'both', stat: m[2], line, out: l.out };
  }
  if (k[0] !== 'wmx' || !l.selection || l.out !== 'yes') return null;
  let x;
  if ((x = /^realiza (\d+) o más paradas$/i.exec(k[1]))) return { keeper: true, stat: 'saves', line: Number(x[1]) - 0.5, out: 'over' };
  if (/^goleador$/i.test(k[1])) return { player: 'goal' };
  if (/^el jugador recibe una o más tarjetas$/i.test(k[1])) return { player: 'card' };
  if (/^da 1 o más asistencias$/i.test(k[1])) return { player: 'assist' };
  if (/^marca o asiste$/i.test(k[1])) return { player: 'ga' };
  return null;
}

// leagues: los partidos de cada liga, empezando por la suya (en una copa, la liga que comparten los dos equipos). samePlayer: picks.js
function ticketStatPicks(m, leagues, legs, samePlayer) {
  const H = String(m.home.id), A = String(m.away.id);
  const out = [];
  for (const l of legs) {
    const q = readKey(l);
    if (!q) continue;
    const pick = (p, x) => out.push({ id: x.id, title: x.title, market: x.market, selection: x.selection, family: x.family, side: x.side ?? null, ...(x.who ? { who: x.who } : {}), book: 'Ticket', price: l.odds, prices: { Ticket: l.odds },
      p, pModel: p, pMarket: null, fair: 1 / p, ev: p * l.odds - 1, rel: { score: x.rel ?? REL, reasons: [] }, note: x.note });
    if (q.player || q.keeper) {
      // Su equipo: en el que ha jugado algún partido de esta temporada con ese nombre. Dos que encajan: ninguno
      const hits = new Map();
      for (const rows of leagues) for (const g of rows) for (const x of g.p || []) if ((x[2] === H || x[2] === A) && samePlayer(x[1], l.selection)) hits.set(`${x[0]}|${x[2]}`, x);
      if (hits.size !== 1) continue;
      const [id, name, team] = [...hits.values()][0], who = team === H ? 'a' : 'b';
      if (q.keeper) {
        const ex = leagues.map(r => teamMu(r, 'saves', H, A, !!m.neutral)).find(Boolean);
        if (!ex) continue;
        const n = q.line + 0.5;
        pick(T.overUnder(ex[who], TEAM.saves.r, q.line).over, { id: `${l.key}#${l.out}#${id}`, title: `${name}: ${n} o más paradas`, market: l.key.split('|')[1], selection: name, family: 'Jugador · paradas', who,
          note: `${es(ex[who])} paradas esperadas: lo que el rival suele tirar a puerta y lo que le tiran a su equipo. Si juega` });
        continue;
      }
      const r = leagues.map(rows => playerP(rows, q.player, id, team, team === H ? A : H)).filter(Boolean).sort((x, y) => y.own - x.own)[0];
      if (!r) continue;
      pick(r.p, { id: `${l.key}#${l.out}#${id}`, title: `${name} ${PLAYER[q.player].words}`, market: l.key.split('|')[1], selection: name, family: 'Jugador', who, rel: 45,
        note: `Lo hizo en ${r.hit} de sus ${r.own} partidos de titular esta temporada. Si sale de titular` });
      continue;
    }
    const S = TEAM[q.stat], ex = leagues.map(r => teamMu(r, q.stat, H, A, !!m.neutral)).find(Boolean);
    if (!ex) continue;
    const mu = q.team === 'both' ? ex.a + ex.b : ex[q.team], n = q.out === 'over' ? q.line + 0.5 : q.line - 0.5;
    const who = q.team === 'both' ? '' : q.team === 'a' ? m.home.name : m.away.name;
    const words = n < 0 ? '' : `${q.out === 'over' ? `${n} o más` : n === 0 ? (/falta|parada/.test(S.one) ? 'ninguna' : 'ningún') : `${n} o menos`} ${n === 1 || n === 0 ? S.one : S.what}`;
    pick(T.overUnder(mu, q.team === 'both' ? S.rt : S.r, q.line)[q.out], { id: `${l.key}#${l.out}`, title: who ? `${who}: ${words}` : cap(words), market: who ? `${S.name} de ${who}` : `Total de ${S.what}`,
      selection: `${q.out === 'over' ? 'Más' : 'Menos'} de ${String(q.line)}`, family: S.name, side: q.team === 'both' ? null : q.team, note: `${es(mu)} ${S.what} esperad${/faltas|paradas/.test(S.what) ? 'as' : 'os'}` });
  }
  return out;
}

module.exports = { TEAM, PLAYER, teamMu, playerP, readKey, ticketStatPicks };

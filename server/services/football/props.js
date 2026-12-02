'use strict';
// «Jugadores: remates y faltas» de la ficha del partido: de cada jugador de los dos equipos, lo que hizo en sus últimos partidos
// (hasta 20, de todas las competiciones de su equipo que hay en el histórico) y la probabilidad del modelo de hacer 1, 2 o 3 o más
// remates, remates a puerta, faltas hechas y faltas recibidas en este partido (countModel de scorers.js, el mismo de las
// recomendaciones, medido con backtest-jugador.js). Aunque las casas no tengan la línea: el usuario pone la cuota y la interfaz
// calcula el valor. Si Winamax la tiene leída, va su cuota.
// Con la alineación confirmada, el titular juega seguro (la probabilidad de jugar pasa a 1) y el que no está convocado no sale; el
// suplente se queda con la del modelo. Es una decisión, no una medida: las líneas se guardan en bets.predictions y se mide
const H = require('./history');
const Sc = require('./scorers');

const STATS = ['shots', 'sot', 'fouls', 'suffered'];
const LINES = [1, 2, 3];
const LOG_MAX = 20;
// Racha: la línea más alta que cumplió en sus 5 últimos partidos, desde esta (con 1 remate todos los delanteros estarían en racha)
const STREAK = { games: 5, min: { shots: 2, sot: 1, fouls: 2, suffered: 2 } };

// La racha de un jugador en una estadística: games es lo suyo partido a partido (el más reciente primero) y at, su posición en la
// fila. Pura (pruebas en server/test/props.test.js)
function streakOf(games, at) {
  if (games.length < STREAK.games) return null;
  const last = games.slice(0, STREAK.games).map(g => g[at]);
  const n = Math.min(...last);
  return n >= STREAK.min[STATS[at - 3]] ? Math.min(n, LINES[LINES.length - 1]) : null;
}

// Alineación de un equipo en la ficha: confirmada si hay once titulares. Por id y, si no, por nombre
function lineupOf(lineups, teamId) {
  const l = (lineups || []).find(x => String(x.team) === String(teamId));
  if (!l || l.players.filter(p => p.starter).length < 11) return null;
  const ids = new Map(l.players.map(p => [String(p.id), p])), names = new Map(l.players.map(p => [Sc.norm(p.name), p]));
  return pl => ids.get(String(pl.id)) || names.get(pl.key) || null;
}

// Las cuotas de Winamax de las líneas «Realiza N o más remates» y compañía, por jugador (nombre normalizado), estadística y N
function winamaxLines(odds, countMarkets) {
  const out = new Map();
  for (const l of odds?.markets || []) {
    if (!/^wmx\|/.test(l.key)) continue;
    const title = l.key.split('|')[1];
    for (const [re, stat] of countMarkets) {
      const x = re.exec(title);
      if (!x) continue;
      for (const o of l.outcomes) {
        const best = Object.entries(o.prices).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1])[0];
        if (best) out.set(`${Sc.norm(o.label)}|${stat}|${x[1]}`, { price: best[1], book: best[0] });
      }
      break;
    }
  }
  return out;
}

// match: el de la lista (index.js); lineups: los de la ficha (detail); odds: las ya leídas (picks.oddsOfMatch); countMarkets: los
// mercados de Winamax con modelo (picks.COUNT_MARKETS)
async function propsFor(match, espn, { lineups, odds, countMarkets }) {
  const pool = H.poolOf(espn);
  // Como las recomendaciones de jugador: sólo hombres y la A-League (los ritmos por posición son de LaLiga)
  if (pool !== 'men' && pool !== 'aus') return { ready: false, reason: 'nomodel' };
  const rows = await H.results(pool, 14);
  const lastOf = id => rows.filter(x => x.h === String(id) || x.a === String(id)).reverse();
  const books = winamaxLines(odds, countMarkets);
  const teams = [];
  for (const side of ['home', 'away']) {
    const t = match[side], mine = lastOf(t.id);
    const recent = await Sc.teamRecentCached(String(t.id), mine);
    if (!recent || recent.n < Sc.MIN_MATCHES) { teams.push({ side, id: t.id, name: t.name, logo: t.logo, n: recent?.n ?? 0, confirmed: false, players: [] }); continue; }
    const models = Object.fromEntries(STATS.map(s => [s, Sc.countModel(recent, s, Sc.COUNT_PRIOR[s], { prior90s: Sc.COUNT_K[s] })]));
    // Lo de cada jugador partido a partido (las fichas ya están en la caché: son las mismas del modelo y de partidos anteriores)
    const fichas = [];
    for (let i = 0; i < Math.min(LOG_MAX, mine.length); i += 5) fichas.push(...await Promise.all(mine.slice(i, i + 5).map(r => Sc.matchPlayers(r).then(f => ({ r, f })))));
    const logs = new Map();
    for (const { r, f } of fichas) {
      for (const x of f?.[String(t.id)] || []) {
        const opp = r.h === String(t.id) ? r.an : r.hn;
        // [fecha, rival, minutos, remates, a puerta, faltas hechas, faltas recibidas, titular]
        (logs.get(x.key) || logs.set(x.key, []).get(x.key)).push([r.date, opp, x.min, x.stats.shots || 0, x.stats.sot || 0, x.stats.fouls || 0, x.stats.suffered || 0, x.starter ? 1 : 0]);
      }
    }
    const inLineup = lineupOf(lineups, t.id);
    const players = [];
    for (const pl of recent.players) {
      if (pl.pos === 'G' || !pl.apps) continue;
      const l = inLineup ? inLineup(pl) : undefined;
      if (inLineup && !l) continue; // alineación confirmada y no está: no juega
      const lineup = l ? (l.starter ? 'starter' : 'bench') : null;
      const games = logs.get(pl.key) || [];
      const p = {}, streak = {};
      for (const s of STATS) {
        const m = models[s]?.get(pl.key);
        if (!m) continue;
        const q = lineup === 'starter' ? 1 : m.q;
        p[s] = { mu: m.mu, rate90: m.rate90, q, lines: LINES.map(n => q * Sc.poissonAtLeast(m.mu, n)) };
        const k = streakOf(games, 3 + STATS.indexOf(s));
        if (k) streak[s] = k;
      }
      const odds = {};
      for (const s of STATS) for (const n of LINES) { const b = books.get(`${pl.key}|${s}|${n}`); if (b) odds[`${s}|${n}`] = b; }
      players.push({ key: pl.key, id: l?.id || pl.id || '', name: pl.name, pos: pl.pos, lineup, apps: pl.apps, min: pl.min / pl.apps, games: games.slice(0, LOG_MAX), p, streak, odds });
    }
    teams.push({ side, id: t.id, name: t.name, logo: t.logo, n: recent.n, confirmed: !!inLineup, players });
  }
  return { ready: teams.some(t => t.players.length), teams };
}

module.exports = { propsFor, streakOf, lineupOf, winamaxLines, STATS, LINES, STREAK };

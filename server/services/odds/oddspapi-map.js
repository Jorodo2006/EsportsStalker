// De OddsPapi a las claves de mercado de la app (las mismas que Winamax y Betway en odds.js: tipo|periodo|lado|línea y
// player|estadística|jugador|línea), para que las cuotas de Bet365 caigan en las mismas filas del comparador, de las
// recomendaciones, del histórico, de los avisos y de la resolución de apuestas. Puro: sin red ni base de datos
// (pruebas en server/test/oddspapi-map.test.js).
//
// Lo que no tiene equivalente en la app no se convierte: resultado exacto y las líneas de jugador de un cuarto (la clave de jugador
// no lleva periodo y caerían en la fila del partido entero). Los de jugador de fútbol (remates, a puerta, faltas hechas y recibidas,
// goleador y tarjeta) van con los títulos de los de Winamax («Realiza 2 o más remates»…, clave wmx|título|): así caen en la misma
// fila del comparador, en «Remates y faltas» (football/props.js) y en la resolución. Sus nombres en OddsPapi no se han visto con
// una lectura de verdad: se reconocen por patrones y los que no, se devuelven en unknown para verlos en Administración.

const { basketStat } = require('./basket-stat');

// La casa que se pide: la web española de Bet365
const BOOKMAKER = 'bet365.es';

// Competiciones de la app (id de liga de cada servicio) → tournamentId de OddsPapi. El tenis va aparte: sus torneos cambian
// cada semana y se buscan por nombre (tennisTournaments)
const LEAGUES = {
  basket: { nba: 132, euroleague: 138, eurocup: 141, nbl: 1524 },
  football: { laliga: 8, segunda: 54, premier: 17, seriea: 23, bundesliga: 35, ligue1: 34, champions: 7, europa: 679, conference: 34480, copa: 329 }
};

// Periodos de OddsPapi → los de la app (0 partido, 1-2 mitades). En baloncesto «result» es con la prórroga, como la app
const PERIOD = {
  football: { fulltime: 0, p1: 1, p2: 2 },
  basket: { result: 0, 'p1+p2': 1 },
  tennis: { result: 0, fulltime: 0 },
  // Esports: el partido entero (ganador, hándicap y total de mapas) y el ganador de cada mapa (p1, p2…, «First Map Winner», visto en
  // una lectura de CS2 del 11-12-2026). De cada mapa, nada más: en la app el total de un mapa es de kills y Bet365 da rondas
  esports: { result: 0, fulltime: 0, p1: 1, p2: 2, p3: 3, p4: 4, p5: 5 }
};

// Los juegos de esports de la app → sportId de OddsPapi
const ESPORT_ID = { lol: 18, cs2: 17, dota2: 16, valorant: 61 };

// Mercados de jugador de fútbol → el título de Winamax de «N o más» (el mismo que lee football/props.js y resuelve settle.js). El
// orden importa: «shots on target» antes que «shots» y «fouls won» antes que «fouls»
const FOOTBALL_COUNT = [
  [/shots?\s*on\s*(target|goal)|ontarget|\bsot\b/i, n => `Realiza ${n} o más remates a puerta`],
  [/shots?/i, n => `Realiza ${n} o más remates`],
  [/fouls?\s*(won|drawn|suffered|received)|fouled/i, n => `Recibe ${n} o más faltas`],
  [/fouls?/i, n => `Comete ${n} o más faltas`]
];
const FOOTBALL_SCORER = /anytime\s*goal|to\s*score|goalscorer/i;
const FOOTBALL_CARD = /to\s*be\s*(booked|carded)|player\s*(cards?|booked)|booked/i;
const MAX_N = 5;

// «Mitchell, Donovan» → «Donovan Mitchell»; «Oubre Jr., Kelly» → «Kelly Oubre Jr.»
function playerName(n) {
  const s = String(n || '').trim();
  const i = s.indexOf(',');
  return i > 0 ? `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`.trim() : s;
}

// La cuota de una selección sin jugador (players["0"]), si está activa
function priceOf(outcome) {
  const p = outcome?.players?.['0'];
  return p && p.active !== false && Number(p.price) > 1 ? { price: Number(p.price), main: !!p.mainLine } : null;
}

// Los mercados de tres opciones en los que falta alguna, y por qué: «desactivada» (OddsPapi la trae, pero dice que no se puede apostar) o «no
// viene». Sin una de las tres no hay probabilidad (src/lib/fair-probs.ts). Tottenham - Brighton, 29-12-2026: 1X2 sin empate
const THREE = { moneyline: ['1', 'X', '2'], '1x2': ['1', 'X', '2'], doublechance: ['1X', '12', '2X'] };
function gapsOf(type, period, outcomes, names) {
  const byName = Object.fromEntries(Object.entries(outcomes || {}).map(([id, o]) => [names[id], o]));
  return (THREE[type] || []).filter(n => !priceOf(byName[n]))
    .map(n => ({ type, period, out: n, why: byName[n]?.players?.['0']?.active === false ? 'desactivada' : 'no viene' }));
}

const namesOf = info => Object.fromEntries((info?.outcomes || []).map(o => [String(o.outcomeId), String(o.outcomeName)]));
const hasPlayers = mk => Object.values(mk.outcomes || {}).some(o => Object.values(o.players || {}).some(p => p.playerName));
// Cómo vienen las selecciones de un mercado, con los números quitados para que una escalera entera sea una sola línea: «N+», «Over/Under»
const formatOf = (mk, names) => [...new Set(Object.keys(mk.outcomes || {}).map(id => (names[id] || '?').replace(/\d+(?:[.,]\d+)?/g, 'N')))].slice(0, 3).join('/');

// Convierte las cuotas de un partido de OddsPapi (bookmakerOdds[BOOKMAKER].markets) con el diccionario de /v4/markets
// (marketId → { marketType, marketName, period, handicap, playerProp, outcomes: [{ outcomeId, outcomeName }] }).
// swapped: el primer equipo de OddsPapi (el local) es el b de la app. Devuelve { std, props } para Book.addStd y addPlayerLine, wmx
// (los de jugador de fútbol, { title, suffix, players: [{ name, price }] }, con el sufijo de la clave de Winamax) y unknown
// (los de jugador que no se han convertido; los de baloncesto, «Baloncesto · nombre · formato · motivo»)
function convert(markets, dict, sport, swapped = false) {
  const std = [], gaps = [], props = new Map(), wmx = new Map(), unknown = new Set();
  const A = swapped ? 'b' : 'a', B = swapped ? 'a' : 'b';
  const periods = PERIOD[sport] || {};
  // Los de jugador de baloncesto que no se convierten, con el formato en que llegan: así se ve si faltan porque OddsPapi no los manda
  // (Pts + Reb, Robos + Tapones…) o porque los descartamos nosotros
  const skip = (name, mk, names, why) => unknown.add(['Baloncesto', name, formatOf(mk, names), why].filter(Boolean).join(' · '));
  for (const [mid, mk] of Object.entries(markets || {})) {
    const info = dict[mid] || dict[Number(mid)];
    if (sport === 'basket' && (!info || !info.playerProp) && hasPlayers(mk)) skip(info?.marketName || `mercado ${mid}`, mk, namesOf(info), info ? 'no viene como de jugador' : 'sin nombre en OddsPapi');
    if (sport === 'basket' && info?.playerProp && mk.marketActive === false) skip(info.marketName, mk, namesOf(info), 'cerrado');
    if (!info || mk.marketActive === false) continue;
    const names = namesOf(info);
    const type = String(info.marketType || '');
    const line = Number(info.handicap) || 0;

    // ---------- Jugadores de fútbol: con los títulos de Winamax ----------
    if (info.playerProp && sport === 'football') {
      const name = `${info.marketName || ''} ${type}`;
      if (!['fulltime', 'result'].includes(info.period)) continue;
      const count = FOOTBALL_COUNT.find(([re]) => re.test(name));
      const title = !count && FOOTBALL_SCORER.test(name) ? () => ['Goleador', 'type=prematch'] : !count && FOOTBALL_CARD.test(name) ? () => ['El jugador recibe una o más tarjetas', ''] : null;
      if (!count && !title) { unknown.add(String(info.marketName || type)); continue; }
      for (const [oid, o] of Object.entries(mk.outcomes || {})) {
        const label = names[oid] || '';
        for (const [pk, p] of Object.entries(o.players || {})) {
          if (pk === '0' || p.active === false || !(Number(p.price) > 1) || !p.playerName) continue;
          let t = null;
          if (count) {
            // «Over» con línea (más de 1,5 = 2 o más) o escalera «2+»; el «menos» no tiene título en Winamax
            const ladder = /^(\d+)\+$/.exec(label);
            const n = ladder ? Number(ladder[1]) : /^over$/i.test(label) && line > 0 ? Math.floor(line) + 1 : null;
            if (n == null || n < 1 || n > MAX_N) continue;
            t = [count[1](n), `count=${n}`];
          } else if (/^(yes|anytime)$/i.test(label) || !label) t = title();
          if (!t) continue;
          // La clave de Winamax lleva el título y su sufijo (wmx|Realiza 2 o más remates|count=2): con el mismo, la misma fila
          const id = `${t[0]}|${t[1]}`;
          const list = wmx.get(id) || wmx.set(id, new Map()).get(id);
          const who = playerName(p.playerName);
          if (!(list.get(who) >= Number(p.price))) list.set(who, Number(p.price));
        }
      }
      continue;
    }

    // ---------- Líneas de jugador (sólo baloncesto, del partido entero) ----------
    if (info.playerProp) {
      if (sport !== 'basket') continue;
      const name = String(info.marketName || '');
      // Los de un cuarto o una mitad (p1, p2, p1+p2…) no se apuntan: se sabe que llegan y no tienen fila en la app
      if (info.period !== 'result') { if (!/^[pq]\d/i.test(String(info.period))) skip(name, mk, names, `periodo ${info.period}`); continue; }
      if (/double|triple|first/i.test(name)) { skip(name, mk, names); continue; }
      const stat = basketStat(name);
      if (!stat) { skip(name, mk, names, 'estadística sin reconocer'); continue; }
      // Los «Over Under» de jugador no se pueden apostar en bet365.es (no tiene «menos» de jugador: sólo la escalera «15+», «20+»…).
      // OddsPapi los manda igual, con una línea y 1,89 / 1,89 que en la web no existen (salía un 16,5 de Castle): fuera
      if (/^over under/i.test(name)) { skip(name, mk, names, 'más/menos'); continue; }
      for (const [oid, o] of Object.entries(mk.outcomes || {})) {
        const label = names[oid] || '';
        for (const [pk, p] of Object.entries(o.players || {})) {
          if (pk === '0' || p.active === false || !(Number(p.price) > 1) || !p.playerName) continue;
          // Escalera «20+» = más de 19,5, sólo con el Más (como las escaleras de Winamax)
          const ladder = /^(\d+)\+$/.exec(label);
          if (!ladder) { skip(name, mk, names, 'no es una escalera'); continue; }
          const L = Number(ladder[1]) - 0.5, side = 'over';
          const who = playerName(p.playerName);
          const k = `${stat}|${who.toLowerCase()}|${L}`;
          const cur = props.get(k) || { stat, who, line: L };
          cur[side] = Number(p.price);
          props.set(k, cur);
        }
      }
      continue;
    }

    if (!(info.period in periods)) continue;
    const period = periods[info.period];
    const out = {}; let main = false;
    for (const [oid, o] of Object.entries(mk.outcomes || {})) {
      const pr = priceOf(o);
      if (!pr) continue;
      out[names[oid]] = pr.price;
      main = main || pr.main;
    }
    if (!Object.keys(out).length) continue;
    if (sport === 'football') gaps.push(...gapsOf(type, period, mk.outcomes, names));
    const add = (t, prices, l = null, side) => {
      const clean = Object.fromEntries(Object.entries(prices).filter(([, v]) => v > 1));
      if (Object.keys(clean).length) std.push({ type: t, period, line: l, side: side || null, prices: clean, main });
    };
    const ou = () => ({ over: out.Over, under: out.Under });

    if (type === 'moneyline' || type === '1x2') {
      // En fútbol el 1X2 lleva empate; en baloncesto y tenis, sólo los dos
      add('moneyline', { [A]: out['1'], [B]: out['2'], ...(sport === 'football' ? { x: out.X } : {}) });
    } else if (type === 'doublechance') {
      add('double', swapped ? { x2: out['1X'], 12: out['12'], '1x': out['2X'] } : { '1x': out['1X'], 12: out['12'], x2: out['2X'] });
    } else if (type === 'drawnobet') {
      add('dnb', { [A]: out['1'], [B]: out['2'] });
    } else if (type === 'bothteamsscore') {
      add('btts', { yes: out.Yes, no: out.No });
    } else if (sport === 'esports' && (period > 0 || !((type === 'spreads' && Math.abs(line) < 4) || (type === 'totals' && line > 0 && line < 6)))) {
      // En esports, el hándicap y el total son de mapas (±1,5, 2,5…). Uno de rondas o kills (26,5) no tiene fila en la app, ni nada de un
      // mapa que no sea su ganador (que ya ha entrado arriba)
      continue;
    } else if (type === 'spreads') {
      // El hándicap va referido al primer equipo de OddsPapi; en la app, al a
      add('spread', swapped ? { a: out['2'], b: out['1'] } : { a: out['1'], b: out['2'] }, swapped ? -line : line);
    } else if (type === 'totals') {
      add('total', ou(), line);
    } else if (sport !== 'esports' && (type === 'teamtotals-team1' || type === 'teamtotals-team2')) {
      add('team_total', ou(), line, type.endsWith('1') ? A : B);
    } else if (type === 'totals-corners' && sport === 'football') {
      add('corners', ou(), line);
    }
  }
  return { std, gaps, props: [...props.values()], wmx: [...wmx].map(([id, m]) => { const [title, suffix] = id.split('|'); return { title, suffix, players: [...m].map(([name, price]) => ({ name, price })) }; }), unknown: [...unknown] };
}

// El circuito de un torneo de tenis de OddsPapi con partidos próximos: 'atp', 'wta', 'challenger' o null (dobles, ITF, sin partidos).
// De los Challenger, también la previa (la app la tiene, ProTennisLive); del ATP y el WTA, sólo el cuadro final, como el lector
function tennisCircuit(t) {
  const cat = String(t?.categoryName || '').trim(), name = String(t?.tournamentName || '');
  if (!(t?.upcomingFixtures || t?.futureFixtures) || /doubles|mixed/i.test(name)) return null;
  if (/challenger/i.test(cat) || /challenger/i.test(name)) return 'challenger';
  if (/itf|utr/i.test(cat) || /qualif/i.test(name)) return null;
  if (/^atp\b/i.test(cat)) return 'atp';
  if (/^wta\b/i.test(cat)) return 'wta';
  return null;
}

// Los torneos de tenis que leer, en orden: el ATP, el WTA (sólo con wta: la primera lectura del día) y los Challenger. En cada circuito,
// primero los que llevan más tiempo sin leerse (lastRead: tournamentId → ms; así, si el cupo no llega para todos, cada lectura coge
// otros) y luego los de más partidos
const CIRCUIT_ORDER = { atp: 0, wta: 1, challenger: 2 };
function tennisTournaments(list, { wta = true, lastRead = new Map() } = {}) {
  return (list || []).map(t => ({ ...t, circuit: tennisCircuit(t) }))
    .filter(t => t.circuit && (wta || t.circuit !== 'wta'))
    .sort((x, y) => CIRCUIT_ORDER[x.circuit] - CIRCUIT_ORDER[y.circuit] || (lastRead.get(x.tournamentId) || 0) - (lastRead.get(y.tournamentId) || 0)
      || (y.upcomingFixtures || 0) - (x.upcomingFixtures || 0));
}

// Los torneos de esports que leer: los de OddsPapi con partidos próximos cuyo nombre se parece al de alguna competición con partidos
// en la app (wanted: [{ game, league, main }]; main, los torneos principales del programador). Primero los que se parecen a uno
// principal, luego al resto y, a igualdad, los que llevan más sin leerse y los de más partidos. Lo que no se parece a nada no se lee:
// serían torneos que la app no enseña. lists: { juego: [torneo de OddsPapi] }
const NOISE = new Set(['the', 'of', 'and', 'season', 'stage', 'split', 'group', 'groups', 'playoffs', 'playoff', 'regular', 'league', 'cup', 'series',
  'open', 'closed', 'qualifier', 'qualifiers', 'main', 'event', 'phase', 'round', 'final', 'finals', 'esports', 'world', 'tour', 'championship']);
const tokens = s => new Set(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/)
  .filter(w => w.length >= 2 && !NOISE.has(w) && !/^\d+$/.test(w)));
function likeness(a, b) {
  const ta = tokens(a), tb = tokens(b);
  let n = 0;
  for (const w of ta) if (tb.has(w)) n++;
  return n;
}
function esportsTournaments(lists, wanted, lastRead = new Map()) {
  const out = [];
  for (const [game, list] of Object.entries(lists || {})) {
    const ours = (wanted || []).filter(w => w.game === game);
    if (!ours.length) continue;
    for (const t of list || []) {
      if (!(t?.upcomingFixtures || t?.futureFixtures)) continue;
      const name = `${t.categoryName || ''} ${t.tournamentName || ''}`;
      let best = 0;
      for (const w of ours) { const l = likeness(name, w.league); if (l) best = Math.max(best, l + (w.main ? 10 : 0)); }
      if (best) out.push({ ...t, game, score: best });
    }
  }
  return out.sort((x, y) => y.score - x.score || (lastRead.get(x.tournamentId) || 0) - (lastRead.get(y.tournamentId) || 0)
    || (y.upcomingFixtures || 0) - (x.upcomingFixtures || 0));
}

module.exports = { BOOKMAKER, LEAGUES, PERIOD, ESPORT_ID, convert, playerName, tennisCircuit, tennisTournaments, esportsTournaments, likeness };

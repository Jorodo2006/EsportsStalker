'use strict';
const { withTicketLines } = require('../../shared/ticket-lines');
// Recomendaciones de un partido de fútbol: cruza el modelo de goles (model.js) con las cuotas de las casas, como las de
// tenis (server/services/tennis/picks.js). Para cada mercado que sale de un marcador (1X2, doble oportunidad, empate no
// válido, ambos marcan, goles, goles de un equipo y hándicap asiático, del partido y de la 1.ª parte) estima la
// probabilidad, la mezcla con la de las casas sin su margen y separa la más fiable, las fáciles y las difíciles.
// Es una estimación: no hay cuotas históricas gratuitas con las que comprobar si a la larga se gana dinero.
const client = require('../../shared/client');
const H = require('./history');
const M = require('./model');
const Sc = require('./scorers');
const Season = require('./season');
const T = require('./totals');
const TS = require('./ticket-stats');
const TL = require('./team-lines');
const { lineupOf } = require('./props');
const { FOCUS, bestValue, rules } = require('../../shared/focus');
const Props = require('./props');

const { clamp } = M;
const logit = p => Math.log(p / (1 - p));
const sigmoid = x => 1 / (1 + Math.exp(-x));
// Pesos del modelo frente a la casa. Los de aquí son los de partida; desde el 9-12-2026 se reajustan solos cada día con los resultados
// (server/services/bets/tuning.js: fb_match, fb_player, fb_corners; sólo si mejoran en una semana que no se usó para ajustar, como
// mucho 0,05 al día) y se piden cada hora a bets (weightsNow)
const W_MODEL = 0.25; // las casas aciertan más que el modelo (en la comprobación, 1,007 de log-loss frente a ~0,97 de las casas)
const THIN_SHARE = 0.4; // con pocos partidos de alguno de los dos, el 40 % (0,1 con 0,25): el reajuste lo mueve todo junto
// Córneres del partido (totals.js): el modelo mejora poco a la media de la liga (backtest-totales.js) y las casas saben más que la
// media: pesa poco. 0,2 de partida (no hay cuotas históricas de córneres); lo reajusta tuning.js con las líneas resueltas
const THIN_GAMES = 8; // partidos ponderados (los recientes pesan más)
const ASSUMED_MARGIN = 0.07;
const STALE_MS = 6 * 3600e3;
const MAX_DISAGREE = 0.15; // tanta diferencia con la casa suele ser que falta algo (rotaciones, bajas)
const MIN_PRICE = 1.15;
const MAX_PRICE_HARD = 12;
const REFIT_MS = 3 * 3600e3;

const DEFAULT_W = { match: W_MODEL, player: 0.3, corners: 0.2, teams: 0.2, focus: 'balanced' };
let weightsCache = { t: 0, w: DEFAULT_W };
const okW = v => (typeof v === 'number' && v >= 0 && v <= 0.5 ? v : null);
// Los pesos de hoy (bets, tuning.js) y el foco de las recomendaciones (shared/focus.js), cada 10 min; si bets no responde, los
// últimos que tuvo (o los de partida). Antes cada hora, pero el foco cambia el lunes a medianoche
async function weightsNow() {
  if (Date.now() - weightsCache.t < 600e3) return weightsCache.w;
  try {
    const r = await client.call('bets', 'GET', '/internal/model-weights', undefined, 5000);
    const f = r?.football || {};
    weightsCache = { t: Date.now(), w: { match: okW(f.match) ?? DEFAULT_W.match, player: okW(f.player) ?? DEFAULT_W.player, corners: okW(f.corners) ?? DEFAULT_W.corners, teams: okW(f.teams) ?? DEFAULT_W.teams, focus: FOCUS.includes(r?.focus) ? r.focus : 'balanced' } };
  } catch { weightsCache = { t: Date.now() - 480e3, w: weightsCache.w }; } // reintenta en 2 min
  return weightsCache.w;
}

// ---------- Estado del modelo por grupo (hombres, mujeres, selecciones): se reajusta cada pocas horas ----------
const states = new Map();
function stateOf(pool) {
  const cur = states.get(pool);
  if (cur && Date.now() - cur.t < REFIT_MS) return cur.p;
  const p = H.results(pool).then(rows => M.fit(rows, M.PARAMS[pool]));
  states.set(pool, { t: Date.now(), p });
  // Si falla, que lo intente la próxima vez y no se quede con el error tres horas
  p.catch(() => states.delete(pool));
  return p;
}

// ---------- Qué dice cada selección ----------
// ¿El jugador de la noticia (nombre de la plantilla de ESPN, «Robert Lewandowski») es el de la línea de la casa («Robert
// Lewandowski», «R. Lewandowski», «Lewandowski»)? Mismo apellido y, si los dos lo traen, la misma inicial
const plainN = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
function samePlayer(a, b) {
  const x = plainN(a).split(' '), y = plainN(b).split(' ');
  if (!x[0] || !y[0]) return false;
  if (x.join(' ') === y.join(' ')) return true;
  if (x.at(-1) !== y.at(-1) || x.at(-1).length < 4) return false;
  return x.length === 1 || y.length === 1 || x[0][0] === y[0][0];
}
const dec = v => String(v).replace('.', ',');
const signed = v => (v > 0 ? `+${dec(v)}` : `−${dec(Math.abs(v))}`);
const HALF_PRE = { 0: '', 1: '1.ª parte: ' };
const HALF_FAM = { 0: '', 1: '1.ª parte · ' };

// { family, side, title, test(i, j) | p(P) } o null si el modelo no sabe calcularlo. i: goles del local (a), j: del visitante (b)
function rule(line, o, m) {
  const [type, per, who] = line.key.split('|');
  const period = Number(per);
  if (period !== 0 && period !== 1) return null;
  const L = line.line;
  const half = L != null && Math.abs(L * 2 % 2) === 1; // sólo x,5: las enteras y las de cuarto pueden devolverse
  const pre = HALF_PRE[period], fam = HALF_FAM[period];
  const name = s => (s === 'a' ? m.home.name : m.away.name);
  if (type === 'moneyline') {
    const t = { a: (i, j) => i > j, x: (i, j) => i === j, b: (i, j) => i < j }[o.id];
    return t && { period, family: `${fam}Resultado`, side: o.id === 'x' ? null : o.id, title: o.id === 'x' ? `${pre}Empate` : `${pre}Gana ${name(o.id)}`, test: t };
  }
  if (type === 'double') {
    const t = { '1x': (i, j) => i >= j, 12: (i, j) => i !== j, x2: (i, j) => i <= j }[o.id];
    const title = { '1x': `${m.home.name} o empate`, 12: `${m.home.name} o ${m.away.name}`, x2: `Empate o ${m.away.name}` }[o.id];
    return t && { period, family: `${fam}Doble oportunidad`, side: o.id === '1x' ? 'a' : o.id === 'x2' ? 'b' : null, title: `${pre}${title}`, test: t };
  }
  // Empate no válido: si empatan se devuelve, así que la probabilidad es la de ganar entre los partidos que no acaban en empate
  if (type === 'dnb' && (o.id === 'a' || o.id === 'b')) {
    const win = o.id === 'a' ? (i, j) => i > j : (i, j) => i < j;
    return { period, family: `${fam}Empate no válido`, side: o.id, title: `${pre}${name(o.id)} (empate no válido)`, p: P => M.prob(P, win) / Math.max(1e-6, 1 - M.prob(P, (i, j) => i === j)) };
  }
  if (type === 'btts' && (o.id === 'yes' || o.id === 'no')) {
    const yes = o.id === 'yes';
    return { period, family: `${fam}Ambos marcan`, side: null, title: `${pre}${yes ? 'Marcan los dos' : 'No marcan los dos'}`, test: (i, j) => (i > 0 && j > 0) === yes };
  }
  if (type === 'total' && half) {
    const over = o.id === 'over';
    return { period, family: `${fam}Total de goles`, side: null, title: `${pre}${over ? 'Más' : 'Menos'} de ${dec(L)} goles`, test: (i, j) => (over ? i + j > L : i + j < L) };
  }
  if (type === 'team_total' && half && (who === 'a' || who === 'b')) {
    const over = o.id === 'over', g = (i, j) => (who === 'a' ? i : j);
    return { period, family: `${fam}Goles de ${name(who)}`, side: over ? who : null, title: `${pre}${name(who)}: ${over ? 'más' : 'menos'} de ${dec(L)} goles`, test: (i, j) => (over ? g(i, j) > L : g(i, j) < L) };
  }
  // Hándicap asiático: la línea es la del local
  if (type === 'spread' && half && (o.id === 'a' || o.id === 'b')) {
    const h = o.id === 'a' ? L : -L;
    return { period, family: `${fam}Hándicap asiático`, side: o.id, title: `${pre}${name(o.id)} ${signed(h)}`, test: o.id === 'a' ? (i, j) => i - j + L > 0 : (i, j) => j - i - L > 0 };
  }
  return null;
}

// Lo que suman de verdad las probabilidades de las selecciones de un mercado: 1, salvo en la doble oportunidad (1X, 12 y X2 cubren
// cada resultado dos veces). Hasta el 10-12-2026 se repartía a 1 y la casa salía con la mitad (1X: 22 % en vez de 45 %), así que la
// mezcla la hundía y en el reajuste el modelo parecía mucho mejor que la casa
const sumOf = key => (/^double\|/.test(key) ? 2 : 1);

// Probabilidad de la casa sin margen: la media de cada casa que da la línea completa
function marketProb(line, outcome) {
  const books = Object.keys(outcome.prices).filter(bk => outcome.prices[bk] > 1);
  if (!books.length) return null;
  const fair = books.map(bk => {
    const prices = line.outcomes.map(o => o.prices[bk]);
    const inv = 1 / outcome.prices[bk];
    return prices.every(v => v > 1) ? sumOf(line.key) * inv / prices.reduce((t, p) => t + 1 / p, 0) : inv / (1 + ASSUMED_MARGIN);
  });
  return fair.reduce((t, x) => t + x, 0) / fair.length;
}

const blend = (model, market, w) => sigmoid(w * logit(clamp(model, 0.002, 0.998)) + (1 - w) * logit(clamp(market, 0.002, 0.998)));

// Lo bien que salió cada mercado en la comprobación con partidos pasados (el 1X2 calibrado; los goles, algo peor)
const trustOf = f => (/Goleador|^Jugador ·|Córneres/.test(f) ? 0.4 : /^1\.ª parte/.test(f) ? 0.5 : /Resultado|Doble oportunidad|Empate no válido|Hándicap/.test(f) ? 1 : /Total de goles/.test(f) ? 0.7 : 0.6);

function reliabilityOf({ family, pModel, pMarket, gap, minGames, books, age }) {
  const factors = [
    { label: 'Datos de los equipos', max: 30, score: 30 * clamp(minGames / 20, 0, 1), note: `${Math.round(minGames)} partidos recientes (ponderados) el que menos` },
    // gap: la discrepancia en el 1X2, que el modelo calcula sin mirar a la casa. Si ahí no coinciden, nada de lo demás es fiable
    { label: 'Modelo y casa de acuerdo', max: 35, score: 35 * clamp(1 - (Math.max(gap, Math.abs(pModel - pMarket)) - 0.03) / 0.12, 0, 1), note: `modelo ${Math.round(pModel * 100)} %, casa ${Math.round(pMarket * 100)} %` },
    { label: 'Mercado', max: 20, score: 20 * trustOf(family), note: 'qué tal se calcula este mercado' },
    { label: 'Cuotas', max: 15, score: 15 * (books > 1 ? 1 : 0.6) * (age > STALE_MS ? 0.4 : 1), note: `${books} ${books > 1 ? 'casas' : 'casa'}` }
  ];
  const score = Math.round(clamp(factors.reduce((t, f) => t + f.score, 0), 0, 100));
  return { score, label: score >= 70 ? 'Alta' : score >= 50 ? 'Media' : 'Baja', factors, warnings: [] };
}

function reason(p, c) {
  if (p.note) return p.note;
  const es = v => v.toFixed(1).replace('.', ',');
  const k = /^1\.ª parte/.test(p.family) ? M.HALF : 1;
  const [eh, ea] = [c.lh * k, c.la * k];
  if (/Total de goles|Ambos marcan/.test(p.family)) return `Se esperan ${es(eh)} goles de ${c.m.home.name} y ${es(ea)} de ${c.m.away.name}`;
  if (/Goles de/.test(p.family)) return `Se esperan ${es(p.who === 'a' ? eh : ea)} goles de ${p.who === 'a' ? c.m.home.name : c.m.away.name}`;
  const x = c.x;
  return `Modelo: ${c.m.home.name} ${Math.round(x.h * 100)} %, empate ${Math.round(x.d * 100)} %, ${c.m.away.name} ${Math.round(x.a * 100)} %`;
}

function pickDistinct(list, n, used = new Set()) {
  const out = [];
  for (const x of list) {
    if (out.length >= n) break;
    if (used.has(x.family)) continue;
    used.add(x.family); out.push(x);
  }
  return out;
}

// Reparte las líneas de un partido: la más fiable, la de más valor y tres listas por riesgo, sin huecos entre ellas. Hasta el
// 26-12-2026 no había nada entre el 45 y el 60 %, y las cuotas de 1,60 a 2,20 no salían en ninguna lista. Pura (futbol-listas.test.js)
const EASY = 0.6, MID = 0.45;
function listsOf(picks, fav, focus) {
  const sane = q => Math.abs(q.pModel - q.pMarket) <= MAX_DISAGREE;
  const decent = q => sane(q) && q.price >= MIN_PRICE && q.ev >= -0.1 && q.rel.score >= 40;
  // La mejor opción y el orden según el foco de la semana (shared/focus.js; con Equilibrado, lo de siempre). La primera parte
  // cuenta menos: más azar y más margen de la casa
  const F = rules(focus);
  const score = q => F.score(q, /^1\.ª parte/.test(q.family) ? -0.04 : 0);
  const good = picks.filter(decent);
  const top = good.filter(q => q.p >= F.minP).sort((a, b) => score(b) - score(a)).find(F.topOk) ?? null;
  const rest = good.filter(q => q !== top).sort(F.easyOrder);
  const easy = pickDistinct(rest.filter(q => q.p >= EASY), 3, new Set(top ? [top.family] : []));
  const mid = pickDistinct(rest.filter(q => q.p >= MID && q.p < EASY), 3);
  const hard = pickDistinct(picks.filter(q => q !== top && sane(q) && q.p >= 0.15 && q.p < MID && q.price >= 2.2 && q.price <= MAX_PRICE_HARD && q.ev >= -0.12 && q.rel.score >= 35 && (!q.side || q.side === fav || q.ev >= 0.03))
    .sort((a, b) => b.ev - a.ev), 3);
  return { top, value: bestValue(good, score), easy, mid, hard };
}

// Mercados de jugador de Winamax con modelo: "Goleador" y los "N o más" de remates, remates a puerta, paradas y faltas (scorers.js; cifras y
// pesos en docs/specs/11-futbol.md). La casa no da una probabilidad limpia (las cuotas de cada lista suman mucho más que los jugadores que
// se esperan), así que la de la casa se reparte según sus cuotas pero con el total del modelo: sólo cuenta cómo reparte entre jugadores, no
// cuánto. El modelo pesa 0,3 de partida (no hay cuotas históricas); desde el 9-12-2026 lo reajusta tuning.js con las líneas resueltas
const COUNT_MARKETS = [
  [/^realiza (\d+) o más remates a puerta$/i, 'sot', 'remates a puerta'], [/^realiza (\d+) o más remates$/i, 'shots', 'remates'],
  [/^realiza (\d+) o más paradas$/i, 'saves', 'paradas'], [/^comete (\d+) o más faltas$/i, 'fouls', 'faltas cometidas'],
  [/^recibe (\d+) o más faltas$/i, 'suffered', 'faltas recibidas']
];
async function playerPicks({ odds, m, pool, e, gap, age, lineups, wPlayer }) {
  const lines = odds.markets.filter(l => /^wmx\|/.test(l.key));
  const kindOf = l => {
    const title = l.key.split('|')[1];
    if (/^goleador$/i.test(title)) return { stat: 'goals', family: 'Goleador' };
    for (const [re, stat, what] of COUNT_MARKETS) { const x = re.exec(title); if (x) return { stat, n: Number(x[1]), family: `Jugador · ${what}`, what }; }
    return null;
  };
  const wanted = lines.map(l => ({ l, k: kindOf(l) })).filter(x => x.k);
  if (!wanted.length) return [];
  const rows = await H.results(pool, 14);
  const lastOf = id => rows.filter(x => x.h === String(id) || x.a === String(id)).reverse();
  const recent = await Promise.all([m.home.id, m.away.id].map(id => Sc.teamRecentCached(String(id), lastOf(id))));
  const scorers = [Sc.scorerProbs(recent[0], e.lh), Sc.scorerProbs(recent[1], e.la)];
  // Con la alineación confirmada (lineups, de la ficha): el titular juega seguro y con sus minutos de titular (atLeastStarter, medido con
  // backtest-jugador.js) y el que no está convocado no sale. El goleador sigue igual (su modelo reparte los goles del equipo)
  const inLineup = [m.home.id, m.away.id].map(id => lineupOf(lineups, id));
  const roleOf = (side, pl) => {
    if (!inLineup[side]) return null;
    const l = inLineup[side]({ id: pl.id, key: Sc.norm(pl.name) });
    return !l ? 'out' : l.starter ? 'starter' : 'bench';
  };
  const out = [];
  for (const { l: line, k } of wanted) {
    const models = k.stat === 'goals' ? scorers : recent.map(r => Sc.countModel(r, k.stat, Sc.COUNT_PRIOR[k.stat], { prior90s: Sc.COUNT_K[k.stat] }));
    const probOf = (pl, role) => (k.stat === 'goals' ? pl.p : role === 'out' ? 0 : role === 'starter' ? pl.atLeastStarter(k.n) : pl.atLeast(k.n));
    const found = line.outcomes.flatMap(o => {
      const key = Sc.norm(o.label), side = models[0]?.has(key) ? 0 : models[1]?.has(key) ? 1 : -1;
      const books = Object.entries(o.prices).filter(([, v]) => v > 1);
      const pl = side >= 0 ? models[side].get(key) : null;
      return side >= 0 && books.length ? [{ o, side, pl, books, role: k.stat === 'goals' ? null : roleOf(side, pl) }] : [];
    });
    if (found.length < (k.stat === 'goals' ? 6 : 4)) continue;
    const sumModel = found.reduce((t, x) => t + probOf(x.pl, x.role), 0), sumRaw = found.reduce((t, x) => t + 1 / Math.max(...x.books.map(b => b[1])), 0);
    if (!(sumModel > 0)) continue;
    for (const { o, side, pl, books, role } of found) {
      const [book, price] = books.sort((a, b) => b[1] - a[1])[0];
      const pModel = Math.min(k.stat === 'goals' ? 0.6 : 0.9, probOf(pl, role)), pMarket = Math.min(0.9, (1 / price) * sumModel / sumRaw);
      if (pModel <= 0.003) continue;
      const p = blend(pModel, pMarket, wPlayer);
      out.push({
        id: `${line.key}#${o.id}`, title: k.stat === 'goals' ? `Marca ${o.label}` : `${o.label}: ${k.n} o más ${k.what}`, market: line.group, selection: o.label,
        family: k.family, side: null, who: side === 0 ? 'a' : 'b', book, price, prices: o.prices, p, pModel, pMarket, fair: 1 / p, ev: p * price - 1,
        rel: reliabilityOf({ family: k.family, pModel, pMarket, gap, minGames: 2 * pl.n, books: books.length, age }),
        note: k.stat === 'goals' ? `${pl.rate90.toFixed(2).replace('.', ',')} goles por 90 minutos en los últimos partidos de su equipo y ${Math.round(pl.minutes)} minutos esperados`
          : `${pl.rate90.toFixed(2).replace('.', ',')} ${k.what} por 90 minutos en los últimos partidos de su equipo; ${role === 'starter' ? 'titular confirmado' : role === 'bench' ? 'empieza en el banquillo' : `juega ${Math.round(pl.q * 100)} % de los partidos`}`
      });
    }
  }
  return out;
}

// Valorar una combinada: las líneas de jugador de un ticket (remates, a puerta, faltas hechas y recibidas, de 1 a 3 o más) que no
// hemos leído. El modelo de «Remates y faltas» (props.js, el mismo de las recomendaciones de jugador) da la probabilidad sin cuotas, y
// la del ticket hace de casa con el margen supuesto. Cada una con su jugador por el nombre (samePlayer): si no está o hay dos que
// encajan, no sale (mejor sin valorar que con la de otro). legs: las de ticket-lines.js con key «wmx|<título>|» y el jugador en selection
async function ticketPlayerPicks(m, espn, legs, { lineups } = {}) {
  const wanted = legs.map(l => {
    const title = l.key.split('|')[1] || '';
    for (const [re, stat, what] of COUNT_MARKETS) { const x = re.exec(title); if (x) return { l, stat, n: Number(x[1]), what, family: `Jugador · ${what}` }; }
    return null;
  }).filter(w => w && Props.STATS.includes(w.stat) && w.n >= 1 && w.n <= 12 && w.l.selection);
  if (!wanted.length) return [];
  const data = await Props.propsFor(m, espn, { lineups, odds: null, countMarkets: COUNT_MARKETS });
  if (!data.ready) return [];
  const W = await weightsNow();
  const out = [];
  for (const w of wanted) {
    const hits = data.teams.flatMap(t => t.players.filter(pl => samePlayer(pl.name, w.l.selection)).map(pl => ({ t, pl })));
    if (hits.length !== 1) continue;
    const { t, pl } = hits[0];
    const q = pl.p[w.stat], pModel = q ? Math.min(0.9, q.q * Sc.poissonAtLeast(q.mu, w.n)) : 0;
    if (pModel <= 0.003) continue;
    const price = w.l.odds, pMarket = Math.min(0.9, 1 / price / (1 + ASSUMED_MARGIN));
    const p = blend(pModel, pMarket, W.player);
    const role = pl.lineup === 'starter' ? 'titular confirmado' : pl.lineup === 'bench' ? 'empieza en el banquillo' : `juega ${Math.round(pl.p[w.stat].q * 100)} % de los partidos`;
    out.push({
      // El jugador en el id: dos del mismo mercado (dos jugadores con 1 o más remates) no se pisan. La ref sale de las dos primeras partes
      id: `${w.l.key}#${w.l.out}#${Sc.norm(pl.name)}`, title: `${pl.name}: ${w.n} o más ${w.what}`, market: w.l.key.split('|')[1], selection: pl.name,
      family: w.family, side: null, who: t.side === 'home' ? 'a' : 'b', book: 'Ticket', price, prices: { Ticket: price }, p, pModel, pMarket, fair: 1 / p, ev: p * price - 1,
      rel: reliabilityOf({ family: w.family, pModel, pMarket, gap: 0.1, minGames: 2 * t.n, books: 1, age: 0 }),
      note: `${pl.p[w.stat].rate90.toFixed(2).replace('.', ',')} ${w.what} por 90 minutos en los últimos partidos de su equipo; ${role}`
    });
  }
  return out;
}

// Lo demás de un ticket que no se recomienda (ticket-stats.js): remates, faltas, córneres y paradas de un equipo; tarjeta, gol y
// asistencia de un jugador; paradas de un portero. Con su liga primero y, si es una copa, las demás
const leaguesOf = espn => Promise.all([espn, ...(H.POOLS[H.poolOf(espn)] || []).filter(x => x !== espn)].map(lg => Season.history(lg).catch(() => [])));
// Córners, tarjetas, remates y faltas de los dos equipos, con las cuotas leídas y los picks (team-lines.js): «Remates y faltas» de la ficha
async function teamsFor(m, espn) {
  const pool = H.poolOf(espn);
  if (m.off || m.state !== 'pre') return { ready: false, reason: m.state === 'in' ? 'started' : 'finished', stats: [], picks: [] };
  if (pool !== 'men' && pool !== 'aus') return { ready: false, reason: 'nomodel', stats: [], picks: [] };
  const [leagues, odds, W] = await Promise.all([leaguesOf(espn), oddsOfMatch(m).catch(() => null), weightsNow()]);
  return TL.teamBoard(m, leagues, odds, W.teams);
}
// Lo mismo para el plan del partido: con todas las líneas, haya cuota o no, y sólo con la casa elegida
async function planFor(m, espn, book) {
  const pool = H.poolOf(espn);
  if (pool !== 'men' && pool !== 'aus') return { stats: [], goals: null };
  const [leagues, odds, W] = await Promise.all([leaguesOf(espn), oddsOfMatch(m, book).catch(() => null), weightsNow()]);
  return TL.planOf(m, leagues, odds, W.teams);
}
// Las paradas que se esperan de cada equipo, para los porteros de «Remates y faltas» (props.js): el mismo número que en un ticket
async function keeperMu(m, espn) {
  const ex = (await leaguesOf(espn)).map(rows => TS.teamMu(rows, 'saves', String(m.home.id), String(m.away.id), !!m.neutral)).find(Boolean);
  return ex ? { home: ex.a, away: ex.b } : {};
}
async function ticketStatPicks(m, espn, legs) {
  const mine = legs.filter(l => TS.readKey(l));
  if (!mine.length) return [];
  const leagues = await leaguesOf(espn);
  return TS.ticketStatPicks(m, leagues, mine, samePlayer);
}

// Valorar una combinada: las tarjetas de un ticket (cards|<mitad>||<línea> y team_cards|<mitad>|<a o b>|<línea>). No se recomiendan nunca:
// saber los equipos casi no mejora la media de la liga (totals.js), así que es poco más que eso, con la fiabilidad baja a propósito
// (CARD_REL). En una copa los dos equipos se miran en la liga que comparten
const CARD_REL = 35;
async function ticketCardPicks(m, espn, legs) {
  if (!legs.length) return [];
  let ex = null;
  for (const lg of [espn, ...(H.POOLS[H.poolOf(espn)] || []).filter(x => x !== espn)]) {
    ex = T.expected(T.ratesOf(await Season.history(lg).catch(() => []), 'cards'), m.home.id, m.away.id, T.PARAMS.cards);
    if (ex && ex.games >= T.MIN_GAMES) break;
    ex = null;
  }
  if (!ex) return [];
  return legs.flatMap(l => {
    const [type, per, side, raw] = l.key.split('|'), line = Number(raw), share = T.CARDS_HALF[per];
    const rel = { score: CARD_REL, reasons: ['Las tarjetas dependen mucho del árbitro: es poco más que la media de la liga'] };
    // «Ambos equipos recibirán 2 tarjetas o más»: cards_both|0||2
    if (type === 'cards_both') {
      if (per !== '0' || !Number.isInteger(line) || line < 1 || line > 6 || !['yes', 'no'].includes(l.out)) return [];
      const yes = T.bothOver(ex.a, ex.b, line), p = l.out === 'yes' ? yes : 1 - yes, market = `Ambos equipos con ${line} tarjetas o más`;
      return [{ id: `${l.key}#${l.out}`, title: `${market}: ${l.out === 'yes' ? 'sí' : 'no'}`, market, selection: l.out === 'yes' ? 'Sí' : 'No', family: 'Tarjetas', side: null, book: 'Ticket', price: l.odds,
        prices: { Ticket: l.odds }, p, pModel: p, pMarket: null, fair: 1 / p, ev: p * l.odds - 1, rel, note: `${ex.a.toFixed(1).replace('.', ',')} y ${ex.b.toFixed(1).replace('.', ',')} tarjetas esperadas` }];
    }
    if (!share || Math.abs(line * 2 % 2) !== 1 || !['over', 'under'].includes(l.out) || (type === 'team_cards' && side !== 'a' && side !== 'b')) return [];
    const mu = (type === 'team_cards' ? ex[side] : ex.mu) * share;
    const p = T.overUnder(mu, T.PARAMS.cards.r, line)[l.out], price = l.odds;
    const who = type === 'team_cards' ? (side === 'a' ? m.home.name : m.away.name) : '', half = per === '0' ? '' : ` en la ${per}.ª mitad`;
    // «3 o más», como se dice, y no «más de 2,5»
    const words = `${l.out === 'over' ? `${line + 0.5} o más` : line < 1 ? 'ninguna' : `${line - 0.5} o menos`} tarjeta${(l.out === 'over' ? line + 0.5 : line - 0.5) === 1 || (l.out === 'under' && line < 1) ? '' : 's'}${half}`;
    return [{ id: `${l.key}#${l.out}`, title: who ? `${who}: ${words}` : `${words[0].toUpperCase()}${words.slice(1)}`, market: who ? `Tarjetas de ${who}${half}` : `Total de tarjetas${half}`, selection: `${l.out === 'over' ? 'Más' : 'Menos'} de ${raw}`,
      family: 'Tarjetas', side: type === 'team_cards' ? side : null, book: 'Ticket', price, prices: { Ticket: price }, p, pModel: p, pMarket: null, fair: 1 / p, ev: p * price - 1,
      rel, note: `${mu.toFixed(1).replace('.', ',')} tarjetas esperadas` }];
  });
}

// Las cuotas ya leídas de un partido (las mismas para las recomendaciones y para «Jugadores: remates y faltas», props.js)
// book: sólo las cuotas de esa casa (filtro «Casa» de la pantalla Recomendaciones)
function oddsOfMatch(m, book = '') {
  const ref = t => ({ name: t.name, code: '', alt: [...new Set([...(/\sII$/.test(t.name) ? [t.name.replace(/\sII$/, ' B')] : []), ...(t.alts || []).filter(x => x && x !== t.name && x !== t.abbr)])] });
  return client.call('odds', 'POST', '/api/odds/match', { match: { a: ref(m.home), b: ref(m.away), start: m.date, sport: 'football', league: m.league }, quiet: true, fresh: true, ...(book ? { book } : {}) });
}

// match: el de la lista de partidos (index.js, matchOf); espn: el id de su liga en ESPN
async function picksFor(match, espn, opts = {}) {
  const m = match;
  if (m.off) return { ready: false, reason: 'finished' };
  if (m.state !== 'pre') return { ready: false, reason: m.state === 'in' ? 'started' : 'finished' };
  const pool = H.poolOf(espn);
  if (!pool) return { ready: false, reason: 'nomodel' };
  // opts.extra: selecciones de un ticket (Valorar una combinada) que faltan en lo leído, con su cuota (shared/ticket-lines.js)
  const odds = withTicketLines(await oddsOfMatch(m, opts.book), opts.extra);
  if (!odds?.markets?.length) return { ready: false, reason: 'noodds' };

  const st = await stateOf(pool);
  const e = M.expected(st, m.home.id, m.away.id, espn, !!m.neutral);
  const P = M.grid(e.lh, e.la, st.rho), P1 = M.grid(e.lh * M.HALF, e.la * M.HALF, st.rho);
  const x = M.oneXtwo(P);
  const minGames = Math.min(e.games.h, e.games.a);

  const ml = odds.markets.find(l => l.key === 'moneyline|0||');
  const oa = ml?.outcomes.find(o => o.id === 'a');
  const pMarketHome = oa ? marketProb(ml, oa) : null;
  // Cuanto más se aleja el modelo de la casa, más probable es que le falte algo: pesa menos
  const gap = pMarketHome == null ? 0.1 : Math.abs(x.h - pMarketHome);
  const W = await weightsNow();
  const w = W.match * (minGames < THIN_GAMES ? THIN_SHARE : 1) * clamp(1 - (gap - 0.04) / 0.16, 0.2, 1);
  const age = Math.max(0, Date.now() - Math.max(0, ...Object.values(odds.sources || {}).map(s => s.ts || 0)));

  const picks = [];
  for (const line of odds.markets) {
    for (const o of line.outcomes) {
      const books = Object.entries(o.prices).filter(([, v]) => v > 1);
      if (!books.length) continue;
      const r = rule(line, o, m);
      if (!r) continue;
      const G = r.period === 1 ? P1 : P;
      const pModel = r.p ? r.p(G) : M.prob(G, r.test);
      const pMarket = marketProb(line, o);
      if (pModel <= 0.001 || pMarket == null) continue;
      const p = blend(pModel, pMarket, w);
      const [book, price] = books.sort((a, b) => b[1] - a[1])[0];
      const who = line.key.split('|')[2];
      picks.push({
        id: `${line.key}#${o.id}`, title: r.title, market: line.group, selection: o.label, family: r.family, side: r.side, who: who === 'a' || who === 'b' ? who : r.side,
        book, price, prices: o.prices, p, pModel, pMarket, fair: 1 / p, ev: p * price - 1,
        rel: reliabilityOf({ family: r.family, pModel, pMarket, gap, minGames, books: books.length, age })
      });
    }
  }

  // Córneres del partido (team-lines.js, el mismo cálculo que «Remates y faltas»), con las estadísticas de la temporada de esta competición. Las tarjetas no: en la comprobación,
  // saber los equipos no mejoraba nada a la media de la liga (las decide sobre todo el árbitro)
  const cornerLines = odds.markets.filter(l => /^corners\|0\|\|/.test(l.key) && l.line != null && Math.abs(l.line * 2 % 2) === 1);
  if (cornerLines.length && (pool === 'men' || pool === 'aus')) {
    const ex = TL.expected(await Season.history(espn).catch(() => []), 'corners', m.home.id, m.away.id, !!m.neutral);
    if (ex) {
      for (const line of cornerLines) for (const o of line.outcomes) {
        if (o.id !== 'over' && o.id !== 'under') continue;
        const books = Object.entries(o.prices).filter(([, v]) => v > 1);
        const pMarket = marketProb(line, o);
        if (!books.length || pMarket == null) continue;
        const pModel = TL.probOf(ex, { stat: 'corners', side: null, line: line.line })[o.id];
        const p = blend(pModel, pMarket, W.corners);
        const [book, price] = books.sort((a, b) => b[1] - a[1])[0];
        const family = 'Córneres del partido';
        picks.push({
          id: `${line.key}#${o.id}`, title: `${o.id === 'over' ? 'Más' : 'Menos'} de ${dec(line.line)} córneres`, market: line.group, selection: o.label, family, side: null, who: null,
          book, price, prices: o.prices, p, pModel, pMarket, fair: 1 / p, ev: p * price - 1,
          rel: reliabilityOf({ family, pModel, pMarket, gap, minGames: 2 * ex.games, books: books.length, age }),
          note: `Se esperan ${dec(ex.a.toFixed(1))} córneres de ${m.home.name} y ${dec(ex.b.toFixed(1))} de ${m.away.name} (${ex.games} partidos de esta temporada el que menos)`
        });
      }
    }
  }

  // Mercados de jugador (Goleador, remates, paradas, faltas): el modelo de scorers.js, en los partidos de hombres y de la A-League que lo piden (la ficha y el escáner)
  // Sin los de quien no juega o está sancionado según una noticia de las últimas 48 h (opts.news, de news.statusOfPlayers): el
  // modelo da por hecho que juega, y la casa a veces tarda en quitar la línea
  const gone = (opts.news || []).filter(s => s.status === 'out' || s.status === 'suspended');
  const removed = new Map();
  if (opts.players && (pool === 'men' || pool === 'aus')) {
    for (const q of await playerPicks({ odds, m, pool, e, gap, age, lineups: opts.lineups, wPlayer: W.player })) {
      const g = gone.find(s => samePlayer(s.name, q.selection));
      if (g) removed.set(g.name, g); else picks.push(q);
    }
  }

  const pFav = Math.max(x.h, x.a), fav = x.h >= x.a ? 'a' : 'b';
  const { top, value, easy, mid, hard } = listsOf(picks, fav, W.focus);

  const warnings = [];
  if (e.games.h < THIN_GAMES) warnings.push(`Pocos partidos recientes de ${m.home.name}: pesa casi todo la casa`);
  if (e.games.a < THIN_GAMES) warnings.push(`Pocos partidos recientes de ${m.away.name}: pesa casi todo la casa`);
  if (pool === 'national') warnings.push('Selecciones: juegan poco y rotan mucho; el modelo se fía menos');
  if (age > STALE_MS) warnings.push(`Cuotas de hace ${Math.round(age / 3600e3)} h: actualízalas antes de apostar`);
  const ctx = { m, lh: e.lh, la: e.la, x };
  const withWhy = q => q && ({ ...q, why: reason(q, ctx) });
  // En qué noticias se ha basado: las de quién no juega (se han quitado sus líneas) y, para enseñar, las de dudas y lesiones
  const basis = (opts.news || []).map(s => ({ name: s.name, team: s.team, status: s.status, removed: removed.has(s.name), news: s.news }));
  return {
    ready: true, oddsAge: age,
    match: { home: x.h, draw: x.d, away: x.a, pMarketHome, goalsHome: e.lh, goalsAway: e.la, weight: w, fav, pFav },
    top: withWhy(top), value: withWhy(value), easy: easy.map(withWhy), mid: mid.map(withWhy), hard: hard.map(withWhy), considered: picks.length, warnings, basis,
    ...(opts.all ? { all: picks.map(withWhy) } : {})
  };
}

// Para el escáner de líneas: todas las que el modelo calcula y no son un disparate (no se alejan de la casa más que MAX_DISAGREE,
// fiabilidad de 40 o más, cuota de 1,15 o más y un EV de −12 % o más); la interfaz las filtra y las ordena
const scannable = q => Math.abs(q.pModel - q.pMarket) <= MAX_DISAGREE && q.rel.score >= 40 && q.price >= MIN_PRICE && q.ev >= -0.12;

module.exports = { keeperMu, teamsFor, planFor, listsOf, ticketStatPicks, ticketPlayerPicks, ticketCardPicks, weightsNow, picksFor, stateOf, scannable, samePlayer, oddsOfMatch, marketProb, COUNT_MARKETS };

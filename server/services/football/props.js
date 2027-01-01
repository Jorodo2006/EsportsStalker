'use strict';
// «Jugadores: remates y faltas» de la ficha del partido: de cada jugador de los dos equipos, lo que hizo en sus últimos partidos
// (hasta 20, de todas las competiciones de su equipo que hay en el histórico) y la probabilidad del modelo de hacer 1, 2 o 3 o más
// remates, remates a puerta, faltas hechas y faltas recibidas en este partido (countModel de scorers.js, el mismo de las
// recomendaciones, medido con backtest-jugador.js). Aunque las casas no tengan la línea: el usuario pone la cuota y la interfaz
// calcula el valor. Si Winamax la tiene leída, va su cuota.
// Con la alineación confirmada, el titular juega seguro (la probabilidad de jugar pasa a 1) y el que no está convocado no sale; el
// suplente se queda con la del modelo. El titular, además, con los minutos que juega cuando sale de titular (muStart de scorers.js):
// medido con backtest-jugador.js (LaLiga 2026, titulares): remates 0,379 → 0,354 de log-loss, faltas recibidas 0,532 → 0,502, y la
// probabilidad media pasa a ser la real (22,2 % frente a 22,1 % en remates; antes, 18,2 %). Las líneas se guardan en bets.predictions y se mide
// Los porteros, sólo con sus paradas (KEEPER_LINES): lo que se espera que pare su equipo (keeperMu de picks.js: lo que el rival suele tirar a
// puerta y lo que le tiran a él, medido con backtest-tickets.js), no su propio ritmo, que no mejoraba la media de los porteros
const H = require('./history');
const Sc = require('./scorers');
const T = require('./totals');
const TS = require('./ticket-stats');

const STATS = ['shots', 'sot', 'fouls', 'suffered'];
const LINES = [1, 2, 3];
const KEEPER_LINES = [1, 2, 3, 4, 5, 6];
const SAVES_AT = 8; // su sitio en la fila de cada partido, detrás de «titular»
const LOG_MAX = 20;
// Racha: la línea más alta que cumplió en sus 5 últimos partidos, desde esta (con 1 remate todos los delanteros estarían en racha)
const STREAK = { games: 5, min: { shots: 2, sot: 1, fouls: 2, suffered: 2, saves: 3 } };

// La racha de un jugador en una estadística: games es lo suyo partido a partido (el más reciente primero) y at, su posición en la
// fila. Pura (pruebas en server/test/props.test.js)
function streakOf(games, at) {
  if (games.length < STREAK.games) return null;
  const last = games.slice(0, STREAK.games).map(g => g[at]);
  const n = Math.min(...last), saves = at === SAVES_AT;
  return n >= STREAK.min[saves ? 'saves' : STATS[at - 3]] ? Math.min(n, (saves ? KEEPER_LINES : LINES).at(-1)) : null;
}

// Las paradas de un portero: mu, las que se esperan de su equipo en el partido; si juega, las hace todas él. q: la probabilidad de jugar
function keeperLines(mu, q) {
  return { mu, rate90: mu, q, lines: KEEPER_LINES.map(n => q * T.overUnder(mu, TS.TEAM.saves.r, n - 0.5).over) };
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
        // key y out: la línea en el histórico de cuotas, para la cuota de cierre de su registro (bets/closing.js)
        if (best) out.set(`${Sc.norm(o.label)}|${stat}|${x[1]}`, { price: best[1], book: best[0], key: l.key, out: String(o.id) });
      }
      break;
    }
  }
  return out;
}

const keeperRate = recent => Sc.countModel(recent, 'saves', Sc.COUNT_PRIOR.saves, { prior90s: Sc.COUNT_K.saves }) || new Map();

// match: el de la lista (index.js); lineups: los de la ficha (detail); odds: las ya leídas (picks.oddsOfMatch); countMarkets: los
// mercados de Winamax con modelo (picks.COUNT_MARKETS); saves: las paradas que se esperan de cada equipo ({ home, away }, o null si su
// liga no tiene datos: entonces, el ritmo de los porteros). Sin él no salen los porteros (las combinadas de jugadores no los usan)
async function propsFor(match, espn, { lineups, odds, countMarkets, saves }) {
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
        // [fecha, rival, minutos, remates, a puerta, faltas hechas, faltas recibidas, titular, paradas (sólo el portero)]
        (logs.get(x.key) || logs.set(x.key, []).get(x.key)).push([r.date, opp, x.min, x.stats.shots || 0, x.stats.sot || 0, x.stats.fouls || 0, x.stats.suffered || 0, x.starter ? 1 : 0, ...(x.pos === 'G' ? [x.stats.saves || 0] : [])]);
      }
    }
    const inLineup = lineupOf(lineups, t.id);
    const players = [];
    for (const pl of recent.players) {
      const keeper = pl.pos === 'G';
      if (!pl.apps || (keeper && !saves)) continue;
      const l = inLineup ? inLineup(pl) : undefined;
      if (inLineup && !l) continue; // alineación confirmada y no está: no juega
      const lineup = l ? (l.starter ? 'starter' : 'bench') : null;
      if (keeper && lineup === 'bench') continue; // el portero suplente casi nunca sale
      const games = logs.get(pl.key) || [];
      const p = {}, streak = {};
      if (keeper) {
        const own = keeperRate(recent).get(pl.key), mu = saves[side] ?? own?.muStart;
        if (!(mu > 0)) continue;
        p.saves = keeperLines(mu, lineup === 'starter' ? 1 : pl.apps / recent.n);
        const k = streakOf(games, SAVES_AT);
        if (k) streak.saves = k;
      } else for (const s of STATS) {
        const m = models[s]?.get(pl.key);
        if (!m) continue;
        // Titular: juega seguro y con sus minutos de titular (muStart; backtest-jugador.js, mejor log-loss en las cuatro estadísticas)
        const q = lineup === 'starter' ? 1 : m.q, mu = lineup === 'starter' ? m.muStart : m.mu;
        p[s] = { mu, rate90: m.rate90, q, lines: LINES.map(n => q * Sc.poissonAtLeast(mu, n)) };
        const k = streakOf(games, 3 + STATS.indexOf(s));
        if (k) streak[s] = k;
      }
      const odds = {};
      for (const s of keeper ? ['saves'] : STATS) for (const n of keeper ? KEEPER_LINES : LINES) { const b = books.get(`${pl.key}|${s}|${n}`); if (b) odds[`${s}|${n}`] = b; }
      players.push({ key: pl.key, id: l?.id || pl.id || '', name: pl.name, pos: pl.pos, lineup, apps: pl.apps, min: pl.min / pl.apps, games: games.slice(0, LOG_MAX), p, streak, odds });
    }
    teams.push({ side, id: t.id, name: t.name, logo: t.logo, n: recent.n, confirmed: !!inLineup, players });
  }
  return { ready: teams.some(t => t.players.length), teams };
}

// Las líneas de un partido para las combinadas de jugadores (Recomendaciones → «Combinadas de jugadores»): de lo que da propsFor, las de
// cada jugador con 5 partidos o más y una probabilidad del modelo de al menos el 33 % (menos hunde la combinada) y como mucho el 91 %
// (más paga menos de 1,10). Con la cuota de la casa si la tiene (book: sólo esa casa). Pura (pruebas en server/test/props.test.js)
// Con cuota, la probabilidad se mezcla con la de la casa como en las recomendaciones (picks.js, el modelo pesa 0,3): con la del modelo a
// secas, las combinadas más probables eran las de las líneas en las que el modelo más se aleja de la casa (sus propios errores), con
// un 47 % en una de cuota 3. La de la casa es su cuota con un margen supuesto del 7 %. No se reparte con el total de la lista como en
// picks.js: en las de «1 o más» la lista lleva a todos los convocados y el reparto la hundía (8 de 10 partidos y salía un 52 %)
const COMBO = { minP: 0.33, maxP: 0.91, minGames: 5, wModel: 0.3, margin: 0.07 };
const logit = p => Math.log(p / (1 - p)), sigmoid = x => 1 / (1 + Math.exp(-x));
const clampP = p => Math.min(0.998, Math.max(0.002, p));
const blendP = (model, market) => sigmoid(COMBO.wModel * logit(clampP(model)) + (1 - COMBO.wModel) * logit(clampP(market)));
function comboLegs(match, data, book = null) {
  const marketP = o => Math.min(0.9, 1 / o.price / (1 + COMBO.margin));
  const out = [];
  for (const t of data?.teams || []) {
    for (const pl of t.players) {
      if (pl.games.length < COMBO.minGames || pl.lineup === 'bench') continue;
      for (const s of STATS) {
        const m = pl.p[s];
        if (!m) continue;
        LINES.forEach((n, i) => {
          const pModel = m.lines[i];
          const o = pl.odds[`${s}|${n}`];
          const odds = o && (!book || o.book === book) ? o : null;
          const p = odds ? blendP(Math.min(0.9, pModel), marketP(odds)) : pModel;
          if (!(p >= COMBO.minP && p <= COMBO.maxP)) return;
          // Las veces que lo hizo en sus últimos 10 (games: [fecha, rival, minutos, remates, a puerta, faltas, recibidas, titular])
          const last = pl.games.slice(0, 10), at = 3 + STATS.indexOf(s);
          out.push({
            match: match.id, date: match.date, league: match.league, leagueName: match.leagueName,
            home: { id: match.home.id, name: match.home.name, logo: match.home.logo }, away: { id: match.away.id, name: match.away.name, logo: match.away.logo },
            team: t.name, teamLogo: t.logo, player: pl.name, playerId: pl.id, starter: pl.lineup === 'starter', stat: s, n, p, pModel,
            hits: last.filter(g => g[at] >= n).length, played: last.length, odds
          });
        });
      }
    }
  }
  return out;
}

module.exports = { propsFor, comboLegs, streakOf, keeperLines, KEEPER_LINES, SAVES_AT, lineupOf, winamaxLines, STATS, LINES, STREAK, COMBO };

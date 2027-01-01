// basket-svc: baloncesto de varias ligas en un mismo formato. NBA, WNBA y NBL (Australia) salen de ESPN, y la Euroliga y la
// EuroCup de la API de la Euroliga. Los días van en hora de España, así que un NBA a la 01:30 cuenta en el día siguiente.
const { tipOf } = require('../../shared/tip');
const path = require('path');
const { start, fail } = require('../../shared/service');
const { migrate, query } = require('../../shared/db');
const cache = require('./cache');
const espn = require('./espn');
const el = require('./euroleague');
const { hits, playerIndex, queryOf } = require('../../shared/search');
const { warmEvery } = require('../../shared/cached');
const { basketNews, keyOf } = require('./news');
const { basketPicks } = require('./picks');
const { absenceWatch, mergeInjuries } = require('./bajas');
const { modelo } = require('../../shared/modelo');
const client = require('../../shared/client');
const { crests } = require('../../shared/escudos');

const LEAGUES = [
  { id: 'nba', name: 'NBA', country: 'EE. UU.', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png', src: espn },
  { id: 'euroleague', name: 'Euroliga', country: 'Europa', logo: '', src: el },
  { id: 'eurocup', name: 'EuroCup', country: 'Europa', logo: '', src: el },
  { id: 'nbl', name: 'NBL', country: 'Australia', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nbl.png', src: espn },
  { id: 'wnba', name: 'WNBA', country: 'EE. UU.', logo: 'https://a.espncdn.com/i/teamlogos/leagues/500/wnba.png', src: espn }
];
const league = id => { const l = LEAGUES.find(x => x.id === id); if (!l) throw fail('Liga desconocida'); return l; };

// ---------- días en hora de España ----------
function tzOffset(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t;
}
const dayStart = ymd => { const [y, m, d] = ymd.split('-').map(Number); const g = Date.UTC(y, m - 1, d); return g - tzOffset(g); };
const madridDay = t => new Date(t + tzOffset(t)).toISOString().slice(0, 10);
const addDays = (ymd, n) => new Date(Date.UTC(...ymd.split('-').map((v, i) => +v - (i === 1 ? 1 : 0))) + n * 864e5).toISOString().slice(0, 10);
const ymd = s => String(s).replace(/-/g, '');
const usDays = (from, to) => { const out = []; for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) out.push(ymd(d)); return out; };
const valid = d => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) throw fail('Fecha no válida (AAAA-MM-DD)'); return d; };

// Todos los partidos entre dos días de España (ambos incluidos), de todas las ligas
async function between(from, to) {
  const a = dayStart(from), b = dayStart(addDays(to, 1));
  const parts = await Promise.all(LEAGUES.map(async l => {
    try {
      // En EE. UU. aún es el día anterior cuando en España ya es de madrugada
      const list = l.src === espn ? await espn.games(l.id, usDays(from, to)) : await el.games(l.id, a, b);
      return list.filter(g => { const t = new Date(g.date).getTime(); return t >= a && t < b; });
    } catch (e) {
      console.error(`[basket] ${l.id}:`, e.message);
      return [];
    }
  }));
  return parts.flat().sort((x, y) => new Date(x.date) - new Date(y.date));
}

const meta = () => LEAGUES.map(({ src: _, ...l }) => l);

// Buscador: partidos de ayer a dentro de una semana y competiciones (shared/search.js)
async function search(raw) {
  const q = queryOf(raw);
  if (!q) return { matches: [], competitions: [] };
  const t = madridDay(Date.now());
  const games = await between(addDays(t, -1), addDays(t, 7));
  const name = id => LEAGUES.find(l => l.id === id)?.name || id;
  const side = x => [x.name, x.abbr, ...(x.alt || [])];
  const inTeams = g => hits(q, [...side(g.home), ...side(g.away)]);
  // Por un jugador sólo si no encaja el equipo ("wembanyama" → los partidos de los Spurs)
  const playerIn = g => (inTeams(g) ? '' : players.find(q, [keyOf(g.league, g.home.id), keyOf(g.league, g.away.id)]));
  const matches = games.map(g => ({ g, player: playerIn(g) })).filter(({ g, player }) => player || inTeams(g) || hits(q, [name(g.league)])).map(({ g, player }) => ({
    sport: 'basket', id: g.id, home: g.home.name, away: g.away.name, league: name(g.league), stage: g.round || '', date: tipOf(g), state: g.state,
    status: g.status, score: g.state === 'pre' ? null : `${g.home.score ?? 0}-${g.away.score ?? 0}`, team: inTeams(g), ...(player ? { player } : {})
  }));
  const competitions = LEAGUES.filter(l => hits(q, [l.name, l.id])).map(l => ({
    sport: 'basket', id: l.id, name: l.name, sub: l.country, next: games.filter(g => g.league === l.id && g.state !== 'post').map(tipOf)[0] || null
  }));
  return { matches, competitions };
}

// ?ids=nba:1,nba:2&days=2026-12-22: los partidos y los días de España en que se juegan
function askedGames(q) {
  const ids = String(q.ids || '').split(',').filter(x => /^[a-z]{2,12}:[\w-]{1,30}$/.test(x)).slice(0, 60);
  const days = String(q.days || '').split(',').filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 5);
  if (!ids.length || !days.length) throw fail('Faltan los partidos');
  return { ids, days };
}

// Los escudos de los equipos de estos días, en nuestro servidor (shared/escudos.js): al arrancar y cada 30 min, lo que falte
const escudos = crests('basket');
async function prepareCrests() {
  const t = madridDay(Date.now()), games = await between(addDays(t, -2), addDays(t, 4));
  const n = await escudos.prepare([...LEAGUES.map(l => l.logo), ...games.flatMap(g => [g.home.logo, g.away.logo])]);
  if (n) console.log(`[basket] escudos nuevos: ${n}`);
}

const routes = [
  escudos.route,
  ['GET', '/api/basket/search', ({ query: q }) => search(q.q)],
  ['GET', '/api/basket/leagues', () => meta()],
  ['GET', '/api/basket/games', async ({ query: q }) => between(valid(q.date), valid(q.date))],
  // Noticias de unos equipos (news.js), con su liga delante: ?teams=nba:19,nba:27 (los dos de un partido, o los de un día)
  ['GET', '/api/basket/news', ({ query: q }) => news.newsFor(String(q.teams || '').split(',').filter(x => /^[a-z]{2,12}:[\w-]{1,12}$/.test(x)).slice(0, 40))],
  // Cuántos partidos hay cada día (para la tira de días)
  ['GET', '/api/basket/days', async ({ query: q }) => {
    const from = valid(q.from), n = Math.min(21, Math.max(1, Number(q.n) || 7));
    const list = await between(from, addDays(from, n - 1));
    const out = {};
    for (let i = 0; i < n; i++) out[addDays(from, i)] = { total: 0, live: 0 };
    for (const g of list) { const d = out[madridDay(new Date(g.date).getTime())]; if (d) { d.total++; if (g.state === 'in') d.live++; } }
    return out;
  }],
  ['GET', '/api/basket/live', async () => {
    const today = madridDay(Date.now());
    return (await between(addDays(today, -1), today)).filter(g => g.state === 'in');
  }],
  ['GET', '/api/basket/standings/:league', ({ params }) => league(params.league).src.standings(params.league)],
  // Color principal y secundario de cada equipo: { idEquipo: { color, alt } }
  ['GET', '/api/basket/colors/:league', ({ params }) => league(params.league).src.colors(params.league)],
  ['GET', '/api/basket/team/:league/:team', ({ params }) => league(params.league).src.team(params.league, params.team)],
  ['GET', '/api/basket/roster/:league/:team', ({ params }) => league(params.league).src.roster(params.league, params.team)],
  // Partidos terminados de toda la liga con sus parciales: de aquí salen los puntos de los equipos y la proyección del total
  ['GET', '/api/basket/league-games/:league', ({ params }) => league(params.league).src.leagueGames(params.league)],
  // Plantilla con los partidos de cada jugador, para el escáner de líneas
  ['GET', '/api/basket/team-logs/:league/:team', ({ params }) => league(params.league).src.teamLogs(params.league, params.team)],
  ['GET', '/api/basket/injuries', () => injuriesWithNews()],
  // Las recomendaciones de unos partidos, calculadas aquí con el mismo modelo que la interfaz (picks.js). Piden cuenta (gateway/public.js)
  ['GET', '/api/basket/picks', ({ query: q }) => picks.reply({ ...askedGames(q), book: q.book })],
  // Quién vuelve de baja en esos partidos (pantalla Noticias): sin probabilidades ni cuotas, así que se ve sin cuenta
  ['GET', '/api/basket/backs', async ({ query: q }) => (await picks.reply(askedGames(q))).backs],
  // id = "nba:401909912" o "euroleague:E2026_10" (el id del partido en la lista)
  ['GET', '/api/basket/boxscore/:id', ({ params }) => {
    const [lg, ...rest] = String(params.id).split(':');
    const l = league(lg);
    return l.src.boxscore(l.id, rest.join(':'));
  }],
  // El partido de un jugador por cuartos y sus tiros. Sólo las ligas de ESPN (NBA, WNBA y NBL: dan jugada a jugada con coordenadas); la Euroliga, no
  ['GET', '/api/basket/player-game/:id/:player', ({ params }) => {
    const [lg, ...rest] = String(params.id).split(':');
    const l = league(lg);
    if (!/^\d+$/.test(String(params.player))) throw fail('Jugador desconocido');
    if (!l.src.playerGame) return { available: false, periods: [], byPeriod: {}, shots: [] };
    return l.src.playerGame(l.id, rest.join(':'), params.player);
  }],
  // Jugadores (pantalla Jugadores). No es /api/basket/search: ésa es la del buscador de la cabecera (partidos y competiciones),
  // y con la misma ruta ganaba la primera y la pantalla recibía un objeto en vez de la lista: se quedaba en negro
  ['GET', '/api/basket/players/search', async ({ query: q }) => {
    const lists = await Promise.all(LEAGUES.filter(l => l.id !== 'wnba').map(l => l.src.search(l.id, q.q).catch(() => [])));
    return lists.flat().slice(0, 30);
  }],
  ['GET', '/api/basket/gamelog/:league/:id', ({ params, query: q }) => {
    const l = league(params.league);
    if (l.src === el && !q.team) throw fail('Falta el equipo del jugador');
    return l.src === el ? el.gamelog(l.id, params.id, q.team) : espn.gamelog(l.id, params.id, q.team);
  }],
  // Descanso de los dos equipos antes del partido (B2B, 3 en 4 noches…). Sólo las ligas de ESPN
  ['GET', '/api/basket/rest/:id', async ({ params, query: q }) => {
    const [lg, ev] = String(params.id).split(':');
    const l = league(lg);
    if (l.src === el) return { home: null, away: null };
    if (!/^\d+$/.test(ev || '') || !/^\d+$/.test(String(q.home || '')) || !/^\d+$/.test(String(q.away || ''))) throw fail('Partido desconocido');
    const [home, away] = await Promise.all([espn.rest(l.id, q.home, ev), espn.rest(l.id, q.away, ev)]);
    return { home, away };
  }],
  // Calendario de un equipo esta temporada (para saber si un jugador vuelve de una baja). Sólo las ligas de ESPN
  ['GET', '/api/basket/schedule/:league/:team', async ({ params }) => {
    const l = league(params.league);
    if (l.src === el) return [];
    if (!/^\d+$/.test(String(params.team))) throw fail('Equipo desconocido');
    return (await espn.teamSchedule(l.id, params.team)).map(g => ({ id: g.id, date: g.date }));
  }],
  // Partidos recientes de su equipo que no jugó, con el motivo. Sólo las ligas de ESPN: la Euroliga no dice quién no jugó
  ['GET', '/api/basket/absences/:league/:id', ({ params, query: q }) => {
    const l = league(params.league);
    if (!/^\d+$/.test(String(params.id)) || !/^\d+$/.test(String(q.team || ''))) throw fail('Jugador o equipo desconocido');
    return l.src === el ? [] : espn.absences(l.id, params.id, q.team);
  }]
];

// Partidos de ayer a mañana de todas las ligas y las bajas de la NBA siempre preparados: ESPN tarda 1-2,5 s y el primero que
// entra no tiene que esperarlo (la caché sirve lo caducado hace poco mientras se renueva, cache.js)
warmEvery('basket-escudos', 30 * 60e3, prepareCrests, 20e3);
warmEvery('basket', 4 * 60e3, () => { const t = madridDay(Date.now()); return Promise.all([between(addDays(t, -1), addDays(t, 1)), espn.injuries('nba')]); });

// Los equipos de los partidos de ayer a dentro de 4 días, para unir a ellos las noticias de la prensa (news.js)
async function upcomingTeams() {
  const t = madridDay(Date.now());
  const seen = new Map();
  // Con su próximo partido sin terminar (al que lleva el aviso de una baja)
  const games = (await between(addDays(t, -1), addDays(t, 4)).catch(() => [])).slice().sort((a, b) => +new Date(a.date) - +new Date(b.date));
  for (const g of games)
    for (const team of [g.home, g.away]) {
      if (!team?.id) continue;
      const key = keyOf(g.league, team.id), match = g.state === 'post' ? null : { id: g.id, date: tipOf(g) };
      const cur = seen.get(key);
      if (!cur) seen.set(key, { key, id: team.id, name: team.name, abbr: team.abbr || '', short: team.abbr?.length > 3 ? team.abbr : '', alts: team.alt || [], match });
      else if (!cur.match) cur.match = match;
    }
  return [...seen.values()];
}
// Los terminados de los últimos 5 días (lo que miran las noticias). Uno aplazado no se ha jugado
async function finishedGames() {
  const t = madridDay(Date.now());
  return (await between(addDays(t, -5), t)).filter(g => g.state === 'post' && !/aplaz|cancel|suspend|postpon/i.test(g.status || ''))
    .map(g => ({ date: g.date, keys: [g.home, g.away].filter(x => x?.id).map(x => keyOf(g.league, x.id)) }));
}
const news = basketNews({ upcoming: upcomingTeams, rosterOf: (lg, id) => league(lg).src.roster(lg, id), finished: finishedGames });

// Las bajas de la NBA: las de ESPN y, delante de ellas, las que acaba de dar la prensa (una noticia de las últimas 36 h que dice
// que no juega o está sancionado, de alguien que ESPN aún no da como baja). Así el modelo las tiene en cuenta como cualquier baja
// (recomendaciones, puntos de equipo, plan) antes de que salgan en el parte. Llevan news con la noticia en la que se basan
async function injuriesWithNews() {
  // Lo que acaba de publicar RotoWire (bajas.js), si es más nuevo que el parte
  const espnList = mergeInjuries(await espn.injuries('nba'), bajas.fast());
  const teamsNow = await upcomingTeams().catch(() => []);
  const keys = teamsNow.filter(t => t.key.startsWith('nba:')).map(t => t.key);
  const said = keys.length ? await news.statusOfPlayers(keys, 36).catch(() => []) : [];
  const out = [];
  for (const s of said.filter(x => x.status === 'out' || x.status === 'suspended')) {
    const teamId = s.team.split(':')[1];
    const known = espnList.find(i => i.teamId === teamId && plainName(i.name) === plainName(s.name));
    if (known && /out/i.test(known.status)) continue;
    const roster = await espn.roster('nba', teamId).catch(() => []);
    const p = roster.find(r => plainName(r.name) === plainName(s.name));
    const team = teamsNow.find(t => t.key === s.team);
    out.push({
      playerId: p?.id || null, name: p?.name || s.name, teamId, team: team?.abbr || '', status: 'Out',
      detail: `${s.status === 'suspended' ? 'Sancionado' : 'No juega'} según ${s.news.source}`, returnDate: null, news: s.news
    });
  }
  return [...out, ...espnList.filter(i => !out.some(o => o.teamId === i.teamId && plainName(o.name) === plainName(i.name)))];
}
const plainName = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

// Los jugadores de los equipos con partido cercano, para el buscador (shared/search.js)
const players = playerIndex({
  name: 'basket', teams: upcomingTeams,
  rosterOf: async t => { const [lg, id] = t.key.split(':'); return (await league(lg).src.roster(lg, id)).map(p => p.name).filter(Boolean); }
});

const picks = basketPicks({
  teamLogs: (lg, id) => league(lg).src.teamLogs(lg, id), leagueGames: lg => league(lg).src.leagueGames(lg),
  injuries: injuriesWithNews, gamesOf: between, dayOf: madridDay, call: client.call, newsFor: keys => news.newsFor(keys)
});

// Bajas al momento: RotoWire y el parte de ESPN cada poco antes de los partidos, y a releer las cuotas (bajas.js)
const bajas = absenceWatch({
  games: () => { const t = Date.now(); return between(madridDay(t), madridDay(t + 24 * 3600e3)); },
  rosterOf: id => espn.roster('nba', id), refresh: ms => espn.injuries('nba', ms), injuries: injuriesWithNews, logsOf: id => espn.teamLogs('nba', id),
  lib: async () => ({ ...(await modelo('basket-without')), ...(await modelo('basket-day')) }), picks, call: client.call, query
});

migrate('basket', path.join(__dirname, 'migrations'))
  .then(() => cache.init())
  .then(() => { news.start(); players.start(); })
  .then(() => { bajas.start(); return picks.start(); })
  .then(() => start({ name: 'basket', port: Number(process.env.PORT) || 4004, routes, health: async () => (await query('SELECT 1'), true) }))
  .catch(e => { console.error(e); process.exit(1); });

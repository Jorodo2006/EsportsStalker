// esports-svc: calendario, directo y detalle (lolesports.com) y stats de jugadores y equipos (Leaguepedia)
const path = require('path');
const { start, fail } = require('../../shared/service');
const { migrate, query } = require('../../shared/db');
const client = require('../../shared/client');
const env = require('../../shared/env');
const lolesports = require('./lolesports');
const leaguepedia = require('./leaguepedia');
const liquipedia = require('./liquipedia');
const logos = require('./logos');
const pediaLogos = require('./pedia-logos');
const freno = require('./pedia-freno');
const { hits, queryOf } = require('../../shared/search');

// Clave pública que usa la propia web de lolesports (por si bets-svc no responde)
const DEFAULT_KEY = '0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z';

async function s() {
  const st = await client.settings().catch(() => env.settings());
  return { lolesportsKey: DEFAULT_KEY, ...st };
}
const key = async () => (await s()).lolesportsKey;
// Antes de cada consulta a Leaguepedia, por si han cambiado las credenciales en Ajustes
const lp = fn => async ctx => { leaguepedia.configure(await s()); return fn(ctx); };
const need = (v, what) => { if (!v) throw fail(`Falta ${what}`); return v; };
// CS2, Valorant y Dota 2 (Liquipedia); sin `game`, o con lol, es LoL (lolesports). Un juego que no existe es un error
const gameOf = q => {
  const g = String(q.game || 'lol').toLowerCase();
  if (g === 'lol') return null;
  if (!liquipedia.GAMES[g]) throw fail('Juego desconocido');
  return g;
};
// Con los escudos de Dota 2 y Valorant de OpenDota y vlr.gg cambiados (logos.js): los de Liquipedia no se dejan enlazar y salen copiados (pedia-logos.js)
const pedia = async (g, opts) => { try { return logos.apply(g, await liquipedia.load(g, opts)); } catch (e) { throw fail(e.message); } };

// Buscador: los partidos de la página de calendario de lolesports alrededor de hoy (y la siguiente) y las ligas
async function search(raw) {
  const q = queryOf(raw);
  if (!q) return { matches: [], competitions: [] };
  const k = await key();
  const now = await lolesports.getSchedule(k);
  const more = now.newer ? await lolesports.getSchedule(k, { pageToken: now.newer }).catch(() => ({ events: [] })) : { events: [] };
  const from = Date.now() - 2 * 864e5, to = Date.now() + 8 * 864e5;
  const seen = new Set();
  const events = [...now.events, ...more.events].filter(e => { const t = +new Date(e.startTime); return t >= from && t <= to && !seen.has(e.id) && seen.add(e.id); });
  const team = e => e.teams.flatMap(t => [t.name, t.code]);
  const st = e => (e.state === 'inProgress' ? 'in' : e.state === 'completed' ? 'post' : 'pre');
  // Los otros juegos, sólo con lo que ya se ha leído (buscar no lanza lecturas a Liquipedia)
  const others = Object.keys(liquipedia.GAMES).flatMap(g => liquipedia.cached(g)).filter(e => { const t = +new Date(e.startTime); return t >= from && t <= to; });
  const matches = [...events, ...others].filter(e => e.teams.length === 2 && (hits(q, team(e)) || hits(q, [e.league]))).map(e => ({
    sport: 'lol', id: e.id, home: e.teams[0].name, away: e.teams[1].name, league: e.league, stage: e.blockName, date: e.startTime, state: st(e),
    status: '', score: st(e) === 'pre' ? null : `${e.teams[0].wins ?? 0}-${e.teams[1].wins ?? 0}`, team: hits(q, team(e)), event: e
  }));
  const leagues = await lolesports.getLeagues(k).catch(() => []);
  const competitions = leagues.filter(l => hits(q, [l.name, l.region || ''])).slice(0, 6).map(l => ({
    sport: 'lol', id: l.id, name: l.name, sub: l.region || '', next: events.filter(e => e.league === l.name && st(e) !== 'post')[0]?.startTime || null
  }));
  return { matches, competitions };
}

const routes = [
  ['GET', '/api/esports/search', ({ query: q }) => search(q.q)],
  // Logo de Liquipedia guardado por nosotros (pedia-logos.js): la propia ruta responde con la imagen
  ['GET', '/api/esports/logo', ({ res, query: q }) => pediaLogos.serve(res, q.u)],
  ['GET', '/api/esports/leagues', async ({ query: q }) => { const g = gameOf(q); return g ? liquipedia.leaguesOf(await pedia(g)) : lolesports.getLeagues(await key()); }],
  ['GET', '/api/esports/schedule', async ({ query: q }) => {
    const ids = q.leagueIds ? q.leagueIds.split(',').filter(Boolean) : [], g = gameOf(q);
    // Liquipedia da una sola página (los próximos, los que están en juego y los últimos resultados): sin anterior ni siguiente
    if (g) return { events: (await pedia(g, { slow: !!q.lento })).filter(e => !ids.length || ids.includes(e.league)), older: null, newer: null, readAt: liquipedia.readAt(g) };
    return lolesports.getSchedule(await key(), { leagueIds: ids, pageToken: q.pageToken || undefined });
  }],
  ['GET', '/api/esports/live', async ({ query: q }) => { const g = gameOf(q); return g ? (await pedia(g)).filter(e => e.state === 'inProgress') : lolesports.getLive(await key()); }],
  // Fotos de jugadores por su nombre (names=Faker,Gumayusi; 60 como mucho): { nombre: url o null }
  ['GET', '/api/esports/player-photos', async ({ query: q }) => lolesports.playerPhotos(await key(), String(q.names || '').split(',').map(s => s.trim().slice(0, 40)).filter(Boolean).slice(0, 60))],
  // El resultado de un partido de CS2, Valorant o Dota 2 (id «cs2-…»): sale de Liquipedia, con la misma forma que el de LoL. Lo resuelve
  // el resolvedor de apuestas (lolResult de bets/settle.js), que sólo mira los mapas ganados y el formato; sin formato no se resuelve
  ['GET', '/api/esports/events/:id', async ({ params }) => {
    const g = String(params.id).split('-')[0];
    if (!liquipedia.GAMES[g]) return lolesports.getEventDetails(await key(), params.id);
    const e = (await pedia(g, { calm: true })).find(x => x.id === params.id);
    if (!e) return null;
    return {
      id: e.id, league: e.league, state: e.state, startTime: e.startTime, bestOf: e.bestOf, games: [],
      teams: e.teams.map(t => ({ id: t.name, name: t.name, code: t.code, image: t.image, wins: t.wins ?? 0 }))
    };
  }],
  ['GET', '/api/esports/live-window/:gameId', ({ params }) => lolesports.getLiveWindow(params.gameId)],

  ['GET', '/api/stats/players', lp(({ query: q }) => leaguepedia.searchPlayers(q.q))],
  ['GET', '/api/stats/teams', lp(({ query: q }) => leaguepedia.searchTeams(q.q))],
  ['GET', '/api/stats/resolve-team', lp(({ query: q }) => leaguepedia.resolveTeam(need(q.name, 'el equipo'), q.code))],
  ['GET', '/api/stats/player-games', lp(({ query: q }) => leaguepedia.playerGames(need(q.page, 'el jugador')))],
  ['GET', '/api/stats/team-games', lp(({ query: q }) => leaguepedia.teamGames(need(q.team, 'el equipo')))],
  ['GET', '/api/stats/team-form', lp(({ query: q }) => leaguepedia.teamForm(need(q.name, 'el equipo'), q.code))],
  ['GET', '/api/stats/team-roster', lp(({ query: q }) => leaguepedia.teamRoster(need(q.team, 'el equipo')))]
];

// Lo último leído de Liquipedia, guardado en esports.cache (pedia:<juego>): al arrancar se sirve eso al momento en vez de esperar
// a la cola de lecturas, y cada lectura nueva lo sustituye
async function initPedia() {
  const { rows } = await query(`SELECT key, value, t FROM esports.cache WHERE key LIKE 'pedia:%'`);
  for (const r of rows) liquipedia.seed(r.key.slice(6), new Date(r.t).getTime(), r.value);
  // La pausa tras un 429 (pedia:freno), que un despliegue no la borre
  freno.restore(rows.find(r => r.key === 'pedia:freno')?.value);
  freno.useStore(v => query(`INSERT INTO esports.cache (key, value, t) VALUES ('pedia:freno', $1::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t`, [JSON.stringify(v)]));
  // Los escudos de Dota 2 y Valorant (logos:<juego>), igual
  const { rows: lg } = await query(`SELECT key, value, t FROM esports.cache WHERE key LIKE 'logos:%'`);
  for (const r of lg) logos.seed(r.key.slice(6), new Date(r.t).getTime(), r.value);
  const contact = String(process.env.LIQUIPEDIA_CONTACTO || process.env.PUBLIC_URL || '').trim();
  logos.configure({
    userAgent: () => `Sharpex/1.0${contact ? ` (${contact})` : ''}`,
    save: (game, t, teams) => query(`INSERT INTO esports.cache (key, value, t) VALUES ($1, $2::jsonb, to_timestamp($3 / 1000.0))
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t`, [`logos:${game}`, JSON.stringify(teams), t])
  });
  liquipedia.useStore({
    save: (game, t, events) => query(`INSERT INTO esports.cache (key, value, t) VALUES ($1, $2::jsonb, to_timestamp($3 / 1000.0))
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t`, [`pedia:${game}`, JSON.stringify(events), t])
  });
}

migrate('esports', path.join(__dirname, 'migrations'))
  .then(() => leaguepedia.init())
  .then(initPedia)
  .then(() => start({ name: 'esports', port: Number(process.env.PORT) || 4001, routes, health: async () => (await query('SELECT 1'), true) }))
  .catch(e => { console.error(e); process.exit(1); });

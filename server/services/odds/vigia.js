// Vigía: se entera de que una casa ha publicado líneas sin abrir los partidos uno a uno, y pide leer al momento los que cambian. Es al
// publicarlas cuando más se equivocan las casas. El lector (server/lector/vigia.js) pregunta cada minuto qué mirar (plan) y manda lo que
// ve (receive):
//  - Winamax: su lista de cada deporte trae todos los partidos con cuántos mercados tiene cada uno (moreBets). En la NBA pasa de ~135 a
//    ~1000 cuando salen las líneas de jugador. Una página por deporte;
//  - Betway: las pestañas de jugador del partido (points, rebounds-over-under…). Una página por partido, sólo en baloncesto, sólo los de
//    las próximas 24 h que todavía no las tienen. En la NBA es la primera en sacarlas (11 de 14 partidos medidos), de 5 a 8:30.
// Son lecturas propias, con tope: unas 10-20 listas de Winamax por hora, PEEK_MAX partidos de Betway por ronda y URGENT_HOUR
// lecturas urgentes por hora. No las subas: las casas pueden bloquear. Cada publicación queda en odds.line_events
const { query } = require('../../shared/db');
const client = require('../../shared/client');
const bridge = require('./bridge');
const { orient } = require('./equipos');

const MIN = 60e3;
const PEEK_MAX = 8;
const URGENT_HOUR = 15;
// Ligas con líneas de jugador en Betway: en la NBL y la EuroCup no ha salido ninguna (0 de 24 partidos leídos)
const PEEK_LEAGUES = ['nba', 'wnba', 'euroleague'];
const PLAYER_TAB = /^(points|rebounds|assists|three|steals|blocks|players)/;
const SAME_START_MS = 12 * 3600e3;
const madridMin = now => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return Number(p.hour) * 60 + Number(p.minute);
};

// ---------- Puro (pruebas en server/test/vigia.test.js) ----------

// Cada cuánto se mira cada cosa, en minutos, según la hora de España (en minutos del día). Más seguido cuando suelen publicar
// (medido con el historial de 14 partidos de la NBA y 10 de fútbol, docs/specs/03-cuotas.md)
function every(what, m) {
  const basketHot = m >= 5 * 60 && m < 14 * 60;
  if (what === 'basket') return basketHot ? 5 : 10;
  if (what === 'tennis') return 10;
  if (what === 'football') return 20;
  return m >= 4.5 * 60 && m < 10 * 60 ? 15 : 60; // betway
}

// ¿Han salido líneas? De 135 a 1020, sí; de 135 a 141 es una línea más de siempre
const jumped = (prev, n) => n >= prev + 40 && n >= prev * 1.3;

// El partido de la app de uno de la lista de la casa: mismos equipos y hora parecida. Ante dos posibles, el más parecido
function matchOf(row, upcoming) {
  let best = null;
  for (const m of upcoming) {
    if (row.start && Math.abs(Date.parse(m.start) - row.start) > SAME_START_MS) continue;
    const o = orient(m.a, m.b, row.a, row.b);
    if (o && (!best || o.score > best.score)) best = { m, score: o.score };
  }
  return best?.m ?? null;
}

// Los partidos de Betway que abrir en esta ronda: primero los que llevan más tiempo sin mirarse (nunca vistos, antes) y luego los que
// empiezan antes. Por hora a secas, los de la NBA de madrugada no se miraban nunca: los de la tarde, sin líneas, llenaban cada ronda.
// list: [{ key, event, start, seen }], con seen en ms o 0
const pickPeeks = list => list.filter(x => x.event).sort((x, y) => x.seen - y.seen || Date.parse(x.start) - Date.parse(y.start)).slice(0, PEEK_MAX)
  .map(({ key, event }) => ({ key, event }));

// Qué ha pasado con un partido. prev: lo último visto (null si nunca). baseline: es la primera vez que se mira esa lista, y entonces
// nada es «nuevo». Betway cuenta pestañas de jugador: de 0 a alguna es que han salido
function eventOf(book, prev, n, baseline) {
  if (prev == null) return baseline || book === 'betway' ? null : 'new';
  if (book === 'betway') return prev === 0 && n > 0 ? 'lines' : null;
  return jumped(prev, n) ? 'lines' : null;
}

// ---------- Con red y base de datos ----------
let upcomingFns = {};
const setUpcoming = fns => { upcomingFns = fns; };
const lastAsked = new Map(); // 'basket' | 'tennis' | 'football' | 'betway' → ms
const based = new Set(); // deportes cuya lista de Winamax ya se ha visto desde que arrancó (lo que falte en la base de datos es nuevo)
const upcomingOf = sport => (upcomingFns[sport] ? upcomingFns[sport](48).catch(() => []) : []);

// Lo que toca mirar ahora. Al pedirlo se da por hecho: si el lector falla, se vuelve a mirar en la siguiente
async function plan(now = Date.now()) {
  const s = await client.settings().catch(() => ({}));
  if (s.oddsAutoEnabled === false) return { lists: [], peeks: [] };
  const m = madridMin(now);
  const due = what => now - (lastAsked.get(what) || 0) >= every(what, m) * MIN;
  const lists = ['basket', 'tennis', 'football'].filter(due);
  for (const l of lists) lastAsked.set(l, now);
  let peeks = [];
  if (due('betway')) {
    lastAsked.set('betway', now);
    const games = (await upcomingOf('basket')).filter(g => PEEK_LEAGUES.includes(g.league) && Date.parse(g.start) - now < 24 * 3600e3 && Date.parse(g.start) > now);
    const keys = games.map(bridge.keyOf);
    // Los que ya se sabe que tienen sus líneas no se vuelven a abrir; y sólo los que ya tienen dirección (la aprende la lectura normal)
    const { rows } = await query(`SELECT u.match_key, u.url, w.seen_at FROM odds.book_urls u LEFT JOIN odds.line_watch w ON w.match_key = u.match_key AND w.book = 'betway'
      AND w.seen_at > now() - interval '30 hours' WHERE u.book = 'betway' AND u.match_key = ANY($1) AND COALESCE(w.n, 0) = 0`, [keys]);
    const row = new Map(rows.map(r => [r.match_key, { event: (String(r.url).match(/event\/(\d+)/) || [])[1], seen: r.seen_at ? +new Date(r.seen_at) : 0 }]));
    peeks = pickPeeks(games.map(g => ({ key: bridge.keyOf(g), start: g.start, seen: 0, ...row.get(bridge.keyOf(g)) })));
  }
  return { lists, peeks };
}

// Lectura de un partido por una baja (basket/bajas.js). Con su propio margen sobre las de publicación: REREAD_HOUR entre todas las
// urgentes de la hora. true: hay una lectura que empieza después de la baja (pedida ahora, o en cola sin empezar)
const REREAD_HOUR = 27;
async function reread(match, since) {
  const { rows: [c] } = await query(`SELECT count(*) FILTER (WHERE urgent AND created > now() - interval '1 hour')::int AS hour,
    count(*) FILTER (WHERE match_key = $1 AND (done_at IS NULL AND picked_at IS NULL OR picked_at >= $2))::int AS mine FROM odds.jobs`, [bridge.keyOf(match), new Date(since)]);
  if (c.mine) { await query('UPDATE odds.jobs SET urgent = true WHERE match_key = $1 AND done_at IS NULL AND picked_at IS NULL', [bridge.keyOf(match)]); return true; }
  if (c.hour >= REREAD_HOUR) return false;
  await bridge.noteMatch(match);
  await bridge.newJob(match, 'auto', undefined, true);
  return true;
}

async function urgent(match) {
  const { rows: [c] } = await query(`SELECT count(*) FILTER (WHERE urgent AND created > now() - interval '1 hour')::int AS hour,
    count(*) FILTER (WHERE match_key = $1 AND (done_at IS NULL AND picked_at IS NULL OR created > now() - interval '3 minutes'))::int AS mine FROM odds.jobs`, [bridge.keyOf(match)]);
  if (c.mine || c.hour >= URGENT_HOUR) return false;
  await bridge.noteMatch(match);
  await bridge.newJob(match, 'auto', undefined, true);
  return true;
}

// Apunta lo visto y devuelve lo que ha pasado. Un partido repetido entre los mismos equipos (la NBA) empieza de cero: lo visto hace
// más de 30 h no cuenta
async function note(book, m, n, baseline) {
  const key = bridge.keyOf(m);
  const { rows } = await query(`SELECT n FROM odds.line_watch WHERE match_key = $1 AND book = $2 AND seen_at > now() - interval '30 hours'`, [key, book]);
  const prev = rows[0]?.n ?? null;
  await query(`INSERT INTO odds.line_watch (match_key, book, n, seen_at) VALUES ($1, $2, $3, now())
    ON CONFLICT (match_key, book) DO UPDATE SET n = EXCLUDED.n, seen_at = now()`, [key, book, n]);
  const kind = eventOf(book, prev, n, baseline);
  if (kind) await query('INSERT INTO odds.line_events (match_key, sport, book, kind, prev, n, start) VALUES ($1, $2, $3, $4, $5, $6, $7)', [key, m.sport, book, kind, prev, n, m.start]);
  return kind;
}

async function receive(body) {
  const events = [];
  const book = body?.book, sport = ['basket', 'tennis', 'football'].includes(body?.sport) ? body.sport : 'basket';
  const upcoming = await upcomingOf(sport);
  if (book === 'winamax' && Array.isArray(body.list) && body.list.length) {
    const { rows: [b] } = await query(`SELECT 1 AS x FROM odds.line_watch w JOIN odds.matches m ON m.key = w.match_key WHERE w.book = 'winamax' AND m.sport = $1 AND w.seen_at > now() - interval '2 hours' LIMIT 1`, [sport]);
    const baseline = !based.has(sport) && !b;
    for (const r of body.list.slice(0, 3000)) {
      const n = Number(r?.n);
      if (!r?.a || !r.b || !Number.isFinite(n)) continue;
      const m = matchOf({ a: String(r.a), b: String(r.b), start: Number(r.start) || null }, upcoming);
      if (!m) continue;
      await bridge.noteMatch(m);
      const kind = await note('winamax', m, Math.round(n), baseline);
      if (kind) events.push({ kind, m });
    }
    based.add(sport);
  } else if (book === 'betway' && body.key && Array.isArray(body.tabs) && body.tabs.length) {
    const m = upcoming.find(x => bridge.keyOf(x) === body.key);
    if (m) { const kind = await note('betway', m, body.tabs.filter(t => PLAYER_TAB.test(String(t))).length, false); if (kind) events.push({ kind, m }); }
  }
  let read = 0;
  for (const e of events) if (await urgent(e.m)) read++;
  const told = events.filter(e => e.kind === 'lines');
  if (told.length) {
    client.call('bets', 'POST', '/internal/alerts/lines', { book: book === 'winamax' ? 'Winamax' : 'Betway', list: told.map(e => ({ id: e.m.id, sport: e.m.sport, league: e.m.league, start: e.m.start, a: e.m.a.name, b: e.m.b.name })) })
      .catch(e => console.warn('avisos de líneas:', e.message));
  }
  if (events.length) console.log(`Vigía ${book} ${sport}: ${events.map(e => `${e.kind} ${e.m.a.name} - ${e.m.b.name}`).slice(0, 6).join(' · ')} (${read} a leer)`);
  return { ok: true, events: events.length, read };
}

module.exports = { plan, receive, reread, setUpcoming, every, jumped, matchOf, eventOf, pickPeeks };

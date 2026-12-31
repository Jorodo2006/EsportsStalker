// mma-svc: MMA (UFC y PFL de ESPN; WOW de wowmma.com): carteleras, combates en hora de España, directo, ficha y buscador.
// Caché en memoria y en mma.cache (por si la fuente no responde).
const path = require('path');
const { start, fail } = require('../../shared/service');
const { paraServir } = require('../../shared/recorte');
const { migrate, query } = require('../../shared/db');
const { cachedJSON, warmEvery } = require('../../shared/cached');
const { bookParam } = require('../../shared/books');
const { hits, queryOf } = require('../../shared/search');
const { madridDay, addDays, compact, withCardDays } = require('./dates');
const espn = require('./espn');
const wow = require('./wow');
const hist = require('./history');
const { withAge } = require('./bios');
const { picksFor, scannable, focusOf } = require('./picks');
const { rules } = require('../../shared/focus');
const { ticketLegs, byMatch } = require('../../shared/ticket-lines');
const { mmaNews } = require('./news');
const { cardsOf } = require('./cards');
const sofascore = require('./sofascore');
const { adminOf } = require('../../shared/admin');

const getJSON = cachedJSON({ table: 'mma.cache', saveEvery: 60e3 });

const valid = d => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) throw fail('Fecha no válida (AAAA-MM-DD)'); return d; };

// Organizaciones: para añadir otra de ESPN basta una línea en espn.ORGS
const LEAGUES = {
  ...Object.fromEntries(Object.entries(espn.ORGS).map(([id, o]) => [id, { id, name: o.name, logo: o.logo, source: 'espn' }])),
  wow: { id: 'wow', name: 'WOW', logo: '', source: 'wow' }
};
const leagues = () => Object.values(LEAGUES);

// Combates de las organizaciones entre dos días de Madrid. ESPN trae el evento por fecha UTC, así que se pide un día de más
// por cada lado y se filtra por el día de su cartelera (el de su combate principal, withCardDays de dates.js)
async function between(from, to, opts = {}) {
  // WOW no tiene API y puede ir lento: va a la vez que ESPN y con un tope de 4 s (si falla, salen UFC y PFL igualmente)
  const [espnLists, wowList] = await Promise.all([
    Promise.all(Object.keys(espn.ORGS).map(org =>
      espn.fights(getJSON, org, compact(addDays(from, -1)), compact(addDays(to, 1)), opts.ttl, opts.results)
        .catch(e => { console.error(`[mma] ${org}:`, e.message); return []; }))),
    wow.recentWithin(4000)
  ]);
  const lists = [...espnLists, wowList];
  const seen = new Set();
  return withCardDays(lists.flat()).filter(f => {
    if (seen.has(f.id) || !f.day || f.day < from || f.day > to) return false;
    seen.add(f.id);
    return true;
  }).sort((x, y) => new Date(x.date) - new Date(y.date) || y.cardPos - x.cardPos);
}

const live = async () => {
  const t = madridDay(Date.now());
  return (await between(addDays(t, -1), addDays(t, 1))).filter(f => f.state === 'in'); // la cartelera de mañana puede ir ya por los preliminares
};

// Un combate por id ("ufc:401928118"). Con su día (la apuesta lo sabe) se mira ese día y los dos de al lado; sin él, dos meses a
// cada lado. El resultado sólo se pide de ese combate
async function detail(id, date) {
  const [org, comp] = String(id || '').split(':');
  if (!LEAGUES[org] || !comp) throw fail('Combate desconocido');
  const t = madridDay(Date.now());
  const near = date && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const f = org === 'wow' ? (await wow.event(comp).catch(() => [])).find(x => x.id === id)
    : (await (near ? between(addDays(date, -1), addDays(date, 1), { results: false }) : between(addDays(t, -60), addDays(t, 60), { results: false, ttl: 10 * 60e3 }))).find(x => x.id === id);
  if (!f) throw fail('Combate no encontrado', 404);
  if (f.state === 'post' && org !== 'wow') await espn.withResult(getJSON, f);
  return { fight: f };
}

// Buscador: combates de ayer a dentro de una semana y organizaciones (shared/search.js)
async function search(raw) {
  const q = queryOf(raw);
  if (!q) return { matches: [], competitions: [] };
  const t = madridDay(Date.now());
  const list = await between(addDays(t, -1), addDays(t, 7));
  const side = x => [x.name, x.short, ...x.alt];
  const matches = list.filter(f => hits(q, [...side(f.a), ...side(f.b), f.event]) || hits(q, [f.orgName])).map(f => ({
    sport: 'mma', id: f.id, home: f.a.name, away: f.b.name, league: f.orgName, stage: f.event, date: f.date, state: f.state, status: f.status,
    score: null, team: hits(q, [...side(f.a), ...side(f.b)])
  }));
  const competitions = leagues().filter(l => hits(q, [l.name])).map(l => ({
    sport: 'mma', id: l.id, name: l.name, sub: 'MMA', next: list.filter(f => f.org === l.id && f.state !== 'post')[0]?.date || null
  }));
  return { matches, competitions };
}

// Elo y datos de los dos luchadores para el modelo, a la fecha del combate
async function ctxFor(f) {
  const { ratings } = await hist.all();
  const at = new Date(f.date).getTime();
  const [a, b] = await Promise.all([withAge(f.a, f.date), withAge(f.b, f.date)]);
  return { a: hist.fighterCtx(ratings, a, at), b: hist.fighterCtx(ratings, b, at) };
}
// La interfaz manda el día de la hora del combate, que en una cartelera de madrugada no es el de su cartelera: se mira también al lado
const fightOf = async (date, id) => {
  const f = (await between(addDays(valid(date), -1), addDays(date, 1))).find(x => x.id === id);
  if (!f) throw fail('Combate no encontrado', 404);
  return f;
};
const dayPicks = new Map(), dayLines = new Map();

const routes = [
  ['GET', '/api/mma/search', ({ query: q }) => search(q.q)],
  ['GET', '/api/mma/games', ({ query: q }) => between(valid(q.date), valid(q.date))],
  ['GET', '/api/mma/days', async ({ query: q }) => {
    const from = valid(q.from), n = Math.min(21, Math.max(1, Number(q.n) || 7));
    const list = await between(from, addDays(from, n - 1));
    const out = {};
    for (let i = 0; i < n; i++) out[addDays(from, i)] = { total: 0, live: 0 };
    for (const f of list) { const d = out[f.day]; if (d) { d.total++; if (f.state === 'in') d.live++; } }
    return out;
  }],
  // Carteleras de n días desde from (por el día de su combate principal), para la tira de arriba. Sin resultados: sólo cuenta
  ['GET', '/api/mma/cards', async ({ query: q }) => {
    const from = valid(q.from), n = Math.min(70, Math.max(1, Number(q.n) || 42));
    return cardsOf(await between(from, addDays(from, n - 1), { results: false, ttl: 5 * 60e3 }));
  }],
  ['GET', '/api/mma/live', () => live()],
  ['GET', '/api/mma/match', ({ query: q }) => detail(q.id, q.date)],
  ['GET', '/api/mma/ranking', () => hist.ranking()],
  // Las fotos de SofaScore que trajo un administrador (sofascore.js): la imagen sin su fondo blanco (shared/recorte.js), y lo que pega del
  // marcador y cómo va la descarga
  ['GET', '/api/mma/foto/:id', async ({ params, res }) => {
    if (!/^[A-Za-z0-9:-]{1,80}$/.test(params.id)) throw fail('Luchador desconocido');
    const r = await sofascore.imagen(params.id);
    if (!r) throw fail('Sin foto', 404);
    const { buf, mime } = await paraServir(r.imagen, r.mime);
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=604800, immutable' });
    res.end(buf);
  }],
  ['POST', '/api/mma/fotos/sofascore', async ({ req, body }) => { const por = adminOf(req); return sofascore.importar(body?.texto, await todosLosLuchadores(), por); }],
  ['GET', '/api/mma/fotos/sofascore', ({ req }) => { adminOf(req); return sofascore.estadoImportacion(); }],
  // Revisarlas y quitar la que esté mal (sólo administradores): vuelve la de ESPN o WOW
  ['GET', '/api/mma/fotos/lista', ({ req, query: q }) => { adminOf(req); return sofascore.lista(String(q.q || '').slice(0, 60)); }],
  ['DELETE', '/api/mma/foto/:id', ({ req, params }) => {
    const por = adminOf(req);
    if (!/^[A-Za-z0-9:-]{1,80}$/.test(params.id)) throw fail('Luchador desconocido');
    return sofascore.quitar(params.id, por);
  }],
  // Noticias de unos luchadores (news.js), por su id: ?teams=4350812,wow:… (los dos de un combate, o los de un día)
  ['GET', '/api/mma/news', ({ query: q }) => news.newsFor(String(q.teams || '').split(',').filter(x => /^(\d{1,12}|wow:[a-z0-9-]{1,80})$/.test(x)).slice(0, 40))],
  // Edad, altura, alcance, KO y sumisiones de un luchador de ESPN (los de WOW traen sus datos en el propio combate)
  ['GET', '/api/mma/profile', async ({ query: q }) => {
    if (!/^\d{1,12}$/.test(String(q.id || ''))) throw fail('Luchador desconocido');
    return espn.profile(getJSON, q.id).catch(e => { throw fail(`Sin ficha de ESPN (${e.message})`, 404); });
  }],
  ['GET', '/api/mma/fighter', async ({ query: q }) => {
    if (!/^[A-Za-z0-9:-]{1,80}$/.test(String(q.id || ''))) throw fail('Luchador desconocido');
    const card = await hist.fighterCard(q.id);
    if (!card) throw fail('Luchador no encontrado', 404);
    return card;
  }],
  // Recomendaciones de un combate (modelo + cuotas), o las mejores de un día entre los combates con cuotas leídas
  ['GET', '/api/mma/picks', async ({ query: q }) => { const f = await fightOf(q.date, q.id); return picksFor(f, await ctxFor(f), { all: q.all === '1' }); }],
  // book: sólo con las cuotas de esa casa (filtro «Casa»); la caché va por día y casa
  ['GET', '/api/mma/picks/day', async ({ query: q }) => {
    const date = valid(q.date), book = bookParam(q.book), ck = `${date}|${book}`;
    const hit = dayPicks.get(ck);
    if (hit && Date.now() - hit.t < 60e3) return hit.v;
    const list = (await between(date, date)).filter(f => f.state === 'pre' && !f.cancelled);
    const out = [];
    for (const f of list) {
      const r = await picksFor(f, await ctxFor(f), { book }).catch(e => { console.error('[mma] recomendaciones:', f.id, e.message); return null; });
      if (r?.ready && (r.top || r.value || r.mid.length)) out.push({ id: f.id, org: f.org, orgName: f.orgName, date: f.date, a: f.a, b: f.b, top: r.top, value: r.value, mid: r.mid[0] ?? null, hard: r.hard[0] ?? null });
    }
    // En el orden del foco de la semana (shared/focus.js): de más probable o, con «Más beneficio», de más valor
    const F = rules(await focusOf());
    out.sort((x, y) => F.dayOrder(x.top ?? x.value ?? x.mid, y.top ?? y.value ?? y.mid));
    if (dayPicks.size > 30) dayPicks.clear();
    dayPicks.set(ck, { t: Date.now(), v: out });
    return out;
  }],
  // Escáner de líneas: todas las líneas calculadas de los combates del día con cuotas, de más a menos valor
  // all=1: todas las calculadas, también las que el escáner deja fuera (cuota muy baja, lejos de la casa…): las pide Valorar una
  // combinada, que tiene que encontrar cualquier selección de un ticket. El plan y el escáner siguen sin ellas
  // Valorar una combinada: las selecciones de un ticket que no están entre las líneas, con la cuota del ticket si no se ha leído esa
  // línea (shared/ticket-lines.js). Todas las líneas de esos combates, en la forma de /picks/lines
  ['POST', '/api/mma/picks/price', async ({ body }) => {
    const out = [];
    for (const g of byMatch(ticketLegs(body))) {
      const f = await fightOf(g.date, g.match).catch(() => null);
      if (!f) continue;
      const r = await picksFor(f, await ctxFor(f), { all: true, extra: g.extra }).catch(e => { console.error('[mma] ticket:', f.id, e.message); return null; });
      for (const pick of r?.ready ? r.all : []) out.push({ id: f.id, org: f.org, orgName: f.orgName, date: f.date, a: f.a, b: f.b, pick });
    }
    return out;
  }],
  ['GET', '/api/mma/picks/lines', async ({ query: q }) => {
    const date = valid(q.date), book = bookParam(q.book), every = q.all === '1', ck = `${date}|${book}|${every}`;
    const hit = dayLines.get(ck);
    if (hit && Date.now() - hit.t < 60e3) return hit.v;
    const list = (await between(date, date)).filter(f => f.state === 'pre' && !f.cancelled);
    const out = [];
    for (const f of list) {
      const r = await picksFor(f, await ctxFor(f), { all: true, book }).catch(e => { console.error('[mma] líneas:', f.id, e.message); return null; });
      for (const pick of r?.ready ? r.all.filter(x => every || scannable(x)) : []) out.push({ id: f.id, org: f.org, orgName: f.orgName, date: f.date, a: f.a, b: f.b, pick });
    }
    out.sort((x, y) => y.pick.ev - x.pick.ev);
    if (dayLines.size > 30) dayLines.clear();
    dayLines.set(ck, { t: Date.now(), v: out });
    return out;
  }]
];

// Los luchadores de los combates de ayer a dentro de 14 días, para unir a ellos las noticias (news.js): en MMA las bajas se anuncian
// semanas antes. Se guarda 10 min: los RSS se leen cada 2
let fightersMemo = { t: 0, v: [] };
async function upcomingFighters() {
  if (Date.now() - fightersMemo.t < 10 * 60e3) return fightersMemo.v;
  const t = madridDay(Date.now());
  const list = await between(addDays(t, -1), addDays(t, 14));
  const v = list.filter(f => !f.cancelled && f.state !== 'post')
    .flatMap(f => [f.a, f.b].filter(x => x?.id && x.name).map(x => ({ key: String(x.id), id: String(x.id), name: x.name, match: { id: f.id, date: f.date } })));
  fightersMemo = { t: Date.now(), v };
  return v;
}
const news = mmaNews({ upcoming: upcomingFighters });

// Todos los luchadores que conocemos (los del historial del Elo y los de las carteleras de los próximos 14 días), para emparejar los de
// SofaScore por el nombre (sofascore.js)
async function todosLosLuchadores() {
  const { fights } = await hist.all();
  const vistos = new Map();
  for (const x of [...fights.flatMap(f => [f.a, f.b]), ...(await upcomingFighters().catch(() => []))]) {
    if (x?.id && x.name && !vistos.has(String(x.id))) vistos.set(String(x.id), { id: String(x.id), name: x.name });
  }
  return [...vistos.values()];
}
// Lo que devuelve el servicio lleva la foto de SofaScore de cada luchador que la tenga (conFotos), menos la propia imagen y la importación
const conLasFotos = routes.map(([m, p, h]) => (m === 'GET' && !/\/fotos?(\/|$)/.test(p) ? [m, p, async ctx => sofascore.conFotos(await h(ctx))] : [m, p, h]));

// Combates de ayer a mañana y directos siempre preparados: el primero que entra no espera a ESPN
warmEvery('mma', 4 * 60e3, () => { const t = madridDay(Date.now()); return Promise.all([between(addDays(t, -1), addDays(t, 1)), live()]); });

// El historial (Elo) se prepara al arrancar: la primera vez son unas 30 peticiones a ESPN
warmEvery('mma-historial', 5 * 3600e3, () => hist.all(), 15000);

migrate('mma', path.join(__dirname, 'migrations'))
  .then(() => query(`DELETE FROM mma.cache WHERE key NOT LIKE 'hist:%' AND key NOT LIKE 'bio:%' AND t < now() - interval '30 days'`))
  .then(() => sofascore.cargarIndice().catch(e => console.error('[mma] fotos de SofaScore:', e.message)))
  .then(() => start({ name: 'mma', port: Number(process.env.PORT) || 4007, routes: conLasFotos, health: async () => (await query('SELECT 1'), true) }))
  .then(() => news.start())
  .catch(e => { console.error(e); process.exit(1); });

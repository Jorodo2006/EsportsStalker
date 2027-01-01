// Administración → Fuentes: cómo están las fuentes de datos. Junta lo que apunta cada servicio de sus peticiones a internet
// (shared/health.js, por web), las lecturas del lector en cada casa y la última petición de Bet365 (odds/health.js), y cada
// 10 min avisa a los administradores de lo que deje de funcionar (aviso «health», alerts.fromHealth). Hasta ahora nos
// enterábamos cuando alguien veía algo raro en la app.
const client = require('../../shared/client');
const H = require('../../shared/health');

const SERVICES = ['esports', 'odds', 'basket', 'tennis', 'football', 'mma', 'challenger', 'bets'];
const SERVICE_NAME = { esports: 'Esports', odds: 'Cuotas', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', challenger: 'Motor Challenger', bets: 'Cuentas y apuestas' };
// Nombre de cada web; las que no están salen con su dirección
const NAMES = [
  [/(^|\.)espn\.com$|espncdn\.com$/, 'ESPN'], [/euroleague\.net$/, 'Euroliga'], [/livescore\.com$/, 'LiveScore'], [/bsky\.app$/, 'RotoWire (Bluesky)'],
  [/oddspapi\.io$/, 'OddsPapi (Bet365)'], [/wtatennis\.com$/, 'WTA'], [/tennismylife\.org$/, 'TennisMyLife'],
  [/protennislive\.com$/, 'ProTennisLive'], [/lolesports\.com$/, 'lolesports'], [/fandom\.com$/, 'Leaguepedia'], [/liquipedia\.net$/, 'Liquipedia'],
  [/wowmma\.com$/, 'WOW'], [/googleapis\.com$|google\.com$/, 'Google (entrar)'],
  [/githubusercontent\.com$/, 'GitHub (históricos)']
];
const nameOf = host => NAMES.find(([re]) => re.test(host))?.[1] || host.replace(/^www\./, '');

// Junta las filas de la misma fuente de todos los servicios: una web que va bien en uno y mal en otro sigue respondiendo.
// rows: [{ service, host, ok, fail, streak, okAt, failAt, error }]. Pura (pruebas en server/test/salud.test.js)
function mergeSources(rows, now = Date.now()) {
  const by = new Map();
  for (const r of rows) {
    const name = nameOf(r.host);
    const a = by.get(name) || { id: `src:${name}`, name, hosts: [], services: [], ok: 0, fail: 0, streak: 0, okAt: null, failAt: null, error: null };
    if (!a.hosts.includes(r.host)) a.hosts.push(r.host);
    if (!a.services.includes(r.service)) a.services.push(r.service);
    a.ok += r.ok; a.fail += r.fail;
    if (r.okAt && (!a.okAt || r.okAt > a.okAt)) a.okAt = r.okAt;
    if (r.failAt && (!a.failAt || r.failAt > a.failAt)) { a.failAt = r.failAt; a.error = r.error; }
    a.streak = Math.max(a.streak, r.streak);
    by.set(name, a);
  }
  return [...by.values()].map(a => ({ ...a, services: a.services.map(s => SERVICE_NAME[s] || s), status: H.hostStatus(a, now) }))
    .sort((x, y) => rank(y.status) - rank(x.status) || y.ok + y.fail - (x.ok + x.fail));
}
const rank = s => (s === 'bad' ? 2 : s === 'warn' ? 1 : 0);

async function report() {
  const now = Date.now();
  const got = await Promise.all(SERVICES.map(s => (s === 'bets' ? Promise.resolve(H.snapshot())
    : client.call(s, 'GET', '/internal/health/sources', undefined, 5000)).then(rows => ({ s, rows }), () => ({ s, rows: null }))));
  const odds = await client.call('odds', 'GET', '/internal/odds/health', undefined, 8000).catch(() => null);
  const services = got.map(g => ({ id: `svc:${g.s}`, name: SERVICE_NAME[g.s], up: !!g.rows, status: g.rows ? 'ok' : 'bad' }));
  const sources = mergeSources(got.flatMap(g => (g.rows || []).map(r => ({ ...r, service: g.s }))), now);
  const BOOK = { winamax: 'Winamax', betway: 'Betway' };
  const books = (odds?.books || []).map(b => ({ ...b, id: `book:${b.book}`, name: BOOK[b.book] || b.book, status: H.bookStatus(b) }));
  const reader = odds ? { ...odds.reader, id: 'reader', name: 'Lector de cuotas', status: H.readerStatus(odds.reader, now) } : null;
  const bet365 = odds ? { ...(odds.bet365 || {}), id: 'bet365', name: 'Bet365 (OddsPapi)', status: H.apiStatus(odds.bet365, now) } : null;
  return { at: new Date(now).toISOString(), services, books, reader, bet365, sources, missing: odds?.missing?.list || [], missingAlerts: odds?.missing?.alerts || [] };
}

// Lo que está mal, como avisos: uno por fuente, con su motivo. Pura
function problems(r) {
  const out = [];
  for (const s of r.services) if (s.status === 'bad') out.push({ id: s.id, title: `${s.name}: el servicio no responde`, body: 'No contesta a las peticiones internas. Mira sus registros (npm run backend:logs).' });
  for (const b of r.books) if (b.status === 'bad') out.push({ id: b.id, title: `${b.name}: el lector no consigue leer`, body: `Ninguna lectura buena en las últimas 6 h${b.lastFail ? `. Último error: ${b.lastFail.msg}` : ''}.` });
  if (r.reader?.status === 'bad') out.push({ id: r.reader.id, title: 'El lector de cuotas está parado', body: `Hay ${r.reader.waiting} lecturas esperando y no ha terminado ninguna en 20 min. Puede que haga falta reiniciar el contenedor lector.` });
  if (r.bet365?.status === 'bad') out.push({ id: r.bet365.id, title: 'Bet365: falló la última petición a OddsPapi', body: r.bet365.error || 'Sin detalle del error.' });
  // Un 429 no es que esté caída: nos ha limitado por pedirle demasiado, y se arregla esperando
  for (const s of r.sources) if (s.status === 'bad') out.push(/\b429\b/.test(s.error || '') ? {
    id: s.id, title: `${s.services.join(', ')}: ${s.name} nos ha limitado`, body: `Ha rechazado ${s.streak} lecturas seguidas por pedir demasiadas (429). Se vuelve a intentar sola; no reinicies los servicios.`
  } : { id: s.id, title: `${s.name} no responde`, body: `${s.streak} fallos seguidos (${s.services.join(', ')})${s.error ? `: ${s.error}` : ''}.` });
  // Partidos a punto de empezar sin una casa que debería estar (odds/faltan.js)
  out.push(...(r.missingAlerts || []));
  return out;
}

function watch(fromHealth) {
  const run = async () => {
    try { const list = problems(await report()); if (list.length) await fromHealth(list); }
    catch (e) { console.error('[bets] salud de las fuentes:', e.message); }
  };
  // La primera a los 15 min: recién arrancado no hay peticiones apuntadas, y así no avisa de un reinicio
  setTimeout(() => { run(); setInterval(run, 10 * 60e3).unref(); }, 15 * 60e3).unref();
}

module.exports = { report, problems, mergeSources, nameOf, watch };

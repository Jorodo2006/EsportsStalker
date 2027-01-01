// odds-svc: recibe y normaliza las cuotas leídas en Chrome, lleva los trabajos de la extensión y programa
// las lecturas automáticas (esquema odds de PostgreSQL). No usa ninguna API de cuotas.
const path = require('path');
const { start, fail, send } = require('../../shared/service');
const { migrate, query } = require('../../shared/db');
const bridge = require('./bridge');
const odds = require('./odds');
const scheduler = require('./scheduler');
const closing = require('./closing');
const surebets = require('./surebets');
const edges365 = require('./bet365-edges');
const bet365 = require('./oddspapi-sync');
const vigia = require('./vigia');
const oddLines = require('./odd-lines');
const checks = require('./checks');
const health = require('./health');
const internal = require('../../shared/internal');
const { AUTO_PAGE } = require('./auto-page');

const matchOf = body => {
  const m = body?.match;
  if (!m?.a?.name || !m?.b?.name) throw fail('Falta el partido');
  return m;
};

// Guarda lo leído y, sin hacer esperar al lector, calcula la cuota de ganador y el histórico
async function receive(payload) {
  const r = await bridge.add(payload);
  if (r.match) odds.afterImport(r.match, r.entry).catch(e => console.error('Tras importar:', e.message));
  return r.res;
}

const routes = [
  // ---------- Para la app (vía gateway) ----------
  // quiet: sólo leer. Las recomendaciones miran muchos partidos y no deben pasar por "el último abierto" del lector
  // fresh: para las recomendaciones, sin las cuotas de Bet365 de más de 3 h (odds.js, freshImports)
  ['POST', '/api/odds/match', async ({ body }) => { const m = matchOf(body); if (!body.quiet) await bridge.noteMatch(m); return odds.getMatchOdds(m, { fresh: !!body.fresh, book: odds.bookOf(body.book), since: body.since }); }],
  ['POST', '/api/odds/board', ({ body }) => odds.getBoardFor(body?.events, body?.first)],
  // Botón "Actualizar cuotas": trabajo inmediato (la app abre /auto?job=ID en Chrome)
  // focus: la clave del mercado que interesa (lectura ligera: el lector sólo lee sus pestañas de Betway, server/lector/foco.js)
  // Bet365 no lo lee el lector: va por OddsPapi, sólo si su competición no se ha leído hace poco y queda cupo (oddspapi-sync.js)
  ['POST', '/api/odds/jobs', async ({ body }) => {
    const m = matchOf(body);
    await bridge.noteMatch(m);
    bet365.manual(m).catch(e => console.warn('Bet365 a mano:', e.message));
    return bridge.newJob(m, 'manual', body.focus);
  }],
  // Cómo va una lectura: la interfaz lo pregunta por si se pierde el aviso en vivo (odds:auto)
  ['GET', '/api/odds/jobs/:id', async ({ params }) => { const j = await bridge.getJob(params.id); if (!j) throw fail('No existe esa lectura', 404); return j; }],
  // Pegar del marcador: lo que el marcador copió al portapapeles cuando Chrome no le dejó enviarlo
  ['POST', '/api/odds/paste', async ({ body }) => { if (body?.match) await bridge.noteMatch(body.match); return receive(body?.data); }],
  // recent: sólo los cambios de las últimas 24 h, lo que pide la web; sin él, el histórico entero (motor de los Challenger)
  ['POST', '/api/odds/history', ({ body }) => (body?.recent ? bridge.recentMoves(matchOf(body)) : bridge.priceHistory(matchOf(body)))],
  ['GET', '/api/odds/auto/status', () => scheduler.status()],
  // Surebets entre Winamax y Betway con las cuotas ya leídas (surebets.js). Pide cuenta (gateway/public.js)
  ['GET', '/api/odds/surebets', ({ query: q }) => surebets.scan(odds.getMatchOdds, bridge.fresh, q.fresh === '1')],
  // «Bet365 paga más» (bet365-edges.js): donde Bet365 paga claramente más que Winamax y Betway. Pide cuenta (gateway/public.js)
  ['GET', '/api/odds/bet365', ({ query: q }) => edges365.scan(odds.getMatchOdds, bridge.fresh, q.fresh === '1')],
  // Líneas raras: una casa con una línea o una cuota muy distinta de las otras (odd-lines.js). Pide cuenta (gateway/public.js)
  ['GET', '/api/odds/odd-lines', ({ query: q }) => oddLines.scan(odds.getMatchOdds, bridge.fresh, q.fresh === '1')],
  // «Estaba» / «Ya no estaba»: lo que un administrador ha visto en la casa (checks.js)
  ['POST', '/api/odds/checks', ({ req, body }) => {
    const id = req.headers['x-user-id'], admin = req.headers['x-user-admin'];
    if (!id || admin !== '1' || !internal.verify(id, admin, req.headers['x-user-sig'])) throw fail('Sólo para administradores', 403);
    return checks.save(body);
  }],
  // Primer arranque con backend: direcciones aprendidas que había en casas-urls.json
  ['POST', '/api/odds/legacy-urls', ({ body }) => bridge.importUrls(body?.urls)],

  // ---------- Entre servicios (el gateway no las reparte) ----------
  // Cuota de cierre de apuestas y recomendaciones, para el CLV (bets/closing.js)
  ['POST', '/internal/odds/closing', ({ body }) => closing.closingFor(body?.items)],
  // Ha salido una baja de un habitual de la NBA (basket/bajas.js): volver a leer ya ese partido, con tope (vigia.js)
  ['POST', '/internal/odds/reread', async ({ body }) => ({ ok: await vigia.reread(matchOf(body), Number(body.since) || Date.now()) })],
  // Cupo de OddsPapi y últimas lecturas de Bet365, para Administración (bets lo pide en /api/admin/bet365)
  ['GET', '/internal/odds/bet365', () => bet365.status()],
  // Resumen de las comprobaciones, para Administración (bets lo pide en /api/admin/checks)
  ['GET', '/internal/odds/checks', () => checks.report()],
  // Lecturas de cada casa, el lector y Bet365, para Administración → Fuentes (bets lo pide en /api/admin/health)
  ['GET', '/internal/odds/health', () => health.report()],

  // ---------- Para el marcador y la extensión de Chrome ----------
  ['GET', '/ping', () => ({ ok: true })],
  ['GET', '/auto', ({ res }) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(AUTO_PAGE); }],
  ['GET', '/auto/status', async ({ query: q, res }) => { const job = await bridge.getJob(q.id); return job || send(res, 404, { ok: false }); }],
  ['GET', '/auto/job', async ({ query: q, res }) => { const job = await bridge.pickJob(q.id); return job || send(res, 404, { ok: false }); }],
  // La extensión pregunta cada poco (chrome.alarms); 204 si no hay nada que hacer
  ['GET', '/jobs/next', async ({ res }) => { const job = await bridge.nextJob(); if (job) return job; res.writeHead(204); res.end(); }],
  // Vigía de publicación de líneas: qué listas toca mirar y lo que ha visto el lector (vigia.js)
  ['GET', '/auto/vigia', () => vigia.plan()],
  ['POST', '/auto/vigia', ({ body }) => vigia.receive(body)],
  ['POST', '/odds', ({ body }) => receive(body)],
  ['POST', '/bet365', ({ body }) => receive(body)],
  ['POST', '/snapshot', ({ body }) => (bridge.saveSnapshot(body), { ok: true })],
  ['POST', '/auto/progress', ({ body }) => bridge.jobProgress(body || {})]
];

migrate('odds', path.join(__dirname, 'migrations'))
  .then(() => {
    start({ name: 'odds', port: Number(process.env.PORT) || 4002, routes, health: async () => (await query('SELECT 1'), true) });
    scheduler.start();
    vigia.setUpcoming(scheduler.upcoming);
    bet365.setUpcoming(scheduler.upcoming);
    bet365.setAfterImport(odds.afterImport);
    bet365.start();
    // Las flechas de los próximos partidos, ya calculadas para el primero que los abra (recent-cache.js)
    setTimeout(() => bridge.warmRecent().catch(e => console.warn('Cambios de cuotas al arrancar:', e.message)), 5000).unref();
    surebets.watch(odds.getMatchOdds, bridge.fresh); // cada 15 min, con aviso de las nuevas
  })
  .catch(e => { console.error(e); process.exit(1); });

// Pruebas de Administración → Fuentes (shared/health.js, odds/health.js y bets/health.js): cuándo una fuente está mal y qué se
// avisa. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const H = require('../shared/health');
const { booksOf } = require('../services/odds/health');
const { mergeSources, problems, nameOf } = require('../services/bets/health');

const NOW = Date.parse('2026-12-08T12:00:00Z');
const ago = min => new Date(NOW - min * 60e3).toISOString();

test('una web: mal con 3 fallos seguidos y nada bueno en 30 min; aviso si la última falló hace menos de una hora', () => {
  assert.equal(H.hostStatus({ streak: 3, okAt: ago(45), failAt: ago(1) }, NOW), 'bad');
  assert.equal(H.hostStatus({ streak: 3, okAt: ago(10), failAt: ago(1) }, NOW), 'warn'); // respondió hace poco
  assert.equal(H.hostStatus({ streak: 2, okAt: null, failAt: ago(1) }, NOW), 'warn');
  assert.equal(H.hostStatus({ streak: 0, okAt: ago(1), failAt: ago(90) }, NOW), 'ok');
  assert.equal(H.hostStatus({ streak: 0, okAt: ago(1), failAt: ago(2) }, NOW), 'ok'); // falló, pero lo siguiente fue bien
});

test('respuestas: 403, 429 y 5xx son fallos; 404 y 304 no', () => {
  for (const s of [403, 429, 500, 503]) assert.equal(H.failedStatus(s), true, s);
  for (const s of [200, 304, 404]) assert.equal(H.failedStatus(s), false, s);
});

test('sólo se apuntan las webs de fuera, no las peticiones entre servicios', () => {
  H.mark('http://bets:4003/internal/settings', false, 'x');
  H.mark('https://site.api.espn.com/apis/x?y=1', true);
  H.mark('https://site.api.espn.com/apis/z', false, 'respondió 403');
  const s = H.snapshot();
  assert.equal(s.some(h => h.host === 'bets'), false);
  const espn = s.find(h => h.host === 'site.api.espn.com');
  assert.equal(espn.ok, 1); assert.equal(espn.fail, 1); assert.equal(espn.streak, 1); assert.equal(espn.error, 'respondió 403');
});

test('casas: «no encuentro el partido» no es un fallo del lector; el bloqueo sí', () => {
  const job = (min, winamax, betway) => ({ done_at: ago(min), steps: { winamax, betway } });
  const b = booksOf([
    job(10, { estado: 'error', msg: 'No encuentro el partido en Winamax' }, { estado: 'error', msg: 'La red ha desviado Betway a una página de bloqueo' }),
    job(20, { estado: 'ok', msg: '30 mercados' }, { estado: 'error', msg: 'El lector no ha terminado' }),
    job(30, { estado: 'esperando' }, { estado: 'error', msg: 'Timeout' }),
    job(600, { estado: 'ok' }, { estado: 'ok' })
  ], NOW);
  const w = b.find(x => x.book === 'winamax'), bw = b.find(x => x.book === 'betway');
  assert.deepEqual([w.ok, w.fail, w.missing, w.recent, w.recentOk], [2, 0, 1, 1, 1]);
  assert.deepEqual([bw.ok, bw.fail, bw.recent, bw.recentOk], [1, 3, 3, 0]);
  assert.equal(bw.lastFail.msg, 'La red ha desviado Betway a una página de bloqueo');
  assert.equal(H.bookStatus(bw), 'bad');
  assert.equal(H.bookStatus(w), 'ok');
});

test('lector parado: lecturas esperando más de 20 min y ninguna terminada en 20 min', () => {
  assert.equal(H.readerStatus({ waiting: 4, oldestWaiting: ago(30), lastDone: ago(25) }, NOW), 'bad');
  assert.equal(H.readerStatus({ waiting: 4, oldestWaiting: ago(30), lastDone: ago(2) }, NOW), 'ok'); // va despacio, pero va
  assert.equal(H.readerStatus({ waiting: 0, oldestWaiting: null, lastDone: ago(300) }, NOW), 'ok'); // nada que leer
});

test('Bet365: mal si falló la última petición, aviso si no hubo ninguna en 24 h', () => {
  assert.equal(H.apiStatus({ at: ago(30), error: 'HTTP 401' }, NOW), 'bad');
  assert.equal(H.apiStatus({ at: ago(26 * 60), error: null }, NOW), 'warn');
  assert.equal(H.apiStatus(null, NOW), 'warn');
  assert.equal(H.apiStatus({ at: ago(30), error: null }, NOW), 'ok');
});

test('fuentes: la misma web de varios servicios se junta; si responde en uno, no está caída', () => {
  const rows = [
    { service: 'football', host: 'site.api.espn.com', ok: 0, fail: 5, streak: 5, okAt: null, failAt: ago(1), error: 'respondió 403' },
    { service: 'basket', host: 'site.web.api.espn.com', ok: 20, fail: 0, streak: 0, okAt: ago(2), failAt: null, error: null },
    { service: 'mma', host: 'www.wowmma.com', ok: 0, fail: 4, streak: 4, okAt: ago(120), failAt: ago(3), error: 'no respondió a tiempo' }
  ];
  const m = mergeSources(rows, NOW);
  assert.equal(m[0].name, 'WOW'); assert.equal(m[0].status, 'bad'); // las caídas, primero
  const espn = m.find(x => x.name === 'ESPN');
  assert.deepEqual(espn.services, ['Fútbol', 'Baloncesto']);
  assert.equal(espn.status, 'warn');
  assert.equal(nameOf('feeds.bbci.co.uk'), 'feeds.bbci.co.uk');
});

test('avisos: uno por cada cosa que está mal, con su motivo', () => {
  const r = {
    services: [{ id: 'svc:mma', name: 'MMA', status: 'bad' }, { id: 'svc:bets', name: 'Cuentas', status: 'ok' }],
    books: [{ id: 'book:betway', name: 'Betway', status: 'bad', lastFail: { msg: 'Bloqueo' } }],
    reader: { id: 'reader', status: 'ok' }, bet365: { id: 'bet365', status: 'warn' },
    sources: [{ id: 'src:WOW', name: 'WOW', status: 'bad', streak: 4, services: ['MMA'], error: 'no respondió a tiempo' }, { id: 'src:ESPN', status: 'warn' }]
  };
  const p = problems(r);
  assert.deepEqual(p.map(x => x.id), ['svc:mma', 'book:betway', 'src:WOW']);
  assert.match(p[1].body, /Bloqueo/);
});

test('una web que nos limita (429) no sale como caída, y Esports con su nombre', () => {
  const sources = mergeSources([{ service: 'esports', host: 'liquipedia.net', ok: 0, fail: 3, streak: 3, okAt: null, failAt: ago(1), error: 'respondió 429' }], NOW);
  const [p] = problems({ services: [], books: [], sources });
  assert.equal(p.title, 'Esports: Liquipedia nos ha limitado');
  assert.match(p.body, /3 lecturas seguidas/);
});

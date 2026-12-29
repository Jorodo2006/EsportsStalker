// Casas que faltan en un partido a punto de empezar y por qué (server/services/odds/faltan.js). Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { reasonOf, missingOf, groupsOf } = require('../services/odds/faltan');

const NOW = Date.parse('2026-12-29T17:30:00Z');
const ago = h => new Date(NOW - h * 3600e3).toISOString();
const wait = { estado: 'esperando', msg: '' };
const read = (h, winamax, betway) => ({ created: ago(h), picked_at: ago(h), done_at: ago(h), error: null, steps: { winamax, betway } });
const lost = h => ({ created: ago(h), picked_at: null, done_at: ago(h), error: 'ningún lector lo ha cogido', steps: { winamax: wait, betway: wait } });
const ok = { estado: 'ok', msg: '137 mercados' };

test('no se intentó: ninguna lectura, o todas caducaron en la cola', () => {
  assert.equal(reasonOf('winamax', []).kind, 'no_intentado');
  const r = reasonOf('winamax', [lost(1), lost(2)]);
  assert.equal(r.kind, 'no_intentado');
  assert.match(r.reason, /2 lecturas caducaron en la cola/);
});

test('se leyó bien y no se ha vuelto a leer (Tottenham - Brighton en Winamax, 29-12-2026)', () => {
  const r = reasonOf('winamax', [lost(3), read(29, ok, ok)], undefined, NOW);
  assert.equal(r.kind, 'caducada');
  assert.match(r.reason, /28 dic/);
  assert.match(r.reason, /1 lectura caducó en la cola/);
  // Leída hace un rato y sin cuotas guardadas no es que caducara
  assert.equal(reasonOf('winamax', [read(1, ok, ok)], undefined, NOW).kind, 'fallo');
});

test('no encontró el partido, y falló la lectura: motivos distintos', () => {
  const jobs = [read(5, { estado: 'error', msg: 'El lector no ha terminado' }, { estado: 'error', msg: 'No encuentro el partido en Betway (he guardado una foto de la lista)' })];
  assert.equal(reasonOf('betway', jobs).kind, 'no_encontrado');
  assert.equal(reasonOf('winamax', jobs).kind, 'fallo');
  assert.match(reasonOf('winamax', jobs).reason, /no ha terminado/);
});

test('una lectura que se quedó a medias es un fallo, con el error del trabajo', () => {
  const j = { ...read(5, { estado: 'leyendo', msg: 'Leyendo cuotas…' }, ok), error: 'la extensión no ha terminado' };
  assert.match(reasonOf('winamax', [j]).reason, /la extensión no ha terminado/);
});

test('Bet365: por la última petición a OddsPapi', () => {
  assert.equal(reasonOf('bet365', [], undefined).kind, 'no_intentado');
  assert.equal(reasonOf('bet365', [], { at: ago(2), error: 'respondió 429' }).kind, 'fallo');
  assert.equal(reasonOf('bet365', [], { at: ago(2), error: null }).kind, 'sin_datos');
});

test('sólo faltan las casas que dan esa liga y no tienen cuotas vigentes', () => {
  const m = { key: 'A|B', title: 'A - B', sport: 'football', league: 'premier', start: ago(-2) };
  const expected = new Set(['football|premier|winamax', 'football|premier|bet365', 'football|laliga|betway']);
  const list = missingOf({ matches: [m], have: new Set(['A|B|bet365']), expected, jobs: new Map(), api: new Map() });
  assert.deepEqual(list.map(x => x.book), ['winamax']);
});

test('avisos: uno por casa y deporte, a los 20 min, y nada de lo resuelto o ya empezado', () => {
  const row = (title, x = {}) => ({ title, book: 'winamax', sport: 'football', start: ago(-2), first_at: ago(0.5), solved_at: null, reason: 'motivo', ...x });
  const g = groupsOf([row('A - B'), row('C - D'), row('E - F', { solved_at: ago(0.1) }), row('G - H', { start: ago(0.1) }), row('I - J', { first_at: ago(0.1) }), row('K - L', { book: 'betway' })], NOW);
  assert.deepEqual(g.map(x => x.id), ['falta:winamax:football', 'falta:betway:football']);
  assert.match(g[0].title, /Winamax en 2 partidos de fútbol/);
  assert.doesNotMatch(g[0].body, /E - F|G - H|I - J/);
});

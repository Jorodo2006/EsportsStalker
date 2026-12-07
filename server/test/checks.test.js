// Comprobaciones a mano de surebets y líneas raras (odds/checks.js). Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { cleanCheck, summary } = require('../services/odds/checks');

const ok = { kind: 'sure', match: { a: { name: 'A' }, b: { name: 'B' }, start: '2026-12-04T01:00:00Z', sport: 'basket' }, key: 'total|0||220.5', books: ['Winamax', 'Bet365', 'Winamax'], edge: 0.02, age: 12.4, ok: true };

test('se limpia lo que llega y se rechaza lo que no vale', () => {
  const c = cleanCheck(ok);
  assert.equal(c.books, 'Bet365 + Winamax');
  assert.equal(c.age, 12);
  for (const bad of [null, { ...ok, kind: 'x' }, { ...ok, ok: 'sí' }, { ...ok, books: ['Winamax'] }, { ...ok, books: ['Otra', 'Winamax'] }, { ...ok, key: '' }, { ...ok, match: { ...ok.match, start: 'ayer' } }]) assert.equal(cleanCheck(bad), null);
});

test('el resumen cuenta cuántas seguían ahí por casas, mercado y antigüedad', () => {
  const r = (books, market_key, age_min, good) => ({ books, sport: 'basket', market_key, age_min, ok: good });
  const s = summary([r('Bet365 + Betway', 'player|Puntos|x|9.5', 3, true), r('Bet365 + Betway', 'player|Puntos|y|9.5', 40, false), r('Betway + Winamax', 'total|0||220', null, true)]);
  assert.deepEqual([s.n, s.ok], [3, 2]);
  assert.deepEqual(s.books[0], { name: 'Bet365 + Betway', n: 2, ok: 1 });
  assert.deepEqual(s.markets[0], { name: 'basket|player', n: 2, ok: 1 });
  assert.deepEqual(s.ages.map(x => x.name).sort(), ['15-60 min', 'menos de 5 min', 'sin hora']);
});

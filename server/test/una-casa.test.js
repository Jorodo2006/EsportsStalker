// Cuota de ganador de una sola casa para la lista de baloncesto (oneBook de services/odds/bridge.js)
const test = require('node:test');
const assert = require('node:assert');
const { oneBook } = require('../services/odds/bridge');

const now = Date.parse('2026-12-26T18:00Z');
const row = (match_key, book, a, b, h = 0) => ({ match_key, book, ts: new Date(now - h * 3600e3), ml: { a, b } });

test('Winamax aunque otra pague más, y otra casa entera si Winamax no lo tiene', () => {
  const r = oneBook([row('p1', 'betway', 1.5, 2.95), row('p1', 'winamax', 1.45, 2.9), row('p2', 'bet365', 1.8, 2), row('p2', 'betway', 1.75, 2.05), row('p3', 'winamax', 1.6, 0), row('p3', 'betway', 1.55, 2.4)], 'winamax', now);
  assert.deepStrictEqual(r, { p1: { a: 1.45, b: 2.9 }, p2: { a: 1.75, b: 2.05 }, p3: { a: 1.55, b: 2.4 } });
});

test('una de Bet365 de hace más de 3 h no cuenta', () => {
  assert.deepStrictEqual(oneBook([row('p1', 'bet365', 1.8, 2, 5)], 'winamax', now), {});
  assert.deepStrictEqual(oneBook([row('p1', 'bet365', 1.8, 2, 1)], 'winamax', now), { p1: { a: 1.8, b: 2 } });
});

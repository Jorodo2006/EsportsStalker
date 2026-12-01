// «Bet365 paga más» (server/services/odds/bet365-edges.js): dónde paga Bet365 claramente más que las otras casas y su valor frente a
// la probabilidad sin margen de ellas. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { edgesOf } = require('../services/odds/bet365-edges');

const NOW = Date.parse('2026-12-01T18:00:00Z');
const result = (b365Age, markets) => ({ sources: { Bet365: { ok: true, ts: NOW - b365Age }, Winamax: { ok: true, ts: NOW - 60e3 } }, markets });
const ml = prices => ({ key: 'moneyline|0||', group: 'Ganador', outcomes: [{ id: 'a', label: 'A', prices: prices[0] }, { id: 'b', label: 'B', prices: prices[1] }] });

test('Bet365 paga un 10 % más en una selección: sale, con el valor frente a la probabilidad sin margen de las otras', () => {
  const r = result(3600e3, [ml([{ Winamax: 2.0, Bet365: 2.2 }, { Winamax: 1.8, Bet365: 1.75 }])]);
  const [e, ...rest] = edgesOf(r, NOW);
  assert.equal(rest.length, 0); // la B paga menos en Bet365
  assert.deepEqual([e.out, e.price, e.other, e.diff], ['a', 2.2, { book: 'Winamax', price: 2 }, 0.1]);
  // Sin margen: (1/2) / (1/2 + 1/1,8) = 0,4737; valor 0,4737 × 2,2 − 1 = +4,2 %
  assert.equal(e.p, 0.4737);
  assert.equal(e.ev, 0.0421);
});

test('no sale: diferencia pequeña, demasiado grande (error de lectura), lectura vieja o mercado incompleto', () => {
  assert.equal(edgesOf(result(3600e3, [ml([{ Winamax: 2.0, Bet365: 2.1 }, { Winamax: 1.8 }])]), NOW).length, 0); // +5 %
  assert.equal(edgesOf(result(3600e3, [ml([{ Winamax: 2.0, Bet365: 3.4 }, { Winamax: 1.8 }])]), NOW).length, 0); // +70 %
  assert.equal(edgesOf(result(4 * 3600e3, [ml([{ Winamax: 2.0, Bet365: 2.3 }, { Winamax: 1.8 }])]), NOW).length, 0); // de hace 4 h
  assert.equal(edgesOf(result(3600e3, [ml([{ Winamax: 2.0, Bet365: 2.3 }, { Bet365: 1.8 }])]), NOW).length, 0); // la B sólo en Bet365
  const own = { key: 'wmx|Goleador|', group: 'Goleador', outcomes: [{ id: '1', label: 'X', prices: { Winamax: 2, Bet365: 3 } }, { id: '2', label: 'Y', prices: { Winamax: 2 } }] };
  assert.equal(edgesOf(result(3600e3, [own]), NOW).length, 0); // mercados propios de una casa: no se comparan
});

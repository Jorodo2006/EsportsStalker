// Líneas raras entre casas (odds/odd-lines.js). Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { oddLinesOf } = require('../services/odds/odd-lines');

const NOW = Date.parse('2026-12-03T10:00:00Z');
const src = (...ages) => Object.fromEntries(['Winamax', 'Betway', 'Bet365'].slice(0, ages.length).map((b, i) => [b, { ok: true, ts: NOW - ages[i] * 60e3 }]));
const pts = (line, over, under = {}) => ({
  key: `player|Pts + Reb|josh giddey|${line}`, group: 'Jugadores · Pts + Reb', line, period: 0,
  outcomes: [{ id: 'over', label: `Josh Giddey · Más de ${line}`, prices: over }, { id: 'under', label: `Josh Giddey · Menos de ${line}`, prices: under }]
});
const res = (markets, sources = src(5, 10)) => ({ books: Object.keys(sources), markets, sources });

test('el caso de Giddey: 30,5 en Betway y 20,5 en Winamax', () => {
  const [x, ...rest] = oddLinesOf(res([pts(20.5, { Winamax: 1.85 }, { Winamax: 1.85 }), pts(30.5, { Betway: 1.87 }, { Betway: 1.83 })]), 'basket', NOW);
  assert.equal(rest.length, 0);
  assert.equal(x.kind, 'line');
  assert.equal(x.market, 'Josh Giddey · Pts + Reb');
  assert.equal(x.gap, 10);
  assert.equal(x.odd, null); // con dos casas no se sabe cuál se sale
  assert.deepEqual(x.lines.map(l => [l.book, l.line]), [['Winamax', 20.5], ['Betway', 30.5]]);
});

test('con tres casas se dice cuál se sale', () => {
  const [x] = oddLinesOf(res([pts(20.5, { Winamax: 1.85, Bet365: 1.9 }, { Winamax: 1.85, Bet365: 1.8 }), pts(30.5, { Betway: 1.87 }, { Betway: 1.83 })], src(5, 10, 20)), 'basket', NOW);
  assert.equal(x.odd, 'Betway');
});

test('la escalera de «más» no es una línea principal, y una diferencia normal no sale', () => {
  assert.deepEqual(oddLinesOf(res([pts(11.5, { Winamax: 1.74 }, { Winamax: 1.92 }), pts(14.5, { Betway: 2.25 })]), 'basket', NOW), []);
  assert.deepEqual(oddLinesOf(res([pts(20.5, { Winamax: 1.85 }, { Winamax: 1.85 }), pts(21.5, { Betway: 1.87 }, { Betway: 1.83 })]), 'basket', NOW), []);
});

test('la misma línea con probabilidades muy distintas', () => {
  const [x] = oddLinesOf(res([pts(6.5, { Winamax: 2.45, Betway: 1.4 })]), 'basket', NOW);
  assert.equal(x.kind, 'price');
  assert.deepEqual(x.prices[0], { book: 'Winamax', price: 2.45 });
  assert.deepEqual(oddLinesOf(res([pts(6.5, { Winamax: 1.95, Betway: 1.8 })]), 'basket', NOW), []);
});

test('con lecturas viejas o muy separadas en el tiempo no se compara', () => {
  const m = [pts(20.5, { Winamax: 1.85 }, { Winamax: 1.85 }), pts(30.5, { Betway: 1.87 }, { Betway: 1.83 })];
  assert.deepEqual(oddLinesOf(res(m, src(5, 240)), 'basket', NOW), []);
  assert.deepEqual(oddLinesOf(res(m, src(5, 120)), 'basket', NOW), []);
});

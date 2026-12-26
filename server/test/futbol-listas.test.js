// Las listas de recomendaciones de un partido de fútbol (listsOf de services/football/picks.js): sin huecos de cuota entre ellas. Sin red
const test = require('node:test');
const assert = require('node:assert/strict');
const { listsOf } = require('../services/football/picks');

const line = (family, p, price, o = {}) => ({ id: family, family, p, pModel: p, pMarket: p, price, ev: p * price - 1, rel: { score: 60 }, side: null, ...o });

test('las cuotas de 1,60 a 2,20 salen en Equilibradas', () => {
  const picks = [line('Doble', 0.8, 1.22), line('Total', 0.57, 1.7), line('Marcan', 0.53, 1.8), line('Goles A', 0.47, 2.1), line('1X2', 0.3, 3.3)];
  const r = listsOf(picks, 'a', 'balanced');
  assert.equal(r.top.family, 'Doble');
  assert.deepEqual(r.mid.map(q => q.price).sort(), [1.7, 1.8, 2.1]);
  assert.deepEqual(r.hard.map(q => q.family), ['1X2']);
});

test('cada línea va en una sola lista, también en los límites', () => {
  const r = listsOf([line('A', 0.6, 1.62), line('B', 0.45, 2.25), line('C', 0.449, 2.25), line('D', 0.62, 1.6)], 'a', 'balanced');
  const all = [r.top, ...r.easy, ...r.mid, ...r.hard].map(q => q.family);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([r.mid.map(q => q.family), r.hard.map(q => q.family)], [['B'], ['C']]);
});

test('Equilibradas: como mucho tres, una por tipo, y nada que pierda más del 10 %, poco fiable o lejos de la casa', () => {
  const mid = l => listsOf(l, 'a', 'balanced').mid.map(q => q.id);
  assert.equal(mid(['A', 'B', 'C', 'D'].map(f => line(f, 0.5, 2))).length, 3);
  assert.deepEqual(mid([line('A', 0.5, 1.95), line('A', 0.5, 2, { id: 'A2' })]), ['A2']);
  assert.deepEqual(mid([line('A', 0.5, 1.7), line('B', 0.5, 2, { rel: { score: 30 } }), line('C', 0.5, 2, { pMarket: 0.2 })]), []);
});

test('con «Más beneficio», la mejor opción puede ser una equilibrada y no se repite en su lista', () => {
  const r = listsOf([line('A', 0.5, 2.1), line('B', 0.5, 2)], 'a', 'value');
  assert.equal(r.top.family, 'A');
  assert.deepEqual(r.mid.map(q => q.family), ['B']);
});

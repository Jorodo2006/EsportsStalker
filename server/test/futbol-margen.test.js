// Probabilidad de la casa sin margen en las recomendaciones de fútbol (marketProb de server/services/football/picks.js)
const test = require('node:test');
const assert = require('node:assert');
const { marketProb } = require('../services/football/picks');

const line = (key, prices) => ({ key, outcomes: Object.entries(prices).map(([id, p]) => ({ id, prices: { Winamax: p } })) });

test('1X2: las tres suman 1', () => {
  const l = line('moneyline|0||', { a: 2.1, x: 3.4, b: 3.6 });
  const s = l.outcomes.reduce((t, o) => t + marketProb(l, o), 0);
  assert.ok(Math.abs(s - 1) < 1e-12);
});

test('doble oportunidad: las tres suman 2 (cada resultado sale en dos), no 1', () => {
  // Con 1X2 a 2,10 / 3,40 / 3,60, la doble oportunidad a 1,30 / 1,35 / 1,75
  const l = line('double|0||', { '1x': 1.3, 12: 1.35, x2: 1.75 });
  const p = Object.fromEntries(l.outcomes.map(o => [o.id, marketProb(l, o)]));
  assert.ok(Math.abs(p['1x'] + p['12'] + p.x2 - 2) < 1e-12);
  // 1X ronda el 73 %; antes salía a la mitad (37 %)
  assert.ok(p['1x'] > 0.7 && p['1x'] < 0.76, String(p['1x']));
});

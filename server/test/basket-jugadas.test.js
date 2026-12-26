// Las jugadas de ESPN como puntos del partido (flowOf): el minuto de cada canasta con cuartos de 12 y de 10 y con prórrogas
const test = require('node:test');
const assert = require('node:assert');
const { flowOf } = require('../services/basket/espn');

const play = (per, clock, a, b) => ({ period: { number: per }, clock: { displayValue: clock }, awayScore: a, homeScore: b });

test('el minuto de cada canasta, también en la prórroga y en el último minuto', () => {
  const f = flowOf('nba', [play(1, '11:30', 2, 0), play(1, '11:00', 2, 0), play(4, '30.0', 100, 100), play(5, '2:30', 103, 100)]);
  assert.strictEqual(f.periodLen, 12);
  assert.deepStrictEqual(f.points.map(p => [p.t, p.a, p.b, p.per]), [[0, 0, 0, 1], [0.5, 2, 0, 1], [47.5, 100, 100, 4], [50.5, 103, 100, 5]]);
});
test('cuartos de 10 minutos en la WNBA y la NBL', () => {
  assert.strictEqual(flowOf('nbl', [play(2, '5:00', 20, 18)]).points[1].t, 15);
  assert.strictEqual(flowOf('wnba', [play(5, '5:00', 80, 82)]).points[1].t, 40);
});
test('sin jugadas no hay gráfico', () => assert.strictEqual(flowOf('nba', []), null));

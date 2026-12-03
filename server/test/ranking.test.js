// Ranking de apostadores (server/services/bets/ranking.js): unidades a stake plano, yield, acierto, el mínimo de apuestas y el
// orden. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { unitsOf, statsOf, bySport, rank, sinceOf, MIN_BETS } = require('../services/bets/ranking');

const bet = (status, odds = 2, extra = {}) => ({ status, odds, stake: 10, cashout: 0, sport: 'basket', ...extra });

test('cada apuesta cuenta 1 unidad, sea cual sea el importe', () => {
  assert.equal(unitsOf(bet('won', 2.5)), 1.5);
  assert.equal(unitsOf(bet('won', 2.5, { stake: 500 })), 1.5);
  assert.equal(unitsOf(bet('lost')), -1);
  assert.equal(unitsOf(bet('halfwon', 3)), 1);
  assert.equal(unitsOf(bet('halflost')), -0.5);
  assert.equal(unitsOf(bet('cashout', 2, { cashout: 15 })), 0.5); // cobra 15 de 10 apostados
  assert.equal(unitsOf(bet('won', 2, { stake: 0 })), 0);
});

test('cifras: unidades, yield, acierto y cuota media', () => {
  const s = statsOf([bet('won', 3), bet('lost'), bet('lost'), bet('won', 2)]);
  assert.deepEqual(s, { n: 4, units: 1, yield: 0.25, hit: 0.5, odds: 2.25 });
  assert.deepEqual(statsOf([]), { n: 0, units: 0, yield: 0, hit: 0, odds: 0 });
});

test('por deporte, de más a menos apuestas', () => {
  const r = bySport([bet('won', 2, { sport: 'tennis' }), bet('lost'), bet('won', 3)]);
  assert.deepEqual(r.map(x => [x.sport, x.n, x.units]), [['basket', 2, 1], ['tennis', 1, 1]]);
});

test(`el ranking: sólo con ${MIN_BETS} apuestas o más, por unidades o por yield`, () => {
  const many = (won, lost, odds = 2) => [...Array(won).fill(0).map(() => bet('won', odds)), ...Array(lost).fill(0).map(() => bet('lost'))];
  const bets = { 1: many(8, 4), 2: many(30, 26), 3: many(3, 0, 5) };
  const users = [{ id: 1, username: 'ana' }, { id: 2, username: 'bea' }, { id: 3, username: 'carlos' }];
  // Las dos con +4 u: a igualdad, primero la de más apuestas; carlos no llega al mínimo
  assert.deepEqual(rank(users, id => bets[id]).map(r => [r.pos, r.username, r.units, r.n]), [[1, 'bea', 4, 56], [2, 'ana', 4, 12]]);
  assert.deepEqual(rank(users, id => bets[id], 'yield').map(r => r.username), ['ana', 'bea']);
});

test('los periodos: 30 y 90 días o siempre', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  assert.equal(sinceOf('30', now), '2026-11-03T12:00:00.000Z');
  assert.equal(sinceOf('90', now), '2026-09-04T12:00:00.000Z');
  assert.equal(sinceOf('all', now), null);
});

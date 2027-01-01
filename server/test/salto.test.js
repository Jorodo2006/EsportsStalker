'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { nbaTip, tipOf } = require('../shared/tip');
const { gameOf } = require('../services/bets/ticket');

test('la NBA empieza 10 minutos después de la hora anunciada', () => {
  assert.strictEqual(nbaTip('2027-01-02T00:00Z'), '2027-01-02T00:10:00.000Z');
  assert.strictEqual(nbaTip('2027-01-01T23:30Z'), '2027-01-01T23:40:00.000Z');
});

test('si ESPN ya ha puesto la hora de verdad, no se suma nada', () => {
  assert.strictEqual(nbaTip('2026-12-17T02:47Z'), null);
  assert.strictEqual(nbaTip('sin hora'), null);
});

test('sin salto aparte, la hora del partido', () => {
  assert.strictEqual(tipOf({ date: 'x' }), 'x');
  assert.strictEqual(tipOf({ date: 'x', tip: 'y' }), 'y');
});

test('una apuesta se enlaza con la hora del salto', () => {
  const g = { id: 'nba:1', league: 'nba', date: '2027-01-02T00:00Z', tip: nbaTip('2027-01-02T00:00Z'), home: { abbr: 'BOS' }, away: { abbr: 'NY' } };
  assert.strictEqual(gameOf('basket', g).start, '2027-01-02T00:10:00.000Z');
});

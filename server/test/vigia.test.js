// Vigía de publicación de líneas (odds/vigia.js): qué es «han salido líneas», qué partido es y cada cuánto se mira. Sin red: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { every, jumped, matchOf, eventOf, pickPeeks } = require('../services/odds/vigia');
const { slotDue } = require('../services/odds/oddspapi-sync');

test('un salto de mercados son líneas nuevas; una más de siempre, no', () => {
  assert.equal(jumped(135, 1020), true);
  assert.equal(jumped(135, 141), false);
  assert.equal(jumped(1000, 1080), false);
  assert.equal(jumped(4, 30), false);
});

test('qué ha pasado con un partido', () => {
  assert.equal(eventOf('winamax', null, 135, true), null); // la primera vez que se mira la lista nada es nuevo
  assert.equal(eventOf('winamax', null, 135, false), 'new');
  assert.equal(eventOf('winamax', 135, 1020, false), 'lines');
  assert.equal(eventOf('winamax', 1020, 1020, false), null);
  assert.equal(eventOf('betway', null, 12, false), null); // sin haberlo visto sin ellas no se sabe cuándo salieron
  assert.equal(eventOf('betway', 0, 12, false), 'lines');
  assert.equal(eventOf('betway', 12, 0, false), null);
});

test('el partido de la app, por equipos y hora', () => {
  const t = Date.parse('2026-12-04T01:00:00Z');
  const m = { a: { name: 'Cleveland Cavaliers', code: 'CLE' }, b: { name: 'Chicago Bulls', code: 'CHI' }, start: new Date(t).toISOString() };
  assert.equal(matchOf({ a: 'Chicago Bulls', b: 'Cleveland Cavaliers', start: t }, [m]), m);
  assert.equal(matchOf({ a: 'Chicago Bulls', b: 'Cleveland Cavaliers', start: t + 72 * 3600e3 }, [m]), null);
  assert.equal(matchOf({ a: 'Miami Heat', b: 'Washington Wizards', start: t }, [m]), null);
});

test('se mira más cuando suelen publicar', () => {
  assert.equal(every('basket', 7 * 60), 5);
  assert.equal(every('basket', 20 * 60), 10);
  assert.equal(every('betway', 7 * 60), 15);
  assert.equal(every('betway', 18 * 60), 60);
});

test('Bet365 de baloncesto: a las 10:15 y a las 16:00, una vez cada una; si se pasa una franja, no se recupera', () => {
  const none = new Set();
  assert.equal(slotDue('basket', 10, 10, none), null);
  assert.equal(slotDue('basket', 10, 15, none), 'morning');
  assert.equal(slotDue('basket', 12, 0, new Set(['morning'])), null);
  assert.equal(slotDue('basket', 16, 0, new Set(['morning'])), 'afternoon');
  assert.equal(slotDue('basket', 17, 0, none), 'afternoon');
  assert.equal(slotDue('basket', 23, 0, new Set(['morning', 'afternoon'])), null);
  assert.equal(slotDue('football', 9, 0, none), 'morning');
});

test('los de Betway rotan: los que llevan más sin mirarse, primero, y sin dirección no se abren', () => {
  const g = (i, seen) => ({ key: `k${i}`, event: String(i), seen, start: new Date(Date.UTC(2026, 11, 3, i)).toISOString() });
  const list = [...Array.from({ length: 8 }, (_, i) => g(i, 1000)), g(20, 0), { ...g(21, 0), event: undefined }];
  const got = pickPeeks(list);
  assert.equal(got.length, 8);
  assert.deepEqual(got[0], { key: 'k20', event: '20' });
  assert.ok(!got.some(x => x.key === 'k21' || x.key === 'k7'));
});

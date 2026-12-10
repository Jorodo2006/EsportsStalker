// Día de cada combate de MMA (withCardDays de server/services/mma/dates.js): la cartelera entera va al día de su combate principal.
// UFC 335 (12-12-2026, Oliveira vs. Lopes): los preliminares a las 23:00 del sábado salían en el sábado y el resto en el domingo,
// y la cartelera del sábado tenía sólo 4 combates. Sin red: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { withCardDays } = require('../services/mma/dates');

const f = (id, date, eventId = '600') => ({ id, org: 'ufc', eventId, event: 'UFC 335: Oliveira vs. Lopes', date });

test('una cartelera de madrugada va entera al día de su combate principal', () => {
  const card = withCardDays([f(1, '2026-12-12T22:00Z'), f(2, '2026-12-13T00:00Z'), f(3, '2026-12-13T02:00Z')]);
  assert.deepEqual(card.map(x => x.day), ['2026-12-13', '2026-12-13', '2026-12-13']);
});

test('dos carteleras distintas guardan cada una su día', () => {
  const [a, b] = withCardDays([f(1, '2026-12-12T22:00Z', '600'), f(2, '2026-12-19T20:00Z', '601')]);
  assert.equal(a.day, '2026-12-12');
  assert.equal(b.day, '2026-12-19');
});

const { cardsOf } = require('../services/mma/cards');

test('cada cartelera con sus combates, su primer y su último combate, por orden de hora', () => {
  const list = withCardDays([
    f(3, '2026-12-13T02:00Z'), f(1, '2026-12-12T22:00Z'), { ...f(2, '2026-12-13T00:00Z'), cancelled: true },
    { ...f(9, '2026-12-11T19:00Z', 'pfl-1'), org: 'pfl', state: 'in' }
  ]);
  const cards = cardsOf(list);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].org, 'pfl');
  assert.equal(cards[0].live, 1);
  const ufc = cards[1];
  assert.equal(ufc.count, 2); // el cancelado no cuenta
  assert.equal(ufc.first, '2026-12-12T22:00Z');
  assert.equal(ufc.last, '2026-12-13T02:00Z');
  assert.equal(ufc.day, '2026-12-13');
});

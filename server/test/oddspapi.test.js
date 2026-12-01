// Cliente de OddsPapi (server/services/odds/oddspapi.js): qué clave usa cada deporte, que la clave nunca salga en un mensaje y
// cómo se reparte el cupo del mes. Sin red: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { keyFor, keysOf, redact, allowance, daysLeft } = require('../services/odds/oddspapi');

const A = '11111111-2222-3333-4444-555555555555', B = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

test('cada deporte usa su clave si la tiene y, si no, la general', () => {
  const env = { ODDSPAPI_KEY: A, ODDSPAPI_KEY_TENNIS: B };
  assert.equal(keyFor('tennis', env), B);
  assert.equal(keyFor('football', env), A);
  assert.equal(keyFor('basket', env), A);
  assert.equal(keyFor('mma', env), A);
  assert.equal(keyFor('football', {}), null);
  assert.equal(keyFor('tennis', { ODDSPAPI_KEY_TENNIS: B }), B);
  assert.equal(keyFor('football', { ODDSPAPI_KEY_TENNIS: B }), null); // el tenis no presta su clave al resto
  assert.equal(keyFor('football', { ODDSPAPI_KEY: `  ${A} \n` }), A);
});

test('las claves distintas, con los deportes de cada una', () => {
  const ks = keysOf({ ODDSPAPI_KEY: A, ODDSPAPI_KEY_TENNIS: B });
  assert.deepEqual(ks.map(k => k.sports), [['football', 'basket', 'mma'], ['tennis']]);
  assert.equal(keysOf({ ODDSPAPI_KEY: A }).length, 1);
  assert.equal(keysOf({}).length, 0);
});

test('la clave nunca sale en un mensaje', () => {
  const msg = `fetch failed https://api.oddspapi.io/v4/odds?tournamentIds=8&apiKey=${A}&bookmaker=bet365.es · key ${B}`;
  const out = redact(msg);
  assert.ok(!out.includes(A) && !out.includes(B), out);
  assert.match(out, /apiKey=\*\*\*&bookmaker=bet365\.es/);
});

test('el cupo se reparte entre los días que faltan, con reserva', () => {
  assert.equal(daysLeft(Date.parse('2026-12-01T10:00:00Z')), 31);
  assert.equal(daysLeft(Date.parse('2026-12-31T23:00:00Z')), 1);
  assert.equal(daysLeft(Date.parse('2027-02-15T00:00:00Z')), 14);
  // 250 − 20 de reserva − 4 gastadas = 226, entre 31 días: 7 al día
  assert.equal(allowance({ limit: 250, usedAtDayStart: 4, now: Date.parse('2026-12-01T10:00:00Z') }), 7);
  // Si se ahorra, el ahorro se reparte: a mitad de mes con 60 gastadas quedan 170 para 17 días: 10 al día
  assert.equal(allowance({ limit: 250, usedAtDayStart: 60, now: Date.parse('2026-12-15T10:00:00Z') }), 10);
  // El último día se puede gastar todo lo que queda salvo la reserva
  assert.equal(allowance({ limit: 250, usedAtDayStart: 200, now: Date.parse('2026-12-31T10:00:00Z') }), 30);
  // Gastado de más: nada, nunca negativo
  assert.equal(allowance({ limit: 250, usedAtDayStart: 240, now: Date.parse('2026-12-20T10:00:00Z') }), 0);
});

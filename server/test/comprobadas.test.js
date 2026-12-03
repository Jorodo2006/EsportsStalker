// Apuestas comprobadas para el ranking (server/services/bets/store.js): qué cambio del usuario hace que una apuesta deje de
// contar, que «resuelta por la app» no se pueda mandar desde el navegador y cuándo una apuesta queda comprobable. Sin base de
// datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { decisive, keepSettled, settledByApp, normalizeBet } = require('../services/bets/store');

const ref = { sport: 'basket', match: 'nba:1', key: 'total|0||220.5', out: 'over', start: '2026-12-03T01:00:00Z' };
const settled = { at: '2026-12-03T04:00:00Z', text: '228 puntos' };
const single = normalizeBet({ id: 'b1', sport: 'basket', event: 'A @ B', market: 'Total', selection: 'Más de 220,5', odds: 1.9, stake: 10, ref });

test('cambiar la cuota, el importe, el resultado o el partido cuenta; las notas, la casa y la fecha no', () => {
  const same = d => decisive(single) === decisive({ ...single, ...d });
  assert.equal(same({ notes: 'otra nota', bookmaker: 'Betway', date: '2026-12-04' }), true);
  for (const d of [{ odds: 2 }, { stake: 20 }, { status: 'won' }, { selection: 'Menos de 220,5' }, { ref: { ...ref, out: 'under' } }]) assert.equal(same(d), false, JSON.stringify(d));
  // Que la resuelva la app (settled) no es un cambio del usuario
  assert.equal(same({ ref: { ...ref, settled } }), true);
});

test('«resuelta por la app» sólo vale si ya estaba guardada así y es el mismo partido y mercado', () => {
  const sent = { ...single, status: 'won', ref: { ...ref, settled } };
  assert.equal(keepSettled(sent, null).ref.settled, undefined); // nueva: lo que manda el navegador no vale
  assert.equal(keepSettled(sent, { ...single, ref: { ...ref } }).ref.settled, undefined); // no estaba resuelta
  const before = { ...single, status: 'won', ref: { ...ref, settled } };
  assert.deepEqual(keepSettled({ ...sent, ref: { ...ref, settled: { at: 'x', text: 'inventado' } } }, before).ref.settled, settled);
  assert.equal(keepSettled({ ...sent, ref: { ...ref, out: 'under', settled } }, before).ref.settled, undefined); // otra selección
});

test('en una combinada, cada selección con lo suyo', () => {
  const leg = (out, s) => ({ event: 'A @ B', selection: out, odds: 1.8, status: s ? 'won' : 'pending', sport: 'basket', ref: { ...ref, out, ...(s ? { settled } : {}) } });
  const combo = normalizeBet({ id: 'c1', stake: 5, legs: [leg('over', true), leg('under', true)] });
  const kept = keepSettled(combo, normalizeBet({ id: 'c1', stake: 5, legs: [leg('over', true), leg('under', false)] }));
  assert.deepEqual(kept.legs.map(l => !!l.ref.settled), [true, false]);
});

test('comprobable: resuelta (no nula) y con todo resuelto por la app', () => {
  assert.equal(settledByApp({ ...single, status: 'won', ref: { ...ref, settled } }), true);
  assert.equal(settledByApp({ ...single, status: 'won', ref }), false); // marcada a mano
  assert.equal(settledByApp({ ...single, status: 'pending', ref: { ...ref, settled } }), false);
  assert.equal(settledByApp({ ...single, status: 'void', ref: { ...ref, settled } }), false);
  assert.equal(settledByApp({ ...single, status: 'won', ref: undefined }), false);
});

// Las líneas de una lectura equivocada de la casa (bets.bad_reads) no cuentan en ninguna medida, y ninguna recomendación se borra ni se cambia
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
// Se apuntan las consultas en vez de hacerlas
const seen = [], db = require('../shared/db');
db.query = async sql => { seen.push(sql); return { rows: [{}], rowCount: 0 }; };
const published = require('../services/bets/published'), predictions = require('../services/bets/predictions');
const { BAD_PREDICTION, BAD_PUBLISHED } = require('../services/bets/bad-reads');

test('el acierto publicado y la simulación las dejan fuera', async () => {
  seen.length = 0;
  await published.report().catch(() => {});
  const real = seen.filter(s => /FROM bets\.published_picks/.test(s)), sim = seen.filter(s => /FROM bets\.predictions/.test(s));
  assert.ok(real.length >= 2 && sim.length);
  assert.ok(real.every(s => s.includes(BAD_PUBLISHED)));
  assert.ok(sim.every(s => s.includes(BAD_PREDICTION)));
});

test('y Acierto del modelo, en todas sus líneas resueltas', async () => {
  seen.length = 0;
  await predictions.report().catch(() => {});
  const done = seen.filter(s => /status IN \('won', 'lost'(, 'void')?\)/.test(s) && !/QUEUE|GROUP BY sport$/.test(s) && !/min\(first_at\)/.test(s));
  assert.ok(done.length >= 2);
  assert.ok(done.every(s => s.includes(BAD_PREDICTION)));
});

test('la migración sólo añade su tabla: no cambia ni borra recomendaciones', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../services/bets/migrations/039_lecturas_erroneas.sql'), 'utf8').replace(/--.*/g, '');
  assert.doesNotMatch(sql, /\b(UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b/i);
  assert.deepEqual([...sql.matchAll(/INSERT INTO (\S+)/g)].map(m => m[1]), ['bets.bad_reads']);
});

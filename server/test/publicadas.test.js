// El acierto de las recomendaciones publicadas (services/bets/published.js): sin cifras hasta cien resueltas y, con ellas, también las malas
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { sum, simulate, chosen, hitOf, tableOf, NEED, BEST, MIN_EV, MIN_REL } = require('../services/bets/published');
const { SKIP_LADDER, FAR_SQL } = require('../services/bets/predictions');
const { modelo } = require('../shared/modelo');

const row = (i, status, over = {}) => ({ match: `nba:${i}`, key: `player|Puntos|j${i}|10.5`, status, price: 2, p: 0.55, ev: 0.03, ...over });
const many = (won, lost) => [...Array.from({ length: won }, (_, i) => row(i, 'won')), ...Array.from({ length: lost }, (_, i) => row(1000 + i, 'lost'))];

test('con menos de cien resueltas no sale ninguna cifra', () => {
  assert.deepEqual(hitOf(sum('x', [])), { measuring: true });
  assert.deepEqual(hitOf(sum('x', many(60, 39))), { measuring: true });
  // Las nulas no cuentan para llegar
  assert.deepEqual(hitOf(sum('x', [...many(60, 39), row(5000, 'void')])), { measuring: true });
});

test('desde cien: acertadas, total, lo esperado y el resultado por unidad, también en negativo', () => {
  const h = hitOf(sum('x', many(45, 55)));
  assert.deepEqual([h.measuring, h.won, h.decided], [false, 45, 100]);
  assert.ok(Math.abs(h.said - 0.55) < 1e-9 && Math.abs(h.roi + 0.1) < 1e-9);
});

test('el margen cuenta por partido: las líneas de uno solo no dan más seguridad', () => {
  const rows = many(30, 30), apart = sum('x', rows), together = sum('x', rows.map((r, i) => ({ ...r, match: `nba:${i % 30 < 15 ? 1 : i % 4}` })));
  assert.ok(together.hi - together.lo > 0 && together.games < apart.games);
  assert.equal(apart.units, 0);
});

test('los grupos: tipo, cuota y valor', () => {
  const t = tableOf([row(1, 'won'), row(2, 'lost', { key: 'team_total|0|a|110.5', price: 1.49, ev: 0.06 }), row(3, 'lost', { key: 'total|0||220.5', price: 3, ev: 0.2 })]);
  assert.deepEqual(t.kind.map(g => g.key), ['Jugador', 'Puntos de equipo', 'Total']);
  assert.deepEqual(t.price.map(g => g.key), ['1,20-1,50', '2-3', 'Más de 3']);
  assert.deepEqual(t.ev.map(g => g.decided), [1, 1, 1]);
});

test('la simulación usa las mismas reglas que lo que se publica', async () => {
  const [v, b] = [await modelo('value'), await modelo('basket-best')];
  assert.deepEqual([MIN_EV, MIN_REL, BEST], [v.MIN_PICK_EV, v.LEAN_REL, b.MAX_BEST]);
  assert.deepEqual(SKIP_LADDER, v.SKIP_LADDER);
  assert.equal(NEED, 100);
});

test('la dudosa (el modelo muy por encima de la casa) no entra en la simulación: se mide aparte', async () => {
  const row = (x, more = {}) => ({ match: 'nba:1', key: `player|Puntos|${x}|10.5`, out: 'over', ev: 0.05, price: 1.9, p: 0.55, p_model: 0.56, p_market: 0.52, rel: 70, ...more });
  const good = row('a'), far = row('b', { p_model: 0.72, p_market: 0.45 }), s = await chosen([good, far]);
  assert.deepEqual([s.picks, s.doubt], [[good], [far]]);
});

test('la misma regla en SQL (FAR_SQL) que en la interfaz (farOver)', async () => {
  const { farOver } = await modelo('value');
  // La expresión sólo lleva ln, least y greatest: se calcula aquí con las mismas cifras
  const js = FAR_SQL.replace(/sport = 'basket'/, 'true').replace(/(\w+) IS NOT NULL/g, '$1 != null').replace(/ AND /g, ' && ').replace(/::float8/g, '').replace(/\bln\(/g, 'Math.log(').replace(/least\(/g, 'Math.min(').replace(/greatest\(/g, 'Math.max(');
  const sql = new Function('p_model', 'p_market', `return ${js}`);
  for (let a = 0; a <= 100; a++) for (let b = 0; b <= 100; b++) assert.equal(sql(a / 100, b / 100), farOver(a / 100, b / 100), `${a} ${b}`);
  assert.equal(sql(null, 0.5), false);
});

test('la simulación elige lo mismo que la ficha', async () => {
  const row = (key, out, ev, more = {}) => ({ match: 'nba:1', key, out, ev, price: 1.9, p: 0.55, p_model: 0.56, p_market: 0.52, rel: 70, ...more });
  const q1 = row('team_total|11|a|26.5', 'over', 0.08), under = row('team_total|0|b|108.5', 'under', 0.04), a = row('player|Puntos|a|10.5', 'over', 0.05);
  const list = [row('total|0||224.5', 'over', 0.11, { price: 3.75, p: 0.296, p_model: 0.3, p_market: 0.27 }), q1, row('team_total|0|b|108.5', 'over', 0.03), under, a, row('player|Rebotes|a|4.5', 'over', 0.04)];
  // El primer cuarto pasa por delante del total, que paga 3,75 con la proyección en contra; una por jugador y una por dirección
  assert.deepEqual(await simulate(list), [q1, a, under]);
  assert.equal((await simulate('abcdefg'.split('').map(x => row(`player|Puntos|${x}|10.5`, 'over', 0.05)))).length, BEST);
});

test('la base de datos no deja cambiar ni borrar una publicada', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../services/bets/migrations/038_publicadas.sql'), 'utf8');
  assert.match(sql, /BEFORE INSERT OR UPDATE OR DELETE ON bets\.published_picks/);
  assert.match(sql, /BEFORE TRUNCATE ON bets\.published_picks/);
});

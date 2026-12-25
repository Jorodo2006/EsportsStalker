// Los cambios de cuota de 24 h ya calculados (recent-cache.js)
const test = require('node:test');
const assert = require('node:assert');
const { recentCache } = require('../services/odds/recent-cache');

const H = 3600e3, T0 = Date.parse('2026-12-25T12:00:00Z'), S = '2026-12-25T17:00:00Z';
const pair = (out, h) => [1.8, 1.9].map((price, i) => ({ book: 'winamax', market_key: 'total|0||220.5', outcome_id: out, price, ts: T0 - (i ? h : h + 30) * H }));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('se lee una vez, también si lo piden varios a la vez', async () => {
  let n = 0;
  const c = recentCache({ now: () => T0, load: async () => { n++; await sleep(5); return pair('over', 1); } });
  await Promise.all([c.get('A|B', S), c.get('A|B', S)]);
  assert.deepStrictEqual(await c.get('A|B', '2026-12-25T17:30:00Z'), pair('over', 1)); // se ha movido la hora: el mismo partido
  assert.equal(n, 1);
  await c.get('A|B', '2026-12-28T17:00:00Z'); // la revancha
  assert.equal(n, 2);
});

test('al cambiar las cuotas se recalcula solo, una vez por lectura aunque llegue en varias páginas', async () => {
  let n = 0;
  const c = recentCache({ now: () => T0, wait: 10, load: async () => pair(`v${++n}`, 1) });
  await c.get('A|B', S);
  c.changed('A|B', S); c.changed('A|B', S);
  assert.equal(c.has('A|B'), false);
  await sleep(40);
  assert.equal(n, 2);
  assert.equal((await c.get('A|B', S))[0].outcome_id, 'v2');
  assert.equal(n, 2);
});

test('lo que se estaba leyendo cuando cambian las cuotas no se guarda', async () => {
  let n = 0;
  const c = recentCache({ now: () => T0, wait: 1000, load: async () => { const v = ++n; await sleep(10); return pair(`v${v}`, 1); } });
  const old = c.get('A|B', S);
  c.changed('A|B', S);
  await old;
  assert.equal(c.has('A|B'), false);
  assert.equal((await c.get('A|B', S))[0].outcome_id, 'v2');
});

test('un cambio deja de salir al cumplir 24 h, los dos precios a la vez', async () => {
  let now = T0;
  const c = recentCache({ now: () => now, load: async () => [...pair('over', 23), ...pair('under', 1)] });
  assert.equal((await c.get('A|B', S)).length, 4);
  now += 2 * H;
  assert.deepStrictEqual(await c.get('A|B', S), pair('under', 1));
});

test('un fallo no se queda guardado, y como mucho se guardan max partidos', async () => {
  let fail = true;
  const c = recentCache({ now: () => T0, max: 2, load: async () => { if (fail) throw new Error('sin base de datos'); return []; } });
  await assert.rejects(c.get('A|B', S));
  fail = false;
  for (const k of ['A|B', 'C|D', 'E|F']) await c.get(k, S);
  assert.deepStrictEqual(['A|B', 'C|D', 'E|F'].map(c.has), [false, true, true]);
});

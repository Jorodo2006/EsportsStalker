// La caché de baloncesto: lo de un partido en juego no se sirve caducado (el boxscore iba siempre una vuelta por detrás del marcador)
const test = require('node:test');
const assert = require('node:assert');
const db = require.resolve('../shared/db');
require.cache[db] = { id: db, filename: db, loaded: true, exports: { query: async () => ({ rows: [] }) } };
const { remember } = require('../services/basket/cache');

const live = v => v.state === 'in', wait = ms => new Promise(r => setTimeout(r, ms));
async function twice(key, state) {
  let n = 0;
  const read = () => remember(key, 20, async () => ({ state, n: ++n }), { live });
  assert.strictEqual((await read()).n, 1);
  assert.strictEqual((await read()).n, 1); // dentro del plazo, lo guardado: ni una petición más
  await wait(40);
  return (await read()).n;
}
test('en juego, lo caducado se espera a lo nuevo', async () => assert.strictEqual(await twice('en-juego', 'in'), 2));
test('terminado o por jugar, se sirve lo caducado y se renueva por detrás', async () => assert.strictEqual(await twice('final', 'post'), 1));

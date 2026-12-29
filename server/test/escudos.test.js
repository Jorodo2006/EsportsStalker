// Los escudos guardados en nuestro servidor (shared/escudos.js): de dónde se bajan, qué se guarda y qué pasa si la fuente no los tiene
const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const { crests, parse, WIDTHS } = require('../shared/escudos');

const ESPN = 'https://a.espncdn.com/i/teamlogos/soccer/500/', DARK = ESPN.replace('/500/', '/500-dark/');
const file = (url, w) => `${Buffer.from(url).toString('base64url')}.${w}.webp`;

// Una tabla de mentira, con lo justo para estas consultas
function setup(answer) {
  const rows = [], asked = [];
  const query = async (sql, p = []) => {
    if (sql.includes('count(DISTINCT')) return { rows: [{ n: new Set(rows.map(r => r.url)).size }] };
    if (sql.startsWith('SELECT w')) return { rows: rows.filter(r => r.url === p[0] && [p[1], 0].includes(r.w)).sort((a, b) => b.w - a.w).slice(0, 1) };
    if (sql.startsWith('SELECT DISTINCT')) return { rows: rows.filter(r => p[0].includes(r.url)) };
    if (sql.includes('unnest')) p[1].forEach((w, i) => rows.push({ url: p[0], w, data: p[2][i], t: new Date() }));
    else if (sql.startsWith('INSERT')) rows.push({ url: p[0], w: 0, data: null, t: new Date() });
    return { rows: [] };
  };
  const fetch = async url => { asked.push(url); return answer(url); };
  return { rows, asked, ...crests('football', { query, fetch }) };
}
const png = () => sharp({ create: { width: 500, height: 400, channels: 4, background: '#c00' } }).png().toBuffer();
const reply = (status, body) => ({ status, ok: status === 200, arrayBuffer: async () => body });
async function ask(c, name) {
  const out = {};
  await c.route[2]({ params: { file: name }, res: { writeHead: (code, headers) => Object.assign(out, { code, headers }), end: b => { out.body = b; } } });
  return out;
}

test('sólo vale lo que es un escudo de los nuestros y a un ancho de los que se usan', () => {
  assert.deepEqual(parse('football', file(ESPN + '83.png', 96)), { url: ESPN + '83.png', w: 96 });
  assert.equal(parse('football', file(ESPN + '83.png', 97)), null);
  for (const bad of ['http://127.0.0.1:4003/internal/settings', 'https://a.espncdn.com/i/teamlogos/soccer/500/../../x.png', 'https://a.espncdn.com.malo.com/i/teamlogos/soccer/500/83.png', ESPN + '83.png?x=1']) assert.equal(parse('football', file(bad, 96)), null, bad);
  assert.equal(parse('basket', file(ESPN + '83.png', 96)), null);
  assert.ok(parse('basket', file('https://media-cdn.cortextech.io/1dU3/ab/c-1.png', 320)));
});

test('se baja una vez, aunque lo pidan varios a la vez, y se guarda en WebP a todos los anchos', async () => {
  const body = await png(), c = setup(async () => reply(200, body));
  const [a, b] = await Promise.all([ask(c, file(ESPN + '83.png', 96)), ask(c, file(ESPN + '83.png', 320))]);
  assert.deepEqual([a.code, b.code, a.headers['Content-Type']], [200, 200, 'image/webp']);
  assert.match(a.headers['Cache-Control'], /max-age=2592000/);
  assert.deepEqual([(await sharp(a.body).metadata()).width, (await sharp(b.body).metadata()).height], [96, 256]);
  await ask(c, file(ESPN + '83.png', 40));
  assert.equal(c.asked.length, 1);
  assert.deepEqual(c.rows.map(r => r.w), WIDTHS);
});

test('sin versión para fondo oscuro, la normal; sin ninguna, 204 y no se insiste', async () => {
  const body = await png(), c = setup(async u => (u.includes('/500-dark/') || u.includes('999') ? reply(404) : reply(200, body)));
  assert.equal((await ask(c, file(DARK + '92.png', 320))).code, 200);
  assert.deepEqual(c.asked, [DARK + '92.png', ESPN + '92.png']);
  assert.equal((await ask(c, file(ESPN + '999.png', 64))).code, 204);
  assert.equal((await ask(c, file(ESPN + '999.png', 96))).code, 204);
  assert.equal(c.asked.length, 3);
});

test('si la fuente falla no se guarda nada: ese lo pide el navegador, y a la siguiente se vuelve a probar', async () => {
  const body = await png(); let up = false;
  const c = setup(async () => (up ? reply(200, body) : reply(503)));
  const r = await ask(c, file(ESPN + '83.png', 64));
  assert.deepEqual([r.code, r.headers.Location, r.headers['Cache-Control'], c.rows.length], [302, ESPN + '83.png', 'no-store', 0]);
  up = true;
  assert.equal((await ask(c, file(ESPN + '83.png', 64))).code, 200);
});

test('preparar los de estos días sólo baja los que faltan, también los de fondo oscuro', async () => {
  const body = await png(), c = setup(async () => reply(200, body));
  assert.equal(await c.prepare([ESPN + '83.png', ESPN + '83.png', '', 'https://otra.web/x.png']), 2);
  assert.equal(await c.prepare([ESPN + '83.png']), 0);
  assert.deepEqual(c.asked, [ESPN + '83.png', DARK + '83.png']);
});

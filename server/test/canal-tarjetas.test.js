// Tarjetas del canal de Telegram (server/services/bets/canal/tarjetas.js y bloque.js): cómo se parte la línea de la selección, los
// «Últimos 10» (tienen que dar lo mismo que la app, last10 de scanLine en src/lib/basket-model.ts) y que cada tipo de tarjeta se pinta.
// Sin base de datos, Telegram ni red: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { render, partesDe } = require('../services/bets/canal/tarjetas');
const { ultimos } = require('../services/bets/canal/bloque');

test('la línea de la selección se parte como en la tarjeta de la app', () => {
  // la de una recomendación
  assert.deepEqual(partesDe('Black: más de 19,5 pts + reb', 'Anthony Black'), { linea: 'Más de 19,5', que: 'pts + reb' });
  // apuntada a mano: el mercado delante, con el jugador, y la cifra con punto
  assert.deepEqual(partesDe('Rebotes · Jalen Brunson: Menos de 5.5', 'Jalen Brunson'), { linea: 'Menos de 5,5', que: 'rebotes' });
  assert.deepEqual(partesDe('Más de 2,5 goles'), { linea: 'Más de 2,5', que: 'goles' });
  // sólo la línea, con el jugador delante: no se repite su nombre debajo
  assert.deepEqual(partesDe('LeBron James: Más de 24.5', 'LeBron James'), { linea: 'Más de 24,5', que: '' });
  // lo que no es de más o menos, entero
  assert.deepEqual(partesDe('Gana Topuria por KO'), { grande: 'Gana Topuria por KO' });
});

test('«Últimos 10»: los 10 últimos sin pretemporada, por el lado de la apuesta', () => {
  const pts = v => ({ pts: v, type: 'reg' });
  // del más reciente al más antiguo, como los da el servicio de baloncesto
  const games = [pts(30), { pts: 40, type: 'pre' }, pts(20), pts(25), pts(10), pts(26), pts(24), pts(24.5), pts(31), pts(12), pts(28), pts(50)];
  const f = g => g.pts;
  // sin el de pretemporada, los 10 primeros: 30 20 25 10 26 24 24,5 31 12 28 (el 50 se queda fuera)
  assert.deepEqual(ultimos(games, f, 24.5, 'over'), { n: 10, won: 5, lado: 'over', linea: 24.5 });
  // en el «menos», la línea justa no cuenta como pasada
  assert.deepEqual(ultimos(games, f, 24.5, 'under'), { n: 10, won: 4, lado: 'under', linea: 24.5 });
  // un novato con menos partidos: los que tenga
  assert.deepEqual(ultimos(games.slice(0, 3), f, 24.5, 'over'), { n: 2, won: 1, lado: 'over', linea: 24.5 });
  assert.equal(ultimos([], f, 24.5, 'over'), null);
  assert.equal(ultimos(games, f, NaN, 'over'), null);
  assert.equal(ultimos(games, f, 24.5, 'home'), null);
});

const PNG = b => Buffer.isBuffer(b) && b.length > 1000 && b.readUInt32BE(0) === 0x89504e47;

test('se pintan todas las tarjetas, con el bloque de color y sin él', async () => {
  const base = { sport: 'basket', liga: 'NBA', seleccion: 'Black: más de 19,5 pts + reb', cuota: 2.7, stake: 1.5, jugador: 'Anthony Black', partido: 'Lakers @ Magic', cuando: 'Jueves 4 de diciembre · 01:30' };
  // sin colores (turquesa oscuro), sin fiabilidad ni «Últimos 10»
  assert.ok(PNG(await render('pronostico', base)));
  // con el bloque de bloque.js
  assert.ok(PNG(await render('pronostico', { ...base, fiab: 72, color: '#351659', barra: '#b48be6', ultimos: { n: 10, won: 7, lado: 'over', linea: 19.5 } })));
  // de los dos equipos, cada mitad de su color
  assert.ok(PNG(await render('pronostico', { ...base, sport: 'football', seleccion: 'Más de 2,5 goles', jugador: '', color: '#3a3a42', color2: '#4a0f2c', barra: '#d5d5db' })));
  // tenis: el cartel de la pista, sin fotos (iniciales) y con un nombre largo; y uno de los dos (sin elegido) y sin superficie
  const pista = { a: { nombre: 'Alejandro Davidovich Fokina', corto: 'A. Davidovich Fokina', rank: 18 }, b: { nombre: 'Jannik Sinner', rank: 2 }, elegido: 'a', ronda: 'Final' };
  assert.ok(PNG(await render('pronostico', { ...base, sport: 'tennis', seleccion: 'Gana Davidovich Fokina', color: '#833a1d', suelo: '#ad522e', barra: '#eb9a74', ultimos: { n: 10, won: 6, lado: 'gana' }, pista })));
  assert.ok(PNG(await render('pronostico', { ...base, sport: 'tennis', seleccion: 'Más de 22,5 juegos', pista: { ...pista, elegido: null, ronda: null } })));
  assert.ok(PNG(await render('pronostico', { ...base, cuota: 4.1, stake: 1, piernas: [{ sport: 'basket', partido: 'A @ B', seleccion: 'X', cuota: 2 }, { sport: 'mma', partido: 'C vs D', seleccion: 'Y', cuota: 2.05 }] })));
  assert.ok(PNG(await render('resultado', { estado: 'acertada', sport: 'basket', liga: 'NBA', seleccion: 'X', partido: 'A @ B', cuota: 2, stake: 1, u: 1 })));
  assert.ok(PNG(await render('resumen', { periodo: 'Semana', titulo: 'Resumen semanal', r: { picks: 3, ganadas: 2, perdidas: 1, nulas: 0, u: 1.2, yield: 40, acierto: 66.7, curva: [0, 1, 0, 1.2] } })));
});

// shared/recorte.js: el fondo blanco de las fotos de perfil (SofaScore, subidas) se quita para que vayan sobre oscuro, en las tarjetas y
// en la app (las sirven así tenis, fútbol y MMA)
const { quitar, sinFondo, paraServir } = require('../shared/recorte');
const sharp = require('sharp');
// w x h en blanco, con un cuadrado oscuro (la cara) y dentro un hueco blanco (la camiseta) rodeado de su contorno
function foto(w, h, pintar) {
  const d = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = pintar(x, y);
    if (c) { const i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] ?? 255; }
  }
  return d;
}
const alfa = (d, w, x, y) => d[(y * w + x) * 4 + 3];

test('quita el blanco que toca el borde y deja la camiseta blanca de dentro', () => {
  const w = 40, h = 40;
  const d = foto(w, h, (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30 ? (x >= 15 && x < 25 && y >= 15 && y < 25 ? null : [120, 80, 60]) : null));
  assert.equal(quitar(d, w, h), true);
  assert.equal(alfa(d, w, 0, 0), 0);      // fondo
  assert.equal(alfa(d, w, 5, 20), 0);
  assert.equal(alfa(d, w, 12, 12), 255);  // la cara
  assert.equal(alfa(d, w, 20, 20), 255);  // el blanco de dentro, rodeado: no es fondo
});

test('la de SofaScore: esquinas transparentes y aro gris, todo fuera', () => {
  const w = 60, h = 60, c = 29.5;
  const d = foto(w, h, (x, y) => {
    const r = Math.hypot(x - c, y - c);
    if (r > 30) return [0, 0, 0, 0];
    if (r > 28.5) return [230, 230, 230];   // el aro
    if (Math.abs(x - c) < 10 && y > 12) return [150, 110, 90];
    return null;
  });
  assert.equal(quitar(d, w, h), true);
  assert.equal(alfa(d, w, 30, 1), 0);     // el aro
  assert.equal(alfa(d, w, 10, 30), 0);    // el blanco de dentro del círculo
  assert.equal(alfa(d, w, 30, 40), 255);  // el jugador
});

// Algunas de SofaScore ya vienen sin fondo y sólo traen el aro, oscuro y casi transparente: también se quita (su sombra dibujaba un
// círculo detrás de la cabeza en la cabecera de la ficha)
test('la de SofaScore ya sin fondo: se quita el aro y el jugador queda igual', () => {
  const w = 60, h = 60, c = 29.5;
  const d = foto(w, h, (x, y) => {
    const r = Math.hypot(x - c, y - c);
    if (r > 29) return [0, 0, 0, 0];
    if (r > 28) return [0, 0, 0, 20];        // el aro, casi transparente
    if (Math.abs(x - c) < 10 && y > 12) return [150, 110, 90];
    return [0, 0, 0, 0];                      // sin fondo
  });
  assert.equal(quitar(d, w, h), true);
  assert.equal(alfa(d, w, 30, 1), 0);     // el aro
  assert.equal(alfa(d, w, 30, 40), 255);  // el jugador
});

test('una foto con su propio fondo (de color, de un partido) o casi toda blanca no se toca', () => {
  const w = 30, h = 30;
  const conFondo = foto(w, h, (x, y) => [40 + x, 90, 60 + y]);
  assert.equal(quitar(conFondo, w, h), false);
  const blanca = foto(w, h, (x, y) => (x === 15 && y === 15 ? [0, 0, 0] : null));
  assert.equal(quitar(blanca, w, h), false);
});

test('sinFondo devuelve lo mismo si no es una imagen en data URI', async () => {
  assert.equal(await sinFondo(null), null);
  assert.equal(await sinFondo('https://a.espncdn.com/x.png'), 'https://a.espncdn.com/x.png');
});

// Blanca con un cuadrado de color en medio (el jugador), en PNG
const conFondoBlanco = () => sharp({ create: { width: 60, height: 60, channels: 3, background: '#ffffff' } })
  .composite([{ input: { create: { width: 30, height: 40, channels: 3, background: '#8a5a3c' } }, left: 15, top: 20 }]).png().toBuffer();
const pixel = async (buf, x, y) => { const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)]; };

test('paraServir: sin el fondo blanco, en WebP; la que tiene su propio fondo, tal cual', async () => {
  const png = await conFondoBlanco();
  const r = await paraServir(png, 'image/png');
  assert.equal(r.mime, 'image/webp');
  assert.equal((await pixel(r.buf, 2, 2))[3], 0);      // el fondo
  assert.equal((await pixel(r.buf, 30, 40))[3], 255);  // el jugador
  const color = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#3c6e4a' } }).jpeg().toBuffer();
  const igual = await paraServir(color, 'image/jpeg');
  assert.equal(igual.mime, 'image/jpeg');
  assert.ok(igual.buf.equals(color));
});

// resvg no pinta WebP: la tarjeta salía sin la cara con una de SofaScore en WebP que no tenía blanco que quitar
test('sinFondo: a la tarjeta siempre le llega PNG o JPEG, nunca WebP', async () => {
  const webp = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#3c6e4a' } }).webp().toBuffer();
  assert.match(await sinFondo(`data:image/webp;base64,${webp.toString('base64')}`), /^data:image\/png;base64,/);
  const conBlanco = (await conFondoBlanco()).toString('base64');
  assert.match(await sinFondo(`data:image/png;base64,${conBlanco}`), /^data:image\/png;base64,/);
  const jpeg = `data:image/jpeg;base64,${(await sharp({ create: { width: 40, height: 40, channels: 3, background: '#3c6e4a' } }).jpeg().toBuffer()).toString('base64')}`;
  assert.equal(await sinFondo(jpeg), jpeg);
});

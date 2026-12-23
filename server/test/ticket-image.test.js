'use strict';
// La captura preparada para el OCR: el signo del hándicap que Tesseract se come, el fondo oscuro y las rayas (services/bets/ticket-image.js)
const test = require('node:test');
const assert = require('node:assert');
const { signIn, clean, letterOf } = require('../services/bets/ticket-image');

// Un dibujo con # → imagen en gris (tinta 0, papel 255)
const draw = rows => { const w = Math.max(...rows.map(r => r.length)); return { w, h: rows.length, g: Uint8Array.from(rows.flatMap(r => [...r.padEnd(w)].map(c => (c === '#' ? 0 : 255)))) }; };
const FOUR = ['        ##', '       ###', '      ####', '     ## ##', '    ##  ##', '   ##   ##', '  ##    ##', '  #########', '  #########', '        ##', '        ##', '        ##'];
const sign = rows => { const i = draw(rows); return signIn(i, 0, i.w - 1, 0, i.h - 1); };

test('signo del hándicap: «-» y «+» aunque Tesseract no los lea, y nada delante de un 4 a secas', () => {
  assert.strictEqual(sign(FOUR), '');
  assert.strictEqual(sign(FOUR.map((r, y) => (y === 6 || y === 7 ? '#####' : '     ') + r)), '-');
  assert.strictEqual(sign(FOUR.map((r, y) => (y === 6 || y === 7 ? '########' : y >= 3 && y <= 10 ? '   ##   ' : '        ') + r)), '+');
  assert.strictEqual(sign(['##########', '##########', '       ##', '      ##', '     ##', '    ##', '   ##', '   ##', '  ##', '  ##']), '');
});

test('limpiar: texto claro sobre fondo oscuro sale oscuro sobre blanco, y las rayas largas desaparecen', () => {
  const w = 400, h = 200, g = new Uint8Array(w * h).fill(50);
  for (let x = 20; x < 380; x++) g[100 * w + x] = 230; // una raya
  for (let k = 0; k < 30; k++) for (let y = 40; y < 54; y++) for (let x = 0; x < 3; x++) g[y * w + 20 + k * 11 + x] = 240; // letras
  const c = clean({ w, h, g }, 400, 14);
  assert.strictEqual(c.g[45 * w + 21], 0);
  assert.strictEqual(c.g[150 * w + 200], 255);
  assert.strictEqual(c.g[100 * w + 200], 255);
  assert.ok(Math.abs(letterOf({ w, h, g }) * w - 14) < 1);
});

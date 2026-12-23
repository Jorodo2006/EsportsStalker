'use strict';
// La captura de un ticket, preparada para el OCR (ocr.js): en gris, el texto siempre oscuro sobre claro (las casas usan fondo oscuro), a un
// ancho en el que las letras quedan del tamaño que mejor lee Tesseract y sin las rayas y los recuadros («Cantidad», las burbujas de «Crear
// apuesta»), que se comían la cuota o la línea de al lado. Sin librerías nuevas: resvg, que ya pinta las tarjetas del canal, abre la imagen
const { Resvg } = require('@resvg/resvg-js');

function sizeOf(buf) {
  if (buf[0] === 0x89) return [buf.readUInt32BE(16), buf.readUInt32BE(20), 'png'];
  if (buf[0] === 0xff) {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5), 'jpeg'];
      if (m === 0xff || (m >= 0xd0 && m <= 0xd9)) { i += m === 0xff ? 1 : 2; continue; }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

// → { w, h, g } en gris, a tamaño natural
function grayOf(buf) {
  const s = sizeOf(buf);
  if (!s || s[0] * s[1] > 24e6) return null;
  const [w, h, type] = s;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}"><image width="${w}" height="${h}" xlink:href="data:image/${type};base64,${buf.toString('base64')}"/></svg>`;
  const img = new Resvg(svg, { background: '#fff', font: { loadSystemFonts: false } }).render(), px = img.pixels;
  const g = new Uint8Array(img.width * img.height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
  return { w: img.width, h: img.height, g };
}

// Reducir haciendo la media de cada zona (sin perder trazos finos)
function shrink({ w, h, g }, width) {
  if (width >= w) return { w, h, g };
  const k = w / width, H = Math.round(h / k), mid = new Float32Array(width * h), out = new Uint8Array(width * H);
  for (let x = 0; x < width; x++) {
    const a = x * k, b = Math.min(w, a + k);
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let i = Math.floor(a); i < b; i++) s += g[y * w + i] * (Math.min(b, i + 1) - Math.max(a, i));
      mid[y * width + x] = s / (b - a);
    }
  }
  for (let y = 0; y < H; y++) {
    const a = y * k, b = Math.min(h, a + k);
    for (let x = 0; x < width; x++) {
      let s = 0;
      for (let i = Math.floor(a); i < b; i++) s += mid[i * width + x] * (Math.min(b, i + 1) - Math.max(a, i));
      out[y * width + x] = s / (b - a);
    }
  }
  return { w: width, h: H, g: out };
}

// El fondo de cada zona (la mediana de su cuadro) queda en blanco y el texto, más claro o más oscuro que él, en negro
function flatten({ w, h, g }, cell) {
  const cw = Math.ceil(w / cell), ch = Math.ceil(h / cell), bg = new Float32Array(cw * ch), hist = new Uint32Array(256);
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    hist.fill(0); let n = 0;
    for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y++) for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x++) { hist[g[y * w + x]]++; n++; }
    let s = 0, v = 0; while (v < 255 && (s += hist[v]) < n / 2) v++;
    bg[cy * cw + cx] = v;
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = bg[Math.floor(y / cell) * cw + Math.floor(x / cell)], d = Math.abs(g[y * w + x] - b);
    out[y * w + x] = 255 - Math.min(255, d * 255 / Math.max(70, (b > 128 ? b : 255 - b) * 0.75));
  }
  return { w, h, g: out };
}

// Fuera las rayas: tramos oscuros largos y finos, de lado o de arriba abajo, más largos que cualquier letra
function noLines({ w, h, g }, len, thick) {
  const out = Uint8Array.from(g), dark = 185;
  const pass = (n, m, at) => {
    for (let i = 0; i < n; i++) for (let j = 0, s = -1; j <= m; j++) {
      const on = j < m && g[at(i, j)] < dark;
      if (on && s < 0) s = j;
      if (on || s < 0) continue;
      if (j - s >= len) {
        // Fina: a los dos lados, casi todo claro
        let a = 0, b = 0;
        for (let q = s; q < j; q++) { if (i - thick < 0 || g[at(i - thick, q)] >= dark) a++; if (i + thick >= n || g[at(i + thick, q)] >= dark) b++; }
        if (a > (j - s) * 0.8 && b > (j - s) * 0.8) for (let q = s; q < j; q++) for (const e of [-1, 0, 1]) if (i + e >= 0 && i + e < n) out[at(i + e, q)] = 255;
      }
      s = -1;
    }
  };
  pass(h, w, (y, x) => y * w + x);
  pass(w, h, (x, y) => y * w + x);
  return { w, h, g: out };
}

const pgm = ({ w, h, g }) => Buffer.concat([Buffer.from(`P5\n${w} ${h}\n255\n`), Buffer.from(g)]);

// width: a qué ancho se lee (el suyo si es más pequeña); letter: lo alta que es la letra a ese ancho. → { w, h, g }, con el fondo en blanco y
// sin rayas (las zonas del fondo y lo que es una raya van con la letra)
function clean(gray, width, letter = width / 57) {
  const s = shrink(gray, Math.min(width, gray.w)), px = letter * s.w / width;
  return noLines(flatten(s, Math.max(12, Math.round(px * 3.5))), Math.max(16, Math.round(px * 3.4)), Math.max(3, Math.round(px * 0.32)));
}
// Para leerla con la letra a tantos píxeles de alto (letter), que es lo que decide si Tesseract acierta
const cleanAt = (gray, part, letter) => clean(gray, Math.round(letter / part), letter);

// Lo alta que es la letra (la mediana de las manchas de tinta con forma de letra), como parte del ancho de la imagen: una captura del móvil y
// la pantalla entera del ordenador con el cupón en una esquina no se pueden leer al mismo ancho
function letterOf(gray) {
  const { w, h, g } = clean(gray, 1600), seen = new Uint8Array(w * h), stack = [], hs = [];
  for (let i = 0; i < g.length; i++) {
    if (g[i] >= 128 || seen[i]) continue;
    let l = w, r = 0, t = h, b = 0, n = 0;
    seen[i] = 1; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
      n++; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < g.length && !seen[q] && g[q] < 128) { seen[q] = 1; stack.push(q); }
    }
    const W = r - l + 1, H = b - t + 1;
    if (H >= 6 && H <= 90 && W >= 2 && W <= H * 1.8 && n > W * H * 0.2) hs.push(H);
  }
  return hs.length < 20 ? null : hs.sort((a, b) => a - b)[hs.length >> 1] / w;
}

// El signo de un hándicap («Raptors -4,5»), que Tesseract se come casi siempre (a veces lo mete en el recuadro del «4»). Se mira la tinta que hay
// detrás de la palabra: si empieza con una raya fina a media altura, es «-»; si a la raya la cruza un trazo y sigue, «+». x0: donde acaba la palabra; x1, y0,
// y1: hasta dónde llega la cifra
function signIn({ w, g }, x0, x1, y0, y1) {
  const H = y1 - y0 + 1;
  if (H < 8) return '';
  // De cada columna, de dónde a dónde hay tinta
  const cols = [];
  for (let x = x0; x <= x1; x++) {
    let t = -1, b = -1;
    for (let y = y0; y <= y1; y++) if (g[y * w + x] < 120) { if (t < 0) t = y; b = y; }
    cols.push(t < 0 ? null : { h: (b - t + 1) / H, mid: ((t + b) / 2 - y0) / H });
  }
  const thin = c => !!c && c.h <= 0.27 && c.mid > 0.35 && c.mid < 0.8;
  let i = cols.findIndex(Boolean), n = 0;
  if (i < 0) return '';
  while (thin(cols[i])) { i++; n++; }
  if (n < Math.max(2, H * 0.12)) return '';
  // El trazo de arriba abajo del «+»: estrecho, menos alto que la cifra y con otro trozo de raya detrás
  // y centrado en la raya (el «4» también tiene raya y trazo, pero sube sólo hacia arriba)
  let k = i;
  while (cols[k] && !thin(cols[k]) && cols[k].h < 0.85) k++;
  const mid = cols[i - 1].mid;
  if (k > i && k - i <= H * 0.3 && thin(cols[k]) && cols.slice(i, k).every(c => Math.abs(c.mid - mid) < 0.1)) return '+';
  // La punta del «4» también empieza fina, pero es corta
  return n >= H * 0.24 ? '-' : '';
}
// El texto de la página (blocks de tesseract.js) con esos signos puestos
function textOf(page, img) {
  const lines = (page.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
  if (!lines.length) return page.text;
  return lines.map(l => l.words.map((x, i) => {
    const prev = l.words[i - 1];
    return prev && /^\d{1,2}([.,]\d)?$/.test(x.text) && /^\p{Lu}\p{L}{2}/u.test(prev.text) ? signIn(img, prev.bbox.x1 + 2, x.bbox.x1, x.bbox.y0, x.bbox.y1) + x.text : x.text;
  }).join(' ')).join('\n');
}

module.exports = { grayOf, clean, cleanAt, letterOf, pgm, signIn, textOf };

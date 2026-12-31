'use strict';
// Las fotos de perfil sin su fondo blanco, para que vayan sobre oscuro: desde el 31-12-2026 todas, en la app y en las tarjetas de
// Telegram, con el aspecto de la tarjeta de Telegram (decisión de Hugo). Las de SofaScore traen al jugador sobre blanco puro, ya en un
// círculo con un aro gris y transparente fuera; las subidas a mano suelen ser igual. Se quita sólo el blanco liso que toca el borde
// (relleno desde fuera), así que una camiseta blanca rodeada de su contorno no se toca, y el borde del pelo queda a medias, sin el halo
// claro. Las de ESPN ya vienen recortadas (apaisadas, fondo transparente) y las que tienen su propio fondo (de color, de un partido) no
// cambian. Si algo falla, la foto tal cual.
// - paraServir: la que sirven tenis, fútbol y MMA (/api/<deporte>/foto/…), en WebP, que pesa poco.
// - sinFondo: la de las tarjetas del canal (data: URI), siempre en PNG o JPEG, porque resvg no pinta WebP: la tarjeta salía sin la cara.
const crypto = require('crypto');
const sharp = require('sharp');

const BLANCO = 238;   // desde aquí, en los tres canales, es fondo
const SIN_COLOR = 16; // diferencia máxima entre canales para que sea blanco y no un color claro
const SUAVE = 190;    // de aquí a BLANCO, el borde queda a medias
const LADO = 400;     // en la tarjeta salen a 266 px como mucho; las de SofaScore son de 150
// La última cifra de ?v= de las fotos que servimos es la forma en que salen (paraServir). El navegador las guarda 7 días sin volver a
// preguntar (immutable): si cambia lo que hace paraServir, súbela, o seguirá enseñando las de antes
const FORMATO = 2;
const versionDe = fecha => `${new Date(fecha).getTime()}${FORMATO}`;

// La imagen sin el fondo blanco, en RGBA crudo ({ data, info }), o null si no hay nada que quitar (o es un recorte de ESPN)
async function recortar(buf) {
  const img = sharp(buf);
  const md = await img.metadata();
  if (md.width > md.height * 1.15) return null; // apaisada: un recorte de ESPN
  const { data, info } = await img.resize({ width: LADO, height: LADO, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return quitar(data, info.width, info.height) ? { data, info } : null;
}
const crudo = ({ data, info }) => sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });

// Para las tarjetas del canal: un data: URI en PNG (o el JPEG o PNG tal cual, si no había nada que quitar)
const cacheUri = new Map();
async function sinFondo(uri) {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(uri || '');
  if (!m) return uri;
  if (cacheUri.has(uri)) return cacheUri.get(uri);
  let sale = uri;
  try {
    const buf = Buffer.from(m[2], 'base64');
    const r = await recortar(buf);
    const png = r ? await crudo(r).png().toBuffer() : /^image\/(png|jpe?g)$/i.test(m[1]) ? null : await sharp(buf).png().toBuffer();
    if (png) sale = `data:image/png;base64,${png.toString('base64')}`;
  } catch (_) { sale = uri; }
  if (cacheUri.size > 100) cacheUri.delete(cacheUri.keys().next().value);
  cacheUri.set(uri, sale);
  return sale;
}

// Para servirla: { buf, mime }, en WebP si se ha quitado algo; si no, la guardada tal cual. Se recuerdan las últimas por su huella
const servidas = new Map();
async function paraServir(imagen, mime) {
  const buf = Buffer.from(imagen);
  const k = crypto.createHash('sha1').update(buf).digest('hex');
  if (servidas.has(k)) return servidas.get(k);
  let sale = { buf, mime };
  try {
    const r = await recortar(buf);
    if (r) sale = { buf: await crudo(r).webp({ quality: 90 }).toBuffer(), mime: 'image/webp' };
  } catch (_) { sale = { buf, mime }; }
  if (servidas.size > 400) servidas.delete(servidas.keys().next().value);
  servidas.set(k, sale);
  return sale;
}

// Cambia data (RGBA) y dice si ha quitado algo. Puro, para las pruebas
function quitar(data, w, h) {
  let aro = 0;
  const n = w * h;
  const a = i => data[i * 4 + 3];
  const min = i => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const max = i => Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  // La de SofaScore: esquinas transparentes y un aro gris; el aro se va con el círculo, que es lo que se ve en la tarjeta. Algunas ya
  // vienen sin fondo y sólo traen el aro, oscuro y casi transparente: quitarlo también cuenta, que en la cabecera de la ficha su sombra
  // dibujaba un círculo detrás de la cabeza
  if (a(0) < 20 && a(w - 1) < 20 && a((h - 1) * w) < 20 && a(n - 1) < 20) {
    const cx = (w - 1) / 2, cy = (h - 1) / 2, r = Math.min(w, h) / 2 * 0.93;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4 + 3;
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r && data[i]) { data[i] = 0; aro++; }
    }
  }
  const fondo = i => a(i) < 20 || (min(i) >= BLANCO && max(i) - min(i) <= SIN_COLOR);
  const visto = new Uint8Array(n);
  const pila = [];
  const meter = i => { if (!visto[i] && fondo(i)) { visto[i] = 1; pila.push(i); } };
  for (let x = 0; x < w; x++) { meter(x); meter((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { meter(y * w); meter(y * w + w - 1); }
  while (pila.length) {
    const i = pila.pop(), x = i % w;
    if (x > 0) meter(i - 1);
    if (x < w - 1) meter(i + 1);
    if (i >= w) meter(i - w);
    if (i < n - w) meter(i + w);
  }
  let opacos = 0, quitados = 0;
  for (let i = 0; i < n; i++) if (a(i) >= 20) { opacos++; if (visto[i]) quitados++; }
  // nada blanco que quitar, o casi todo blanco (una foto rara): sólo el aro, si lo había
  if (!opacos || quitados < opacos * 0.04 || quitados > opacos * 0.8) return aro > 0;
  for (let i = 0; i < n; i++) if (visto[i]) data[i * 4 + 3] = 0;
  // el borde: lo claro y sin color de al lado del fondo, a medias, y su color sin la parte de blanco que tenía
  for (let i = 0; i < n; i++) {
    if (visto[i] || a(i) < 20) continue;
    const x = i % w;
    const junto = (x > 0 && visto[i - 1]) || (x < w - 1 && visto[i + 1]) || (i >= w && visto[i - w]) || (i < n - w && visto[i + w]);
    if (!junto || min(i) < SUAVE || max(i) - min(i) > SIN_COLOR * 2) continue;
    const k = Math.max(0.15, Math.min(1, (255 - min(i)) / (255 - SUAVE)));
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.max(0, Math.min(255, Math.round((data[i * 4 + c] - 255 * (1 - k)) / k)));
    data[i * 4 + 3] = Math.round(data[i * 4 + 3] * k);
  }
  return true;
}

module.exports = { sinFondo, paraServir, quitar, versionDe };

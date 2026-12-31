// Quita el fondo blanco de las fotos de perfil de las tarjetas, para que vayan sobre oscuro. Las de SofaScore traen al jugador sobre
// blanco puro, ya en un círculo con un aro gris y transparente fuera; las subidas a mano suelen ser igual. Se quita sólo el blanco liso
// que toca el borde (relleno desde fuera), así que una camiseta blanca rodeada de su contorno no se toca, y el borde del pelo queda a
// medias, sin el halo claro. Las de ESPN ya vienen recortadas (apaisadas, fondo transparente) y las de Wikipedia tienen su propio fondo:
// esas no cambian. Si algo falla, la foto tal cual
const sharp = require('sharp');

const BLANCO = 238;   // desde aquí, en los tres canales, es fondo
const SIN_COLOR = 16; // diferencia máxima entre canales para que sea blanco y no un color claro
const SUAVE = 190;    // de aquí a BLANCO, el borde queda a medias
const LADO = 400;     // en la tarjeta salen a 266 px como mucho
const cache = new Map();

async function sinFondo(uri) {
  const m = /^data:image\/[a-z+.-]+;base64,(.+)$/i.exec(uri || '');
  if (!m) return uri;
  if (cache.has(uri)) return cache.get(uri);
  let sale = uri;
  try {
    const img = sharp(Buffer.from(m[1], 'base64'));
    const md = await img.metadata();
    if (md.width > md.height * 1.15) return uri; // apaisada: un recorte de ESPN
    const { data, info } = await img.resize({ width: LADO, height: LADO, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (quitar(data, info.width, info.height)) {
      const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
      sale = `data:image/png;base64,${png.toString('base64')}`;
    }
  } catch (_) { sale = uri; }
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  cache.set(uri, sale);
  return sale;
}

// Cambia data (RGBA) y dice si ha quitado algo. Puro, para las pruebas
function quitar(data, w, h) {
  const n = w * h;
  const a = i => data[i * 4 + 3];
  const min = i => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  const max = i => Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  // La de SofaScore: esquinas transparentes y un aro gris; el aro se va con el círculo, que es lo que se ve en la tarjeta
  if (a(0) < 20 && a(w - 1) < 20 && a((h - 1) * w) < 20 && a(n - 1) < 20) {
    const cx = (w - 1) / 2, cy = (h - 1) / 2, r = Math.min(w, h) / 2 * 0.93;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) data[(y * w + x) * 4 + 3] = 0;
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
  // nada que quitar, o casi todo blanco (una foto rara): se deja como está
  if (!opacos || quitados < opacos * 0.04 || quitados > opacos * 0.8) return false;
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

module.exports = { sinFondo, quitar };

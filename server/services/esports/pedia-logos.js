// Logos de Liquipedia servidos por la propia app. Liquipedia responde 403 a las imágenes enlazadas desde otra web (su imagen de
// «hotlinking»), y sus condiciones piden no más de una petición cada 2 s: el servicio baja cada logo una vez, en cola y con su
// User-Agent, lo guarda en PostgreSQL (esports.logos) y la interfaz lo pide a /api/esports/logo?u=… (sin trucos: ni se quita el
// Referer ni se finge un navegador). Sólo se baja de liquipedia.net/commons/images (nada que mande el cliente llega más lejos).
const { query } = require('../../shared/db');
const { userAgent, contact } = require('./contacto');
const freno = require('./pedia-freno');

const GAP = 2100;     // entre dos descargas, para quedar por encima de los 2 s que piden
const MAX_BYTES = 400e3;
const OK = /^https:\/\/liquipedia\.net\/commons\/images\/[A-Za-z0-9_\-./%()]+\.(?:png|jpe?g|webp|gif)$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const valid = url => typeof url === 'string' && url.length < 300 && OK.test(url) && !url.includes('..');
// La dirección con la que la interfaz pide el logo
const proxyUrl = url => (valid(url) ? `/api/esports/logo?u=${encodeURIComponent(url)}` : null);

const memory = new Map();   // url → { type, data }; para no ir a la base de datos en cada imagen
const inflight = new Map(); // url → promesa
let chain = Promise.resolve(), last = 0;

function download(url) {
  const run = chain.then(async () => {
    if (freno.blocked()) throw new Error(freno.message());
    const wait = last + GAP - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': userAgent() }, signal: AbortSignal.timeout(20000) });
    if (res.status === 429) { freno.limit(Date.now(), res.headers.get('retry-after')); throw new Error(freno.message()); }
    if (!res.ok) throw new Error(`Liquipedia ha respondido ${res.status} a un logo`);
    const type = String(res.headers.get('content-type') || '').split(';')[0];
    if (!/^image\/(png|jpeg|webp|gif)$/.test(type)) throw new Error('Liquipedia no ha dado una imagen');
    const data = Buffer.from(await res.arrayBuffer());
    if (!data.length || data.length > MAX_BYTES) throw new Error('Logo de tamaño raro');
    return { type, data };
  });
  chain = run.catch(() => {});
  return run;
}

// El logo: de memoria, de la base de datos o, la primera vez, de Liquipedia (en cola)
async function get(url) {
  if (!valid(url)) return null;
  if (memory.has(url)) return memory.get(url);
  if (inflight.has(url)) return inflight.get(url);
  const p = (async () => {
    const { rows } = await query('SELECT type, data FROM esports.logos WHERE url = $1', [url]);
    if (rows[0]) { memory.set(url, rows[0]); return rows[0]; }
    if (!contact()) return null;
    const img = await download(url);
    await query('INSERT INTO esports.logos (url, type, data) VALUES ($1, $2, $3) ON CONFLICT (url) DO NOTHING', [url, img.type, img.data]);
    memory.set(url, img);
    return img;
  })().finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

// Ruta: sirve el logo con caché larga del navegador (no cambian)
async function serve(res, url) {
  const img = await get(url).catch(() => null);
  if (!img) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Sin logo'); }
  res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'public, max-age=2592000, immutable', 'Content-Length': img.data.length });
  res.end(img.data);
}

module.exports = { valid, proxyUrl, get, serve };

// Los escudos de fútbol y baloncesto, servidos por la propia app. Antes cada navegador los pedía a ESPN y a las CDN de la Euroliga, y en la
// primera visita tardaban. Cada servicio (football, basket) baja el original una vez, lo guarda en su tabla en WebP a los anchos que usa la
// interfaz (WIDTHS de src/lib/img.ts, los mismos) y lo da en /api/<servicio>/escudo/<dirección en base64url>.<ancho>.webp, con caché
// larga: el navegador, Cloudflare y nginx (web/nginx.conf) lo guardan y aquí casi no se vuelve a preguntar.
// Sólo se baja de esas direcciones (nada que mande el cliente llega más lejos) y nunca más de MAX_ROWS escudos.
const sharp = require('sharp');
const { query: dbQuery } = require('./db');

sharp.cache(false);
sharp.concurrency(1);

const WIDTHS = [40, 64, 96, 160, 320];
const OK = {
  football: /^https:\/\/a\.espncdn\.com\/i\/(?:teamlogos\/(?:soccer|countries)\/500(?:-dark)?|leaguelogos\/soccer\/500(?:-dark)?)\/[\w-]+\.png$/,
  basket: /^https:\/\/(?:a\.espncdn\.com\/i\/teamlogos\/(?:nba|wnba|nbl|leagues)\/500(?:-dark)?\/(?:scoreboard(?:_dark)?\/)?[\w-]+|media-cdn\.(?:incrowdsports\.com|cortextech\.io)\/[\w/-]+)\.(?:png|jpe?g)$/
};
const DAY = 86400;
const RETRY = 7 * DAY * 1000;  // uno que la fuente no tiene se vuelve a mirar a la semana
const MAX_BYTES = 3e6, MAX_ROWS = 6000, PARALLEL = 4;

// <base64url>.<ancho>.webp → { url, w }, o null
function parse(service, file) {
  const m = /^([\w-]{20,400})\.(\d+)\.webp$/.exec(String(file || ''));
  if (!m || !WIDTHS.includes(+m[2])) return null;
  const url = Buffer.from(m[1], 'base64url').toString('latin1');
  return OK[service].test(url) ? { url, w: +m[2] } : null;
}
// ESPN no tiene la versión para fondo oscuro de todos (Oviedo, Le Mans, Coventry…): vale la normal
const plain = url => (url.includes('/500-dark/') ? url.replace('/500-dark/', '/500/') : null);
const darkOf = url => (/\/teamlogos\/soccer\/500\//.test(url) ? url.replace('/500/', '/500-dark/') : null);

const webp = (buf, w) => sharp(buf, { limitInputPixels: 25e6 }).resize({ width: w, withoutEnlargement: true }).webp({ quality: 84, alphaQuality: 90, effort: 5 }).toBuffer();

function crests(service, { query = dbQuery, fetch: get = (...a) => fetch(...a) } = {}) {
  const table = `${service}.escudos`, pending = new Map(), waiting = [];
  let running = 0;
  // Pocas descargas a la vez: el primer día se piden decenas
  const slot = async fn => {
    if (running >= PARALLEL) await new Promise(r => waiting.push(r)); else running++;
    try { return await fn(); } finally { const next = waiting.shift(); if (next) next(); else running--; }
  };

  // El original, o null si la fuente no lo tiene. Cualquier otro fallo lanza y no se guarda nada
  async function original(url) {
    const res = await get(url, { signal: AbortSignal.timeout(15000) });
    if (res.status === 404) { const p = plain(url); return p ? original(p) : null; }
    if (!res.ok) throw new Error(`respondió ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_BYTES) throw new Error('tamaño raro');
    return buf;
  }

  // Lo baja y lo guarda en todos los anchos (w 0, sin imagen: la fuente no lo tiene)
  function fetchOnce(url) {
    if (pending.has(url)) return pending.get(url);
    const p = slot(async () => {
      const { rows } = await query(`SELECT count(DISTINCT url)::int n FROM ${table}`);
      if (rows[0].n >= MAX_ROWS) throw new Error('demasiados escudos guardados');
      const buf = await original(url), out = new Map();
      if (buf) for (const w of WIDTHS) out.set(w, await webp(buf, w));
      if (!buf) await query(`INSERT INTO ${table} (url, w) VALUES ($1, 0) ON CONFLICT (url, w) DO UPDATE SET t = now()`, [url]);
      else {
        await query(`INSERT INTO ${table} (url, w, data) SELECT $1, x.w, x.data FROM unnest($2::int[], $3::bytea[]) AS x(w, data) ON CONFLICT (url, w) DO UPDATE SET data = EXCLUDED.data, t = now()`, [url, [...out.keys()], [...out.values()]]);
        await query(`DELETE FROM ${table} WHERE url = $1 AND w = 0`, [url]);
      }
      return out;
    }).finally(() => pending.delete(url));
    pending.set(url, p);
    return p;
  }

  // La imagen, o null si no existe
  async function image(url, w) {
    const { rows } = await query(`SELECT w, data, t FROM ${table} WHERE url = $1 AND w IN ($2, 0) ORDER BY w DESC LIMIT 1`, [url, w]);
    if (rows[0]?.data) return rows[0].data;
    if (rows[0] && Date.now() - new Date(rows[0].t).getTime() < RETRY) return null;
    return (await fetchOnce(url)).get(w) ?? null;
  }

  async function serve({ res, params }) {
    const x = parse(service, params.file);
    if (!x) { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Escudo no válido'); }
    try {
      const data = await image(x.url, x.w);
      // Sin escudo no es un error: la interfaz pone las iniciales
      if (!data) { res.writeHead(204, { 'Cache-Control': `public, max-age=${DAY}` }); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': data.length, 'Cache-Control': `public, max-age=${30 * DAY}, stale-while-revalidate=${30 * DAY}` });
      res.end(data);
    } catch (e) {
      // La fuente no responde al servidor: que lo pida el navegador, como antes
      console.warn(`[${service}] escudo ${x.url}: ${e.message}`);
      res.writeHead(302, { Location: x.url, 'Cache-Control': 'no-store' });
      res.end();
    }
  }

  // Los que falten de una lista, de uno en uno y sin prisa: así el primero que entra ya los encuentra
  async function prepare(urls) {
    const list = [...new Set(urls.filter(Boolean).flatMap(u => [u, darkOf(u)]))].filter(u => u && OK[service].test(u));
    if (!list.length) return 0;
    const { rows } = await query(`SELECT DISTINCT url FROM ${table} WHERE url = ANY($1)`, [list]);
    const have = new Set(rows.map(r => r.url)), missing = list.filter(u => !have.has(u));
    let failed = 0;
    for (const u of missing) {
      try { await fetchOnce(u); failed = 0; } catch (e) { console.warn(`[${service}] escudo ${u}: ${e.message}`); if (++failed >= 3) break; }
      await new Promise(r => setTimeout(r, 150));
    }
    return missing.length;
  }

  return { route: ['GET', `/api/${service}/escudo/:file`, serve], prepare, image };
}

module.exports = { crests, parse, WIDTHS };

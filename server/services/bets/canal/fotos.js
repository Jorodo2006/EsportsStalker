// Las fotos que un administrador pone desde la bandeja del canal cuando el pronóstico de un jugador de baloncesto o de un luchador
// sale sin ella (bets.canal_fotos, migración 032). Mandan sobre las de ESPN en las tarjetas (caras.js). Dos maneras:
// - subida: la elige en su ordenador; el navegador la recorta y la pasa a JPEG, así que vale cualquier formato que sepa abrir;
// - SofaScore: pega el enlace de su página y se descarga sólo la imagen de img.sofascore.com, una vez. Nunca se pide su web ni su
//   API ni se finge ser un navegador (regla 1): es lo mismo que en Tenis → Jugadores (tennis/sofascore.js).
// Las de tenistas no van aquí: van a tennis.fotos, las mismas del ranking (la bandeja llama a la API de tenis).
const { query } = require('../../../shared/db');
const { fail } = require('../../../shared/service');

const DEPORTES = ['basket', 'mma'];
const MAX_BYTES = 600 * 1024;
const UA = 'Sharpex/0.3 (fotos de jugadores)';
const PREFIJO = 'canal-foto:';

// ---------- Puro (pruebas en server/test/canal.test.js) ----------

const claveDe = nombre => String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// El número de un enlace de SofaScore y qué imagen probar primero: los jugadores de equipo (fútbol, baloncesto) están en
// /player/<nombre>/<número> y su foto en /api/v1/player; los tenistas y luchadores van como «equipo» (/api/v1/team). Si la
// primera no está, se prueba la otra
function deEnlace(url) {
  const s = String(url || '').trim();
  const m = /^https?:\/\/(?:www\.)?sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?([a-z0-9/-]+?)\/(\d{1,10})(?:[/?#]|$)/i.exec(s);
  if (!m) return null;
  const ruta = m[1].toLowerCase();
  const equipo = /(^|\/)(tennis|mma)\//.test(`${ruta}/`) || /(^|\/)team(\/|$)/.test(ruta);
  return { id: m[2], tipos: equipo ? ['team', 'player'] : ['player', 'team'] };
}

// La subida: JPEG, PNG o WebP de verdad (por sus primeros bytes, no por lo que diga el navegador) y de 600 KB como mucho
function leerImagen(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw fail('La foto tiene que ser JPEG, PNG o WebP');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_BYTES) throw fail('La foto pesa demasiado: 600 KB como mucho');
  const es = { 'image/jpeg': buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
    'image/png': buf.subarray(0, 4).toString('hex') === '89504e47',
    'image/webp': buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP' }[m[1]];
  if (!es) throw fail('El archivo no es una imagen válida');
  return { mime: m[1], buf };
}

// ---------- Red ----------

async function descargar(tipo, id) {
  const r = await fetch(`https://img.sofascore.com/api/v1/${tipo}/${id}/image`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15e3) });
  const mime = (r.headers.get('content-type') || '').split(';')[0];
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`SofaScore respondió ${r.status}`);
  if (!/^image\/(png|jpeg|webp)$/.test(mime)) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length && buf.length <= MAX_BYTES ? { buf, mime } : null;
}

// ---------- Con base de datos ----------

// { deporte, nombre, url } o { deporte, nombre, image }. por: el administrador
async function guardar({ deporte, nombre, url, image }, por) {
  if (!DEPORTES.includes(deporte)) throw fail('Las fotos de tenistas se ponen en Tenis → Jugadores');
  const n = String(nombre || '').trim().slice(0, 80);
  const clave = claveDe(n);
  if (!clave) throw fail('Falta el jugador');
  let foto, origen = 'subida', sofa = null;
  if (url) {
    const s = deEnlace(url);
    if (!s) throw fail('Pega el enlace de su página en SofaScore (sofascore.com/…/nombre/número)');
    for (const tipo of s.tipos) {
      foto = await descargar(tipo, s.id).catch(e => { throw fail(`No se pudo descargar la foto (${e.message})`, 502); });
      if (foto) break;
    }
    if (!foto) throw fail('SofaScore no tiene foto de este jugador');
    origen = 'sofascore'; sofa = s.id;
  } else {
    foto = leerImagen(image);
  }
  await query(`INSERT INTO bets.canal_fotos (deporte, clave, nombre, origen, imagen, mime, sofa, por) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (deporte, clave) DO UPDATE SET nombre = EXCLUDED.nombre, origen = EXCLUDED.origen, imagen = EXCLUDED.imagen, mime = EXCLUDED.mime,
      sofa = EXCLUDED.sofa, por = EXCLUDED.por, updated_at = now()`, [deporte, clave, n, origen, foto.buf, foto.mime, sofa, por]);
  return { deporte, nombre: n, origen };
}

// La de un jugador, como dirección propia (canal-foto:basket|anthony black?v=…) para la tarjeta; null si no hay
async function fotoDe(deporte, nombre) {
  const clave = claveDe(nombre);
  if (!DEPORTES.includes(deporte) || !clave) return null;
  const { rows } = await query('SELECT updated_at FROM bets.canal_fotos WHERE deporte = $1 AND clave = $2', [deporte, clave]);
  return rows[0] ? `${PREFIJO}${deporte}|${clave}?v=${new Date(rows[0].updated_at).getTime()}` : null;
}
const esPropia = url => typeof url === 'string' && url.startsWith(PREFIJO);
// La imagen de una dirección propia, como data: URI para pintar la tarjeta
async function dataUri(url) {
  const m = /^canal-foto:([a-z]+)\|([^?]+)/.exec(String(url || ''));
  if (!m) return null;
  const { rows } = await query('SELECT imagen, mime FROM bets.canal_fotos WHERE deporte = $1 AND clave = $2', [m[1], m[2]]);
  return rows[0] ? `data:${rows[0].mime};base64,${Buffer.from(rows[0].imagen).toString('base64')}` : null;
}

module.exports = { claveDe, deEnlace, leerImagen, guardar, fotoDe, esPropia, dataUri, DEPORTES };

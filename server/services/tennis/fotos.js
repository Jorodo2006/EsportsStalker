'use strict';
// Fotos de los tenistas del ranking (tabla tennis.fotos, migración 002). Cada jugador va por su circuito y su nombre (clave
// 'atp|max wiskandt'), porque los de los Challenger llegan de LiveScore sin el id de ESPN; los de los Challenger van como 'atp'.
// - Las que sube un administrador desde Tenis → Jugadores (origen 'subida') mandan sobre todo y las sirve este servicio.
// - Luego las de SofaScore (origen 'sofascore', sofascore.js), que un administrador trae con el marcador; también las sirve este servicio.
// - Si no, la de ESPN (los que tienen id de ESPN y retrato), que se busca sola poco a poco (encolar). Las de Wikipedia no, desde el
//   31-12-2026 (decisión de Hugo): eran fotos de partido, cada una con su fondo, y desentonaban con las demás. Sin foto, las iniciales.
// - 'ninguna': se buscó y no hay (se vuelve a mirar a los REBUSCAR_DIAS) o, con por, la quitó un administrador (no se vuelve a buscar).
// De SofaScore o de la web de la ATP no: sus fotos tienen derechos y sus webs no dejan entrar a programas (AGENTS.md, regla 1).
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { versionDe } = require('../../shared/recorte');
const { espnUrl } = require('./photos');

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const claveDe = (tour, name) => `${tour === 'wta' ? 'wta' : 'atp'}|${norm(name)}`;
const MAX_BYTES = 600e3;
const REBUSCAR_DIAS = 30;
const PAUSA = 1000; // entre dos preguntas a ESPN: sin prisa, que la primera vez son cientos
const pausa = ms => new Promise(r => setTimeout(r, ms));

// ---------- Puro (pruebas en server/test/fotos-tenis.test.js) ----------

// Lo que se enseña de una fila: la dirección de la foto (la subida, servida aquí, con su versión para que el navegador no guarde la
// vieja) o null si no hay
const guardada = r => r.origen === 'subida' || r.origen === 'sofascore';
const urlDe = r => (!r || r.origen === 'ninguna' ? null : guardada(r) ? `/api/tennis/foto/${encodeURIComponent(r.clave)}?v=${versionDe(r.updated_at)}` : r.url || null);

// La foto de la ficha de un jugador, la misma que en Jugadores: { photo, photoFrom } (photoFrom: el crédito que sale debajo de las
// estadísticas), o null si allí aún no tiene ninguna y vale la de siempre (photos.js). La quitada por un administrador: sin foto,
// aunque ESPN la tenga
const CREDITO = { espn: 'ESPN', sofascore: 'SofaScore', subida: '' };
function fichaDe(r) {
  if (!r || (r.origen === 'ninguna' && !r.por)) return null;
  const photo = urlDe(r);
  return photo ? { photo, photoFrom: CREDITO[r.origen] ?? '' } : { photo: '', photoFrom: '' };
}

// ¿Hay que buscarla? Sin fila, o sin foto encontrada hace más de REBUSCAR_DIAS y sin que la quitara un administrador
const buscar = (r, now = Date.now()) => !r || (r.origen === 'ninguna' && !r.por && now - new Date(r.updated_at).getTime() > REBUSCAR_DIAS * 864e5);

// La imagen subida: JPEG, PNG o WebP de verdad (por sus primeros bytes, no por lo que diga el navegador) y de 600 KB como mucho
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

// ---------- Con base de datos ----------

async function filas(claves) {
  if (!claves.length) return new Map();
  const { rows } = await query('SELECT clave, origen, url, por, updated_at FROM tennis.fotos WHERE clave = ANY($1)', [claves]);
  return new Map(rows.map(r => [r.clave, r]));
}

// Las fotos de una lista de jugadores ({ tour, name, espnId }): a cada uno su clave y su foto, y los que falten se buscan por detrás
// (buscando: aún no se sabe si hay)
async function conFotos(list) {
  const conClave = list.map(p => ({ ...p, clave: claveDe(p.tour, p.name) }));
  const f = await filas(conClave.map(p => p.clave));
  encolar(conClave.filter(p => buscar(f.get(p.clave))));
  return conClave.map(p => {
    const r = f.get(p.clave);
    return { clave: p.clave, photo: urlDe(r), photoFrom: r?.origen && r.origen !== 'ninguna' ? r.origen : null, buscando: buscar(r) };
  });
}

// La búsqueda por detrás: de uno en uno, con PAUSA tras cada pregunta a ESPN. Los que no tienen id de ESPN (los de los Challenger) no
// preguntan nada: se quedan sin foto hasta que un administrador traiga la de SofaScore o la suba
const cola = new Map();
let trabajando = false;
function encolar(list) {
  for (const p of list) if (!cola.has(p.clave)) cola.set(p.clave, p);
  if (!trabajando && cola.size) trabajar().catch(e => console.error('[tennis] fotos:', e.message));
}
async function trabajar() {
  trabajando = true;
  try {
    while (cola.size) {
      const [clave, p] = cola.entries().next().value;
      cola.delete(clave);
      let v = { origen: 'ninguna', url: null };
      if (/^\d+$/.test(String(p.espnId || ''))) {
        try {
          const h = await fetch(espnUrl(p.espnId), { method: 'HEAD', signal: AbortSignal.timeout(8e3) });
          if (h.ok) v = { origen: 'espn', url: espnUrl(p.espnId) };
          else if (h.status !== 404 && h.status !== 403) throw new Error(`ESPN respondió ${h.status}`);
        } catch (e) {
          // Sin respuesta no se apunta como «no hay»: se vuelve a pedir la próxima vez que salga
          console.error('[tennis] foto de', p.name, e.message);
          await pausa(PAUSA);
          continue;
        }
        await pausa(PAUSA);
      }
      // Una subida o una quitada a mano mientras tanto no se pisa
      await query(`INSERT INTO tennis.fotos (clave, nombre, origen, url) VALUES ($1, $2, $3, $4)
        ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, origen = EXCLUDED.origen, url = EXCLUDED.url, updated_at = now()
        WHERE tennis.fotos.origen = 'ninguna' AND tennis.fotos.por IS NULL`, [clave, p.name, v.origen, v.url]);
    }
  } finally { trabajando = false; }
}

// Subir la foto de un jugador (sólo administradores: lo comprueba la ruta). por: el id del usuario
async function subir({ tour, name, image }, por) {
  const nombre = String(name || '').trim().slice(0, 80);
  if (!nombre) throw fail('Falta el jugador');
  const { mime, buf } = leerImagen(image);
  const clave = claveDe(tour, nombre);
  const { rows } = await query(`INSERT INTO tennis.fotos (clave, nombre, origen, url, imagen, mime, por) VALUES ($1, $2, 'subida', NULL, $3, $4, $5)
    ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, origen = 'subida', url = NULL, imagen = EXCLUDED.imagen, mime = EXCLUDED.mime,
      por = EXCLUDED.por, updated_at = now() RETURNING clave, origen, url, por, updated_at`, [clave, nombre, buf, mime, String(por)]);
  return { clave, photo: urlDe(rows[0]), photoFrom: 'subida' };
}

// Quitar la foto (la subida, la de SofaScore o la de ESPN, si no es suya): se queda sin foto y no se vuelve a buscar sola
async function quitar({ tour, name }, por) {
  const nombre = String(name || '').trim().slice(0, 80);
  if (!nombre) throw fail('Falta el jugador');
  const clave = claveDe(tour, nombre);
  await query(`INSERT INTO tennis.fotos (clave, nombre, origen, por) VALUES ($1, $2, 'ninguna', $3)
    ON CONFLICT (clave) DO UPDATE SET origen = 'ninguna', url = NULL, imagen = NULL, mime = NULL, por = EXCLUDED.por, updated_at = now()`, [clave, nombre, String(por)]);
  return { clave, photo: null, photoFrom: null };
}

// La imagen subida o traída de SofaScore, para servirla
async function imagen(clave) {
  const { rows } = await query(`SELECT imagen, mime FROM tennis.fotos WHERE clave = $1 AND origen IN ('subida', 'sofascore') AND imagen IS NOT NULL`, [String(clave).slice(0, 120)]);
  return rows[0] || null;
}

// La foto de un jugador de un partido (para la tarjeta del canal de Telegram, bets/canal/caras.js): por su nombre y, si tiene id de
// ESPN y aún no se ha buscado, el retrato de ESPN. La subida va con su camino (/api/tennis/foto/…), que quien la pida completa
// La de la ficha (fichaDe), por su circuito y su nombre
async function deFicha(tour, name) {
  const clave = claveDe(tour, name);
  return fichaDe((await filas([clave])).get(clave));
}

async function fotoDe(tour, name, espnId) {
  const clave = claveDe(tour, name);
  const r = (await filas([clave])).get(clave);
  if (r) return { clave, url: urlDe(r), origen: r.origen };
  return { clave, url: /^\d+$/.test(String(espnId || '')) ? espnUrl(espnId) : null, origen: null };
}

module.exports = { conFotos, subir, quitar, imagen, fotoDe, deFicha, fichaDe, claveDe, urlDe, buscar, leerImagen, norm };

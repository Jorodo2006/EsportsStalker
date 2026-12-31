'use strict';
// Fotos de SofaScore de los luchadores (tabla mma.fotos, migración 003; lo común en shared/sofascore.js, con la regla de SofaScore).
// El marcador se pulsa en una página de MMA de SofaScore (una cartelera, el ranking de una organización, un combate): copia los enlaces
// de sus luchadores (/mma/fighter/<nombre>/<número>). Aquí se emparejan por el nombre con todos los nuestros (los del historial y los de
// las próximas carteleras) y se descargan sus fotos de img.sofascore.com, una cada 1,5 s. En SofaScore un luchador es un «team», como un
// tenista. Mandan sobre las de ESPN y WOW: conFotos las pone en todo lo que devuelve el servicio
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { versionDe } = require('../../shared/recorte');
const S = require('../../shared/sofascore');

const ENLACE = /sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?mma\/fighter\/([a-z0-9-]+)\/(\d{1,10})(?:[/?#]|$)/i;
const leer = texto => S.leer(texto, 'mma', ENLACE, 'team');

// Qué luchadores tienen la suya (id → cuándo se guardó, para la dirección): se carga al arrancar y se apunta al guardar
const indice = new Map();
async function cargarIndice() {
  const { rows } = await query('SELECT id, updated_at FROM mma.fotos');
  indice.clear();
  for (const r of rows) indice.set(r.id, new Date(r.updated_at).getTime());
}
const fotoPropia = id => (id != null && indice.has(String(id)) ? `/api/mma/foto/${encodeURIComponent(id)}?v=${versionDe(indice.get(String(id)))}` : null);

// Pone la foto de SofaScore en cada luchador de una respuesta del servicio (combates, cartelera, ranking, ficha): todo objeto con id,
// nombre y foto. Cambia el objeto (también el de la caché, que así ya la lleva) y lo devuelve. La que tenía (ESPN, WOW) se guarda aparte,
// fuera del JSON, para devolvérsela si un administrador quita la de SofaScore
const ANTES = Symbol('foto de antes');
function conFotos(v, vistos = new Set()) {
  if (!v || typeof v !== 'object' || vistos.has(v)) return v;
  vistos.add(v);
  if (Array.isArray(v)) { for (const x of v) conFotos(x, vistos); return v; }
  if ('photo' in v && v.id != null && typeof v.name === 'string') {
    const url = fotoPropia(v.id);
    if (url) {
      if (!(ANTES in v)) v[ANTES] = v.photo;
      v.photo = url;
    } else if (ANTES in v) {
      v.photo = v[ANTES];
      delete v[ANTES];
    }
  }
  for (const k of Object.keys(v)) if (v[k] && typeof v[k] === 'object') conFotos(v[k], vistos);
  return v;
}

async function imagen(id) {
  const { rows } = await query('SELECT imagen, mime FROM mma.fotos WHERE id = $1', [String(id)]);
  return rows[0] || null;
}

const imp = S.importador({
  nombre: 'mma',
  async guardar(p, d, por) {
    await query(`INSERT INTO mma.fotos (id, nombre, sofa, imagen, mime, huella, por) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, sofa = EXCLUDED.sofa, imagen = EXCLUDED.imagen, mime = EXCLUDED.mime,
        huella = EXCLUDED.huella, por = EXCLUDED.por, updated_at = now()`,
    [p.id, p.name, p.sofa, d.buf, d.mime, d.huella, String(por)]);
    indice.set(p.id, Date.now());
  },
  siluetasGuardadas: async () => new Set((await query('SELECT huella FROM mma.sofascore_siluetas')).rows.map(r => r.huella)),
  apuntarSilueta: huella => query('INSERT INTO mma.sofascore_siluetas (huella) VALUES ($1) ON CONFLICT (huella) DO UPDATE SET vista = now()', [huella]),
  // No se baja otra vez la que ya tiene ese luchador con ese mismo número, ni la que un administrador quitó
  async omitir(found) {
    const { rows } = await query(`SELECT id, sofa FROM mma.fotos WHERE id = ANY($1::text[])
      UNION ALL SELECT id, sofa FROM mma.fotos_quitadas WHERE id = ANY($1::text[])`, [found.map(p => p.id)]);
    const hay = new Set(rows.map(r => `${r.id}|${r.sofa}`));
    return new Set(found.filter(p => hay.has(`${p.id}|${p.sofa}`)).map(p => p.id));
  }
});

// Quitar la de un luchador (un administrador, sólo la de SofaScore): vuelve la de ESPN o WOW, y ese número de SofaScore no se le vuelve
// a poner (mma.fotos_quitadas)
async function quitar(id, por) {
  const { rows } = await query(`WITH q AS (DELETE FROM mma.fotos WHERE id = $1 RETURNING id, sofa)
    INSERT INTO mma.fotos_quitadas (id, sofa, por) SELECT id, sofa, $2 FROM q
    ON CONFLICT (id, sofa) DO UPDATE SET por = EXCLUDED.por, t = now() RETURNING id`, [String(id), String(por)]);
  indice.delete(String(id));
  if (!rows.length) throw fail('Este luchador no tiene foto de SofaScore', 404);
  return { quitada: true };
}

// Las guardadas, para revisarlas (las más nuevas primero; con q, las de los nombres que lo llevan)
async function lista(q) {
  const { rows } = await query('SELECT id, nombre, updated_at FROM mma.fotos ORDER BY updated_at DESC, nombre');
  const busca = S.norm(q || '');
  const fotos = rows.filter(r => !busca || S.norm(r.nombre).includes(busca)).slice(0, 60)
    .map(r => ({ id: r.id, nombre: r.nombre, equipo: '', url: `/api/mma/foto/${encodeURIComponent(r.id)}?v=${versionDe(r.updated_at)}` }));
  return { total: rows.length, fotos };
}

// Lo pegado, con todos nuestros luchadores ([{ id, name }]): por el nombre entero, nunca por un apellido suelto («Silva»), y si hay
// dos con el mismo nombre, ninguno. Devuelve al momento lo emparejado y descarga por detrás
function importar(texto, luchadores, por) {
  const { jugadores } = leer(texto);
  if (!jugadores.length) throw fail('No hay luchadores de SofaScore en lo pegado: usa el marcador en una cartelera o un ranking de MMA de SofaScore');
  return imp.empezar(jugadores.length, S.emparejar(jugadores, luchadores, 2), por);
}

module.exports = { importar, estadoImportacion: () => imp.estado(), cargarIndice, fotoPropia, conFotos, imagen, quitar, lista, leer };

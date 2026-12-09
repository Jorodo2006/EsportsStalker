'use strict';
// Fotos de SofaScore para Tenis → Jugadores y las tarjetas del canal (tabla tennis.fotos, origen 'sofascore', migración 003).
// SofaScore bloquea a los programas en su web y su API (403, hasta el robots.txt) y no da acceso de otra forma: aquí NO se entra en
// ellas ni se finge ser un navegador (AGENTS.md, regla 1). Lo que llega es lo que un administrador ve en su propio navegador: el
// marcador (src/lib/sofascore-marcador.ts) recoge de la página de SofaScore abierta los enlaces de los jugadores
// (/tennis/player/<nombre>/<número>) y se pegan en la app. Con el número, la foto sale de su servidor de imágenes
// (img.sofascore.com), que sí responde: se descarga una vez, despacio, y se guarda. El equipo dice tener permiso de SofaScore para
// usar las fotos (de palabra, diciembre de 2026); no hay nada por escrito.
const crypto = require('crypto');
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { claveDe, norm } = require('./fotos');

const IMG = id => `https://img.sofascore.com/api/v1/team/${id}/image`;
const UA = 'Sharpex/0.3 (fotos de jugadores)';
const PAUSA = 1500; // entre dos descargas
const MAX_JUGADORES = 3000;
const MAX_BYTES = 600e3;
const pausa = ms => new Promise(r => setTimeout(r, ms));

// ---------- Puro (pruebas en server/test/sofascore.test.js) ----------

// El número de SofaScore de un enlace de jugador de tenis (www.sofascore.com/…/tennis/player/<nombre>/<número>) o null
function idFromUrl(url) {
  const m = /sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?tennis\/player\/([a-z0-9-]+)\/(\d{1,10})(?:[/?#]|$)/i.exec(String(url || '').trim());
  return m ? { slug: m[1].toLowerCase(), id: m[2] } : null;
}

// Lo que se pega: el JSON del marcador ({ sofascore: [{ id, slug, name }] }) o, si no, enlaces sueltos (uno o varios por línea)
function parseImport(texto) {
  const s = String(texto || '').trim();
  let list = [];
  try {
    const j = JSON.parse(s);
    list = (Array.isArray(j) ? j : j?.sofascore || []).map(x => ({ id: String(x?.id || ''), slug: String(x?.slug || '').toLowerCase(), name: String(x?.name || '') }));
  } catch (_) {
    list = (s.match(/https?:\/\/\S+/g) || []).map(idFromUrl).filter(Boolean).map(x => ({ ...x, name: '' }));
  }
  const seen = new Map();
  for (const x of list) {
    if (!/^\d{1,10}$/.test(x.id) || !/^[a-z0-9-]{1,80}$/.test(x.slug)) continue;
    if (!seen.has(x.id)) seen.set(x.id, { id: x.id, slug: x.slug, name: x.name.replace(/\s+/g, ' ').trim().slice(0, 80) });
    if (seen.size >= MAX_JUGADORES) break;
  }
  return [...seen.values()];
}

const tokens = s => norm(s).split(' ').filter(t => t.length > 1);
// Cuánto se parece un nombre de SofaScore (por su slug, «carlos-alcaraz», en cualquier orden) al de nuestro ranking: 3 los mismos
// apellidos y nombres; 2 uno contiene al otro con al menos dos en común («pablo-llamas-ruiz» y «Pablo Llamas»); 0 nada
function parecido(slug, name) {
  const a = new Set(tokens(slug.replace(/-/g, ' '))), b = new Set(tokens(name));
  if (!a.size || !b.size) return 0;
  const comunes = [...a].filter(t => b.has(t)).length;
  if (comunes === a.size && comunes === b.size) return 3;
  if (comunes >= 2 && (comunes === a.size || comunes === b.size)) return 2;
  return 0;
}

// Empareja lo de SofaScore con nuestros rankings ({ atp: [...], wta: [...] } con name): cada uno con su jugador si hay uno solo con
// el parecido más alto, y ese jugador no se lo lleva otro. Devuelve { found: [{ id, tour, name }], missing: [nombres] }
function emparejar(entries, rankings) {
  const players = Object.entries(rankings).flatMap(([tour, list]) => (list || []).map(p => ({ tour, name: p.name })));
  const found = [], missing = [], usados = new Set();
  for (const e of entries) {
    let best = 0, cands = [];
    for (const p of players) {
      const s = Math.max(parecido(e.slug, p.name), e.name ? parecido(e.name, p.name) : 0);
      if (s > best) { best = s; cands = [p]; } else if (s && s === best) cands.push(p);
    }
    const p = cands.length === 1 ? cands[0] : null;
    const k = p && `${p.tour}|${norm(p.name)}`;
    if (!p || usados.has(k)) { missing.push(e.name || e.slug.replace(/-/g, ' ')); continue; }
    usados.add(k);
    found.push({ id: e.id, tour: p.tour, name: p.name });
  }
  return { found, missing };
}

// La silueta de «sin foto»: la misma imagen para varios jugadores distintos
const siluetas = list => {
  const n = new Map();
  for (const x of list) n.set(x.huella, (n.get(x.huella) || 0) + 1);
  return new Set([...n].filter(([, c]) => c >= 3).map(([h]) => h));
};

// ---------- Con red y base de datos ----------

async function descargar(id) {
  const r = await fetch(IMG(id), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15e3) });
  const tipo = (r.headers.get('content-type') || '').split(';')[0];
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`SofaScore respondió ${r.status}`);
  if (!/^image\/(png|jpeg|webp)$/.test(tipo)) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length || buf.length > MAX_BYTES) return null;
  return { buf, mime: tipo, huella: crypto.createHash('sha1').update(buf).digest('hex') };
}

// Siluetas ya vistas en importaciones anteriores (tennis.sofascore_siluetas), para reconocerlas también al pegar uno suelto
async function siluetasGuardadas() {
  const { rows } = await query('SELECT huella FROM tennis.sofascore_siluetas');
  return new Set(rows.map(r => r.huella));
}

// Guarda la foto de SofaScore de un jugador. No pisa la subida a mano ni la que un administrador quitó
async function guardar(p, d, por) {
  await query(`INSERT INTO tennis.fotos (clave, nombre, origen, url, imagen, mime, por, sofa, huella) VALUES ($1, $2, 'sofascore', NULL, $3, $4, $5, $6, $7)
    ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, origen = 'sofascore', url = NULL, imagen = EXCLUDED.imagen, mime = EXCLUDED.mime,
      por = EXCLUDED.por, sofa = EXCLUDED.sofa, huella = EXCLUDED.huella, updated_at = now()
    WHERE tennis.fotos.origen <> 'subida' AND NOT (tennis.fotos.origen = 'ninguna' AND tennis.fotos.por IS NOT NULL)`,
  [claveDe(p.tour, p.name), p.name, d.buf, d.mime, String(por), p.id, d.huella]);
}
// Apunta la silueta para reconocerla después; la foto que tuviera el jugador (ESPN, Wikipedia) no se toca
const apuntarSilueta = huella => query('INSERT INTO tennis.sofascore_siluetas (huella) VALUES ($1) ON CONFLICT (huella) DO UPDATE SET vista = now()', [huella]);

// La importación en curso (una a la vez): se descargan todas, se reconoce la silueta y se guardan las buenas
let estado = { activa: false, total: 0, hechas: 0, guardadas: 0, sinFoto: 0, errores: 0, empezada: null, acabada: null };

async function procesar(found, por) {
  const bajadas = [];
  for (const p of found) {
    try {
      const d = await descargar(p.id);
      if (d) bajadas.push({ p, ...d }); else estado.sinFoto++;
    } catch (e) {
      estado.errores++;
      console.error('[tennis] SofaScore', p.name, e.message);
      if (/429|403/.test(e.message)) await pausa(60e3);
    }
    estado.hechas++;
    await pausa(PAUSA);
  }
  const nuevas = siluetas(bajadas);
  for (const h of nuevas) await apuntarSilueta(h);
  const sil = new Set([...nuevas, ...(await siluetasGuardadas())]);
  for (const x of bajadas) {
    if (sil.has(x.huella)) { estado.sinFoto++; continue; }
    await guardar(x.p, x, por);
    estado.guardadas++;
  }
}

// Importar lo pegado: empareja con los rankings y descarga por detrás. Devuelve el emparejamiento al momento
function importar(texto, rankings, por) {
  if (estado.activa) throw fail('Ya hay una importación de SofaScore en marcha: espera a que acabe', 409);
  const entries = parseImport(texto);
  if (!entries.length) throw fail('No hay jugadores de SofaScore en lo pegado: usa el marcador en una página de SofaScore con jugadores de tenis');
  const { found, missing } = emparejar(entries, rankings);
  estado = { activa: !!found.length, total: found.length, hechas: 0, guardadas: 0, sinFoto: 0, errores: 0, empezada: new Date().toISOString(), acabada: null };
  if (found.length) {
    procesar(found, por).catch(e => console.error('[tennis] SofaScore:', e.message))
      .finally(() => { estado = { ...estado, activa: false, acabada: new Date().toISOString() }; });
  }
  return { recibidos: entries.length, emparejados: found.length, sinEmparejar: missing.length, ejemplosSinEmparejar: missing.slice(0, 20), segundos: Math.round(found.length * PAUSA / 1000) };
}

// Un jugador suelto por su enlace de SofaScore (la fila del ranking): se descarga al momento
async function porEnlace({ tour, name, url }, por) {
  const nombre = String(name || '').trim().slice(0, 80);
  const s = idFromUrl(url);
  if (!nombre) throw fail('Falta el jugador');
  if (!s) throw fail('Pega el enlace de su página en SofaScore (sofascore.com/…/tennis/player/nombre/número)');
  const d = await descargar(s.id).catch(e => { throw fail(`No se pudo descargar la foto (${e.message})`, 502); });
  if (!d || (await siluetasGuardadas()).has(d.huella)) throw fail('SofaScore no tiene foto de este jugador');
  const p = { tour: tour === 'wta' ? 'wta' : 'atp', name: nombre, id: s.id };
  await guardar(p, d, por);
  const { rows } = await query('SELECT clave, origen, updated_at FROM tennis.fotos WHERE clave = $1', [claveDe(p.tour, p.name)]);
  const r = rows[0];
  if (!r || r.origen !== 'sofascore') throw fail('Este jugador tiene una foto subida a mano o quitada por un administrador: no se ha cambiado', 409);
  return { clave: r.clave, photo: `/api/tennis/foto/${encodeURIComponent(r.clave)}?v=${new Date(r.updated_at).getTime()}`, photoFrom: 'sofascore' };
}

const estadoImportacion = () => estado;

module.exports = { importar, porEnlace, estadoImportacion, idFromUrl, parseImport, emparejar, parecido, siluetas };

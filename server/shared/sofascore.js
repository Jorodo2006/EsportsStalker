'use strict';
// Lo común de las fotos de SofaScore de fútbol y MMA (football/sofascore.js y mma/sofascore.js; el tenis tiene su copia en
// tennis/sofascore.js, que fue la primera). SofaScore bloquea a los programas en su web y su API (403, hasta el robots.txt) y no da
// acceso de otra forma: aquí NO se entra en ellas ni se finge ser un navegador (AGENTS.md, regla 1). Lo que llega es lo que un
// administrador ve en su propio navegador: el marcador «Fotos de SofaScore» (src/lib/sofascore-marcador.ts) recoge de la página
// abierta los enlaces de los jugadores y se pegan en la app. Con su número, la foto sale de su servidor de imágenes (img.sofascore.com),
// que sí responde: se descarga una vez, despacio (una cada 1,5 s), y se guarda. El equipo dice tener permiso de SofaScore para usar
// las fotos (de palabra, diciembre de 2026); no hay nada por escrito.
const crypto = require('crypto');
const { fail } = require('./service');

// Los futbolistas son «player» en SofaScore y los luchadores, como los tenistas, «team»: el número de uno no vale para el otro (sería la
// foto de otra persona), así que cada deporte dice el suyo y el marcador lo confirma con la imagen que se ve en la página
const IMG = (tipo, id) => `https://img.sofascore.com/api/v1/${tipo === 'team' ? 'team' : 'player'}/${id}/image`;
const UA = 'Sharpex/0.3 (fotos de jugadores)';
const PAUSA = 1500; // entre dos descargas
const MAX_JUGADORES = 3000;
const MAX_BYTES = 600e3;
const pausa = ms => new Promise(r => setTimeout(r, ms));

// ---------- Puro (pruebas en server/test/sofascore-futbol-mma.test.js) ----------

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = s => norm(String(s || '').replace(/-/g, ' ')).split(' ').filter(t => t.length > 1);

// Cuánto se parece un nombre de SofaScore (su slug, «cherki-rayan», o el texto del enlace; en cualquier orden) a uno nuestro:
// 3 los mismos nombres y apellidos; 2 uno contiene al otro con al menos dos en común («vinicius-junior» y «Vinícius José Júnior»);
// 1 uno contiene al otro con uno solo en común, de 4 letras o más («rodrygo» y «Rodrygo Goes»): sólo vale dentro de una plantilla,
// donde no hay dos Rodrygo; 0 nada
function parecido(a, b) {
  const x = new Set(tokens(a)), y = new Set(tokens(b));
  if (!x.size || !y.size) return 0;
  const comunes = [...x].filter(t => y.has(t));
  const dentro = comunes.length === x.size || comunes.length === y.size;
  if (comunes.length === x.size && comunes.length === y.size) return 3;
  if (comunes.length >= 2 && dentro) return 2;
  if (comunes.length === 1 && dentro && comunes[0].length >= 4) return 1;
  return 0;
}

// Lo de SofaScore ({ id, slug, name }) con uno de los nuestros ({ id, name, ... }): el que más se parece por el slug o por el nombre,
// si es uno solo y llega a `minimo`, y ese no se lo lleva otro. Devuelve { found: [{ sofa, kind, ...el nuestro }], missing: [nombres] }
function emparejar(entries, nuestros, minimo = 2) {
  const found = [], missing = [], usados = new Set();
  for (const e of entries) {
    let best = 0, cands = [];
    for (const p of nuestros) {
      const s = Math.max(parecido(e.slug, p.name), e.name ? parecido(e.name, p.name) : 0);
      if (s > best) { best = s; cands = [p]; } else if (s && s === best && !cands.includes(p)) cands.push(p);
    }
    const p = best >= minimo && cands.length === 1 ? cands[0] : null;
    if (!p || usados.has(p.id)) { missing.push(e.name || e.slug.replace(/-/g, ' ')); continue; }
    usados.add(p.id);
    found.push({ ...p, sofa: e.id, kind: e.kind });
  }
  return { found, missing };
}

// Una lista del marcador ([{ id, slug, name, img }]) o los enlaces sueltos que case `enlace` ({ id, slug }), limpia: sin repetidos,
// con números y slugs válidos. kind: «player» o «team», el que confirme la imagen de la página (img) o el del deporte
function entradas(lista, kindDe) {
  const seen = new Map();
  for (const x of lista || []) {
    const id = String(x?.id || ''), slug = String(x?.slug || '').toLowerCase();
    if (!/^\d{1,10}$/.test(id) || !/^[a-z0-9-]{1,80}$/.test(slug) || seen.has(id)) continue;
    const img = x?.img === 'player' || x?.img === 'team' ? x.img : '';
    seen.set(id, { id, slug, name: String(x?.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), kind: img || kindDe });
    if (seen.size >= MAX_JUGADORES) break;
  }
  return [...seen.values()];
}

// Lo que se pega: el JSON del marcador ({ pagina, futbol: [...], mma: [...] }; `clave` dice cuál) o, si no, enlaces sueltos
function leer(texto, clave, enlace, kindDe) {
  const s = String(texto || '').trim();
  try {
    const j = JSON.parse(s);
    const p = j && typeof j.pagina === 'object' && j.pagina ? j.pagina : {};
    const corto = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
    return { pagina: { url: corto(p.url, 200), titulo: corto(p.titulo, 200), h1: corto(p.h1, 120) }, jugadores: entradas(Array.isArray(j?.[clave]) ? j[clave] : [], kindDe) };
  } catch (_) {
    const sueltos = (s.match(/https?:\/\/\S+/g) || []).map(u => enlace.exec(u)).filter(Boolean).map(m => ({ slug: m[1], id: m[2] }));
    return { pagina: null, jugadores: entradas(sueltos, kindDe) };
  }
}

// La silueta de «sin foto»: la misma imagen para varios jugadores distintos
const siluetas = list => {
  const n = new Map();
  for (const x of list) n.set(x.huella, (n.get(x.huella) || 0) + 1);
  return new Set([...n].filter(([, c]) => c >= 3).map(([h]) => h));
};

// ---------- Con red ----------

async function descargar(kind, id) {
  const r = await fetch(IMG(kind, id), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15e3) });
  const tipo = (r.headers.get('content-type') || '').split(';')[0];
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`SofaScore respondió ${r.status}`);
  if (!/^image\/(png|jpeg|webp)$/.test(tipo)) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length || buf.length > MAX_BYTES) return null;
  return { buf, mime: tipo, huella: crypto.createHash('sha1').update(buf).digest('hex') };
}

// La importación de un deporte. Lo pegado va a una cola y se descarga por tandas, una detrás de otra (antes se rechazaba lo que llegaba
// con otra en marcha, y pegar equipo tras equipo se quedaba en el primero). En cada tanda se reconoce la silueta y se guardan las buenas.
// De cada servicio (su esquema): guardar(jugador, imagen, por), siluetasGuardadas() → Set, apuntarSilueta(huella) y omitir(jugadores) →
// Set de ids de los que no hay que bajar (ya tienen esa misma foto, o un administrador la quitó o subió otra). entre: la pausa entre dos
// descargas (las pruebas la ponen a 0)
const MAX_COLA = 100;
const clave = p => `${p.id}|${p.sofa}`;
function importador({ nombre, guardar, siluetasGuardadas, apuntarSilueta, omitir = async () => new Set(), entre = PAUSA }) {
  const vacio = () => ({ activa: false, total: 0, hechas: 0, guardadas: 0, sinFoto: 0, errores: 0, enCola: 0, empezada: null, acabada: null });
  let estado = vacio();
  const cola = [], pendientes = new Set();
  let corriendo = false;

  async function procesar(found, por) {
    const bajadas = [];
    for (const p of found) {
      try {
        const d = await descargar(p.kind, p.sofa);
        if (d) bajadas.push({ p, ...d }); else estado.sinFoto++;
      } catch (e) {
        estado.errores++;
        console.error(`[${nombre}] SofaScore`, p.name, e.message);
        if (/429|403/.test(e.message)) await pausa(60e3);
      }
      pendientes.delete(clave(p));
      estado.hechas++;
      await pausa(entre);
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
  async function correr() {
    corriendo = true;
    try {
      while (cola.length) {
        const t = cola.shift();
        estado.enCola = cola.length;
        await procesar(t.found, t.por).catch(e => console.error(`[${nombre}] SofaScore:`, e.message));
      }
    } finally {
      corriendo = false;
      estado = { ...estado, activa: false, enCola: 0, acabada: new Date().toISOString() };
    }
  }
  // Pone a la cola lo emparejado (sin lo que ya está o ya va en la cola) y devuelve al momento cuánto hay y cuánto falta para empezar
  async function empezar(recibidos, { found, missing }, por, extra = {}) {
    if (cola.length >= MAX_COLA) throw fail('Hay demasiadas importaciones de SofaScore en cola: espera a que acaben', 429);
    const omitidos = found.length ? await omitir(found) : new Set();
    const nuevos = found.filter(p => !omitidos.has(p.id) && !pendientes.has(clave(p)));
    const delante = estado.activa ? estado.total - estado.hechas : 0;
    if (nuevos.length) {
      if (!estado.activa) estado = { ...vacio(), activa: true, empezada: new Date().toISOString() };
      estado.total += nuevos.length;
      for (const p of nuevos) pendientes.add(clave(p));
      cola.push({ found: nuevos, por });
      estado.enCola = cola.length; // correr() la saca enseguida si no había ninguna
      if (!corriendo) correr();
    }
    return {
      recibidos, emparejados: found.length, yaEstaban: found.length - nuevos.length, nuevos: nuevos.length, sinEmparejar: missing.length,
      ejemplosSinEmparejar: missing.slice(0, 20), segundos: Math.round(nuevos.length * PAUSA / 1000), espera: nuevos.length ? Math.round(delante * PAUSA / 1000) : 0, ...extra
    };
  }
  return { empezar, estado: () => estado };
}

module.exports = { norm, tokens, parecido, emparejar, entradas, leer, siluetas, descargar, importador, IMG, PAUSA, MAX_COLA };

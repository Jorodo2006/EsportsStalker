'use strict';
// Fotos de SofaScore de los futbolistas (tabla football.fotos, migración 005; lo común en shared/sofascore.js, con la regla de SofaScore).
// El marcador se pulsa en la página de un equipo de SofaScore (la de su plantilla) o en la de un partido: copia los enlaces de sus
// jugadores (/football/player/<nombre>/<número>) y el título de la página. Aquí se reconoce de qué equipo es (por su nombre en la
// dirección, el título o el h1, entre los de todas nuestras competiciones), se empareja cada jugador con la plantilla de ESPN de ese
// equipo y se descargan las fotos de img.sofascore.com, una cada 1,5 s. Mandan sobre las de ESPN (photos.js)
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { versionDe } = require('../../shared/recorte');
const S = require('../../shared/sofascore');

const ENLACE = /sofascore\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?football\/player\/([a-z0-9-]+)\/(\d{1,10})(?:[/?#]|$)/i;

// ---------- Puro (pruebas en server/test/sofascore-futbol-mma.test.js) ----------

// De qué equipos es la página: los nuestros cuyo nombre sale entero en su dirección (/football/team/<nombre>/<número>), el título o el
// h1. Cuenta el nombre más largo que sale, de 5 letras o más, y no vale uno que sólo sale dentro del de otro («madrid» del Atlético
// en «real madrid»); vuelven los 4 que más. equipos: [{ id, name, nombres: [...] }]
function equiposDePagina(pagina, equipos) {
  if (!pagina) return [];
  const slug = /\/football\/team\/([a-z0-9-]+)\/\d+/i.exec(pagina.url || '')?.[1] || '';
  const texto = ` ${S.norm(`${slug.replace(/-/g, ' ')} ${pagina.titulo || ''} ${pagina.h1 || ''}`)} `;
  const cands = equipos
    .map(t => ({ t, k: (t.nombres || []).map(S.norm).filter(k => k.length >= 5 && texto.includes(` ${k} `)).sort((a, b) => b.length - a.length)[0] || '' }))
    .filter(x => x.k);
  return cands
    .filter(x => !cands.some(y => y.k.length > x.k.length && ` ${y.k} `.includes(` ${x.k} `)))
    .sort((a, b) => b.k.length - a.k.length)
    .slice(0, 4)
    .map(x => x.t);
}

// Los jugadores de la página con las plantillas de sus posibles equipos ([{ equipo: { id, name }, jugadores: [{ id, name }] }]).
// Primero, con dos nombres en común, se ve qué equipos son de verdad los de la página (2 emparejados o más; 1 si sólo se pegó uno):
// así uno que sólo salía por el nombre («Madrid» en «Real Madrid») no se lleva a nadie. Luego, con uno o dos equipos, basta un nombre
// de 4 letras («rodrygo» y «Rodrygo Goes»), porque en una plantilla no hay dos Rodrygo
function emparejarConPlantillas(jugadores, plantillas) {
  const de = ps => ps.flatMap(p => (p.jugadores || []).map(j => ({ id: String(j.id), name: j.name, equipo: p.equipo.id, equipoNombre: p.equipo.name })));
  const prueba = S.emparejar(jugadores, de(plantillas), 2);
  const cuenta = new Map();
  for (const f of prueba.found) cuenta.set(f.equipo, (cuenta.get(f.equipo) || 0) + 1);
  const minimo = Math.min(2, jugadores.length);
  const buenas = plantillas.filter(p => (cuenta.get(p.equipo.id) || 0) >= minimo);
  if (!buenas.length) return { found: [], missing: jugadores.map(e => e.name || e.slug.replace(/-/g, ' ')), equipos: [] };
  return { ...S.emparejar(jugadores, de(buenas), buenas.length <= 2 ? 1 : 2), equipos: buenas.map(p => p.equipo.name) };
}

const leer = texto => S.leer(texto, 'futbol', ENLACE, 'player');

// ---------- Con base de datos ----------

// Qué jugadores tienen la suya (id de ESPN → cuándo se guardó, para la dirección): se carga al arrancar y se apunta al guardar
const indice = new Map();
async function cargarIndice() {
  const { rows } = await query('SELECT espn, updated_at FROM football.fotos');
  indice.clear();
  for (const r of rows) indice.set(r.espn, new Date(r.updated_at).getTime());
}
// La dirección de la foto de SofaScore de un jugador de ESPN, o null
const fotoPropia = id => (id && indice.has(String(id)) ? `/api/football/foto/${encodeURIComponent(id)}?v=${versionDe(indice.get(String(id)))}` : null);

async function imagen(id) {
  const { rows } = await query('SELECT imagen, mime FROM football.fotos WHERE espn = $1', [String(id)]);
  return rows[0] || null;
}

const imp = S.importador({
  nombre: 'football',
  async guardar(p, d, por) {
    await query(`INSERT INTO football.fotos (espn, nombre, equipo, sofa, imagen, mime, huella, por) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (espn) DO UPDATE SET nombre = EXCLUDED.nombre, equipo = EXCLUDED.equipo, sofa = EXCLUDED.sofa, imagen = EXCLUDED.imagen,
        mime = EXCLUDED.mime, huella = EXCLUDED.huella, por = EXCLUDED.por, updated_at = now()`,
    [p.id, p.name, p.equipo || null, p.sofa, d.buf, d.mime, d.huella, String(por)]);
    indice.set(p.id, Date.now());
  },
  siluetasGuardadas: async () => new Set((await query('SELECT huella FROM football.sofascore_siluetas')).rows.map(r => r.huella)),
  apuntarSilueta: huella => query('INSERT INTO football.sofascore_siluetas (huella) VALUES ($1) ON CONFLICT (huella) DO UPDATE SET vista = now()', [huella]),
  // No se baja otra vez la que ya tiene ese jugador con ese mismo número, ni la que un administrador quitó
  async omitir(found) {
    const { rows } = await query(`SELECT espn, sofa FROM football.fotos WHERE espn = ANY($1::text[])
      UNION ALL SELECT espn, sofa FROM football.fotos_quitadas WHERE espn = ANY($1::text[])`, [found.map(p => p.id)]);
    const hay = new Set(rows.map(r => `${r.espn}|${r.sofa}`));
    return new Set(found.filter(p => hay.has(`${p.id}|${p.sofa}`)).map(p => p.id));
  }
});

// Quitar la de un jugador (un administrador, sólo la de SofaScore): vuelve la de ESPN, si tiene, y ese número de SofaScore no se le
// vuelve a poner (football.fotos_quitadas)
async function quitar(id, por) {
  const { rows } = await query(`WITH q AS (DELETE FROM football.fotos WHERE espn = $1 RETURNING espn, sofa)
    INSERT INTO football.fotos_quitadas (espn, sofa, por) SELECT espn, sofa, $2 FROM q
    ON CONFLICT (espn, sofa) DO UPDATE SET por = EXCLUDED.por, t = now() RETURNING espn`, [String(id), String(por)]);
  indice.delete(String(id));
  if (!rows.length) throw fail('Este jugador no tiene foto de SofaScore', 404);
  return { quitada: true };
}

// Las guardadas, para revisarlas (las más nuevas primero; con q, las de los nombres que lo llevan). equipos: los nuestros, para su nombre
async function lista(q, equipos) {
  const { rows } = await query('SELECT espn, nombre, equipo, updated_at FROM football.fotos ORDER BY updated_at DESC, nombre');
  const busca = S.norm(q || '');
  const deEquipo = new Map((equipos || []).map(t => [String(t.id), t.name]));
  const fotos = rows.filter(r => !busca || S.norm(`${r.nombre} ${deEquipo.get(r.equipo) || ''}`).includes(busca)).slice(0, 60)
    .map(r => ({ id: r.espn, nombre: r.nombre, equipo: deEquipo.get(r.equipo) || '', url: `/api/football/foto/${encodeURIComponent(r.espn)}?v=${versionDe(r.updated_at)}` }));
  return { total: rows.length, fotos };
}

// Lo pegado: equipos() da todos los nuestros con sus nombres y plantillaDe(equipo) sus jugadores de ESPN ([{ id, name }]). Devuelve al
// momento lo emparejado (con los equipos reconocidos) y descarga por detrás
async function importar(texto, { equipos, plantillaDe }, por) {
  const { pagina, jugadores } = leer(texto);
  if (!jugadores.length) throw fail('No hay futbolistas de SofaScore en lo pegado: usa el marcador en la página de un equipo de SofaScore');
  const cands = equiposDePagina(pagina, await equipos());
  if (!cands.length) throw fail('No sé de qué equipo es esta página: usa el marcador en la página de un equipo de SofaScore (la de su plantilla) o en la de un partido');
  const plantillas = [];
  for (const t of cands) plantillas.push({ equipo: t, jugadores: await plantillaDe(t).catch(() => []) });
  const r = emparejarConPlantillas(jugadores, plantillas);
  if (!r.equipos.length) throw fail(`Ninguno de estos jugadores está en la plantilla de ${cands.map(t => t.name).join(' ni de ')} que da ESPN`);
  return imp.empezar(jugadores.length, r, por, { equipos: r.equipos });
}

module.exports = { importar, estadoImportacion: () => imp.estado(), cargarIndice, fotoPropia, imagen, quitar, lista, equiposDePagina, emparejarConPlantillas, leer };

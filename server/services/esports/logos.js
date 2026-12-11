// Escudos de los equipos de Dota 2 y Valorant de otras fuentes que sí dejan enseñarlos en nuestra web. Los de Liquipedia responden
// 403 cuando se piden desde otra web, y sus condiciones no dicen nada de copiarlos: hasta que contesten, CS2 se queda con las iniciales.
//  - Dota 2: la API de OpenDota (api.opendota.com, gratuita, documentada y sin clave): /api/teams trae los equipos con su escudo,
//    que está en el servidor de imágenes de Steam. Una petición al día.
//  - Valorant: las clasificaciones por región de vlr.gg (su robots.txt sólo cierra /search, /rr/ y /post/): unas 12 páginas al día,
//    una cada 10 s, con nuestro User-Agent. Nunca su buscador.
// Lo leído se guarda en esports.cache (logos:<juego>) y vale un día. Si una fuente falla, se queda lo último que hubo y, si no hay
// nada, el escudo de Liquipedia, que la interfaz cambia por las iniciales.
const DAY = 864e5;
const PAGE_GAP = 10e3;
const VLR_REGIONS = ['europe', 'north-america', 'brazil', 'asia-pacific', 'korea', 'china', 'japan', 'la-s', 'la-n', 'oceania', 'mena', 'gc'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const decode = s => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
// El nombre para comparar: sin acentos, mayúsculas ni signos, y sin las palabras que unos ponen y otros no («Team», «Esports», «Gaming»)
const FILLER = /\b(team|esports?|e-sports?|gaming|club|clan)\b/g;
function norm(name) {
  const s = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return (s.replace(FILLER, ' ').replace(/\s+/g, '').trim() || s.replace(/\s+/g, ''));
}

// OpenDota /api/teams → [{ name, tag, logo }]
function parseOpenDota(list) {
  return (Array.isArray(list) ? list : []).filter(t => t && t.name && /^https:\/\//.test(t.logo_url || ''))
    .map(t => ({ name: String(t.name).trim(), tag: String(t.tag || '').trim(), logo: t.logo_url }));
}

// Una página de clasificación de vlr.gg → [{ name, logo }]
function parseVlr(html) {
  const out = [];
  for (const m of String(html).matchAll(/<a href="\/team\/\d+\/[^"]*" class="rank-item-team[^"]*">\s*<img src="([^"]+)" alt="([^"]*)"/g)) {
    const src = m[1].startsWith('//') ? 'https:' + m[1] : m[1];
    // El escudo genérico de vlr.gg para quien no tiene: mejor las iniciales
    if (!/^https:\/\//.test(src) || /\/img\/vlr\//.test(src)) continue;
    out.push({ name: decode(m[2]), logo: src });
  }
  return out;
}

// Índice nombre (y siglas, si las hay y no se repiten) → escudo. Ante dos equipos con el mismo nombre, el primero (el mejor clasificado)
function indexOf(teams) {
  const byName = new Map(), byTag = new Map(), dupTag = new Set();
  for (const t of teams) {
    const k = norm(t.name);
    if (k && !byName.has(k)) byName.set(k, t.logo);
    const tag = norm(t.tag);
    if (tag) { if (byTag.has(tag)) dupTag.add(tag); else byTag.set(tag, t.logo); }
  }
  for (const t of dupTag) byTag.delete(t);
  return { byName, byTag };
}

// El escudo de un equipo de un partido (name y code de Liquipedia), o null
function logoOf(index, team) {
  if (!index) return null;
  return index.byName.get(norm(team.name)) || (team.code && team.code !== team.name ? index.byName.get(norm(team.code)) || index.byTag.get(norm(team.code)) : null) || null;
}

// Los partidos con los escudos cambiados donde se conocen (copias: no toca lo guardado de Liquipedia)
function withLogos(index, events) {
  if (!index) return events;
  return events.map(e => ({ ...e, teams: e.teams.map(t => { const l = logoOf(index, t); return l ? { ...t, image: l } : t; }) }));
}

// ---------- Lectura ----------
const state = new Map(); // juego → { t, teams, index, running }
let store = null;
let ua = () => 'Sharpex/1.0';
const configure = ({ save, userAgent }) => { if (save) store = { save }; if (userAgent) ua = userAgent; };
function seed(game, t, teams) {
  if (Array.isArray(teams) && !(state.get(game)?.t >= t)) state.set(game, { t, teams, index: indexOf(teams), running: null });
}

async function get(url, json) {
  const res = await fetch(url, { headers: { 'User-Agent': ua(), Accept: json ? 'application/json' : 'text/html' }, signal: AbortSignal.timeout(30e3) });
  if (!res.ok) throw new Error(`${new URL(url).host} ha respondido ${res.status}`);
  return json ? res.json() : res.text();
}

const SOURCES = {
  dota2: async () => parseOpenDota(await get('https://api.opendota.com/api/teams', true)),
  valorant: async () => {
    const all = [];
    for (const [i, r] of VLR_REGIONS.entries()) {
      if (i) await sleep(PAGE_GAP);
      try { all.push(...parseVlr(await get(`https://www.vlr.gg/rankings/${r}`, false))); } catch (e) { console.warn(`Escudos de Valorant (${r}):`, e.message); }
    }
    if (!all.length) throw new Error('vlr.gg no ha devuelto ningún equipo');
    return all;
  }
};

function refresh(game) {
  const s = state.get(game) || {};
  if (s.running) return s.running;
  const running = SOURCES[game]().then(teams => {
    const t = Date.now();
    state.set(game, { t, teams, index: indexOf(teams), running: null });
    if (store) Promise.resolve(store.save(game, t, teams)).catch(e => console.error('Caché de escudos:', e.message));
  }).catch(e => {
    console.warn(`Escudos de ${game}:`, e.message);
    // Un fallo no vuelve a intentarse hasta dentro de una hora
    const prev = state.get(game) || {};
    state.set(game, { ...prev, t: Math.max(prev.t || 0, Date.now() - DAY + 3600e3), running: null });
  });
  state.set(game, { ...s, running });
  return running;
}

// Los partidos de un juego con sus escudos. No espera nunca: si toca renovar, se hace por detrás y sale en la siguiente visita
function apply(game, events) {
  if (!SOURCES[game]) return events;
  const s = state.get(game);
  if (!s || !s.t || Date.now() - s.t > DAY) refresh(game);
  return withLogos(s && s.index, events);
}

module.exports = { norm, parseOpenDota, parseVlr, indexOf, logoOf, withLogos, apply, configure, seed, refresh, GAMES: Object.keys(SOURCES) };

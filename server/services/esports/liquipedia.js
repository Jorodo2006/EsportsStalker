// CS2, Valorant y Dota 2: calendario, resultados y partidos en juego de Liquipedia (liquipedia.net), con el mismo formato
// de partido que lolesports (MatchEvent), para que la vista de LoL sirva para los cuatro juegos.
// Se lee la página «Liquipedia:Matches» de cada wiki con la API de MediaWiki (action=parse), tal como permiten sus condiciones
// de uso (liquipedia.net/api-terms-of-use): un User-Agent propio con contacto (LIQUIPEDIA_CONTACTO en el .env), nunca más de una
// lectura de página cada 30 s, y los datos se reutilizan en una caché. Su contenido es CC-BY-SA: la interfaz cita la fuente.
// Sin trucos: si no hay contacto o Liquipedia nos limita (429), no se lee y la app lo dice.

const pedia = require('./pedia-logos');
const freno = require('./pedia-freno');
const { contact, userAgent } = require('./contacto');

const BASE = 'https://liquipedia.net';
const GAMES = {
  cs2: { wiki: 'counterstrike', name: 'CS2' },
  valorant: { wiki: 'valorant', name: 'Valorant' },
  dota2: { wiki: 'dota2', name: 'Dota 2' }
};

// Cada cuánto se lee un juego como mucho: 10 min y, con algún partido en juego, 3. Era 2 min y medio siempre, y con los tres juegos
// abiertos se leía una página cada 32 s sin parar, justo en el límite de sus condiciones: nos limitaron (1-1-2027)
const EVERY = 10 * 60e3, EVERY_LIVE = 3 * 60e3;
// Hasta esto se sirve lo último que hubo al momento y se renueva por detrás. Antes eran 30 min y sólo en memoria: tras cada
// despliegue o media hora sin visitas la página esperaba a la cola de lecturas (una cada 32 s), más de un minuto el tercer juego.
// Ahora lo leído se guarda en esports.cache (store) y vale un día; sólo se espera si no hay nada
// Desde el 2-1-2027 vale una semana, no un día: limitados más de un día, la pantalla se quedaba vacía con partidos por jugar. La
// interfaz dice de cuándo es (readAt)
const STALE = 7 * 24 * 3600e3;
const OLD = 60 * 60e3;     // desde aquí ya no se sabe cómo va un partido empezado (más que SLOW: sin visitas, lo leído tiene media hora)
const GAP = 32e3;          // entre dos lecturas de página, para quedar por encima de los 30 s que piden
// El programador de cuotas pregunta cada minuto y sólo le hacen falta los partidos que vienen: para él vale lo de hace media hora.
// Leyendo cada 2 min y medio pedía una página por minuto día y noche, y Liquipedia acabó limitándonos (429)
const SLOW = 30 * 60e3;

const sleep = ms => new Promise(r => setTimeout(r, ms));
// Algún nombre llega ya mal codificado («QT DIGâˆž» por «QT DIG∞»: los bytes del UTF-8 leídos como Windows-1252). Si vuelve a ser UTF-8 válido, se arregla
const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x2c6: 0x88, 0x2030: 0x89, 0x160: 0x8a, 0x2039: 0x8b, 0x152: 0x8c,
  0x17d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x2dc: 0x98, 0x2122: 0x99, 0x161: 0x9a, 0x203a: 0x9b, 0x153: 0x9c, 0x17e: 0x9e, 0x178: 0x9f };
function repair(s) {
  if (!/[\u00c2-\u00f4]/.test(s)) return s;
  const bytes = [];
  for (const ch of s) { const c = ch.codePointAt(0), b = c < 256 ? c : CP1252[c]; if (b == null) return s; bytes.push(b); }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)); } catch (_) { return s; }
}
const decode = s => repair(String(s || '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'))
  .trim();
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const abs = u => (u ? (u.startsWith('//') ? 'https:' + u : u.startsWith('/') ? BASE + u : u) : null);
// El escudo para fondo oscuro si lo hay (Liquipedia trae uno claro y otro oscuro) y, si no, el único
// La imagen más grande que ofrece Liquipedia (la del srcset de 2x; la de src es de unos 40 px y se veía borrosa)
const biggest = img => {
  const set = (img.match(/\ssrcset="([^"]+)"/) || [])[1];
  const best = set && set.split(',').map(x => x.trim().split(/\s+/)).filter(x => x[0]).pop();
  return decode(best ? best[0] : (img.match(/\ssrc="([^"]+)"/) || [])[1]) || null;
};
const rawIcon = html => {
  const dark = html.match(/(?:team-template|league-icon-small-image)[^"]*darkmode[\s\S]*?(<img[^>]*>)/);
  const any = html.match(/(<img[^>]*>)/);
  return abs(biggest((dark || any || [])[1] || ''));
};
// La dirección con la que la interfaz la pide a nuestro servicio (pedia-logos.js): Liquipedia no deja enlazar sus imágenes
const icon = html => { const u = rawIcon(html); return u ? pedia.proxyUrl(u) || u : null; };

function parseOpponent(block) {
  const name = decode((block.match(/class="team-name">([^<]*)</) || [])[1]);
  const code = decode((block.match(/class="team-shortname">([^<]*)</) || [])[1]);
  return { name, code, image: icon(block) };
}

// html: la página «Liquipedia:Matches» (el «text» de action=parse). Devuelve los partidos con los dos equipos conocidos.
// Los del bloque «upcoming» son los que no han acabado: si su hora ya pasó, están en juego; los de «recent», ya terminados.
function parseMatches(html, game, now = Date.now()) {
  const kinds = [...String(html).matchAll(/data-match-ticker-type="(\w+)"/g)].map(m => ({ kind: m[1], at: m.index }));
  const out = new Map();
  kinds.forEach((k, i) => {
    const seg = String(html).slice(k.at, i + 1 < kinds.length ? kinds[i + 1].at : undefined);
    const chunks = seg.split('<div class="match-ticker-card"').slice(1);
    for (const c of chunks) {
      const ts = Number((c.match(/data-match-timestamp="(\d+)"/) || [])[1]);
      if (!ts) continue;
      const opp = [...c.matchAll(/<div class="match-ticker-card&#95;&#95;opponent( winner)?">([\s\S]*?)<div class="match-ticker-card&#95;&#95;opponent-score">([^<]*)<\/div>/g)];
      if (opp.length !== 2) continue;
      const teams = opp.map(o => ({ ...parseOpponent(o[2]), score: /^\d+$/.test(o[3].trim()) ? Number(o[3]) : null, winner: !!o[1] }));
      // «TBD»: el rival aún no se conoce
      if (teams.some(t => !t.name || /^tbd$/i.test(t.name))) continue;
      const over = k.kind === 'recent' || /data-finished="finished"/.test(c);
      const state = over ? 'completed' : ts * 1000 <= now ? 'inProgress' : 'unstarted';
      const tour = c.match(/match-ticker-card-tournament-name"><a[^>]*href="([^"#]*)[^"]*"[^>]*>([^<]*)</) || [];
      const bo = (c.match(/<div>Bo(\d+)<\/div>/) || [])[1];
      const id = `${game}-${ts}-${slug(teams[0].name)}-${slug(teams[1].name)}`.slice(0, 120);
      if (out.has(id)) continue;
      const anyWinner = teams.some(t => t.winner);
      out.set(id, {
        id, game,
        startTime: new Date(ts * 1000).toISOString(),
        state,
        blockName: '',
        league: decode(tour[2]),
        leagueSlug: slug(decode(tour[2])),
        leagueImage: icon((c.match(/<span class="league-icon-small-image[\s\S]*?<\/span><\/span>/) || [''])[0]),
        bestOf: bo ? Number(bo) : null,
        teams: teams.map(t => ({
          name: t.name, code: t.code || t.name, image: t.image,
          wins: state === 'unstarted' ? null : t.score,
          outcome: over && anyWinner ? (t.winner ? 'win' : 'loss') : null,
          record: ''
        }))
      });
    }
  });
  return [...out.values()].sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime));
}

// ligas para el desplegable, a partir de los partidos que hay
function leaguesOf(events) {
  const seen = new Map();
  for (const e of events) {
    if (!e.league || seen.has(e.league)) continue;
    seen.set(e.league, { id: e.league, slug: e.leagueSlug, name: e.league, region: '', image: e.leagueImage || '', priority: seen.size });
  }
  return [...seen.values()];
}

// ---------- lectura con límite de ritmo ----------
const state = new Map(); // juego → { t, events, error, running }
let chain = Promise.resolve(), last = 0;

// Una lectura de página cada GAP como mucho en todo el servicio, en cola
function slot(fn) {
  const run = chain.then(async () => {
    // Lo que estaba en cola cuando llegó el 429 no espera a que pase: falla ya
    if (freno.blocked()) throw new Error(freno.message());
    const wait = last + GAP - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    return fn();
  });
  chain = run.catch(() => {});
  return run;
}

async function fetchPage(game) {
  const url = `${BASE}/${GAMES[game].wiki}/api.php?action=parse&page=Liquipedia:Matches&prop=text&format=json&disablelimitreport=1`;
  const res = await fetch(url, {
    headers: { 'User-Agent': userAgent(), Accept: 'application/json', 'Accept-Encoding': 'gzip' },
    signal: AbortSignal.timeout(30000)
  });
  if (res.status === 429) { freno.limit(Date.now(), res.headers.get('retry-after')); throw new Error(freno.message()); }
  if (!res.ok) throw new Error(`Liquipedia ha respondido ${res.status}`);
  const j = await res.json();
  const html = j && j.parse && j.parse.text && j.parse.text['*'];
  if (!html) throw new Error('Liquipedia no ha devuelto la página de partidos');
  freno.ok();
  return html;
}

// Dónde se guarda lo leído para que sobreviva a los reinicios (index.js lo conecta con esports.cache); sin él, sólo en memoria
let store = null;
const useStore = s => { store = s; };
// Lo que había guardado, al arrancar
function seed(game, t, events) {
  if (GAMES[game] && Array.isArray(events) && !(state.get(game)?.t >= t)) state.set(game, { t, events, error: null, running: null });
}

function refresh(game) {
  const s = state.get(game) || {};
  if (s.running) return s.running;
  const tried = Date.now();
  const running = slot(() => fetchPage(game)).then(html => {
    const t = Date.now(), events = parseMatches(html, game);
    state.set(game, { t, events, error: null, running: null });
    if (store) Promise.resolve(store.save(game, t, events)).catch(e => console.error('Caché de Liquipedia:', e.message));
  }).catch(e => {
    const prev = state.get(game) || {};
    state.set(game, { ...prev, error: e.message, tried, running: null });
    throw e;
  });
  state.set(game, { ...s, running });
  running.catch(() => {});
  return running;
}

// Lo leído hace un rato, puesto al día con la hora: uno por jugar cuya hora ha pasado está en juego y, si la lectura ya es vieja, los
// empezados sin terminar se quitan (salían «en juego» con un marcador de horas antes). Pura
function aged(events, t, now = Date.now()) {
  const old = now - t > OLD;
  return events.flatMap(e => {
    if (e.state === 'completed' || !(Date.parse(e.startTime) <= now)) return [e];
    return old ? [] : [e.state === 'unstarted' ? { ...e, state: 'inProgress' } : e];
  });
}
// ¿Toca leer? Pura. También cuenta el último intento fallido: con la web caída, cada visita pedía otra vez
const due = (s, { slow = false, calm = false } = {}, now = Date.now()) => {
  const live = !slow && !calm && (s?.events || []).some(e => e.state !== 'completed' && Date.parse(e.startTime) <= now);
  return now - Math.max(s?.t || 0, s?.tried || 0) >= (slow ? SLOW : live ? EVERY_LIVE : EVERY);
};

// Los partidos de un juego: lo leído hace poco; si está caducado, lo último que hubo mientras se renueva por detrás.
// slow: a quien pregunta le vale lo de hace media hora (el programador de cuotas). calm: sin prisa aunque haya partidos en juego (el
// resolvedor de apuestas, que pregunta cada 5 min)
async function load(game, opts = {}) {
  if (!GAMES[game]) throw new Error('Juego desconocido');
  if (!contact()) throw new Error('Falta LIQUIPEDIA_CONTACTO (o PUBLIC_URL) en el .env: Liquipedia exige un contacto (web o correo del proyecto) en la cabecera User-Agent');
  const s = state.get(game);
  const age = s && s.t ? Date.now() - s.t : Infinity;
  // Limitados: lo que haya o el aviso, pero sin dejar a nadie esperando
  if (age < STALE) {
    if (!freno.blocked() && due(s, opts)) refresh(game).catch(() => {});
    return aged(s.events, s.t);
  }
  if (freno.blocked()) throw new Error(freno.message());
  if (s?.error && !s.running && !due(s, opts)) throw new Error(s.error);
  await refresh(game);
  return state.get(game).events;
}

// Sólo lo que ya hay en memoria, sin leer nada (para el buscador)
const cached = game => { const s = state.get(game); return s?.events ? aged(s.events, s.t) : []; };
// Cuándo se leyó lo que se sirve (ISO), para decirlo en la pantalla
const readAt = game => { const t = state.get(game)?.t; return t ? new Date(t).toISOString() : null; };

module.exports = { GAMES, parseMatches, leaguesOf, load, cached, readAt, aged, due, useStore, seed, refresh };

// Apuestas y ajustes en PostgreSQL (esquema bets). Antes era data.json en la carpeta de datos del usuario.
const crypto = require('crypto');
const { cleanFocus } = require('../../shared/focus');
const { query, tx } = require('../../shared/db');
const { fail } = require('../../shared/service');
const ticket = require('./ticket');

const DEFAULT_SETTINGS = {
  currency: '€',
  initialBankroll: 0,
  featuredBooks: 'Winamax,Betway', // orden de las columnas del comparador
  leaguepediaUser: '', // contraseña de bot de Fandom (opcional) para subir el límite
  leaguepediaPassword: '',
  lolesportsKey: '0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z',
  refreshSeconds: 30,
  favoriteLeagues: [],
  favorites: [], // equipos, jugadores y luchadores que sigue cada usuario: [{ sport, name, logo }]
  savedPicks: [], // apuestas favoritas de cada usuario (la estrella de las recomendaciones y del plan): cleanSavedPicks
  marketAliases: {}, // mercados enseñados por cada usuario (cleanAliases)
  welcomed: false, // ya vio la bienvenida de la cuenta nueva (banca inicial y deporte): no se le vuelve a enseñar
  unitSize: 0, // lo que vale una unidad en Mis apuestas (beneficio en unidades); 0 = el 1 % de la banca inicial
  walletFrom: '', // desde cuándo cuentan las apuestas en la cartera: '' todas, 'year' este año, o un día (src/lib/wallet-from.ts)
  publicProfile: false, // perfil público: sale en el ranking de apostadores con sus unidades y su yield, nunca su dinero (ranking.js)
  // Lecturas de cuotas programadas (las hace el lector de Docker)
  oddsAutoEnabled: true,
  oddsRefreshMinutes: 5,
  oddsAutoHours: 6, // partidos que empiezan en las próximas N horas: se leen cada oddsRefreshMinutes
  oddsFarEnabled: true, // el resto, hasta 48 h: cada hora, o cada 3 h a más de un día
  challengerOddsEnabled: true, // los Challenger: una lectura hasta 12 h antes y la de cierre (scheduler.js)
  signupOpen: true, // si se pueden crear cuentas nuevas desde la pantalla de entrada
  modelFocus: {} // foco de las recomendaciones por semana ({ lunes: 'balanced' | 'hit' | 'value' }, shared/focus.js)
};

// Los ajustes son de la app entera: sólo los cambia el administrador y valen para todos (migración 010). De cada usuario
// quedan su banca inicial (cada uno tiene su cartera), lo que vale su unidad, el filtro de ligas de la lista de LoL, sus
// favoritos, si ya vio la bienvenida de la cuenta nueva, los mercados que ha enseñado (marketAliases) y si su perfil es público
// (publicProfile), que no son ajustes de la app
const USER_KEYS = ['initialBankroll', 'unitSize', 'favoriteLeagues', 'favorites', 'savedPicks', 'welcomed', 'marketAliases', 'publicProfile', 'walletFrom'];

// Desde cuándo cuenta la cartera: este año, un día que exista o, lo demás, todas
const cleanFrom = v => (v === 'year' ? v : /^20\d{2}-\d{2}-\d{2}$/.test(String(v)) && new Date(`${v}T00:00:00Z`).toJSON()?.startsWith(v) ? v : '');

// Una cantidad de dinero que manda el navegador: un número de 0 en adelante con dos decimales (lo que no lo es, 0)
const cleanAmount = v => Math.round(Math.min(1e9, Math.max(0, Number(v) || 0)) * 100) / 100;

// Favoritos: lo manda el navegador, así que se limpia. Se identifican por deporte y nombre (el mismo que buscan /api/search
// y la ficha del partido); el escudo es sólo para pintarlo, y sólo se admite una dirección https
const FAV_SPORTS = ['lol', 'basket', 'tennis', 'football', 'mma'];
const MAX_FAVORITES = 60;
function cleanFavorites(v) {
  if (!Array.isArray(v)) throw fail('Los favoritos tienen que ser una lista');
  const seen = new Set(), out = [];
  for (const x of v) {
    const sport = String(x?.sport || ''), name = String(x?.name || '').trim().slice(0, 80);
    if (!FAV_SPORTS.includes(sport) || !name) continue;
    const key = `${sport}|${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Los de Liquipedia llegan por nuestra propia ruta (esports/pedia-logos.js), sin https delante
    const logo = typeof x.logo === 'string' && /^(https:\/\/|\/api\/esports\/logo\?u=)[^\s"'<>]{1,300}$/.test(x.logo) ? x.logo : undefined;
    out.push(logo ? { sport, name, logo } : { sport, name });
    if (out.length >= MAX_FAVORITES) break;
  }
  return out;
}
// Apuestas favoritas (components/SavedPicks.tsx): las manda el navegador, así que se limpian. Sólo textos cortos, números con
// sentido, imágenes https y su partido (ref, para seguirla en directo). Se quitan solas 36 h después de empezar su partido (en la
// app, en cuanto acaba) y como mucho MAX_SAVED
const SAVED_SPORTS = ['basket', 'tennis', 'football', 'mma'];
const MAX_SAVED = 40, SAVED_KEEP = 36 * 3600e3;
const txt = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const https = v => (typeof v === 'string' && /^https:\/\/[^\s"'<>]{1,300}$/.test(v) ? v : undefined);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
// Las fotos de SofaScore de luchadores y futbolistas las da nuestro servidor (mma/ y football/sofascore.js): dirección propia, sin dominio
const FOTO_PROPIA = /^\/api\/(mma\/foto\/[A-Za-z0-9%:-]{1,120}|football\/foto\/\d{1,12})(\?v=\d{1,15})?$/;
function cleanFace(f) {
  if (!f || typeof f !== 'object') return undefined;
  const out = {};
  for (const k of ['photo', 'badge', 'logo']) if (https(f[k]) || (k === 'photo' && typeof f[k] === 'string' && FOTO_PROPIA.test(f[k]))) out[k] = f[k];
  if (txt(f.name, 80)) out.name = txt(f.name, 80);
  const pair = Array.isArray(f.pair) ? f.pair.map(https).filter(Boolean).slice(0, 2) : [];
  if (pair.length) out.pair = pair;
  return Object.keys(out).length ? out : undefined;
}
function cleanSavedPicks(v, now = Date.now()) {
  if (!Array.isArray(v)) throw fail('Las apuestas favoritas tienen que ser una lista');
  const seen = new Set(), out = [];
  for (const x of v) {
    const sport = String(x?.sport || ''), id = txt(x?.id, 200), match = txt(x?.match, 120), start = Date.parse(x?.start);
    const price = num(x?.price, 1, 1000);
    if (!SAVED_SPORTS.includes(sport) || !id || !match || !Number.isFinite(start) || price == null || seen.has(id)) continue;
    if (start < now - SAVED_KEEP) continue;
    seen.add(id);
    const r = x.ref;
    const ref = r && r.sport === sport && txt(r.match, 120) && txt(r.key, 200) && txt(r.out, 40)
      ? { sport, match: txt(r.match, 120), key: txt(r.key, 200), out: txt(r.out, 40), start: new Date(start).toISOString() } : undefined;
    const face = cleanFace(x.face);
    out.push({
      id, sport, match, event: txt(x.event, 120), league: txt(x.league, 80), title: txt(x.title, 160) || id, start: new Date(start).toISOString(),
      book: txt(x.book, 40), price, p: num(x.p, 0, 1) ?? 0, ev: num(x.ev, -1, 10) ?? 0, rel: Math.round(num(x.rel, 0, 100) ?? 0),
      ...(txt(x.market, 160) ? { market: txt(x.market, 160) } : {}), ...(txt(x.selection, 160) ? { selection: txt(x.selection, 160) } : {}),
      ...(ref ? { ref } : {}), ...(face ? { face } : {}),
      savedAt: Number.isFinite(Date.parse(x.savedAt)) ? new Date(Date.parse(x.savedAt)).toISOString() : new Date(now).toISOString()
    });
    if (out.length >= MAX_SAVED) break;
  }
  return out;
}
// Mercados que el usuario ha enseñado (el formulario de apuesta): { texto que no se entendía, sin acentos: mercado de la app }.
// Lo manda el navegador: sólo textos cortos y como mucho MAX_ALIASES
const MAX_ALIASES = 200;
function cleanAliases(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail('Los mercados enseñados tienen que ser un objeto');
  const out = {};
  for (const [k, x] of Object.entries(v).slice(-MAX_ALIASES)) {
    const key = ticket.aliasKey(k), val = String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (key && val) out[key] = val;
  }
  return out;
}
const SECRET_KEYS = ['leaguepediaUser', 'leaguepediaPassword', 'lolesportsKey'];

const OLD_FEATURED = ['Pinnacle,Bet365,Bwin,Betfair Ex,William Hill,Unibet,Betway,1xBet,Codere,Betsson,Marathonbet,Stake', 'Bet365,Winamax,Betway,Betfair,William Hill', 'Bet365,Winamax,William Hill,Betway'];
// Ajustes de las antiguas fuentes por API (Pinnacle, OddsPapi, Unibet…), que ya no se usan
const OBSOLETE = ['usePinnacle', 'useWinamax', 'useKambi', 'oddspapiKey', 'oddspapiBookmakers', 'pinnacleKey', 'oddsProvider'];

// Sin usuario (los demás servicios) sólo cuentan los ajustes comunes
async function getSettings(userId) {
  const { rows } = await query('SELECT key, value FROM bets.settings');
  // De lo guardado por cada usuario sólo cuenta lo suyo (USER_KEYS): las filas antiguas de moneda o casas no pisan las comunes
  const own = userId ? (await query('SELECT key, value FROM bets.user_settings WHERE user_id = $1 AND key = ANY($2)', [userId, USER_KEYS])).rows : [];
  const s = { ...DEFAULT_SETTINGS, ...Object.fromEntries([...rows, ...own].map(r => [r.key, r.value])) };
  // La lista de casas de versiones anteriores pasa a la nueva por defecto
  if (OLD_FEATURED.includes(s.featuredBooks)) s.featuredBooks = DEFAULT_SETTINGS.featuredBooks;
  // Bet365 se quitó: no se deja leer desde el lector de Docker
  s.featuredBooks = String(s.featuredBooks || '').split(',').map(x => x.trim()).filter(x => x && !/^bet ?365$/i.test(x)).join(',') || DEFAULT_SETTINGS.featuredBooks;
  for (const k of OBSOLETE) delete s[k];
  return s;
}

// Cada uno guarda lo suyo (USER_KEYS); el resto, sólo el administrador, y vale para todos. Quien no lo es y manda un ajuste
// común recibe un 403: la interfaz no se lo enseña, así que sería una petición a mano
async function setSettings(userId, isAdmin, patch) {
  const entries = Object.entries(patch || {}).filter(([k, v]) => k in DEFAULT_SETTINGS && v !== undefined)
    .map(([k, v]) => [k, k === 'favorites' ? cleanFavorites(v) : k === 'savedPicks' ? cleanSavedPicks(v) : k === 'marketAliases' ? cleanAliases(v) : k === 'modelFocus' ? cleanFocus(v) : k === 'welcomed' || k === 'publicProfile' ? v === true : k === 'unitSize' ? cleanAmount(v) : k === 'walletFrom' ? cleanFrom(v) : v]);
  if (!isAdmin && entries.some(([k]) => !USER_KEYS.includes(k))) throw fail('Sólo el administrador puede cambiar los ajustes', 403);
  await tx(async c => {
    for (const [k, v] of entries) {
      if (USER_KEYS.includes(k)) {
        await c.query(`INSERT INTO bets.user_settings (user_id, key, value) VALUES ($1, $2, $3::jsonb)
          ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [userId, k, JSON.stringify(v)]);
      } else if (isAdmin) {
        await c.query(`INSERT INTO bets.settings (key, value) VALUES ($1, $2::jsonb)
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [k, JSON.stringify(v)]);
      }
    }
  });
  return getSettings(userId);
}

// El primer usuario se queda con las apuestas y las preferencias de cuando no había cuentas
async function claimExisting(c, userId) {
  await c.query('UPDATE bets.bets SET user_id = $1 WHERE user_id IS NULL', [userId]);
  await c.query(`INSERT INTO bets.user_settings (user_id, key, value)
    SELECT $1, key, value FROM bets.settings WHERE key = ANY($2)`, [userId, USER_KEYS]);
  await c.query('DELETE FROM bets.settings WHERE key = ANY($1)', [USER_KEYS]);
}

// ---------- Apuestas ----------
const LEGS_SQL = `(SELECT json_agg(json_build_object('event', l.event, 'league', l.league, 'market', l.market,
  'selection', l.selection, 'odds', l.odds, 'status', l.status, 'sport', l.sport, 'ref', l.ref) ORDER BY l.pos) FROM bets.bet_legs l WHERE l.bet_id = b.id) AS legs,
  (SELECT json_agg(json_build_object('pos', c.pos, 'match', c.match, 'key', c.key, 'out', c.out, 'price', c.price, 'book', c.book))
    FROM bets.closing c WHERE c.bet_id = b.id) AS closing`;

// La cuota de cierre guardada (closing.js) de la simple (pos −1) o de una selección, si sigue siendo de la misma selección (si se
// editó la apuesta y cambió, no vale). { price, book }; price null: se buscó y no la hay. Va fuera del ref: no viaja al pasar la
// apuesta a un amigo (friends.js, shareable) ni se puede mandar desde el navegador
function closeAt(closing, pos, ref) {
  const c = ref && (closing || []).find(x => x.pos === pos && x.match === ref.match && x.key === ref.key && x.out === ref.out);
  return c ? { close: { price: c.price, book: c.book } } : {};
}

function fromRow(r) {
  const bet = {
    id: r.id, date: r.date, sport: r.sport, league: r.league, event: r.event, market: r.market, selection: r.selection,
    bookmaker: r.bookmaker, odds: r.odds, stake: r.stake, status: r.status, cashout: r.cashout, notes: r.notes
  };
  if (r.ref) Object.assign(bet, { ref: r.ref }, closeAt(r.closing, -1, r.ref));
  if (r.legs && r.legs.length) bet.legs = r.legs.map((l, pos) => (l.ref ? { ...l, ...closeAt(r.closing, pos, l.ref) } : (({ ref: _, ...x }) => x)(l)));
  return bet;
}

// Sólo para el resolvedor (settle.js): una apuesta por su id, sin filtrar por usuario. Nunca se expone en una ruta;
// el resolvedor la vuelve a guardar con el user_id de su fila
async function getBet(id) {
  const { rows } = await query(`SELECT b.*, ${LEGS_SQL} FROM bets.bets b WHERE b.id = $1`, [String(id)]);
  return rows[0] ? fromRow(rows[0]) : null;
}

// Una apuesta del usuario (y sólo suya): para enviarla a un amigo. getBet, que no filtra, es sólo del resolvedor
async function getOwnBet(userId, id) {
  const { rows } = await query(`SELECT b.*, ${LEGS_SQL} FROM bets.bets b WHERE b.id = $1 AND b.user_id = $2`, [String(id), userId]);
  return rows[0] ? fromRow(rows[0]) : null;
}

async function listBets(userId) {
  const { rows } = await query(`SELECT b.*, ${LEGS_SQL} FROM bets.bets b WHERE b.user_id = $1 ORDER BY b.seq`, [userId]);
  return rows.map(fromRow);
}

// Las apuestas con pronóstico en el canal de Telegram (canal/canal.js): sólo las que su dueño, administrador, marcó en el cupón
// para subirlas. Es la excepción a que un administrador no ve apuestas de otro, y por eso siempre va por bets.canal_posts.
// states: los del pronóstico; pruebas: true/false para quedarse con lo publicado en ese modo (null, todo); betId: sólo esa.
// Cada una con su dueño (userId)
async function canalBets({ states, pruebas = null, betId = null }) {
  const { rows } = await query(`SELECT b.*, ${LEGS_SQL}, p.payload->>'stakeCanal' AS stake_canal FROM bets.bets b
    JOIN bets.canal_posts p ON p.bet_id = b.id AND p.kind = 'pronostico'
    WHERE p.state = ANY($1) AND ($2::boolean IS NULL OR p.pruebas = $2) AND ($3::text IS NULL OR b.id = $3)
    ORDER BY b.seq`, [states, pruebas, betId]);
  // stakeCanal: el stake en unidades elegido para el canal (canal.js), que manda sobre el importe entre la unidad
  return rows.map(r => ({ ...fromRow(r), userId: String(r.user_id), stakeCanal: r.stake_canal ? Number(r.stake_canal) : null }));
}

// ---------- Apuestas comprobadas (ranking.js) ----------
// Lo que decide una apuesta: si el usuario lo cambia, la apuesta vuelve a empezar (edited_at) y deja de estar comprobada. Las
// notas, la casa y la fecha no cuentan; de su partido, sólo cuál es (no si ya está resuelta)
const items = b => (b.legs?.length ? b.legs : [b]);
const refId = r => (r ? [r.sport, r.match, r.key, r.out] : null);
function decisive(b) {
  return JSON.stringify([b.sport, b.odds, b.stake, b.status, b.cashout, ...items(b).map(i => [i.event, i.market, i.selection, i.odds, i.status, refId(i.ref)])]);
}
// «Resuelta por la app» (ref.settled) sólo la pone el resolvedor: lo que mande el navegador se cambia por lo guardado, si sigue
// siendo el mismo partido y mercado. Si no, se quita (al volver a estar pendiente, la resolverá él)
function keepSettled(b, before) {
  const was = before ? items(before) : [];
  const fix = (it, i) => {
    if (!it.ref) return it;
    const old = was[i]?.ref;
    const { settled: _, ...ref } = it.ref;
    return { ...it, ref: old?.settled && JSON.stringify(refId(old)) === JSON.stringify(refId(it.ref)) ? { ...ref, settled: old.settled } : ref };
  };
  return b.legs?.length ? { ...b, legs: b.legs.map(fix) } : fix(b, 0);
}
// ¿Queda comprobable? Resuelta y con todas sus selecciones resueltas por el resolvedor
const settledByApp = b => b.status !== 'pending' && b.status !== 'void' && items(b).every(i => i.ref?.settled);

// Guarda la apuesta (ya normalizada) con sus selecciones. onlyNew: no pisa una existente (importar).
// El id lo manda el cliente y es único entre todos: nunca se puede pisar la apuesta de otro usuario.
// Devuelve la apuesta tal y como queda guardada (o false si onlyNew y ya existía).
// opts.system: la guarda el resolvedor (settle.js), con la hora real del partido (opts.kickoff): no cuenta como un cambio del
// usuario y, si la deja resuelta, decide si queda comprobada (apuntada y cambiada por última vez antes de esa hora)
async function writeBet(c, userId, b, onlyNew, opts = {}) {
  if (onlyNew) {
    const { rows } = await c.query('SELECT user_id FROM bets.bets WHERE id = $1', [b.id]);
    if (rows[0] && String(rows[0].user_id) === String(userId)) return false;
    if (rows[0]) b = { ...b, id: crypto.randomUUID() }; // el CSV de otro usuario: para éste es una apuesta nueva
  }
  let changed = false;
  if (!opts.system) {
    const { rows } = await c.query(`SELECT b.*, ${LEGS_SQL} FROM bets.bets b WHERE b.id = $1 AND b.user_id = $2`, [b.id, userId]);
    const before = rows[0] ? fromRow(rows[0]) : null;
    b = keepSettled(b, before);
    changed = !before || decisive(before) !== decisive(b);
  }
  const vals = [b.id, b.date, b.league, b.event, b.market, b.selection, b.bookmaker, b.odds, b.stake, b.status, b.cashout, b.notes, b.sport, userId,
    b.ref ? JSON.stringify(b.ref) : null, changed];
  const r = await c.query(`INSERT INTO bets.bets (id, date, league, event, market, selection, bookmaker, odds, stake, status, cashout, notes, sport, user_id, ref)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb)
    ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date, sport = EXCLUDED.sport, league = EXCLUDED.league, event = EXCLUDED.event,
      market = EXCLUDED.market, selection = EXCLUDED.selection, bookmaker = EXCLUDED.bookmaker, odds = EXCLUDED.odds,
      stake = EXCLUDED.stake, status = EXCLUDED.status, cashout = EXCLUDED.cashout, notes = EXCLUDED.notes, ref = EXCLUDED.ref, updated_at = now(),
      edited_at = CASE WHEN $16 THEN now() ELSE bets.bets.edited_at END, checked = CASE WHEN $16 THEN false ELSE bets.bets.checked END
    WHERE bets.bets.user_id = EXCLUDED.user_id`, vals);
  if (!r.rowCount) throw fail('Esa apuesta no existe', 404);
  await c.query('DELETE FROM bets.bet_legs WHERE bet_id = $1', [b.id]);
  for (const [i, l] of (b.legs || []).entries()) {
    await c.query(`INSERT INTO bets.bet_legs (bet_id, pos, event, league, market, selection, odds, status, sport, ref)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`, [b.id, i, l.event, l.league, l.market, l.selection, l.odds, l.status, l.sport, l.ref ? JSON.stringify(l.ref) : null]);
  }
  if (opts.system) {
    await c.query(`UPDATE bets.bets SET kickoff = LEAST(kickoff, $2::timestamptz),
      checked = COALESCE($3 AND edited_at < LEAST(kickoff, $2::timestamptz), false) WHERE id = $1`, [b.id, opts.kickoff || null, settledByApp(b)]);
  }
  return b;
}

// Devuelve lo que queda guardado (sin el «resuelta por la app» que no valga: keepSettled)
// El importe de una apuesta nueva: más de 0 y con dos decimales como mucho (stakeOf de src/lib/format.ts). Sólo en las nuevas: las de
// antes y las importadas pueden llevar 0 o más decimales y tienen que poder editarse y resolverse
function checkNewStake(b) {
  const raw = String(b?.stake ?? '').trim().replace(',', '.');
  const n = Number(raw);
  if (raw === '' || !Number.isFinite(n) || n <= 0) throw fail('El importe tiene que ser un número mayor que 0');
  if (Math.abs(Math.round(n * 100) - n * 100) > 1e-6) throw fail('El importe lleva dos decimales como mucho');
}

async function saveBet(userId, bet, opts = {}) {
  const clean = normalizeBet(bet);
  return tx(c => writeBet(c, userId, clean, false, opts));
}

async function deleteBet(userId, id) {
  await query('DELETE FROM bets.bets WHERE id = $1 AND user_id = $2', [String(id), userId]);
}

// Añade las que no estén ya (por id); devuelve cuántas son nuevas
async function importBets(userId, list) {
  if (!Array.isArray(list)) throw fail('Se esperaba una lista de apuestas');
  if (list.length > MAX_IMPORT) throw fail(`Se pueden importar como máximo ${MAX_IMPORT} apuestas de una vez`);
  // Las que no pasan la validación se saltan; no se pierde todo el fichero por una fila mala
  const clean = [];
  for (const b of list) {
    try { clean.push(normalizeBet({ ...b, id: b?.id || undefined })); } catch (_) { /* fila no válida */ }
  }
  return tx(async c => {
    let n = 0;
    for (const b of clean) if (await writeBet(c, userId, b, true)) n++;
    return n;
  });
}

const STATUSES = ['pending', 'won', 'lost', 'void', 'cashout', 'halfwon', 'halflost'];
const LEG_STATUSES = ['pending', 'won', 'lost', 'void'];
const SPORTS = ['lol', 'basket', 'tennis', 'football', 'mma'];
// Sin deporte (apuestas de antes o importadas) es LoL
const sportOf = v => (v === 'nba' ? 'basket' : SPORTS.includes(v) ? v : 'lol');
const today = () => new Date().toISOString().slice(0, 10);
// La columna es DATE: sólo vale 'AAAA-MM-DD' (si viene con hora, se corta)
const day = v => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : today());

// Límites: lo que mande el cliente no es de fiar (ver tareas de seguridad). Si algo se sale, se rechaza la apuesta
const MAX_MONEY = 1e6, MAX_ODDS = 1000, MAX_LEGS = 30, MAX_IMPORT = 5000;
const MAX_TEXT = { id: 64, league: 120, event: 300, market: 120, selection: 300, bookmaker: 60, notes: 2000 };

// A qué partido y mercado pertenece (para resolverla sola). Viene del cliente: se valida y lo que no cuadra se descarta
// (la apuesta se guarda igual, sin resolución automática). settled y guessed sólo los pone el resolvedor
function cleanRef(r, sport) {
  if (!r || typeof r !== 'object') return null;
  const s = v => String(v ?? '');
  if (!SPORTS.includes(s(r.sport) || sport)) return null;
  if (!/^[\w:.-]{1,80}$/.test(s(r.match)) || !s(r.key) || s(r.key).length > 200 || !/^[\w-]{1,20}$/.test(s(r.out))) return null;
  const out = { sport: s(r.sport) || sport, match: s(r.match), key: s(r.key), out: s(r.out) };
  if (r.start && !Number.isNaN(Date.parse(r.start))) out.start = new Date(r.start).toISOString();
  if (r.guessed === true) out.guessed = true;
  if (r.settled && typeof r.settled === 'object') out.settled = { at: s(r.settled.at).slice(0, 40), text: s(r.settled.text).slice(0, 200) };
  const modelo = cleanModelo(r.modelo);
  if (modelo) out.modelo = modelo;
  return out;
}
// Lo que decía la recomendación de la que salió la apuesta (la app lo pone al mandarla al cupón): el canal de Telegram lo usa
// para el sello «Modelo Sharpex», la probabilidad y la tarjeta. No cuenta en decisive: no cambia cómo se resuelve
function cleanModelo(m) {
  if (!m || typeof m !== 'object') return undefined;
  const p = num(m.p, 0, 1);
  if (p == null) return undefined;
  const out = { p: Math.round(p * 1000) / 1000 };
  const fiab = num(m.fiab, 0, 100);
  if (fiab != null) out.fiab = Math.round(fiab);
  const ev = num(m.ev, -1, 10);
  if (ev != null) out.ev = Math.round(ev * 1000) / 1000;
  if (txt(m.titulo, 160)) out.titulo = txt(m.titulo, 160);
  if (txt(m.partido, 160)) out.partido = txt(m.partido, 160);
  if (txt(m.porque, 300)) out.porque = txt(m.porque, 300);
  const cara = cleanFace(m.cara);
  if (cara) out.cara = cara;
  return out;
}

// { ref } sólo si lo hay: las apuestas sin partido quedan igual que antes
const withRef = (r, sport) => { const ref = cleanRef(r, sport); return ref ? { ref } : {}; };

function normalizeBet(b) {
  if (!b || typeof b !== 'object') throw fail('Apuesta no válida');
  // Texto con tope de longitud; un número que no lo es (NaN, "abc") se rechaza en vez de guardarse como 0
  const text = (v, key) => {
    const s = String(v ?? '').trim();
    if (s.length > MAX_TEXT[key]) throw fail(`El campo ${key} es demasiado largo (máximo ${MAX_TEXT[key]} caracteres)`);
    return s;
  };
  const num = (v, what) => {
    const raw = String(v ?? '').trim();
    if (raw === '') return 0;
    const n = Number(raw.replace(',', '.'));
    if (!isFinite(n)) throw fail(`${what} no es un número`);
    return n;
  };
  const money = (v, what) => {
    const n = num(v, what);
    if (n < 0 || n > MAX_MONEY) throw fail(`${what} fuera de rango (0 a ${MAX_MONEY})`);
    return n;
  };
  // 0 = sin cuota todavía; si la hay, tiene que ser una cuota decimal real
  const odds = (v, what) => {
    const n = num(v, what);
    if (n !== 0 && (n < 1 || n > MAX_ODDS)) throw fail(`${what} fuera de rango (1 a ${MAX_ODDS})`);
    return n;
  };
  let legs = b.legs;
  if (typeof legs === 'string') { try { legs = JSON.parse(legs); } catch (_) { legs = null; } } // desde CSV
  if (Array.isArray(legs) && legs.length > MAX_LEGS) throw fail(`Una combinada admite como máximo ${MAX_LEGS} selecciones`);
  legs = Array.isArray(legs) ? legs.filter(l => l && typeof l === 'object').map(l => ({
    event: text(l.event, 'event'), league: text(l.league, 'league'), market: text(l.market, 'market'),
    selection: text(l.selection, 'selection'), odds: odds(l.odds, 'La cuota'), status: LEG_STATUSES.includes(l.status) ? l.status : 'pending',
    sport: sportOf(l.sport ?? b.sport), ...withRef(l.ref, sportOf(l.sport ?? b.sport))
  })).filter(l => l.selection || l.event) : [];
  if (legs.length >= 2) return normalizeCombo(b, legs, money, text, odds);
  return {
    id: b.id ? text(b.id, 'id') : crypto.randomUUID(),
    date: day(b.date),
    sport: sportOf(b.sport),
    league: text(b.league, 'league'),
    event: text(b.event, 'event'),
    market: text(b.market || 'Ganador del partido', 'market'),
    selection: text(b.selection, 'selection'),
    bookmaker: text(b.bookmaker, 'bookmaker'),
    odds: odds(b.odds, 'La cuota'),
    stake: money(b.stake, 'La apuesta'),
    status: STATUSES.includes(b.status) ? b.status : 'pending',
    cashout: money(b.cashout, 'El cash out'),
    notes: text(b.notes, 'notes'),
    ...withRef(b.ref, sportOf(b.sport))
  };
}

// Combinada: la cuota es el producto de las selecciones (las nulas cuentan 1) y el estado sale de ellas:
// una perdida → perdida; todas resueltas → ganada (o nula si todas son nulas). El cash out se respeta.
// La cuota de una combinada: si todas las selecciones tienen la suya, su producto (y una nula cuenta como 1, como en las casas);
// si alguna no la tiene (0: «Crear apuesta», cuota mejorada, apuntada sólo con la total), la total que se manda
function normalizeCombo(b, legs, money, text, oddsOf) {
  const product = Math.round(legs.reduce((p, l) => p * (l.status === 'void' ? 1 : l.odds || 1), 1) * 100) / 100;
  const given = b.odds == null || b.odds === '' ? 0 : oddsOf(b.odds, 'La cuota');
  const odds = legs.every(l => l.odds > 1) || !(given > 1) ? product : Math.round(given * 100) / 100;
  let status = 'pending';
  if (legs.some(l => l.status === 'lost')) status = 'lost';
  else if (legs.every(l => l.status !== 'pending')) status = legs.every(l => l.status === 'void') ? 'void' : 'won';
  if (b.status === 'cashout') status = 'cashout';
  const uniq = xs => [...new Set(xs.filter(Boolean))];
  const sports = uniq(legs.map(l => l.sport));
  return {
    id: b.id ? text(b.id, 'id') : crypto.randomUUID(),
    date: day(b.date),
    sport: sports.length === 1 ? sports[0] : 'mix',
    league: uniq(legs.map(l => l.league)).join(' / '),
    event: legs.map(l => l.event).join(' + '),
    market: 'Combinada',
    selection: legs.map(l => l.selection).join(' + '),
    bookmaker: text(b.bookmaker, 'bookmaker'),
    odds,
    stake: money(b.stake, 'La apuesta'),
    status,
    cashout: money(b.cashout, 'El cash out'),
    notes: text(b.notes, 'notes'),
    legs
  };
}

module.exports = { USER_KEYS, cleanFrom, cleanAmount, cleanFavorites, cleanSavedPicks,getOwnBet, checkNewStake, getSettings, setSettings, claimExisting, getBet, listBets, canalBets, saveBet, deleteBet, importBets, normalizeBet, DEFAULT_SETTINGS, OBSOLETE, SECRET_KEYS, decisive, keepSettled, settledByApp };

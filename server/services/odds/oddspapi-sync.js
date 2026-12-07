// Lecturas de Bet365 por OddsPapi: cuándo se pide qué, con qué partido de la app va cada uno y dónde se guarda. El cupo es
// pequeño (250 peticiones al mes por clave, oddspapi.js) y cada petición trae hasta 5 competiciones enteras, así que se lee:
//  - dos veces al día (DAY_SLOTS: 10:15 y 16:00), las competiciones de las próximas 24 h, la NBA la primera;
//  - antes de los partidos: 20-60 min antes de cada tanda (las cuotas de cerca son las que valen para apostar, para las surebets y
//    para medir el modelo). Los huecos hasta 5 se llenan con las competiciones que juegan en las próximas horas;
//  - a mano («Actualizar cuotas» de un partido), si no se ha leído en 2 h y queda cupo de hoy.
// Una petición puede mezclar deportes (comprobado el 3-12-2026), así que baloncesto y fútbol van juntos si usan la misma clave. Y el
// cupo del día acaba a medianoche UTC (la 1 de la madrugada en España): lo que necesita la NBA de esa noche se guarda (reserved) para
// que no se lo lleve antes el fútbol.
// El tenis, con su propia clave (ODDSPAPI_KEY_TENNIS), cuatro veces al día (TENNIS_SLOTS: ATP y Challenger en todas, WTA en la
// primera) y sin lecturas antes de los partidos.
const { query } = require('../../shared/db');
const bridge = require('./bridge');
const api = require('./oddspapi');
const { BOOKMAKER, LEAGUES, convert, tennisTournaments } = require('./oddspapi-map');
const { orient } = require('./equipos');

const SPORT_ID = { football: 10, basket: 11, tennis: 12 };
// Deportes que se planifican juntos y su prioridad: la NBA delante
const TEAM_SPORTS = ['basket', 'football'];
const NBA = LEAGUES.basket.nba;
// Horas fijas [minuto del día en España, motivo], para baloncesto y fútbol. Salen del historial de Bet365 de 14 partidos de la NBA: a
// las 9 tenía líneas de jugador en 6, a las 10:15 en 11 y a las 16 en todos (docs/specs/03-cuotas.md)
const DAY_SLOTS = [[10 * 60 + 15, 'morning'], [16 * 60, 'afternoon']];
// La franja en la que se está, si no se ha leído ya. done: motivos ya leídos hoy
function slotDue(hour, minute, done) {
  const slot = DAY_SLOTS.filter(([m]) => hour * 60 + minute >= m).pop()?.[1];
  return slot && !done.has(slot) ? slot : null;
}
// Minutos antes del partido. Antes era 45-120 y saltaba a los 120: en la NBA, a 2 h del inicio había 11 surebets con Bet365 vivas y a
// 30-60 min, entre 28 y 38 (mismos 14 partidos)
const PRE_MIN = [20, 60];
// Una tanda ya está leída si su competición se leyó como mucho estos minutos antes de que empiece: los partidos de la NBA de las 4:30 no
// valen con la lectura de los de la 1:00, y en el fútbol se espacia más porque el cupo no da para todas las tandas de un sábado
const PRE_FRESH = { nba: 90, rest: 180 };
// Con qué se llenan los huecos de una petición: competiciones con partidos en estas horas
const FILL_HOURS = 24;
const MANUAL_HOURS = 2;
const SAME_START_MS = 12 * 3600e3;
const MAX_PER_CALL = 5;
const DICT_DAYS = 30;
// El tenis, a las 9, 13, 17 y 21 de España: sus partidos se reparten por todo el día y por todo el mundo (Europa de día, América por
// la tarde y la noche, Asia de madrugada), y con una sola lectura por la mañana los de la tarde salían con la cuota de horas antes.
// En cada franja, el ATP y todos los Challenger (con su previa); el WTA, sólo en la primera del día (tennisTournaments). La lista de
// torneos cuesta 1 petición al día y cada lectura 1 por cada 5 torneos; una semana normal (2-3 ATP y 5-8 Challenger) pide más de lo
// que da el cupo, así que cada franja gasta como mucho lo que queda de hoy repartido entre las que faltan (tennisGroups) y, si no
// llega, coge primero los torneos que llevan más sin leerse. Si una franja se pasa (servicio parado), no se recupera
const TENNIS_SLOTS = [[9, 'morning'], [13, 'midday'], [17, 'afternoon'], [21, 'night']];
const tennisSlot = hour => TENNIS_SLOTS.filter(([h]) => hour >= h).pop()?.[1] ?? null;
// El cupo es de la clave, no del servidor: si el backend de un ordenador y el de producción usan las mismas claves, gastan el doble.
// ODDSPAPI_SYNC=off en el .env de los ordenadores: no lee Bet365 por su cuenta (ni a mano)
const enabled = () => !/^(off|0|no|false)$/i.test(String(process.env.ODDSPAPI_SYNC || '').trim());

const madrid = t => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
};
const chunks = (list, n = MAX_PER_CALL) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

// ---------- Puro (pruebas en server/test/oddspapi-sync.test.js) ----------

// El tournamentId de OddsPapi de un partido de la app (baloncesto y fútbol, por su liga). El tenis no tiene fijo
const tournamentOf = m => LEAGUES[m.sport]?.[m.league] ?? null;

// El partido de la app de un partido de OddsPapi: misma competición (si se sabe), hora parecida y los mismos equipos. Devuelve
// { match, swapped } (swapped: el primero de OddsPapi, el local, es el b de la app) o null. Ante dos posibles, el más parecido
function matchFor(fixture, upcoming) {
  const t = Date.parse(fixture.startTime);
  let best = null;
  for (const m of upcoming) {
    const tid = tournamentOf(m);
    if (tid != null && tid !== fixture.tournamentId) continue;
    if (Number.isFinite(t) && Math.abs(Date.parse(m.start) - t) > SAME_START_MS) continue;
    const o = orient(m.a, m.b, fixture.participant1Name, fixture.participant2Name);
    if (o && (!best || o.score > best.score)) best = { match: m, swapped: o.swapped, score: o.score };
  }
  return best && { match: best.match, swapped: best.swapped };
}

// Competiciones que tocan antes de sus partidos: alguno empieza en 20-60 min y la competición no se ha leído cerca de él.
// lastRead: tournamentId → ms de la última lectura buena
function preMatchDue(upcoming, lastRead, now) {
  const due = new Set();
  for (const m of upcoming) {
    const tid = tournamentOf(m), start = Date.parse(m.start);
    if (tid == null) continue;
    const mins = (start - now) / 60e3;
    if (mins < PRE_MIN[0] || mins > PRE_MIN[1]) continue;
    if ((lastRead.get(tid) || 0) >= start - (tid === NBA ? PRE_FRESH.nba : PRE_FRESH.rest) * 60e3) continue;
    due.add(tid);
  }
  return [...due].sort((x, y) => (y === NBA) - (x === NBA));
}

// Competiciones con partidos en las próximas horas: la NBA delante y luego la que antes empieza
function todays(upcoming, now, hours = 24) {
  const first = new Map();
  for (const m of upcoming) {
    const tid = tournamentOf(m), t = Date.parse(m.start);
    if (tid != null && t > now && t - now <= hours * 3600e3) first.set(tid, Math.min(t, first.get(tid) ?? Infinity));
  }
  return [...first].sort((x, y) => (y[0] === NBA) - (x[0] === NBA) || x[1] - y[1]).map(([tid]) => tid);
}

// Una petición cuesta lo mismo con 1 competición que con 5: los huecos, con las que antes juegan y no se han leído en la última hora
function fill(tids, upcoming, lastRead, now) {
  const extra = todays(upcoming, now, FILL_HOURS).filter(t => !tids.includes(t) && now - (lastRead.get(t) || 0) > 3600e3);
  return [...tids, ...extra].slice(0, Math.max(MAX_PER_CALL, tids.length));
}

// Peticiones del cupo de hoy (hasta medianoche UTC) que hay que guardar: las franjas fijas que faltan y la de antes de la NBA
function reserved(upcoming, done, now) {
  const { hour, minute } = madrid(now), end = new Date(now).setUTCHours(24, 0, 0, 0);
  const slots = DAY_SLOTS.filter(([m, r]) => m > hour * 60 + minute && !done.has(r) && now + (m - hour * 60 - minute) * 60e3 < end).length;
  const nba = upcoming.some(m => { const t = Date.parse(m.start) - PRE_MIN[1] * 60e3; return tournamentOf(m) === NBA && t > now && t < end; });
  return slots + (nba ? 1 : 0);
}

// Qué pedir ahora: { reason, groups }, con cada grupo de 5 competiciones como mucho, o null. left: lo que queda del cupo de hoy
function planReads(upcoming, lastRead, done, left, now) {
  if (left <= 0) return null;
  const { hour, minute } = madrid(now);
  const spare = left - reserved(upcoming, done, now);
  const slot = slotDue(hour, minute, done);
  if (slot) {
    // La primera petición siempre; una segunda, sólo por la mañana, si hay más competiciones y sobra cupo
    const all = chunks(todays(upcoming, now));
    return { reason: slot, groups: all.slice(0, slot === 'morning' && spare >= 3 ? 2 : 1) };
  }
  const due = preMatchDue(upcoming, lastRead, now);
  if (!due.length || (!due.includes(NBA) && spare <= 0)) return null;
  return { reason: 'prematch', groups: [fill(due.slice(0, MAX_PER_CALL), upcoming, lastRead, now)] };
}

// ---------- Con red y base de datos ----------

// Los partidos próximos de la app por deporte (los mismos que lee el programador del lector)
let upcomingFns = null;
const setUpcoming = fns => { upcomingFns = fns; };
async function upcomingOf(sport, hours = 26) {
  const fn = upcomingFns?.[sport];
  return fn ? (await fn(hours).catch(() => [])) : [];
}

async function cached(key, maxAgeMs) {
  const { rows } = await query('SELECT value, updated_at FROM odds.api_cache WHERE key = $1', [key]);
  return rows[0] && Date.now() - new Date(rows[0].updated_at).getTime() < maxAgeMs ? rows[0].value : null;
}
const store = (key, value) => query(`INSERT INTO odds.api_cache (key, value, updated_at) VALUES ($1, $2::jsonb, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);
// Con cuánto empezó el día cada clave (oddspapi.js): en la base de datos, para que un reinicio no dé otra vez el cupo del día
api.setDayStore({ get: key => cached(key, 2 * 864e5), set: store });

// Diccionario de mercados (marketId → tipo, periodo, línea, selecciones). Pesa 20 MB entero: se guarda sólo lo de los deportes
// que se leen y se vuelve a pedir cada mes (1 petición)
let dict = null;
async function dictionary() {
  if (dict) return dict;
  let value = await cached('markets', DICT_DAYS * 864e5);
  if (!value) {
    const all = await api.call('football', 'markets', { language: 'en' });
    const keep = new Set(Object.values(SPORT_ID));
    value = {};
    for (const m of all) {
      if (!keep.has(m.sportId)) continue;
      value[m.marketId] = { marketType: m.marketType, marketName: m.marketName, period: m.period, handicap: m.handicap, playerProp: !!m.playerProp,
        outcomes: (m.outcomes || []).map(o => ({ outcomeId: o.outcomeId, outcomeName: o.outcomeName })) };
    }
    await store('markets', value);
  }
  dict = value;
  return dict;
}

// Última lectura buena de cada competición (de la base de datos: sobrevive a un reinicio). Una fallida cuenta media hora: sin eso se
// repetía cada 5 min mientras durase la ventana de antes del partido, y OddsPapi cobra también las que fallan
async function lastReads(sport) {
  const { rows } = await query(`SELECT unnest(tournaments) AS tid, max(at) AS at FROM odds.api_reads
    WHERE sport = $1 AND (error IS NULL OR at > now() - interval '30 minutes') AND at > now() - interval '1 day' GROUP BY 1`, [sport]);
  return new Map(rows.map(r => [Number(r.tid), new Date(r.at).getTime()]));
}

// Una lectura: hasta 5 competiciones de un deporte. Cada partido emparejado se guarda como una importación de Bet365 y pasa
// Si se pueden usar las cuotas de la casa de un partido (bookmakerOdds[BOOKMAKER]): ni sin refrescar ni suspendida
const usable = bk => !!bk && bk.bookmakerIsActive !== false && bk.suspended !== true;
// por afterImport (histórico, avisos de caídas y surebets), como las de Winamax y Betway
let afterImport = null;
const setAfterImport = fn => { afterImport = fn; };
// sports: los de las competiciones pedidas, todos con la misma clave. Deja una fila por deporte en odds.api_reads, aunque sea una petición
async function read(sports, tournaments, reason) {
  const ids = tournaments.slice(0, MAX_PER_CALL);
  const by = new Map(sports.map(s => [s, { ids: s === 'tennis' ? ids : ids.filter(t => Object.values(LEAGUES[s]).includes(t)), fixtures: 0, withOdds: 0, matched: 0, missed: [], unknown: new Set() }]));
  let error = null;
  try {
    // verbosity=3: con el detalle de los mercados, como en sus ejemplos (sin él la respuesta puede venir sin las cuotas)
    const data = await api.call(sports[0], 'odds-by-tournaments', { tournamentIds: ids.join(','), bookmaker: BOOKMAKER, language: 'en', verbosity: 3 });
    const d = await dictionary();
    const games = new Map(await Promise.all(sports.map(async s => [s, await upcomingOf(s, 50)])));
    for (const f of Array.isArray(data) ? data : []) {
      const sport = sports.length === 1 ? sports[0] : sports.find(s => by.get(s).ids.includes(f.tournamentId));
      if (!sport) continue;
      const r = by.get(sport);
      r.fixtures++;
      const bk = f.bookmakerOdds?.[BOOKMAKER];
      // Según OddsPapi, con bookmakerIsActive a false no pueden refrescar la casa y devuelven las últimas cuotas que tenían,
      // viejas; y suspended, que ahora no se puede apostar. En los dos casos no se guarda nada (se queda la lectura anterior, con su hora)
      if (!usable(bk)) continue;
      const markets = bk?.markets;
      if (!markets || !Object.keys(markets).length) continue;
      r.withOdds++;
      const hit = matchFor(f, games.get(sport));
      if (!hit) { r.missed.push(`${f.participant1Name} - ${f.participant2Name} (${f.tournamentId}, ${f.startTime})`); continue; }
      const { std, props, wmx, unknown } = convert(markets, d, sport, hit.swapped);
      for (const u of unknown) r.unknown.add(u);
      if (!std.length && !props.length && !wmx.length) {
        // Para ver qué ha llegado: el primero que no da nada, con 5 de sus mercados
        if (!r.matched) await store('debug:empty', { ...f, bookmakerOdds: { [BOOKMAKER]: { ...f.bookmakerOdds[BOOKMAKER], markets: Object.fromEntries(Object.entries(markets).slice(0, 5)) } } }).catch(() => {});
        continue;
      }
      const entry = await bridge.addApi(hit.match, { type: 'API', source: 'oddspapi', book: 'bet365', sport, fixtureId: f.fixtureId, std, props, wmx });
      if (afterImport) afterImport(hit.match, entry).catch(e => console.warn('Bet365 tras importar:', api.redact(e.message)));
      r.matched++;
    }
    // Para saber por qué no se empareja: lo que trae OddsPapi frente a lo que tiene la app
    for (const [sport, r] of by) if (r.missed.length) {
      const ours = games.get(sport).filter(m => r.ids.includes(tournamentOf(m)) || sport === 'tennis').slice(0, 6).map(m => `${m.a.name} - ${m.b.name} (${m.league}, ${m.start})`);
      console.log(`Bet365 (${sport}): ${r.missed.length} de ${r.withOdds} sin emparejar. OddsPapi: ${r.missed.slice(0, 4).join(' · ')} | App: ${ours.join(' · ') || 'ninguno'}`);
    }
  } catch (e) {
    error = api.redact(e.message).slice(0, 300);
  }
  // Los sin emparejar y los mercados de jugador no reconocidos, para Administración → Bet365 (migración 004)
  for (const [sport, r] of by) {
    if (!r.ids.length) continue;
    const err = error || (r.fixtures && !r.withOdds ? `Ningún partido trae cuotas de ${BOOKMAKER}` : null);
    await query('INSERT INTO odds.api_reads (sport, tournaments, reason, fixtures, matched, error, missed, unknown) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [sport, r.ids, reason, r.fixtures, r.matched, err, r.missed.slice(0, 30), [...r.unknown].slice(0, 30)]);
    if (err) console.warn(`Bet365 (${sport}, ${reason}):`, err);
  }
  return { fixtures: [...by.values()].reduce((n, r) => n + r.fixtures, 0), matched: [...by.values()].reduce((n, r) => n + r.matched, 0), error };
}

// Tenis: la lista de torneos del día (1 petición con la clave de tenis, guardada hasta el día siguiente)
async function tennisToday(day) {
  const key = `tennis-tournaments:${day}`;
  let list = await cached(key, 26 * 3600e3);
  if (!list) {
    list = await api.call('tennis', 'tournaments', { sportId: SPORT_ID.tennis });
    await store(key, list);
  }
  return list;
}

// Las franjas de tenis que ya se han hecho hoy (con lectura o, si no había torneos, apuntadas sin ella)
async function tennisSlotsDone() {
  const { rows } = await query(`SELECT DISTINCT reason FROM odds.api_reads WHERE sport = 'tennis'
    AND at > date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid'`);
  return new Set(rows.map(r => r.reason));
}

// Las lecturas de tenis de una franja: lo que queda del cupo de hoy repartido entre las franjas que faltan (ésta incluida)
function tennisGroups(tids, slot, leftToday) {
  const slotsLeft = TENNIS_SLOTS.length - TENNIS_SLOTS.findIndex(([, r]) => r === slot);
  return chunks(tids).slice(0, Math.ceil(Math.max(0, leftToday) / slotsLeft));
}

// Los deportes de equipo, juntos si usan la misma clave (una petición para los dos) y por separado si no
function teamGroups() {
  const out = new Map();
  for (const s of TEAM_SPORTS) { const k = api.keyFor(s); if (k) out.set(k, [...(out.get(k) || []), s]); }
  return [...out.values()];
}
const merged = async (sports, fn) => (await Promise.all(sports.map(fn))).flat();
const lastReadsOf = async sports => new Map(await merged(sports, async s => [...await lastReads(s)]));
// Las franjas fijas ya hechas hoy por estos deportes
async function slotsDone(sports) {
  const { rows } = await query(`SELECT DISTINCT reason FROM odds.api_reads WHERE sport = ANY($1)
    AND at > date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid'`, [sports]);
  return new Set(rows.map(r => r.reason));
}

let running = false;
async function tick(now = Date.now()) {
  if (running || !enabled()) return;
  running = true;
  try {
    const { day, hour } = madrid(now);
    for (const sports of teamGroups()) {
      const b = await api.budget(sports[0]).catch(() => null);
      if (!b || b.leftToday <= 0) continue;
      const upcoming = await merged(sports, s => upcomingOf(s));
      if (!upcoming.length) continue;
      const plan = planReads(upcoming, await lastReadsOf(sports), await slotsDone(sports), b.leftToday, now);
      if (!plan) continue;
      for (const g of plan.groups) await read(sports, g, plan.reason);
      // Una franja sin competiciones se apunta igual, para no volver a mirar
      if (!plan.groups.length) await query('INSERT INTO odds.api_reads (sport, tournaments, reason) VALUES ($1, $2, $3)', [sports[0], [], plan.reason]);
    }
    // Tenis: en cada franja, el ATP y los Challenger del día; el WTA, sólo en la primera del día. Si no hay ninguno, se apunta la
    // franja igual para no volver a mirar
    const b = api.keyFor('tennis') ? await api.budget('tennis').catch(() => null) : null;
    const slot = tennisSlot(hour);
    if (!b || b.leftToday <= 0 || !slot || !(await upcomingOf('tennis')).length) return;
    const done = await tennisSlotsDone();
    if (done.has(slot)) return;
    const list = await tennisToday(day).catch(() => []);
    const tids = tennisTournaments(list, { wta: !TENNIS_SLOTS.some(([, r]) => done.has(r)), lastRead: await lastReads('tennis') }).map(t => t.tournamentId);
    const left = (await api.budget('tennis').catch(() => null))?.leftToday ?? 0;
    const groups = tennisGroups(tids, slot, left);
    for (const g of groups) await read(['tennis'], g, slot);
    if (!groups.length) await query('INSERT INTO odds.api_reads (sport, tournaments, reason) VALUES ($1, $2, $3)', ['tennis', [], slot]);
  } catch (e) {
    console.warn('Bet365 (programador):', api.redact(e.message));
  } finally {
    running = false;
  }
}

// «Actualizar cuotas» de un partido: su competición, si no se ha leído en 2 h y queda cupo de hoy sin contar lo reservado. Los
// huecos, con las que antes juegan, que la petición cuesta lo mismo con 1 que con 5
async function manual(match) {
  const sport = match?.sport, tid = match && tournamentOf(match);
  if (!enabled() || !TEAM_SPORTS.includes(sport) || tid == null || !api.keyFor(sport)) return null;
  const sports = teamGroups().find(g => g.includes(sport));
  const last = await lastReadsOf(sports), now = Date.now();
  if (now - (last.get(tid) || 0) < MANUAL_HOURS * 3600e3) return null;
  const b = await api.budget(sport).catch(() => null);
  if (!b) return null;
  const upcoming = await merged(sports, s => upcomingOf(s));
  if (b.leftToday - reserved(upcoming, await slotsDone(sports), now) <= 0) return null;
  return read(sports, fill([tid], upcoming, last, now), 'manual');
}

function start() {
  setTimeout(() => tick(), 30e3);
  setInterval(() => tick(), 5 * 60e3);
}

// Para Administración: el cupo de cada clave y las últimas lecturas
async function status() {
  const [keys, { rows }, unk] = await Promise.all([api.status(), query(`SELECT sport, tournaments, reason, fixtures, matched, error, missed, at FROM odds.api_reads
    WHERE tournaments <> '{}' ORDER BY at DESC LIMIT 20`),
  // Mercados de jugador de fútbol que no se supo convertir en la última semana (sus nombres en OddsPapi no se conocían)
  query(`SELECT DISTINCT unnest(unknown) AS name FROM odds.api_reads WHERE at > now() - interval '7 days' ORDER BY 1 LIMIT 40`)]);
  return { keys, reads: rows, unknown: unk.rows.map(r => r.name) };
}

module.exports = { slotDue, reserved, fill, planReads, start, tick, manual, status, read, setUpcoming, setAfterImport, matchFor, preMatchDue, todays, tournamentOf, tennisSlot, tennisGroups, usable };

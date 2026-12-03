// Lecturas de Bet365 por OddsPapi: cuándo se pide qué, con qué partido de la app va cada uno y dónde se guarda. El cupo es
// pequeño (250 peticiones al mes por clave, oddspapi.js) y cada petición trae hasta 5 competiciones enteras, así que se lee:
//  - a sus horas (DAY_SLOTS: fútbol, desde las 9 de España; baloncesto, a las 10:15 y a las 16), las competiciones con partidos en las próximas 24 h, como mucho con la mitad
//    del cupo del día;
//  - antes de los partidos: la competición con un partido que empieza en 45-120 min y que no se ha leído en 3 h (las cuotas
//    de cerca son las que valen para apostar, para las surebets y para medir el modelo);
//  - a mano («Actualizar cuotas» de un partido), si no se ha leído en 2 h y queda cupo de hoy.
// El tenis, con su propia clave (ODDSPAPI_KEY_TENNIS), cuatro veces al día (TENNIS_SLOTS: ATP y Challenger en todas, WTA en la
// primera) y sin lecturas antes de los partidos.
const { query } = require('../../shared/db');
const bridge = require('./bridge');
const api = require('./oddspapi');
const { BOOKMAKER, LEAGUES, convert, tennisTournaments } = require('./oddspapi-map');
const { orient } = require('./equipos');

const SPORTS = ['basket', 'football', 'tennis'];
const SPORT_ID = { football: 10, basket: 11, tennis: 12 };
// Horas de lectura de fútbol y baloncesto [minuto del día en España, motivo]. Las de baloncesto salen del historial de Bet365 de 14
// partidos de la NBA: a las 9 tenía líneas de jugador en 6, a las 10:15 en 11 y a las 16 en todos (docs/specs/03-cuotas.md)
const DAY_SLOTS = { football: [[9 * 60, 'morning']], basket: [[10 * 60 + 15, 'morning'], [16 * 60, 'afternoon']] };
// La franja en la que se está, si no se ha leído ya. Si una se pasa (servicio parado), no se recupera. done: motivos ya leídos hoy
function slotDue(sport, hour, minute, done) {
  const slot = (DAY_SLOTS[sport] || []).filter(([m]) => hour * 60 + minute >= m).pop()?.[1];
  return slot && !done.has(slot) ? slot : null;
}
const PRE_MIN = [45, 120];
const REREAD_HOURS = 3;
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

// Competiciones que tocan antes de sus partidos: alguno empieza en 45-120 min y la competición no se ha leído en 3 h.
// lastRead: tournamentId → ms de la última lectura buena
function preMatchDue(upcoming, lastRead, now) {
  const due = new Set();
  for (const m of upcoming) {
    const tid = tournamentOf(m);
    if (tid == null) continue;
    const mins = (Date.parse(m.start) - now) / 60e3;
    if (mins < PRE_MIN[0] || mins > PRE_MIN[1]) continue;
    if (now - (lastRead.get(tid) || 0) < REREAD_HOURS * 3600e3) continue;
    due.add(tid);
  }
  return [...due];
}

// Competiciones con partidos en las próximas 24 h (para la lectura de la mañana)
function todays(upcoming, now) {
  const out = new Set();
  for (const m of upcoming) {
    const tid = tournamentOf(m), t = Date.parse(m.start);
    if (tid != null && t > now && t - now <= 24 * 3600e3) out.add(tid);
  }
  return [...out];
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

// Última lectura buena de cada competición (de la base de datos: sobrevive a un reinicio)
async function lastReads(sport) {
  const { rows } = await query(`SELECT unnest(tournaments) AS tid, max(at) AS at FROM odds.api_reads
    WHERE sport = $1 AND error IS NULL AND at > now() - interval '1 day' GROUP BY 1`, [sport]);
  return new Map(rows.map(r => [Number(r.tid), new Date(r.at).getTime()]));
}

// Una lectura: hasta 5 competiciones de un deporte. Cada partido emparejado se guarda como una importación de Bet365 y pasa
// por afterImport (histórico, avisos de caídas y surebets), como las de Winamax y Betway
let afterImport = null;
const setAfterImport = fn => { afterImport = fn; };
async function read(sport, tournaments, reason) {
  const ids = tournaments.slice(0, MAX_PER_CALL);
  let fixtures = [], matched = 0, error = null;
  const missed = [], unknown = new Set();
  try {
    // verbosity=3: con el detalle de los mercados, como en sus ejemplos (sin él la respuesta puede venir sin las cuotas)
    const data = await api.call(sport, 'odds-by-tournaments', { tournamentIds: ids.join(','), bookmaker: BOOKMAKER, language: 'en', verbosity: 3 });
    fixtures = Array.isArray(data) ? data : [];
    const [d, upcoming] = await Promise.all([dictionary(), upcomingOf(sport, 50)]);
    let withOdds = 0;
    for (const f of fixtures) {
      const markets = f.bookmakerOdds?.[BOOKMAKER]?.markets;
      if (!markets || !Object.keys(markets).length) continue;
      withOdds++;
      const hit = matchFor(f, upcoming);
      if (!hit) { missed.push(`${f.participant1Name} - ${f.participant2Name} (${f.tournamentId}, ${f.startTime})`); continue; }
      const { std, props, wmx, unknown: unk } = convert(markets, d, sport, hit.swapped);
      for (const u of unk) unknown.add(u);
      if (!std.length && !props.length && !wmx.length) {
        // Para ver qué ha llegado: el primero que no da nada, con 5 de sus mercados
        if (!matched) await store('debug:empty', { ...f, bookmakerOdds: { [BOOKMAKER]: { ...f.bookmakerOdds[BOOKMAKER], markets: Object.fromEntries(Object.entries(markets).slice(0, 5)) } } }).catch(() => {});
        continue;
      }
      const entry = await bridge.addApi(hit.match, { type: 'API', source: 'oddspapi', book: 'bet365', sport, fixtureId: f.fixtureId, std, props, wmx });
      if (afterImport) afterImport(hit.match, entry).catch(e => console.warn('Bet365 tras importar:', api.redact(e.message)));
      matched++;
    }
    // Para saber por qué no se empareja: lo que trae OddsPapi frente a lo que tiene la app
    if (fixtures.length && !withOdds) error = `Ningún partido trae cuotas de ${BOOKMAKER}`;
    else if (missed.length) {
      const ours = upcoming.filter(m => ids.includes(tournamentOf(m)) || sport === 'tennis').slice(0, 6).map(m => `${m.a.name} - ${m.b.name} (${m.league}, ${m.start})`);
      console.log(`Bet365 (${sport}): ${missed.length} de ${withOdds} sin emparejar. OddsPapi: ${missed.slice(0, 4).join(' · ')} | App: ${ours.join(' · ') || 'ninguno'}`);
    }
  } catch (e) {
    error = api.redact(e.message).slice(0, 300);
  }
  // Los sin emparejar y los mercados de jugador no reconocidos, para Administración → Bet365 (migración 004)
  await query('INSERT INTO odds.api_reads (sport, tournaments, reason, fixtures, matched, error, missed, unknown) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [sport, ids, reason, fixtures.length, matched, error, missed.slice(0, 30), [...unknown].slice(0, 30)]);
  if (error) console.warn(`Bet365 (${sport}, ${reason}):`, error);
  return { fixtures: fixtures.length, matched, error };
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

async function readsToday(reason) {
  const { rows } = await query(`SELECT sport, count(*)::int AS n FROM odds.api_reads WHERE reason = $1 AND at > date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid' GROUP BY 1`, [reason]);
  return new Map(rows.map(r => [r.sport, r.n]));
}

let running = false;
async function tick(now = Date.now()) {
  if (running || !enabled()) return;
  running = true;
  try {
    const { day, hour, minute } = madrid(now);
    const slotsDone = { morning: await readsToday('morning'), afternoon: await readsToday('afternoon') };
    for (const sport of SPORTS) {
      if (!api.keyFor(sport)) continue;
      const b = await api.budget(sport).catch(() => null);
      if (!b || b.leftToday <= 0) continue;
      const upcoming = await upcomingOf(sport);
      // Tenis: en cada franja, el ATP y los Challenger del día; el WTA, sólo en la primera del día. Si no hay ninguno, se apunta la
      // franja igual para no volver a mirar
      if (sport === 'tennis') {
        const slot = tennisSlot(hour), done = await tennisSlotsDone();
        if (!slot || !upcoming.length || done.has(slot)) continue;
        const list = await tennisToday(day).catch(() => []);
        const tids = tennisTournaments(list, { wta: !TENNIS_SLOTS.some(([, r]) => done.has(r)), lastRead: await lastReads(sport) }).map(t => t.tournamentId);
        const left = (await api.budget(sport).catch(() => null))?.leftToday ?? 0;
        const groups = tennisGroups(tids, slot, left);
        for (const g of groups) await read(sport, g, slot);
        if (!groups.length) await query('INSERT INTO odds.api_reads (sport, tournaments, reason) VALUES ($1, $2, $3)', [sport, [], slot]);
        continue;
      }
      // A sus horas: lo de hoy, con la mitad del cupo del día como mucho
      const slot = slotDue(sport, hour, minute, new Set(Object.keys(slotsDone).filter(k => slotsDone[k].get(sport))));
      if (slot && upcoming.length) {
        const groups = chunks(todays(upcoming, now)).slice(0, Math.max(1, Math.ceil(b.today / 2)));
        for (const g of groups) await read(sport, g, slot);
        if (!groups.length) await query('INSERT INTO odds.api_reads (sport, tournaments, reason) VALUES ($1, $2, $3)', [sport, [], slot]);
        continue;
      }
      // Antes de los partidos
      const due = preMatchDue(upcoming, await lastReads(sport), now);
      for (const g of chunks(due)) {
        const left = await api.budget(sport).catch(() => null);
        if (!left || left.leftToday <= 0) break;
        await read(sport, g, 'prematch');
      }
    }
  } catch (e) {
    console.warn('Bet365 (programador):', api.redact(e.message));
  } finally {
    running = false;
  }
}

// «Actualizar cuotas» de un partido: su competición, si no se ha leído en 2 h y queda cupo de hoy. Junto a ella van las otras
// del mismo deporte que también toquen, que la petición cuesta lo mismo con 1 que con 5
async function manual(match) {
  const sport = match?.sport, tid = match && tournamentOf(match);
  if (!enabled() || !SPORTS.includes(sport) || tid == null || !api.keyFor(sport)) return null;
  const last = await lastReads(sport);
  if (Date.now() - (last.get(tid) || 0) < MANUAL_HOURS * 3600e3) return null;
  const b = await api.budget(sport).catch(() => null);
  if (!b || b.leftToday <= 0) return null;
  const others = preMatchDue(await upcomingOf(sport), last, Date.now()).filter(x => x !== tid);
  return read(sport, [tid, ...others], 'manual');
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

module.exports = { slotDue, start, tick, manual, status, read, setUpcoming, setAfterImport, matchFor, preMatchDue, todays, tournamentOf, tennisSlot, tennisGroups };

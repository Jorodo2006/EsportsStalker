// Cliente de OddsPapi (https://oddspapi.io/docs, API v4): la única vía para las cuotas de bet365.es, que bloquea al lector de
// Docker (Cloudflare, 403). Es una excepción a la regla 1 del proyecto (AGENTS.md), decidida por el equipo en diciembre de 2026.
//
// Claves: una por deporte si la hay (ODDSPAPI_KEY_TENNIS…) y, si no, ODDSPAPI_KEY. Usar dos cuentas para el mismo proyecto está
// permitido por escrito por OddsPapi para Sharpex; sin ese permiso sus condiciones lo prohíben («sharing API keys»), así que no
// añadas claves de otras cuentas sin pedirlo antes.
//
// Cada clave tiene su cupo mensual (250 peticiones en el plan gratis) y se reparte solo: cada día se puede gastar lo que queda ÷
// los días del mes que faltan, con una reserva para no quedarse nunca a cero. El cupo y lo gastado los dice /v4/account, que no
// gasta. Una petición trae hasta 5 competiciones enteras de una casa (/v4/odds-by-tournaments), con todos sus mercados.
const crypto = require('crypto');
const BASE = 'https://api.oddspapi.io/v4';
const SPORT_ENV = { football: 'FOOTBALL', basket: 'BASKET', tennis: 'TENNIS', mma: 'MMA', esports: 'ESPORTS' };
// Deportes que sólo leen con su propia clave, nunca con la general: los esports se añadieron el 10-12-2026 y no deben gastar el cupo
// de los demás
const OWN_ONLY = ['esports'];
// Peticiones que se guardan siempre del mes (para «Actualizar cuotas» a final de mes y para no llegar a 0)
const RESERVE = 20;
// Su documentación pide al menos 1 s entre dos llamadas de la misma clave
const GAP_MS = 1100;

// La clave de un deporte: la suya si existe; si no, la general
function keyFor(sport, env = process.env) {
  const own = SPORT_ENV[sport] && env[`ODDSPAPI_KEY_${SPORT_ENV[sport]}`];
  return (own || (OWN_ONLY.includes(sport) ? '' : env.ODDSPAPI_KEY) || '').trim() || null;
}

// Las claves distintas que hay y qué deportes usa cada una (para el estado en Administración: nunca la clave entera)
function keysOf(env = process.env) {
  const out = new Map();
  for (const sport of Object.keys(SPORT_ENV)) {
    const key = keyFor(sport, env);
    if (!key) continue;
    if (!out.has(key)) out.set(key, { key, sports: [] });
    out.get(key).sports.push(sport);
  }
  return [...out.values()];
}

// La clave va en la dirección (?apiKey=…): cualquier texto que se escriba en un log o un error pasa antes por aquí
const redact = text => String(text ?? '').replace(/apiKey=[^&\s"']+/gi, 'apiKey=***').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '***');

// Días del mes que quedan, hoy incluido (en UTC: el cupo de OddsPapi va por fechas UTC)
function daysLeft(now) {
  const d = new Date(now);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return last - d.getUTCDate() + 1;
}

// Cuántas se pueden gastar hoy: lo que quedaba al empezar el día, sin la reserva, repartido entre los días que faltan. Lo que no
// se gasta un día se reparte entre los siguientes; un día con muchos partidos puede gastar más si antes se ahorró
function allowance({ limit, usedAtDayStart, now, reserve = RESERVE }) {
  const left = Math.max(0, limit - reserve - usedAtDayStart);
  return Math.floor(left / daysLeft(now));
}

// ---------- Estado de cada clave (en memoria; al reiniciar se vuelve a preguntar a /v4/account) ----------
const state = new Map(); // clave → { limit, used, day, usedAtDayStart, last, checkedAt }
const dayOf = now => new Date(now).toISOString().slice(0, 10);
// Con cuánto empezó el día cada clave, guardado fuera (oddspapi-sync.js lo guarda en odds.api_cache): si estuviera sólo en memoria,
// cada reinicio del servicio volvería a dar el cupo del día entero. La clave se identifica por una huella, nunca entera
const fingerprint = key => crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
let dayStore = null;
const setDayStore = s => { dayStore = s; };

async function request(path, params, key) {
  const url = `${BASE}/${path}?${new URLSearchParams({ ...params, apiKey: key })}`;
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': 'Sharpex/1.0' }, signal: AbortSignal.timeout(60e3) });
  } catch (e) {
    throw new Error(`OddsPapi no responde (${redact(e.message)})`);
  }
  const body = await res.text();
  if (!res.ok) throw Object.assign(new Error(`OddsPapi ${path}: HTTP ${res.status} ${redact(body).slice(0, 200)}`), { status: res.status });
  return JSON.parse(body);
}

// Cupo y gasto de la clave. /v4/account no gasta, pero se pregunta como mucho cada 10 min
async function refresh(key, now = Date.now()) {
  const s = state.get(key);
  if (s && now - s.checkedAt < 10 * 60e3) return s;
  const acc = await request('account', {}, key);
  const sub = (acc.subscriptions || []).find(x => x.is_active) || {};
  const limit = Number(sub.request_limit) || 0, used = Number(sub.request_count) || 0;
  const day = dayOf(now);
  // Un día nuevo, o el cupo que vuelve a empezar (mes nuevo): lo gastado hasta ahora es el punto de partida del día. Si el servicio
  // se ha reiniciado a mitad de día, el punto de partida guardado
  let start = s && s.day === day && used >= s.used ? s.usedAtDayStart : null;
  if (start == null && dayStore) {
    const saved = await dayStore.get(`day:${fingerprint(key)}:${day}`).catch(() => null);
    start = saved != null && Number(saved) <= used ? Number(saved) : used;
    if (saved == null || Number(saved) > used) await dayStore.set(`day:${fingerprint(key)}:${day}`, start).catch(() => {});
  }
  const next = { ...s, limit, used, day, usedAtDayStart: start ?? used, checkedAt: now, last: s?.last || 0 };
  state.set(key, next);
  return next;
}

// Cuántas le quedan hoy a la clave de un deporte, y del mes
async function budget(sport, now = Date.now()) {
  const key = keyFor(sport);
  if (!key) return null;
  const s = await refresh(key, now);
  const today = allowance({ limit: s.limit, usedAtDayStart: s.usedAtDayStart, now });
  return { limit: s.limit, used: s.used, usedToday: s.used - s.usedAtDayStart, today, leftToday: Math.max(0, today - (s.used - s.usedAtDayStart)), leftMonth: Math.max(0, s.limit - RESERVE - s.used) };
}

// Una petición que gasta cupo, con la clave del deporte. Si hoy ya no queda, no se hace: mejor sin Bet365 un rato que sin cupo a
// final de mes
async function call(sport, path, params) {
  const key = keyFor(sport);
  if (!key) throw Object.assign(new Error(`Falta la clave de OddsPapi para ${sport} (${OWN_ONLY.includes(sport) ? `ODDSPAPI_KEY_${SPORT_ENV[sport]}` : 'ODDSPAPI_KEY'} en el .env)`), { status: 503 });
  const b = await budget(sport);
  if (b.leftToday <= 0) throw Object.assign(new Error(`OddsPapi: el cupo de hoy para ${sport} ya está gastado (${b.usedToday} de ${b.today})`), { status: 429 });
  const s = state.get(key);
  const wait = s.last + GAP_MS - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  s.last = Date.now();
  try {
    return await request(path, params, key);
  } finally {
    // Cuenta también la que falla: OddsPapi cobra las que llegan
    s.used++;
  }
}

// Para Administración: cada clave por los deportes que la usan, sin la clave
async function status(now = Date.now()) {
  const out = [];
  for (const { key, sports } of keysOf()) {
    try {
      const s = await refresh(key, now);
      const today = allowance({ limit: s.limit, usedAtDayStart: s.usedAtDayStart, now });
      out.push({ sports, limit: s.limit, used: s.used, today, usedToday: s.used - s.usedAtDayStart });
    } catch (e) {
      out.push({ sports, error: redact(e.message) });
    }
  }
  return out;
}

module.exports = { keyFor, keysOf, redact, allowance, daysLeft, budget, call, status, setDayStore, fingerprint, RESERVE };

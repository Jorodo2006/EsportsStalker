// Uso de las pantallas (Administración → Uso): cuántas veces se abre cada pantalla al día, para decidir qué mejorar y qué quitar.
// Anónimo: sólo se guardan contadores por día, pantalla, deporte y si había sesión (tabla bets.usage, migración 030); ni quién,
// ni su IP, ni cookies. La IP sólo se usa en memoria para que nadie infle las cifras (como mucho MAX_PER_IP por minuto).
// Lo manda la interfaz al cambiar de pantalla (src/lib/usage.ts); está abierta sin cuenta (gateway/public.js).
const { query } = require('../../shared/db');

const SCREENS = ['partidos', 'ficha', 'recomendaciones', 'noticias', 'combinadas', 'jugadores', 'apuestas', 'plan', 'surebets', 'bet365', 'lineas',
  'ranking', 'perfil', 'amigos', 'cuenta', 'ajustes', 'admin', 'legal'];
const SPORTS = ['lol', 'basket', 'tennis', 'football', 'mma'];
const MAX_PER_IP = 60;

// Lo que llega, validado: { screen, sport } de las listas; lo demás se descarta. Pura (pruebas en server/test/uso.test.js)
function clean(body) {
  const screen = String(body?.screen || ''), sport = String(body?.sport || '');
  if (!SCREENS.includes(screen)) return null;
  return { screen, sport: SPORTS.includes(sport) ? sport : '' };
}

// Se suma en memoria y se escribe cada minuto: una fila por día, pantalla, deporte y sesión
const pending = new Map(), perIp = new Map();
let windowStart = Date.now();
function hit(body, { member, ip }) {
  const x = clean(body);
  if (!x) return { ok: false };
  if (Date.now() - windowStart > 60e3) { perIp.clear(); windowStart = Date.now(); }
  const n = (perIp.get(ip) || 0) + 1;
  perIp.set(ip, n);
  if (n > MAX_PER_IP) return { ok: false };
  const k = `${x.screen}|${x.sport}|${member ? 1 : 0}`;
  pending.set(k, (pending.get(k) || 0) + 1);
  return { ok: true };
}

async function flush() {
  if (!pending.size) return;
  const rows = [...pending];
  pending.clear();
  for (const [k, n] of rows) {
    const [screen, sport, member] = k.split('|');
    await query(`INSERT INTO bets.usage (day, screen, sport, member, n) VALUES ((now() AT TIME ZONE 'Europe/Madrid')::date, $1, $2, $3, $4)
      ON CONFLICT (day, screen, sport, member) DO UPDATE SET n = bets.usage.n + EXCLUDED.n`, [screen, sport, member === '1', n])
      .catch(e => console.error('[bets] uso de pantallas:', e.message));
  }
}

function start() { setInterval(() => { flush(); }, 60e3).unref(); }

// Los últimos días (como mucho 90), fila a fila: la interfaz los agrupa como quiera
async function report(q) {
  const days = Math.min(90, Math.max(1, Number(q?.days) || 30));
  const { rows } = await query(`SELECT to_char(day, 'YYYY-MM-DD') AS day, screen, sport, member, n FROM bets.usage
    WHERE day > (now() AT TIME ZONE 'Europe/Madrid')::date - $1::int ORDER BY day`, [days]);
  return { days, rows };
}

module.exports = { hit, flush, start, report, clean, SCREENS };

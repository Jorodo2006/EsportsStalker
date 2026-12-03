// Comprobaciones a mano de las surebets y las líneas raras: un administrador abre la casa y dice si la cuota seguía ahí. Con unas
// cuantas se ve si son de verdad o retraso de las lecturas (sobre todo de Bet365, que llega por OddsPapi)
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const bridge = require('./bridge');

const BOOKS = ['Bet365', 'Betway', 'Winamax'];
const SPORTS = ['lol', 'basket', 'tennis', 'football', 'mma'];

// Lo que llega de la interfaz, limpio, o null si no vale. Pura (pruebas en server/test/checks.test.js)
function cleanCheck(b) {
  const books = [...new Set(Array.isArray(b?.books) ? b.books : [])].filter(x => BOOKS.includes(x)).sort();
  const start = Date.parse(b?.match?.start), num = v => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
  if (!['sure', 'odd'].includes(b?.kind) || !b.match?.a?.name || !b.match?.b?.name || !Number.isFinite(start) || !SPORTS.includes(b.match.sport)
    || !b.key || String(b.key).length > 200 || books.length < 2 || typeof b.ok !== 'boolean') return null;
  const age = num(b.age);
  return { kind: b.kind, start: new Date(start).toISOString(), sport: b.match.sport, key: String(b.key), books: books.join(' + '), edge: num(b.edge),
    age: age == null ? null : Math.max(0, Math.min(1e5, Math.round(age))), ok: b.ok };
}

async function save(body) {
  const c = cleanCheck(body);
  if (!c) throw fail('Comprobación no válida');
  await query(`INSERT INTO odds.checks (kind, match_key, start, sport, market_key, books, edge, age_min, ok) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (kind, match_key, start, market_key) DO UPDATE SET books = EXCLUDED.books, edge = EXCLUDED.edge, age_min = EXCLUDED.age_min, ok = EXCLUDED.ok, at = now()`,
  [c.kind, bridge.keyOf(body.match), c.start, c.sport, c.key, c.books, c.edge, c.age, c.ok]);
  return { ok: true };
}

// Cuántas seguían ahí, por lo que se pida. Pura
const ageBand = m => (m == null ? 'sin hora' : m < 5 ? 'menos de 5 min' : m < 15 ? '5-15 min' : m < 60 ? '15-60 min' : 'más de 1 h');
function summary(rows) {
  const by = f => {
    const g = new Map();
    for (const r of rows) { const k = f(r), x = g.get(k) || { name: k, n: 0, ok: 0 }; x.n++; if (r.ok) x.ok++; g.set(k, x); }
    return [...g.values()].sort((a, b) => b.n - a.n);
  };
  return { n: rows.length, ok: rows.filter(r => r.ok).length, books: by(r => r.books), markets: by(r => `${r.sport}|${String(r.market_key).split('|')[0]}`), ages: by(r => ageBand(r.age_min)) };
}
async function report() {
  const { rows } = await query("SELECT kind, sport, market_key, books, age_min, ok FROM odds.checks WHERE at > now() - interval '60 days'");
  return { sure: summary(rows.filter(r => r.kind === 'sure')), odd: summary(rows.filter(r => r.kind === 'odd')) };
}

module.exports = { cleanCheck, summary, save, report };

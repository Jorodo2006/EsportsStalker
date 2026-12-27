// Las recomendaciones de baloncesto publicadas en la ficha de cada partido (tabla bets.published_picks, migración 038) y su acierto de
// verdad. Se guardan al publicarse y la base de datos no deja cambiarlas: sólo se apunta su resultado. Cada línea publicada cuenta,
// aunque luego la cuota se mueva o la sustituya otra: quitar las que ya no salen sería elegir. No son de ningún usuario
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { modelo } = require('../../shared/modelo');
const { clean, BARRED_SQL } = require('./predictions');
const { BAD_PREDICTION, BAD_PUBLISHED } = require('./bad-reads');

// Las dudosas (el modelo muy por encima de la casa) no se publican desde el 27-12-2026: se miden aparte, con lo guardado en bets.predictions
const NEED = 100; // resueltas para enseñar cifras: con menos se mueven demasiado de un día a otro
const BEST = 5, MIN_EV = 0.02, MIN_REL = 45, MIN_PRICE = 1.2, MAX_PRICE = 15; // como src/lib/basket-best.ts y basket-picks.ts

async function publish(list) {
  if (!Array.isArray(list)) throw fail('Se esperaba una lista');
  let saved = 0;
  for (const r of list.slice(0, 200).map(clean).filter(x => x?.sport === 'basket' && x.start && x.book && x.rel != null)) {
    const { rowCount } = await query(`INSERT INTO bets.published_picks (sport, match, key, out, start, event, league, title, book, price, p, p_model, p_market, ev, rel)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (match, key, out) DO NOTHING`,
    [r.sport, r.match, r.key, r.out, r.start, r.event, r.league, r.title, r.book, r.price, r.p, r.pModel, r.pMarket, r.ev, r.rel]);
    saved += rowCount;
  }
  return { saved };
}

// verdictOf: el del resolvedor, con los mismos resultados que las apuestas. Cuatro días sin poder resolverla: fuera de las cuentas
async function settle(verdictOf) {
  const { rows } = await query(`SELECT id, sport, match, key, out, start, event FROM bets.published_picks WHERE status = 'pending' AND start < now() - interval '2 hours' ORDER BY start DESC LIMIT 1000`);
  let n = 0;
  for (const r of rows) {
    const v = await verdictOf({ sport: r.sport, match: r.match, key: r.key, out: r.out, start: r.start.toISOString(), event: r.event });
    const status = v?.status ?? (Date.now() - +r.start > 4 * 864e5 ? 'unknown' : null);
    if (!status) continue;
    await query(`UPDATE bets.published_picks SET status = $2, result = $3, settled_at = now() WHERE id = $1 AND status = 'pending'`, [r.id, status, v?.text ?? null]);
    n++;
  }
  return n;
}

// ---------- cuentas (puras; pruebas en publicadas.test.js) ----------
// rows: { match, key, status, price, p, ev }. A 1 unidad cada una; la nula devuelve lo apostado y no cuenta para el acierto. lo y hi: el
// margen al 95 % del resultado por unidad, contando por partido, que las líneas de uno ganan o pierden juntas
const profit = r => (r.status === 'won' ? r.price - 1 : r.status === 'lost' ? -1 : 0);
function sum(key, rows) {
  const d = rows.filter(r => r.status === 'won' || r.status === 'lost');
  if (!d.length) return null;
  const by = new Map();
  for (const r of d) { const g = by.get(r.match) ?? { n: 0, u: 0 }; g.n++; g.u += profit(r); by.set(r.match, g); }
  const units = d.reduce((s, r) => s + profit(r), 0), roi = units / d.length, G = by.size;
  const se = G > 1 ? Math.sqrt([...by.values()].reduce((s, g) => s + (g.u - roi * g.n) ** 2, 0) * G / (G - 1)) / d.length : 1;
  const won = d.filter(r => r.status === 'won').length;
  return { key, n: rows.length, games: G, decided: d.length, won, said: d.reduce((s, r) => s + r.p, 0) / d.length, hit: won / d.length, units, roi, lo: Math.max(-1, roi - 1.96 * se), hi: roi + 1.96 * se };
}
const kindOf = r => (r.key.startsWith('player|') ? 'Jugador' : r.key.startsWith('team_total|') ? 'Puntos de equipo' : 'Total');
const PRICES = [[1.2, 1.5, '1,20-1,50'], [1.5, 2, '1,50-2'], [2, 3, '2-3'], [3, 1e9, 'Más de 3']];
const EVS = [[MIN_EV, 0.05, '2-5 %'], [0.05, 0.1, '5-10 %'], [0.1, 1e9, 'Más del 10 %']];
const bands = (rows, list, k) => list.map(([lo, hi, label]) => sum(label, rows.filter(r => r[k] >= lo && r[k] < hi))).filter(Boolean);
const tableOf = rows => ({ total: sum('Todas', rows), kind: ['Jugador', 'Puntos de equipo', 'Total'].map(k => sum(k, rows.filter(r => kindOf(r) === k))).filter(Boolean), price: bands(rows, PRICES, 'price'), ev: bands(rows, EVS, 'ev') });
// Lo que ve cualquiera con cuenta: hasta NEED resueltas, ninguna cifra
function hitOf(t) {
  if (!t || t.decided < NEED) return { measuring: true };
  return { measuring: false, won: t.won, decided: t.decided, said: t.said, roi: t.roi };
}

const COLS = 'match, key, status, price::float, p::float, ev::float';
const realRows = async () => (await query(`SELECT ${COLS} FROM bets.published_picks WHERE status IN ('won', 'lost', 'void') AND NOT ${BAD_PUBLISHED}`)).rows;

// La simulación: qué habría salido con las mismas reglas con las líneas que ya había, a la última cuota antes del partido. Desde después
// del último día con el que se ajustó el modelo (5-12-2026). No es un historial: nunca se enseña fuera de Administración
const SIM_SINCE = '2026-12-06';
const SIM_SQL = `SELECT ${COLS}, out, p_model::float, p_market::float, rel FROM bets.predictions
  WHERE sport = 'basket' AND status IN ('won', 'lost', 'void') AND start >= $1 AND last_at < start AND ev >= ${MIN_EV} AND coalesce(rel, 0) >= ${MIN_REL}
    AND price BETWEEN ${MIN_PRICE} AND ${MAX_PRICE} AND NOT ${BARRED_SQL} AND NOT ${BAD_PREDICTION}`;
// Las que habrían salido, con la misma función que la ficha. La proyección no se guarda: se da por contraria si el modelo solo ve menos
// del 50 %, que no es exactamente lo mismo
const simulate = async rows => (await chosen(rows)).picks;
async function chosen(rows) {
  const { bestOf } = await modelo('basket-best');
  const games = new Map();
  for (const r of rows) {
    const k = r.key.split('|'), who = k[0] === 'player', line = Number(k.at(-1));
    const x = {
      row: r, side: r.out, line, price: r.price, p: r.p, ev: r.ev, pModel: r.p_model, pMarket: r.p_market, rel: { score: r.rel },
      who: who ? { id: k[2] } : null, pointKind: who ? null : k[0] === 'total' ? 'total' : k[2] === 'a' ? 'away' : 'home',
      mu: r.p_model == null ? undefined : line + (r.p_model < 0.5 ? -1 : 1) * (r.out === 'over' ? 1 : -1)
    };
    games.set(r.match, [...(games.get(r.match) ?? []), x]);
  }
  const all = [...games.values()].map(bestOf);
  return { picks: all.flatMap(b => [b.top, ...b.rest].filter(Boolean).map(x => x.row)), doubt: all.flatMap(b => b.doubt.map(x => x.row)) };
}

async function report() {
  const [real, sim, { rows: [c] }] = await Promise.all([realRows(), query(SIM_SQL, [SIM_SINCE]),
    query(`SELECT min(published_at) AS since, count(*) FILTER (WHERE status = 'pending' AND NOT ${BAD_PUBLISHED})::int AS pending, count(*) FILTER (WHERE status = 'unknown' AND NOT ${BAD_PUBLISHED})::int AS unknown,
      count(*) FILTER (WHERE ${BAD_PUBLISHED})::int AS wrong FROM bets.published_picks`)]);
  const s = await chosen(sim.rows);
  return { since: c.since, pending: c.pending, unknown: c.unknown, wrong: c.wrong, need: NEED, real: tableOf(real), simulation: { since: SIM_SINCE, ...tableOf(s.picks) }, doubtful: { since: SIM_SINCE, ...tableOf(s.doubt) } };
}
const hit = async () => hitOf(sum('Todas', await realRows()));

module.exports = { publish, settle, report, hit, sum, tableOf, hitOf, simulate, chosen, NEED, BEST, MIN_EV, MIN_REL, MIN_PRICE, MAX_PRICE };

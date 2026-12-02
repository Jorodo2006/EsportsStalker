// «Bet365 paga más»: selecciones en las que la cuota de Bet365 supera claramente la mejor de Winamax y Betway. Bet365 se lee pocas
// veces al día (oddspapi-sync.js) y a veces va tarde frente a las que se leen cada pocos minutos: ahí puede haber valor. El valor se
// mide con la probabilidad sin margen de las otras casas (sus mejores cuotas del mercado, normalizadas), no con el modelo: así sale
// en cualquier mercado y deporte. Sólo con las cuotas ya leídas (las del comparador): no lee nada nuevo ni gasta cupo de OddsPapi.
const { query } = require('../../shared/db');

// Mercados en los que todas las selecciones juntas son todo lo que puede pasar (como en surebets.js): con ellos se puede quitar el
// margen de las otras casas. Sin el mercado entero no hay probabilidad justa y no se compara
const FULL = new Set(['moneyline', 'spread', 'total', 'team_total', 'dnb', 'btts', 'player', 'corners', 'cards', 'distance', 'total_rounds']);
const BOOK = 'Bet365';
const MIN_DIFF = 0.08;   // Bet365 paga al menos un 8 % más que la mejor de las otras
const MAX_DIFF = 0.5;    // más de un 50 % es casi siempre una línea o un periodo mal emparejados, no un regalo
const FRESH_MS = 3 * 3600e3; // una cuota de Bet365 de hace más de 3 h puede no estar ya (lib/book-age.ts en la interfaz)
const HOURS = 48;
const CACHE_MS = 2 * 60e3;
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

// Las de un partido a partir de lo que da el comparador (Book.result). Pura, con pruebas en server/test/bet365-edges.test.js
function edgesOf(result, now = Date.now()) {
  const ts = result?.sources?.[BOOK]?.ts || 0;
  if (!(now - ts <= FRESH_MS)) return [];
  const out = [];
  for (const m of result?.markets || []) {
    if (!FULL.has(String(m.key).split('|')[0])) continue;
    // La mejor de las otras casas en cada selección del mercado (sin Bet365)
    const others = m.outcomes.map(o => {
      const best = Object.entries(o.prices || {}).filter(([bk, p]) => bk !== BOOK && p > 1).sort((a, b) => b[1] - a[1])[0];
      return best ? { book: best[0], price: best[1] } : null;
    });
    if (others.some(x => !x) || m.outcomes.length < 2) continue;
    const inv = others.map(x => 1 / x.price), sum = inv.reduce((s, v) => s + v, 0);
    m.outcomes.forEach((o, i) => {
      const mine = Number(o.prices?.[BOOK]);
      if (!(mine > 1)) return;
      const diff = mine / others[i].price - 1;
      if (diff < MIN_DIFF || diff > MAX_DIFF) return;
      const p = inv[i] / sum; // probabilidad sin el margen de las otras casas
      out.push({ key: m.key, market: m.group, out: o.id, label: o.label, price: mine, other: others[i], diff: round(diff, 4), p: round(p, 4), ev: round(p * mine - 1, 4) });
    });
  }
  return out.sort((a, b) => b.ev - a.ev);
}

let cache = null;
// Partidos de las próximas 48 h con cuotas vigentes de Bet365 y de otra casa
async function scan(getMatchOdds, fresh, force = false) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const { rows } = await query(`SELECT m.key, m.a, m.b, m.start, m.sport, m.league FROM odds.matches m
    WHERE m.start > now() AND m.start < now() + interval '${HOURS} hours'
      AND EXISTS (SELECT 1 FROM odds.imports i WHERE i.match_key = m.key AND i.book = 'bet365' AND ${fresh})
      AND EXISTS (SELECT 1 FROM odds.imports i WHERE i.match_key = m.key AND i.book <> 'bet365' AND ${fresh})
    ORDER BY m.start LIMIT 300`);
  const list = [];
  for (const r of rows) {
    const match = { a: r.a, b: r.b, start: r.start, sport: r.sport || 'lol', league: r.league || '' };
    try {
      const res = await getMatchOdds(match);
      const edges = edgesOf(res);
      if (edges.length) list.push({ match: { ...match, start: new Date(r.start).toISOString() }, read: res.sources?.[BOOK]?.ts || null, edges });
    } catch (e) { console.warn('Bet365 paga más', r.key, e.message); }
  }
  list.sort((x, y) => y.edges[0].ev - x.edges[0].ev);
  const data = { at: new Date().toISOString(), matches: rows.length, list };
  cache = { at: Date.now(), data };
  return data;
}

module.exports = { edgesOf, scan, MIN_DIFF, MAX_DIFF, FRESH_MS };

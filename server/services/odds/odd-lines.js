// Líneas raras: una casa tiene una línea muy distinta de las otras en lo mismo (30,5 puntos frente a 20,5), o paga la misma línea
// mucho más. O es un error de la casa, o una noticia que las otras no tienen todavía, o un fallo nuestro de lectura (así se colaba
// «Points + Assists + Rebounds» de Betway como Pts + Reb): por eso se enseña para comprobarla, nunca como recomendación.
// Las surebets no las ven: descartan lo que pasa del 8 %. Sólo con las cuotas ya leídas: no lanza lecturas ni gasta cupo.
const { query } = require('../../shared/db');
const client = require('../../shared/client');

const FRESH_MS = 3 * 3600e3;  // lecturas más viejas pueden no valer ya
const GAP_MS = 90 * 60e3;     // entre las lecturas de las dos casas: con más, la diferencia puede ser sólo el tiempo
const EVEN = [1.6, 2.35];     // con las dos cuotas aquí es «la línea principal» de la casa: cerca del 50 %
const PROB_GAP = 0.15;        // misma línea: 15 puntos de diferencia entre lo que dicen las cuotas (2,45 frente a 1,40 son 30)
const HOURS = 48;
const CACHE_MS = 2 * 60e3;
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

// Cuánto tienen que separarse dos líneas principales para ser raras: en jugadores, 2 y un 15 %; en el resto, según el deporte
const MIN_GAP = {
  basket: { total: 6, spread: 4, team_total: 4 },
  football: { total: 1, spread: 1, team_total: 1, corners: 2 },
  tennis: { total: 3, spread: 3, team_total: 3 }
};
function isFar(sport, type, lines) {
  const [lo, hi] = [Math.min(...lines), Math.max(...lines)];
  if (type === 'player') return hi - lo >= Math.max(2, 0.15 * hi);
  const min = MIN_GAP[sport]?.[type];
  return min != null && hi - lo >= min;
}

// Un mercado de jugador se llama «Jugadores · Puntos»: el nombre va en la selección («Josh Giddey · Más de 30.5»)
const nameOf = m => (String(m.key).startsWith('player|') ? `${String(m.outcomes[0]?.label || '').split(' · ')[0]} · ${m.group.replace(/^Jugadores · /, '')}` : m.group);

// La línea principal de cada casa en una familia de mercados (la misma clave sin la línea): la de «más» y «menos» más parejos. Con sólo
// el «más» no vale: la escalera de Bet365 salta de 5 en 5 puntos (9,5, 14,5) y parecía tener otra línea en casi todos los jugadores
function mainLines(list, usable) {
  const best = {};
  for (const m of list) {
    const over = m.outcomes.find(o => o.id === 'over' || o.id === 'a'), under = m.outcomes.find(o => o.id === 'under' || o.id === 'b');
    for (const [book, price] of Object.entries(over?.prices || {})) {
      const other = under?.prices?.[book];
      if (!usable.has(book) || ![price, other].every(p => p >= EVEN[0] && p <= EVEN[1])) continue;
      const off = Math.abs(1 / price - 1 / other);
      if (!best[book] || off < best[book].off) best[book] = { book, line: m.line, over: price, under: other, key: m.key, off };
    }
  }
  return Object.values(best).map(({ off, ...x }) => x);
}

// Las de un partido a partir de lo que da el comparador (Book.result). Pura, con pruebas en server/test/odd-lines.test.js
function oddLinesOf(result, sport, now = Date.now()) {
  const ts = b => result?.sources?.[b]?.ts || 0;
  const usable = new Set((result?.books || []).filter(b => now - ts(b) <= FRESH_MS));
  const near = (a, b) => Math.abs(ts(a) - ts(b)) <= GAP_MS;
  const families = new Map();
  for (const m of result?.markets || []) {
    const parts = String(m.key).split('|'), type = parts[0];
    if (m.line == null || !['player', 'total', 'spread', 'team_total', 'corners'].includes(type)) continue;
    const id = parts.slice(0, -1).join('|');
    families.set(id, [...(families.get(id) || []), { ...m, type }]);
  }
  const out = [];
  for (const [id, list] of families) {
    const { type } = list[0];
    const mains = mainLines(list, usable);
    let pair = null;
    for (const x of mains) for (const y of mains) {
      if (x.line >= y.line || !near(x.book, y.book) || !isFar(sport, type, [x.line, y.line])) continue;
      if (!pair || y.line - x.line > pair.high.line - pair.low.line) pair = { low: x, high: y };
    }
    if (pair) {
      // Con tres casas se sabe cuál se sale: la que está lejos de las otras dos. Con dos, no
      const third = mains.find(m => m !== pair.low && m !== pair.high);
      const odd = third ? (Math.abs(third.line - pair.low.line) < Math.abs(third.line - pair.high.line) ? pair.high.book : pair.low.book) : null;
      out.push({ kind: 'line', id, key: pair.low.key, type, market: nameOf(list[0]), odd, gap: round(pair.high.line - pair.low.line, 2),
        lines: mains.sort((a, b) => a.line - b.line).map(m => ({ book: m.book, line: m.line, over: m.over, under: m.under })) });
      continue; // la misma familia ya sale: sus cuotas tampoco cuadrarán
    }
    // Las líneas son las mismas, pero una casa paga mucho más la misma selección
    let top = null;
    for (const m of list) for (const o of m.outcomes) {
      const ps = Object.entries(o.prices || {}).filter(([b, p]) => p > 1 && usable.has(b)).sort((a, b) => b[1] - a[1]);
      if (ps.length < 2 || !near(ps[0][0], ps[1][0])) continue;
      const diff = 1 / ps[1][1] - 1 / ps[0][1];
      if (diff >= PROB_GAP && (!top || diff > top.diff)) top = { diff, m, o, ps };
    }
    if (top) out.push({ kind: 'price', id, key: top.m.key, type, market: nameOf(top.m), label: top.o.label, odd: null, gap: round(top.diff, 3),
      prices: top.ps.map(([book, price]) => ({ book, price })) });
  }
  return out;
}

// Las que merecen un aviso: otra línea principal, o 25 puntos o más de diferencia en la misma
const ALERT_PROB = 0.25;
async function tell(match, res) {
  if (!['basket', 'football', 'tennis'].includes(match?.sport)) return;
  const lines = oddLinesOf(res, match.sport).filter(x => x.kind === 'line' || x.gap >= ALERT_PROB);
  if (lines.length) await client.call('bets', 'POST', '/internal/alerts/odd-lines', { match: { a: match.a, b: match.b, start: match.start, sport: match.sport, league: match.league || '' }, lines });
}

let cache = null;
async function scan(getMatchOdds, fresh, force = false) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const { rows } = await query(`SELECT m.key, m.a, m.b, m.start, m.sport, m.league FROM odds.matches m
    WHERE m.start > now() AND m.start < now() + interval '${HOURS} hours' AND m.sport IN ('basket', 'football', 'tennis')
      AND (SELECT count(DISTINCT i.book) FROM odds.imports i WHERE i.match_key = m.key AND ${fresh}) >= 2
    ORDER BY m.start LIMIT 400`);
  const list = [];
  for (const r of rows) {
    const match = { a: r.a, b: r.b, start: new Date(r.start).toISOString(), sport: r.sport, league: r.league || '' };
    try {
      const res = await getMatchOdds(match);
      const lines = oddLinesOf(res, r.sport);
      if (lines.length) list.push({ match, read: Object.fromEntries(Object.entries(res.sources || {}).filter(([, s]) => s?.ts).map(([b, s]) => [b, s.ts])), lines });
    } catch (e) { console.warn('Líneas raras', r.key, e.message); }
  }
  const data = { at: new Date().toISOString(), matches: rows.length, list };
  cache = { at: Date.now(), data };
  return data;
}

module.exports = { oddLinesOf, scan, tell, mainLines, isFar };

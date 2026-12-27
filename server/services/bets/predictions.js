// Registro de las recomendaciones del modelo para medir si acierta (tabla bets.predictions, migración 009).
// Las de baloncesto las manda el servicio basket cada pocos minutos (basket/picks.js); las demás, la interfaz mientras se ven; el resolvedor de apuestas las cierra con evaluate, igual que las apuestas. No son de ningún usuario.
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { BAD_PREDICTION } = require('./bad-reads');

const SPORTS = ['basket', 'tennis', 'football', 'mma', 'lol'];
// null y '' no son 0: una recomendación sin probabilidad de la casa no dice que la casa dé 0 %
const num = (v, lo, hi) => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
// La foto del jugador o el escudo, para la notificación del aviso de valor (alerts.js). La manda el navegador de cualquiera: sólo de
// las webs de donde salen las fotos de verdad (ESPN y la Euroliga), para que nadie meta una imagen suya en las notificaciones de otros
const PHOTO = /^https:\/\/(?:a\.espncdn\.com|media-cdn\.incrowdsports\.com|media-cdn\.cortextech\.io)\/[^\s?#]{1,300}$/i;

// Las casas se separan demasiado en esa línea: nunca es una recomendación. El mismo número que BOOKS_APART de src/lib/value.ts (lo
// comprueba predicciones.test.js)
const BOOKS_APART = 0.15;
const APART_SQL = `coalesce(books_gap, 0) > ${BOOKS_APART}`;
// Las escaleras de jugador baratas tampoco se recomiendan, y es provisional: el mismo tramo que SKIP_LADDER de src/lib/value.ts (null: vuelven)
const SKIP_LADDER = { from: 1.2, to: 1.5 };
const LADDER_SQL = SKIP_LADDER ? `(one_sided IS TRUE AND price >= ${SKIP_LADDER.from} AND price < ${SKIP_LADDER.to})` : 'false';
// Lo que no es recomendación aunque tenga valor
// El modelo muy por encima de la casa en baloncesto (farOver de src/lib/value.ts, con su prueba): dudosa, no es recomendación. Se deduce de
// lo que ya se guarda, así que no necesita columna
const TOO_FAR = 0.85;
const logitSql = c => `ln(least(0.998, greatest(0.002, ${c}::float8)) / (1 - least(0.998, greatest(0.002, ${c}::float8))))`;
const FAR_SQL = `(sport = 'basket' AND p_model IS NOT NULL AND p_market IS NOT NULL AND p_model > p_market AND ${logitSql('p_model')} - ${logitSql('p_market')} >= ${TOO_FAR})`;
const BARRED_SQL = `(${APART_SQL} OR ${LADDER_SQL})`;

// Lo que llega lo manda el navegador de cualquier usuario con sesión: se valida todo y lo que no cuadra se descarta
function clean(x) {
  if (!x || typeof x !== 'object') return null;
  const sport = txt(x.sport, 10), match = txt(x.match, 80), key = txt(x.key, 200), out = txt(x.out, 20);
  if (!SPORTS.includes(sport) || !/^[\w:.-]{1,80}$/.test(match) || !key || !/^[\w-]{1,20}$/.test(out)) return null;
  const price = num(x.price, 1.01, 1000), p = num(x.p, 0.001, 0.999), ev = num(x.ev, -1, 20);
  if (price == null || p == null || ev == null) return null;
  const start = x.start && !Number.isNaN(Date.parse(x.start)) ? new Date(x.start).toISOString() : null;
  return {
    sport, match, key, out, start, grp: txt(x.group, 60) || 'Otros', title: txt(x.title, 160) || key, event: txt(x.event, 120),
    league: txt(x.league, 60), book: txt(x.book, 30), price, p, pModel: num(x.pModel, 0, 1), pMarket: num(x.pMarket, 0, 1), ev,
    rel: num(x.rel, 0, 100) == null ? null : Math.round(Number(x.rel)),
    photo: PHOTO.test(String(x.photo || '')) ? String(x.photo) : null,
    // El nombre del jugador en las líneas de jugador de fútbol de Winamax (wmx|…): con él se resuelven
    selection: txt(x.selection, 80) || null,
    // De escalera: la casa sólo tiene el «más» de esa línea (tuning.js le da su propio peso)
    oneSided: typeof x.oneSided === 'boolean' ? x.oneSided : null,
    // Lo que se separan las casas y su probabilidad media y más baja (migración 037)
    booksGap: num(x.booksGap, 0, 1), booksAvg: num(x.booksAvg, 0, 1), booksLow: num(x.booksLow, 0, 1),
    // La línea en las casas, si la clave es otra (fprop|… → wmx|…): sólo para buscar la cuota de cierre (closing.js)
    closeKey: /^(wmx|betway)\|/.test(String(x.closeKey || '')) && /^[\w:.-]{1,20}$/.test(String(x.closeOut || '')) ? txt(x.closeKey, 200) : null,
    closeOut: /^(wmx|betway)\|/.test(String(x.closeKey || '')) && /^[\w:.-]{1,20}$/.test(String(x.closeOut || '')) ? String(x.closeOut) : null
  };
}

// Se guarda la última opinión antes del partido; la cuota de la primera vez se queda (para ver si la casa la movió)
async function record(list) {
  if (!Array.isArray(list)) throw fail('Se esperaba una lista');
  const rows = list.slice(0, 400).map(clean).filter(Boolean);
  for (const r of rows) {
    await query(`
      INSERT INTO bets.predictions (sport, match, key, out, start, grp, title, event, league, book, price, first_price, p, p_model, p_market, ev, rel, photo, close_key, close_out, selection, one_sided, books_gap, books_avg, books_low)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
      ON CONFLICT (match, key, out) DO UPDATE SET
        -- Los córners del partido los manda el servidor sin casa (sólo para medir): si alguien los vio recomendados, siguen contando
        book = CASE WHEN EXCLUDED.key LIKE 'corners|0|%' AND coalesce(EXCLUDED.book, '') = '' THEN bets.predictions.book ELSE EXCLUDED.book END, price = EXCLUDED.price, p = EXCLUDED.p, p_model = EXCLUDED.p_model, p_market = EXCLUDED.p_market,
        ev = EXCLUDED.ev, rel = EXCLUDED.rel, title = EXCLUDED.title, photo = coalesce(EXCLUDED.photo, bets.predictions.photo),
        close_key = coalesce(EXCLUDED.close_key, bets.predictions.close_key), close_out = coalesce(EXCLUDED.close_out, bets.predictions.close_out), selection = coalesce(EXCLUDED.selection, bets.predictions.selection),
        one_sided = coalesce(EXCLUDED.one_sided, bets.predictions.one_sided), books_gap = EXCLUDED.books_gap, books_avg = EXCLUDED.books_avg, books_low = EXCLUDED.books_low, last_at = now()
      WHERE bets.predictions.status = 'pending' AND (bets.predictions.start IS NULL OR now() < bets.predictions.start)`,
    [r.sport, r.match, r.key, r.out, r.start, r.grp, r.title, r.event, r.league, r.book, r.price, r.p, r.pModel, r.pMarket, r.ev, r.rel, r.photo, r.closeKey, r.closeOut, r.selection, r.oneSided, r.booksGap, r.booksAvg, r.booksLow]);
  }
  return { saved: rows.length };
}

// Las que ya deberían haber acabado. resultOf y evaluate son los del resolvedor de apuestas. Primero las que nunca se han intentado
// y luego las demás, cada una como mucho una vez cada 30 min: antes eran siempre las 800 más antiguas y, si no se podían resolver
// todavía, tapaban a las nuevas hasta 4 días (con todas las líneas de un partido de baloncesto se llenaba el lote)
const BATCH = 3000;
// Cómo ha quedado una línea (la usan también las combinadas valoradas, combos.js): { status, text } o null si aún no se sabe
async function verdictOf(ref, { resultOf, evaluate, dayOf, needsStats = () => false }) {
  const R = await resultOf({ ...ref, date: dayOf(ref.start) });
  if (!R) return null;
  const r = { ...ref };
  // Las de «Jugadores: remates y faltas» (fprop|…|<equipo>|<jugador>): sus estadísticas se piden aparte, sólo si salió a jugar
  if (R.statsFor && r.key.startsWith('fprop|')) {
    const [, , , team, id] = r.key.split('|');
    if (R.playedIds?.has(`${team}|${id}`)) r.stats = await R.statsFor(team, id);
  }
  // Las de jugador de Winamax (remates, faltas, paradas): como las apuestas, por el nombre del jugador
  if (R.statsOf && r.sport === 'football' && r.key.startsWith('wmx|') && r.selection && needsStats(r.key)) r.stats = await R.statsOf(r.selection);
  return evaluate(r, R);
}

async function settle(resultOf, evaluate, dayOf, { needsStats = () => false } = {}) {
  const { rows } = await query(`SELECT id, sport, match, key, out, start, event, selection FROM bets.predictions
    WHERE status = 'pending' AND start < now() - interval '2 hours' AND (tried_at IS NULL OR tried_at < now() - interval '30 minutes')
    ORDER BY tried_at NULLS FIRST, start LIMIT ${BATCH}`);
  let n = 0;
  const tried = [];
  for (const r of rows) {
    const ref = { sport: r.sport, match: r.match, key: r.key, out: r.out, start: r.start.toISOString(), event: r.event, selection: r.selection || undefined };
    const v = await verdictOf(ref, { resultOf, evaluate, dayOf, needsStats });
    if (v) {
      await query(`UPDATE bets.predictions SET status = $2, result = $3, settled_at = now() WHERE id = $1`, [r.id, v.status, v.text]);
      n++;
    } else if (Date.now() - +r.start > 4 * 864e5) {
      // Cuatro días después sin poder resolverla (aplazado, retirada, mercado raro): fuera de las cuentas
      await query(`UPDATE bets.predictions SET status = 'unknown', settled_at = now() WHERE id = $1`, [r.id]);
    } else tried.push(r.id);
  }
  if (tried.length) await query('UPDATE bets.predictions SET tried_at = now() WHERE id = ANY($1::bigint[])', [tried]);
  return n;
}

// Lo que falta por resolver, separado por qué le pasa: partidos por jugar, en juego (empezaron hace menos de 2 h), acabados
// esperando resultado y los que no se pudieron resolver en 4 días. Sin separarlo, «32 000 por resolver» no decía nada: casi todo
// son líneas de baloncesto de partidos que aún no se han jugado
const QUEUE = `count(*) FILTER (WHERE status IN ('won', 'lost', 'void'))::int AS resolved,
  count(*) FILTER (WHERE status = 'pending' AND start > now())::int AS upcoming,
  count(*) FILTER (WHERE status = 'pending' AND start <= now() AND start >= now() - interval '2 hours')::int AS playing,
  count(*) FILTER (WHERE status = 'pending' AND start < now() - interval '2 hours')::int AS waiting,
  count(*) FILTER (WHERE status = 'unknown')::int AS unknown,
  min(start) FILTER (WHERE status = 'pending' AND start < now() - interval '2 hours') AS oldest`;
const queueOf = r => ({ resolved: r.resolved, upcoming: r.upcoming, playing: r.playing, waiting: r.waiting, unknown: r.unknown, oldestWaiting: r.oldest });

// Las resueltas (como mucho de un año), compactas: la interfaz las agrupa como quiera. Las recomendadas van todas (el criterio es el de
// isPick de src/lib/model-progress.ts); del resto de líneas de baloncesto, que son miles al día, una muestra al azar por semana, la misma
// cada vez (extra: una recomendada que no entró en la muestra; no cuenta al medir todas las líneas, que saldrían inclinadas hacia ellas). Antes eran las 20.000 más recientes: unos días de baloncesto dejaban fuera las semanas anteriores y los demás deportes
const WEEK_SAMPLE = 1500;
const PICK_SQL = `(sport <> 'basket' OR (ev >= 0.02 AND coalesce(rel, 0) >= 55 AND NOT ${BARRED_SQL}))`;
// Las líneas de baloncesto con dos casas o más, según lo que se separaban: cuánto acertaron frente a lo que decían de media y a la más
// baja. Por encima del límite, si aciertan más cerca de la media que de la más baja, el límite sobra o es corto
const GAPS_SQL = `SELECT band / 100.0 AS from, count(*)::int AS n, count(DISTINCT match)::int AS games, avg((status = 'won')::int)::float AS hit,
    avg(books_avg)::float AS avg, avg(books_low)::float AS low, sum(CASE WHEN status = 'won' THEN price - 1 ELSE -1 END)::float AS units
  FROM (SELECT *, CASE WHEN books_gap > 0.2 THEN 20 WHEN books_gap > 0.15 THEN 15 WHEN books_gap > 0.1 THEN 10 WHEN books_gap > 0.05 THEN 5 ELSE 0 END AS band
    FROM bets.predictions WHERE sport = 'basket' AND books_gap IS NOT NULL AND books_avg IS NOT NULL AND books_low IS NOT NULL AND status IN ('won', 'lost') AND NOT ${BAD_PREDICTION}) x
  GROUP BY band ORDER BY band`;
async function report() {
  const { rows } = await query(`
    WITH done AS (
      SELECT *, ${PICK_SQL} AS pick, row_number() OVER (PARTITION BY sport, date_trunc('week', start AT TIME ZONE 'Europe/Madrid') ORDER BY md5(id::text)) AS k
      FROM bets.predictions WHERE status IN ('won', 'lost', 'void') AND start > now() - interval '365 days' AND NOT ${BAD_PREDICTION})
    SELECT sport, grp, league, book, price::float, first_price::float, close_price::float, p::float, p_model::float, p_market::float, ev::float, rel, status, start, first_at, title, event, result, ${APART_SQL} AS apart, (sport = 'basket' AND ${LADDER_SQL}) AS ladder, (sport = 'basket' AND k > ${WEEK_SAMPLE}) AS extra
    FROM done WHERE pick OR k <= ${WEEK_SAMPLE}
    ORDER BY start DESC LIMIT 60000`);
  const { rows: [c] } = await query(`SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending, ${QUEUE}, min(first_at) AS since FROM bets.predictions`);
  const { rows: per } = await query(`SELECT sport, ${QUEUE} FROM bets.predictions GROUP BY sport`);
  const { rows: gaps } = await query(GAPS_SQL);
  return {
    gaps: gaps.map(g => ({ ...g, from: Number(g.from) })),
    pending: c.pending, unknown: c.unknown, since: c.since, sampled: rows.length < c.resolved ? { shown: rows.length, total: c.resolved } : null,
    queue: { ...queueOf(c), bySport: Object.fromEntries(per.map(r => [r.sport, queueOf(r)])) },
    rows: rows.map(r => ({
      sport: r.sport, group: r.grp, league: r.league, book: r.book, price: r.price, firstPrice: r.first_price, closePrice: r.close_price, p: r.p, pModel: r.p_model,
      pMarket: r.p_market, ev: r.ev, rel: r.rel, status: r.status, start: r.start, firstAt: r.first_at, title: r.title, event: r.event, result: r.result, ...(r.apart ? { apart: true } : {}), ...(r.ladder ? { ladder: true } : {}), ...(r.extra ? { extra: true } : {})
    }))
  };
}

// Descarga para medir el modelo fuera del servidor (scripts/racha-casa.ts y los backtests): las líneas resueltas de un deporte, en CSV.
// Son recomendaciones de la app, no apuestas: aquí no hay nada de ningún usuario. Por tandas, que en baloncesto son cientos de miles
const COLS = ['sport', 'match', 'key', 'out', 'start', 'grp', 'event', 'league', 'book', 'price', 'first_price', 'close_price', 'p', 'p_model', 'p_market', 'ev', 'rel', 'one_sided', 'books_gap', 'books_avg', 'books_low', 'status', 'result', 'first_at', 'last_at'];
// Entre comillas siempre que haga falta; un texto que empiece por = + - @ lo ejecutaría Excel como fórmula (un número negativo, no)
const cell = v => {
  if (v == null) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const PAGE = 5000;
async function exportCsv(res, { sport, days }) {
  if (!SPORTS.includes(sport)) throw fail('Deporte desconocido');
  const d = Math.min(400, Math.max(1, Math.round(Number(days)) || 60));
  let last = 0, head = false;
  for (;;) {
    const { rows } = await query(`SELECT id, ${COLS.join(', ')} FROM bets.predictions
      WHERE id > $1 AND sport = $2 AND status IN ('won', 'lost', 'void') AND start > now() - make_interval(days => $3) AND NOT ${BAD_PREDICTION} ORDER BY id LIMIT ${PAGE}`, [last, sport, d]);
    if (!head) {
      head = true;
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="predicciones-${sport}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' });
      res.write(COLS.join(',') + '\n');
    }
    if (rows.length && !res.write(rows.map(r => COLS.map(c => cell(r[c])).join(',')).join('\n') + '\n')) {
      // Si quien descarga va lento se espera; si se ha ido, se deja
      await new Promise(ok => { res.once('drain', ok); res.once('close', ok); });
    }
    if (rows.length < PAGE || res.destroyed) break;
    last = rows[rows.length - 1].id;
  }
  res.end();
}

module.exports = { record, settle, verdictOf, report, clean, exportCsv, cell, BOOKS_APART, APART_SQL, SKIP_LADDER, BARRED_SQL, FAR_SQL, TOO_FAR };

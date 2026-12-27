// Vigilancia del modelo: busca cada 6 h en bets.predictions lo que suele romperse sin que nadie lo vea hasta que se nota en el
// beneficio, y avisa a los administradores (aviso «health» que abre Administración → Acierto del modelo):
//  · Empeora a la casa: la probabilidad que enseña la app (la mezcla) acierta peor que la casa sola, con significación (t ≥ 2,5)
//  · Descalibrado: dice de media un X % y acierta claramente otra cosa (|z| ≥ 3 en 28 días; en 7 días, ≥ 3,5, para pillar antes
//    una rotura de golpe, como una clave de mercado cambiada que hace que todo salga perdido)
//  · Cuotas en contra: la cuota de cierre baja de media (CLV negativo): el mercado se mueve contra lo recomendado antes del partido
//  · Sin líneas: baloncesto o fútbol, que guardaban líneas, llevan 2 días sin guardar ninguna (baloncesto las guarda solo el servicio basket,
//    basket/picks.js: si faltan, falla él o no llegan cuotas; en fútbol falla la pantalla o nadie la abre). En
//    tenis y MMA no: hay semanas sin torneos ni veladas y el fin de temporada avisaría en falso cada día
//  · Sin resolver: muchas líneas de partidos ya acabados siguen pendientes o salen «sin poder resolver» (claves o nombres que no casan)
//  · Reajuste parado: el reajuste diario (tuning.js) no se ha ejecutado hoy ni ayer
// Las cuentas van por partido, no por línea: de cada partido de baloncesto se guardan decenas de líneas (la escalera de totales, 35
// de un mismo partido) que salen todas a la vez o fallan todas a la vez. Contadas como independientes, los totales de equipo de
// noviembre de 2026 daban un sesgo de z ≈ 6,5 (46 % de «más» acertados con 12.565 líneas) que, con los 60 partidos que eran, no existía
// (el total real quedó a +0,1 ± 0,5 puntos de la mediana de la casa). La varianza es la de los partidos (suma de cuadrados de lo que se
// desvía cada uno) y se pide un mínimo de partidos distintos
// Lo de decidir (checks) es puro y tiene pruebas (server/test/vigilancia.test.js); umbrales en LIMITS
const { query } = require('../../shared/db');
const { SOUND_SQL } = require('./tuning');
const { BAD_PREDICTION } = require('./bad-reads');
const { APART_SQL } = require('./predictions');

const LIMITS = {
  worse: { n: 300, m: 30, t: 2.5, gap: 0.002 },
  bias28: { n: 150, m: 30, z: 3, off: 0.02 },
  bias7: { n: 80, m: 15, z: 3.5, off: 0.05 },
  clv: { n: 100, mean: -0.03 },
  feed: { before: 70 },
  stuck: { n: 30, share: 0.4 },
  unknown: { n: 40, share: 0.25 }
};

// Grupos que se vigilan por separado: cada uno es un modelo (o una parte) distinta
const GROUP_SQL = `CASE
  WHEN sport = 'basket' AND key LIKE 'player|%' THEN 'basket_player'
  WHEN sport = 'basket' THEN 'basket_team'
  WHEN sport = 'football' AND key LIKE 'fprop|%' THEN 'fb_props'
  WHEN sport = 'football' AND key LIKE 'wmx|%' THEN 'fb_player'
  WHEN sport = 'football' AND key LIKE 'corners|%' THEN 'fb_corners'
  WHEN sport = 'football' AND key ~ '^((team_)?(shots|sot|fouls|cards)|team_corners)[|]' THEN 'fb_teams'
  WHEN sport = 'football' THEN 'fb_match'
  WHEN sport = 'tennis' AND grp LIKE 'Challenger · Valor%' THEN 'ch_value'
  WHEN sport = 'tennis' AND grp LIKE 'Challenger · Más probables%' THEN 'ch_likely'
  WHEN sport = 'tennis' AND grp LIKE 'Challenger%' THEN 'ch_markets'
  ELSE sport END || CASE out WHEN 'over' THEN '|over' WHEN 'under' THEN '|under' ELSE '' END`;
// Los «más» y los «menos» por separado: juntos, sus errores se anulan (en noviembre de 2026 los totales de equipo de la NBA salían
// 50 % frente a 50 %, con los «más» acertando el 46 % y los «menos» el 54 %)
const GROUP_NAME = {
  basket_player: 'Baloncesto · líneas de jugador', basket_team: 'Baloncesto · totales y puntos de equipo',
  fb_match: 'Fútbol · partido', fb_player: 'Fútbol · jugador (casas)', fb_corners: 'Fútbol · córneres', fb_teams: 'Fútbol · córners, tarjetas y remates de equipo', fb_props: 'Fútbol · remates y faltas',
  tennis: 'Tenis', ch_value: 'Challenger · valor', ch_likely: 'Challenger · más probables', ch_markets: 'Challenger · sets y juegos', mma: 'MMA', lol: 'LoL'
};
const SIDE_NAME = { over: 'más', under: 'menos' };
const nameOf = g => { const [b, s] = String(g).split('|'); return `${GROUP_NAME[b] || b}${s ? ` (${SIDE_NAME[s] || s})` : ''}`; };
const SPORT_NAME = { basket: 'baloncesto', football: 'fútbol', tennis: 'tenis', mma: 'MMA' };
const pct = v => `${Math.round(v * 100)} %`;
const es = (v, d = 1) => v.toFixed(d).replace('.', ',');

// Lo puro: con las cifras de cada grupo (stats) y de cada deporte (feed), y el último reajuste, la lista de problemas
function checks({ groups = [], feed = [], lastTuning = null, today = null }) {
  const out = [];
  for (const g of groups) {
    const name = nameOf(g.group);
    // Empeora a la casa: diferencia de pérdida logarítmica (app − casa) por línea, con el error de los partidos (dv: varianza de la suma)
    if (g.nm >= LIMITS.worse.n && (g.mm ?? 0) >= LIMITS.worse.m && g.dv != null) {
      const mean = g.d / g.nm;
      const t = g.dv > 0 ? g.d / Math.sqrt(g.dv) : 0;
      if (mean > LIMITS.worse.gap && t >= LIMITS.worse.t) {
        out.push({ id: `worse|${g.group}`, level: 'bad', group: g.group, title: `${name}: acierta peor que la casa`, body: `En los últimos 28 días, con ${g.nm} líneas, la probabilidad de la app tiene una pérdida logarítmica ${es(mean * 1000)} milésimas peor que la casa sola. El reajuste debería bajar su peso; si no lo hace, mira el modelo.` });
      }
    }
    for (const [w, L] of [['28', LIMITS.bias28], ['7', LIMITS.bias7]]) {
      const s = g[`b${w}`];
      if (!s || s.n < L.n || (s.m ?? 0) < L.m || !(s.v > 0)) continue;
      const z = (s.y - s.p) / Math.sqrt(s.v), hit = s.y / s.n, said = s.p / s.n;
      if (Math.abs(z) >= L.z && Math.abs(hit - said) >= L.off) {
        // Si ya sale en 28 días, no se repite en 7
        if (w === '7' && out.some(x => x.id === `bias|${g.group}|28`)) continue;
        out.push({ id: `bias|${g.group}|${w}`, level: 'bad', group: g.group, title: `${name}: ${hit < said ? 'acierta menos' : 'acierta más'} de lo que dice`, body: `En los últimos ${w} días dice de media ${pct(said)} y acierta ${pct(hit)} (${s.n} líneas de ${s.m} partidos). ${w === '7' ? 'Es de golpe: puede ser una rotura (una clave de mercado o un nombre que se resuelve mal) más que el modelo.' : 'El modelo está descalibrado en este grupo.'}` });
      }
    }
    if (g.clvN >= LIMITS.clv.n && g.clv / g.clvN <= LIMITS.clv.mean) {
      out.push({ id: `clv|${g.group}`, level: 'warn', group: g.group, title: `${name}: las cuotas se mueven en contra`, body: `En los últimos 14 días, la cuota de cierre es de media un ${es(-g.clv / g.clvN * 100)} % peor que cuando se recomendó (${g.clvN} líneas): el mercado sabe algo que el modelo no. Es lo primero que se nota, antes que los resultados.` });
    }
    if (g.stuck >= LIMITS.stuck.n && g.stuck / Math.max(1, g.stuck + g.recentDone) >= LIMITS.stuck.share) {
      out.push({ id: `stuck|${g.group}`, level: 'bad', group: g.group, title: `${name}: no se resuelven`, body: `${g.stuck} líneas de partidos que acabaron hace más de 30 h siguen pendientes (y ${g.recentDone} resueltas). Mira el resolvedor (settle.js) y la fuente de resultados.` });
    }
    if (g.unk7 + g.done7 >= LIMITS.unknown.n && g.unk7 / (g.unk7 + g.done7) >= LIMITS.unknown.share) {
      out.push({ id: `unknown|${g.group}`, level: 'warn', group: g.group, title: `${name}: muchas sin poder resolver`, body: `En los últimos 7 días, ${g.unk7} de ${g.unk7 + g.done7} líneas se han quedado sin resolver solas. Suele ser una clave de mercado o un nombre que no casa con el resultado.` });
    }
  }
  for (const f of feed) {
    if (f.before >= LIMITS.feed.before && f.recent === 0) {
      out.push({ id: `feed|${f.sport}`, level: 'warn', group: f.sport, title: `No se guardan líneas de ${SPORT_NAME[f.sport] || f.sport}`, body: `Desde hace 2 días no se ha guardado ninguna (la semana anterior, ${f.before}). Sin ellas no se mide el modelo ni aprende el reajuste: mira que sus recomendaciones salgan.` });
    }
  }
  if (today) {
    const ago = lastTuning ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${lastTuning}T12:00:00Z`)) / 864e5) : null;
    if (ago == null || ago > 1) out.push({ id: 'tuning', level: 'warn', group: 'tuning', title: 'El reajuste diario no se ejecuta', body: `${lastTuning ? `El último fue el ${lastTuning}` : 'No se ha ejecutado nunca'}. Mira que el servicio bets esté en marcha (lo intenta cada hora).` });
  }
  return out;
}

const n = v => (v == null ? 0 : Number(v));
// Varianza de la suma de d agrupando por partido: Σ (d_partido − media · líneas_partido)²
function dvOf(r) {
  const mu = n(r.d) / r.nm;
  return Math.max(0, n(r.dd) - 2 * mu * n(r.dn) + mu * mu * n(r.nn));
}
async function stats() {
  // Resueltas de los últimos 28 días: calibración (y, p, varianza) y, con la casa, la pérdida de la app frente a la de la casa
  const settled = await query(`
    WITH r AS (
      SELECT ${GROUP_SQL} AS grp_, match, start, (status = 'won')::int AS y, least(0.995, greatest(0.005, p::float8)) AS p,
        CASE WHEN p_market IS NULL THEN NULL ELSE least(0.995, greatest(0.005, p_market::float8)) END AS f
      FROM bets.predictions WHERE status IN ('won', 'lost') AND start > now() - interval '28 days' AND ${SOUND_SQL} AND NOT ${APART_SQL} AND NOT ${BAD_PREDICTION}),
    l AS (SELECT grp_, match, start, y, p, f,
        CASE WHEN f IS NULL THEN NULL ELSE (CASE WHEN y = 1 THEN -ln(p) ELSE -ln(1 - p) END) - (CASE WHEN y = 1 THEN -ln(f) ELSE -ln(1 - f) END) END AS d
      FROM r),
    -- Un partido por fila: lo que suma y lo que se desvía (e = aciertos − probabilidad)
    pm AS (SELECT grp_, match, max(start) > now() - interval '7 days' AS w7, count(*) AS n, sum(y) AS y, sum(p) AS p, sum(y - p) AS e,
        count(d) AS nm, sum(d) AS d
      FROM l GROUP BY 1, 2),
    g AS (SELECT grp_, sum(n)::int AS n, sum(y)::float8 AS y, sum(p) AS p, sum(e * e) AS v, count(*)::int AS m,
        sum(nm)::int AS nm, sum(d) AS d, count(*) FILTER (WHERE nm > 0)::int AS mm,
        sum(d * d) AS dd, sum(d * nm) AS dn, sum((nm * nm)::float8) AS nn,
        sum(n) FILTER (WHERE w7)::int AS n7, sum(y) FILTER (WHERE w7)::float8 AS y7, sum(p) FILTER (WHERE w7) AS p7,
        sum(e * e) FILTER (WHERE w7) AS v7, count(*) FILTER (WHERE w7)::int AS m7
      FROM pm GROUP BY 1)
    SELECT grp_ AS gk, * FROM g`);
  // CLV de 14 días (cuota de la primera vez frente a la de cierre), lo pendiente de partidos ya acabados y lo que no se pudo resolver
  const other = await query(`
    SELECT ${GROUP_SQL} AS gk,
      count(*) FILTER (WHERE close_price > 1 AND first_price > 1 AND start > now() - interval '14 days')::int AS clv_n,
      sum(first_price / close_price - 1) FILTER (WHERE close_price > 1 AND first_price > 1 AND start > now() - interval '14 days')::float8 AS clv,
      count(*) FILTER (WHERE status = 'pending' AND start < now() - interval '30 hours' AND start > now() - interval '4 days')::int AS stuck,
      count(*) FILTER (WHERE status <> 'pending' AND start < now() - interval '30 hours' AND start > now() - interval '4 days')::int AS recent_done,
      count(*) FILTER (WHERE status = 'unknown' AND start > now() - interval '7 days')::int AS unk7,
      count(*) FILTER (WHERE status IN ('won', 'lost', 'void') AND start > now() - interval '7 days')::int AS done7
    FROM bets.predictions WHERE start > now() - interval '14 days' GROUP BY 1`);
  const byGroup = new Map();
  for (const r of settled.rows) {
    byGroup.set(r.gk, {
      group: r.gk, n: r.n, nm: r.nm, mm: r.mm, d: n(r.d), dv: r.nm ? dvOf(r) : null,
      b28: { n: r.n, y: n(r.y), p: n(r.p), v: n(r.v), m: r.m }, b7: { n: n(r.n7), y: n(r.y7), p: n(r.p7), v: n(r.v7), m: n(r.m7) }
    });
  }
  for (const r of other.rows) {
    const g = byGroup.get(r.gk) || { group: r.gk, n: 0, nm: 0, mm: 0, d: 0, dv: null, b28: null, b7: null };
    Object.assign(g, { clvN: r.clv_n, clv: n(r.clv), stuck: r.stuck, recentDone: r.recent_done, unk7: r.unk7, done7: r.done7 });
    byGroup.set(r.gk, g);
  }
  const groups = [...byGroup.values()].map(g => ({ clvN: 0, clv: 0, stuck: 0, recentDone: 0, unk7: 0, done7: 0, ...g }));
  // Líneas guardadas por deporte: últimos 2 días frente a los 7 anteriores
  const feed = (await query(`SELECT sport, count(*) FILTER (WHERE first_at > now() - interval '2 days')::int AS recent,
      count(*) FILTER (WHERE first_at <= now() - interval '2 days')::int AS before
    FROM bets.predictions WHERE first_at > now() - interval '9 days' AND sport IN ('basket', 'football') GROUP BY 1`)).rows;
  const t = (await query(`SELECT max(day) AS day FROM bets.model_tuning`)).rows[0]?.day;
  const lastTuning = t ? (t instanceof Date ? t.toISOString().slice(0, 10) : String(t).slice(0, 10)) : null;
  return { groups, feed, lastTuning, today: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) };
}

// Para Acierto del modelo: los problemas y las cifras de cada grupo
async function report() {
  const s = await stats();
  const groups = s.groups.map(g => {
    const b = g.b28;
    const mean = g.nm ? g.d / g.nm : null;
    return {
      group: g.group, name: nameOf(g.group), n: g.n, matches: b?.m ?? 0,
      said: b?.n ? b.p / b.n : null, hit: b?.n ? b.y / b.n : null, z: b?.v > 0 ? (b.y - b.p) / Math.sqrt(b.v) : null,
      vsMarket: mean, nMarket: g.nm, clv: g.clvN ? g.clv / g.clvN : null, clvN: g.clvN, stuck: g.stuck, unknown7: g.unk7
    };
  }).sort((a, b) => b.n - a.n);
  return { checks: checks(s), groups, lastTuning: s.lastTuning, at: new Date().toISOString() };
}

// Cada 6 h (la primera, a los 20 min de arrancar). Cada problema, como mucho un aviso al día
function start(fromHealth) {
  const go = async () => {
    try {
      const list = checks(await stats());
      if (list.length) await fromHealth(list, { admin: 'modelo', prefix: 'model', repeatMs: 24 * 3600e3 });
    } catch (e) { console.error('Vigilancia del modelo:', e.message); }
  };
  setTimeout(go, 20 * 60e3);
  setInterval(go, 6 * 3600e3);
}

module.exports = { checks, stats, report, start, nameOf, dvOf, LIMITS, GROUP_NAME };

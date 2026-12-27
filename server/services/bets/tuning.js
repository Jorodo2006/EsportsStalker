// Reajuste diario de los modelos de baloncesto y fútbol con los resultados de cada día (bets.predictions, que guarda las líneas
// calculadas con lo que dijo el modelo, p_model, y la casa sin margen, p_market). Lo que se ajusta es cuánto pesa el modelo frente a
// la casa:
//  · Baloncesto: MODEL_WEIGHT de src/lib/basket-model.ts para las líneas de jugador y de basket-teams.ts para los
//    totales y los puntos de equipo, con la mezcla de la interfaz (blendWithMarket de src/lib/value.ts). Desde el 9-12-2026, además,
//    un peso por mercado (player:Puntos, player:Rebotes…, team:total, team:team_total) cuando ese mercado tiene muestra propia: el
//    modelo puede acertar más en rebotes que en triples. Mientras un mercado no tenga un cambio aplicado, usa el general.
//  · Fútbol (en el servicio football, picks.js, que los pide cada hora): partido (1X2, goles, hándicap…), jugador (Winamax: remates,
//    faltas, goleador) y córneres, con la mezcla en logit de picks.js. En el partido el peso de cada línea se rebaja según lo que
//    se aleja el modelo de la casa en el 1X2 y con pocos partidos: esa rebaja se saca de la propia línea guardada (scaleOf).
// Sin sobreentrenarse: se ajusta con lo resuelto hasta hace una semana y se PRUEBA con la última semana, que no se ha usado para
// ajustar. Sólo cambia si en la prueba mejora (pérdida logarítmica más baja que con el peso de ahora), con muestra suficiente, como
// mucho 0,05 al día y entre 0 y 0,5. En noviembre de 2026, en los totales el mejor peso del ajuste (0,85) lo hacía peor en la prueba
// que la casa sola: ese es el error que esto evita. Desde el 22-12-2026 la mejora se cuenta por partido y tiene que pasar de 1,5
// errores (gainT), y en baloncesto sólo cuentan las líneas del modelo de ahora (MODEL_SINCE). Cada intento se guarda (bets.model_tuning), aplicado o no
const { query } = require('../../shared/db');
const { APART_SQL } = require('./predictions');
const { BAD_PREDICTION } = require('./bad-reads');

const DEFAULTS = { player: 0.3, team: 0.25, fb_match: 0.25, fb_player: 0.3, fb_corners: 0.2, fb_teams: 0.2 };
const RULES = { fitDays: 45, testDays: 7, minFit: 3000, minTest: 500, minGain: 0.0002, minT: 1.5, step: 0.05, max: 0.5 };
// Desde cuándo es el modelo de ahora: las líneas de una versión anterior no dicen cuánto debe pesar la actual. En baloncesto, el 28-11-2026
// la proyección empezó a contar los minutos sin los compañeros de baja; con las líneas de antes el mejor peso era 0 y con las de después,
// 0,3 (t = 2,3 por partido). Si se cambia la proyección de un deporte, ponla al día
const MODEL_SINCE = { basket: '2026-11-28' };
// Muestra mínima de cada tipo (lo demás, como RULES). Un mercado suelto de baloncesto necesita menos que todas las líneas juntas,
// pero no tan poca que un par de noches buenas lo muevan; en fútbol se guardan muchas menos líneas que en baloncesto
const SAMPLE = {
  sub: { minFit: 800, minTest: 150 },
  // Las 5 o 6 líneas de una escalera salen casi a la vez: la misma muestra que el general
  'player:Escaleras': {},
  fb_match: { minFit: 1500, minTest: 200 },
  fb_player: { minFit: 1000, minTest: 150 },
  fb_corners: { minFit: 400, minTest: 60 },
  fb_teams: { minFit: 1000, minTest: 150 }
};
const rulesOf = kind => ({ ...RULES, ...(SAMPLE[kind] || (kind.includes(':') ? SAMPLE.sub : {})) });
const GRID = Array.from({ length: 21 }, (_, i) => Math.round(i * 0.05 * 100) / 100); // 0 a 1

const logit = p => Math.log(p / (1 - p)), sigmoid = x => 1 / (1 + Math.exp(-x));
const inBounds = p => Math.min(0.995, Math.max(0.005, p));
// La mezcla de la interfaz (baloncesto): el peso del modelo es mayor cerca del 50 % y nada en los extremos
function blend(pModel, fair, w) {
  const ww = w * 4 * fair * (1 - fair);
  return sigmoid(ww * logit(inBounds(pModel)) + (1 - ww) * logit(inBounds(fair)));
}
// La de fútbol (picks.js): en logit, con el peso tal cual; s es la rebaja de esa línea (1 si no tenía)
const plain = (pModel, fair, w) => sigmoid(w * logit(inBounds(pModel)) + (1 - w) * logit(inBounds(fair)));
const MIX = { ui: r => w => blend(r.m, r.f, w), plain: r => w => plain(r.m, r.f, Math.min(1, w * (r.s ?? 1))) };
const mixOf = kind => (kind.startsWith('fb_') ? 'plain' : 'ui');

// La rebaja de una línea de fútbol: con lo que guardó (p, la mezcla), el modelo y la casa, el peso que se usó de verdad, dividido
// por el peso base que había ese día. Si el modelo y la casa casi coinciden, el peso no cambia nada y vale 1
function scaleOf(p, m, f, base) {
  const d = logit(inBounds(m)) - logit(inBounds(f));
  if (Math.abs(d) < 0.05 || !(base > 0)) return 1;
  const w = (logit(inBounds(p)) - logit(inBounds(f))) / d;
  return Math.min(1.5, Math.max(0, w / base));
}

// Pérdida logarítmica media de unas líneas resueltas ({ m: p_model, f: p_market, y: 1 si acertó, s }) con un peso
function logLoss(rows, w, mix = 'ui') {
  if (!rows.length) return null;
  let s = 0;
  for (const r of rows) { const p = inBounds(MIX[mix](r)(w)); s -= r.y ? Math.log(p) : Math.log(1 - p); }
  return s / rows.length;
}
// Cuánto mejora un peso a otro, en errores: la diferencia de pérdida contada por partido (g), no por línea. Las decenas de líneas de un
// partido salen bien o mal a la vez; contadas sueltas, una semana de 20 partidos parecía una mejora clara y era suerte
function gainT(rows, from, to, mix = 'ui') {
  const by = new Map();
  rows.forEach((r, i) => {
    const ll = w => { const p = inBounds(MIX[mix](r)(w)); return r.y ? -Math.log(p) : -Math.log(1 - p); };
    const g = r.g ?? i;
    by.set(g, (by.get(g) || 0) + ll(from) - ll(to));
  });
  const xs = [...by.values()], n = xs.length;
  if (n < 2) return 0;
  const sum = xs.reduce((a, b) => a + b, 0), mean = sum / n;
  const v = xs.reduce((a, x) => a + (x - mean) ** 2, 0) * n / (n - 1);
  return v > 0 ? sum / Math.sqrt(v) : 0;
}
const r4 = v => (v == null ? null : Math.round(v * 1e4) / 1e4);
const es = v => String(v).replace('.', ',');

// Lo puro: con las de ajuste y las de prueba y el peso de ahora, el nuevo peso y por qué
function fitWeight(fit, test, current, rules = RULES, mix = 'ui') {
  const base = { prev: current, nFit: fit.length, nTest: test.length };
  if (fit.length < rules.minFit || test.length < rules.minTest) {
    return { ...base, fitW: current, w: current, applied: false, reason: `poca muestra (${fit.length} de ajuste, ${test.length} de prueba)`, ll: {} };
  }
  const fitW = GRID.reduce((b, w) => (logLoss(fit, w, mix) < logLoss(fit, b, mix) ? w : b), 0);
  // Un paso como mucho hacia el del ajuste, y nunca más de max
  const toward = Math.max(0, Math.min(rules.max, current + Math.max(-rules.step, Math.min(rules.step, fitW - current))));
  const w = Math.round(toward * 100) / 100;
  const ll = { prev: r4(logLoss(test, current, mix)), next: r4(logLoss(test, w, mix)), market: r4(logLoss(test, 0, mix)), model: r4(logLoss(test, 1, mix)) };
  if (w === current) return { ...base, fitW, w: current, applied: false, reason: 'el ajuste da el mismo peso', ll };
  if (!(ll.next < ll.prev - rules.minGain)) {
    return { ...base, fitW, w: current, applied: false, reason: `en la prueba no mejora (${es(ll.prev)} → ${es(ll.next)})`, ll };
  }
  const t = gainT(test, current, w, mix);
  if (rules.minT && t < rules.minT) {
    return { ...base, fitW, w: current, applied: false, reason: `mejora en la prueba, pero puede ser suerte (t = ${es(t.toFixed(1))} contando por partido; hace falta ${es(rules.minT)})`, ll };
  }
  return { ...base, fitW, w, applied: true, reason: `mejora en la prueba (${es(ll.prev)} → ${es(ll.next)})`, ll };
}

// Los pesos con el historial: los de los tipos generales, el último intento (si no se aplicó, guarda el mismo peso); los de un
// mercado (player:Puntos…), sólo el último aplicado, para que mientras no tenga uno propio siga al general
function weightsOf(history) {
  const out = { ...DEFAULTS }, sub = {};
  let updated = null;
  const sorted = [...history].sort((a, b) => String(a.day).localeCompare(String(b.day)));
  for (const r of sorted) {
    const day = String(r.day).slice(0, 10);
    if (r.kind.includes(':')) { if (r.applied) sub[r.kind] = Number(r.w); } else out[r.kind] = Number(r.w);
    if (!updated || day > updated) updated = day;
  }
  return { ...out, sub, updated };
}
// El peso de un tipo en un día dado (el que tenía el servicio al guardar la línea): para sacar la rebaja de cada línea de fútbol
function weightAt(history, kind, day) {
  let w = DEFAULTS[kind];
  for (const r of [...history].sort((a, b) => String(a.day).localeCompare(String(b.day)))) {
    if (r.kind === kind && String(r.day).slice(0, 10) < day) w = Number(r.w);
  }
  return w;
}
const dayStr = d => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
async function history() {
  const { rows } = await query('SELECT day, kind, w, applied FROM bets.model_tuning ORDER BY day');
  return rows.map(r => ({ ...r, day: dayStr(r.day) }));
}

// Los pesos de ahora, en la forma que usan la interfaz (baloncesto) y el servicio de fútbol
async function weights() {
  const h = await history();
  const w = weightsOf(h);
  const markets = {}, team = {};
  for (const [k, v] of Object.entries(w.sub)) {
    if (k.startsWith('player:')) markets[k.slice(7)] = v;
    else if (k.startsWith('team:')) team[k.slice(5)] = v;
  }
  return { player: w.player, team: w.team, markets, teamKinds: team, football: { match: w.fb_match, player: w.fb_player, corners: w.fb_corners, teams: w.fb_teams }, updated: w.updated };
}

const madridDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

// El tipo de cada línea guardada (null: no se reajusta). Las de «Remates y faltas» (fprop|…) no: no llevan la casa
// Líneas guardadas con la probabilidad de la casa mal calculada, que no sirven para medir: la doble oportunidad de fútbol antes del
// 10-12-2026 (picks.js la repartía a 1 en vez de a 2 y la casa salía con la mitad). Lo usan el reajuste y la vigilancia (model-watch.js)
const SOUND_SQL = `NOT (sport = 'football' AND key LIKE 'double|%' AND last_at < '2026-12-10T00:00:00+01:00')`;

// Las escaleras de jugador (la casa sólo tiene el «más») van aparte, con su propio peso, y no cuentan en el general: medidas en
// diciembre de 2026 (18.912), donde el modelo se aparta de la casa no aporta nada (peso óptimo casi 0), y con el peso general salían
// como valor. Mientras no tengan un cambio aplicado siguen al general, como cualquier mercado
const LADDERS = 'player:Escaleras';
// Cómo se les quita el margen: la LADDER_POWER de src/lib/value.ts (si cambia una, la otra; lo comprueba ajuste.test.js). Se vuelve a
// calcular con la cuota guardada porque hasta el 10-12-2026 se guardaron con un margen fijo que daba a la casa 5 puntos de más
const LADDER_POWER = 1.24;
const ladderFair = price => Math.pow(1 / price, LADDER_POWER);

function kindsOfRow(sport, key, oneSided = false) {
  if (sport === 'basket') {
    if (oneSided && key.startsWith('player|')) return [LADDERS];
    if (key.startsWith('player|')) return ['player', `player:${key.split('|')[1]}`];
    if (key.startsWith('total|')) return ['team', 'team:total'];
    if (key.startsWith('team_total|')) return ['team', 'team:team_total'];
    return [];
  }
  if (sport === 'football') {
    if (key.startsWith('fprop|')) return [];
    if (key.startsWith('wmx|')) return ['fb_player'];
    if (key.startsWith('corners|')) return ['fb_corners'];
    // Córners y tarjetas de equipo, tarjetas del partido, remates y faltas (football/team-lines.js)
    if (/^((team_)?(shots|sot|fouls|cards)|team_corners)\|/.test(key)) return ['fb_teams'];
    return ['fb_match'];
  }
  return [];
}
const MAIN = ['player', 'team', 'fb_match', 'fb_player', 'fb_corners', 'fb_teams'];

// Lo puro de un día: con las líneas resueltas ({ kinds, t, day, m, f, p, y }), el historial y los pesos de ahora, cada intento
function plan(rows, hist, now = Date.now()) {
  const cut = now - RULES.testDays * 864e5;
  const cur = weightsOf(hist);
  const byKind = new Map();
  for (const r of rows) for (const k of r.kinds) { if (!byKind.has(k)) byKind.set(k, []); byKind.get(k).push(r); }
  const out = [];
  for (const kind of [...MAIN, ...[...byKind.keys()].filter(k => k.includes(':')).sort()]) {
    const mix = mixOf(kind), rules = rulesOf(kind);
    const parent = kind.split(':')[0];
    const current = kind.includes(':') ? (cur.sub[kind] ?? cur[parent]) : cur[kind];
    const xs = (byKind.get(kind) || []).map(r => ({ t: r.t, g: r.g, m: r.m, f: r.f, y: r.y, s: mix === 'plain' ? scaleOf(r.p, r.m, r.f, weightAt(hist, kind, r.day)) : 1 }));
    const fit = xs.filter(x => x.t < cut), test = xs.filter(x => x.t >= cut);
    // Un mercado suelto sin muestra no se apunta cada día (serían una docena de «poca muestra» diarios): sólo cuando ya puede decir algo
    if (kind.includes(':') && (fit.length < rules.minFit || test.length < rules.minTest)) continue;
    out.push({ kind, ...fitWeight(fit, test, current, rules, mix) });
  }
  return out;
}

// Las filas de bets.predictions como las usa plan()
function tuningRows(rows) {
  const unders = new Set(rows.filter(r => r.out === 'under').map(r => `${r.match}|${r.key}`));
  return rows.map(r => {
    const one = r.sport === 'basket' && r.key.startsWith('player|') && r.out === 'over' && (r.one_sided ?? !unders.has(`${r.match}|${r.key}`));
    return {
      kinds: kindsOfRow(r.sport, r.key, one), g: r.match, t: +new Date(r.start), day: madridDay(new Date(r.last_at || r.start)),
      m: Number(r.p_model), f: one ? ladderFair(Number(r.price)) : Number(r.p_market), p: Number(r.p), y: r.status === 'won' ? 1 : 0
    };
  }).filter(x => x.kinds.length);
}

// Una vez al día
async function run() {
  const day = madridDay();
  const done = new Set((await query('SELECT kind FROM bets.model_tuning WHERE day = $1', [day])).rows.map(r => r.kind));
  if (MAIN.every(k => done.has(k))) return null;
  const hist = await history();
  const { rows } = await query(`SELECT sport, match, key, out, start, last_at, price, one_sided, p, p_model, p_market, status
    FROM bets.predictions
    WHERE sport IN ('basket', 'football') AND status IN ('won', 'lost') AND p_model IS NOT NULL AND p_market IS NOT NULL
      AND start > now() - make_interval(days => $1) AND ${SOUND_SQL}
      AND NOT (sport = 'basket' AND last_at < $2::date) AND NOT ${APART_SQL} AND NOT ${BAD_PREDICTION}`, [RULES.fitDays + RULES.testDays, MODEL_SINCE.basket]);
  const xs = tuningRows(rows);
  const out = {};
  for (const r of plan(xs, hist)) {
    if (done.has(r.kind)) continue;
    await query(`INSERT INTO bets.model_tuning (day, kind, prev_w, fit_w, w, applied, reason, n_fit, n_test, ll_prev, ll_new, ll_market, ll_model)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT (day, kind) DO NOTHING`,
    [day, r.kind, r.prev, r.fitW, r.w, r.applied, r.reason, r.nFit, r.nTest, r.ll.prev ?? null, r.ll.next ?? null, r.ll.market ?? null, r.ll.model ?? null]);
    out[r.kind] = r;
  }
  return out;
}

// Los pesos de ahora y los intentos de las últimas semanas (Acierto del modelo: la tabla y el resumen semanal)
async function summary() {
  const { rows } = await query(`SELECT day, kind, prev_w, fit_w, w, applied, reason, n_fit, n_test, ll_prev, ll_new, ll_market, ll_model
    FROM bets.model_tuning WHERE day > now() - interval '60 days' ORDER BY day DESC, kind LIMIT 600`);
  const num = v => (v == null ? null : Number(v));
  // De qué aprende: las líneas guardadas por día de partido (hora de España) y cuántas ya tienen resultado. En baloncesto se
  // guarda el servicio basket cada pocos minutos; en fútbol, cuando alguien las abre: un día sin líneas es un día del que el
  // reajuste no aprende
  const feed = await query(`SELECT sport, to_char(start AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD') AS day, count(*)::int AS n,
      count(*) FILTER (WHERE status IN ('won', 'lost'))::int AS resolved
    FROM bets.predictions WHERE sport IN ('basket', 'football') AND start > now() - interval '14 days' AND start < now() GROUP BY 1, 2 ORDER BY 2`);
  const feedOf = s => feed.rows.filter(r => r.sport === s).map(({ day, n, resolved }) => ({ day, n, resolved }));
  return {
    ...(await weights()),
    feed: feedOf('basket'),
    feedFootball: feedOf('football'),
    history: rows.map(r => ({ day: dayStr(r.day), kind: r.kind, prev: num(r.prev_w), fit: num(r.fit_w), w: num(r.w), applied: r.applied, reason: r.reason, nFit: r.n_fit, nTest: r.n_test, ll: { prev: num(r.ll_prev), next: num(r.ll_new), market: num(r.ll_market), model: num(r.ll_model) } }))
  };
}

// A los 2 min de arrancar y luego cada hora (sólo hace algo una vez al día)
function startTuning() {
  const go = () => run().then(r => r && Object.keys(r).length && console.log('Ajuste de los modelos:', JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.reason]))))).catch(e => console.error('Ajuste del modelo:', e.message));
  setTimeout(go, 120e3);
  setInterval(go, 3600e3);
}

module.exports = { gainT, MODEL_SINCE, LADDERS, LADDER_POWER, tuningRows, SOUND_SQL, fitWeight, logLoss, blend, plain, scaleOf, weightsOf, weightAt, kindsOfRow, plan, weights, summary, run, startTuning, DEFAULTS, RULES, SAMPLE };

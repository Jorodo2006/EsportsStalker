// Foco de las recomendaciones (Administración → Resumen semanal → «Foco de la semana»): qué se prioriza al elegir la mejor opción de
// cada partido y el orden de las listas. Lo eligen los administradores para la semana siguiente (de lunes a domingo, hora de España) y
// se guarda en el ajuste común modelFocus ({ '2026-12-21': 'hit', … }: el lunes desde el que vale). No toca las probabilidades ni el
// valor de nada: sólo qué sale arriba. Copia para la interfaz en src/lib/focus.ts (baloncesto y tenis eligen en el navegador); si
// cambias una regla, cambia las dos y sus pruebas (server/test/foco-recomendaciones.test.js, src/lib/focus.test.ts)
//  · balanced (Equilibrado): lo de siempre, la más fiable entre las probables, que puede pagar poco
//  · hit (Más acierto): la más probable, aunque pague poco; las listas, de más a menos probable
//  · value (Más beneficio): sólo lo que tiene valor (el «Apostar» de value.ts: valor ≥ 2 % y fiabilidad ≥ 55) y de más a menos valor
const FOCUS = ['balanced', 'hit', 'value'];
const BET_EV = 0.02, BET_REL = 55;

// El lunes de la semana de un día (aaaa-mm-dd)
function mondayOf(day) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const madridDay = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });

// El foco que vale un día: el del lunes más reciente que no sea posterior a ese día; sin ninguno, Equilibrado
function focusAt(plan, day = madridDay()) {
  const monday = mondayOf(day);
  const keys = Object.keys(plan || {}).filter(k => k <= monday && FOCUS.includes(plan[k])).sort();
  return keys.length ? plan[keys[keys.length - 1]] : 'balanced';
}

// Lo que se guarda: lunes válidos con un foco conocido, los 26 últimos (medio año de historia para el Resumen semanal)
function cleanFocus(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const ok = Object.entries(v).filter(([k, f]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && mondayOf(k) === k && FOCUS.includes(f)).sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(ok.slice(-26));
}

// Reglas de tenis, fútbol y MMA (picks.js de cada uno, y la copia de tenis en la interfaz). extra: lo que cada deporte resta o suma
// a una línea (la primera parte de fútbol, un set suelto de tenis). minP: desde qué probabilidad puede ser la mejor opción
function rules(focus) {
  if (focus === 'hit') return {
    minP: 0.6, score: (q, extra = 0) => q.p + 0.3 * q.ev + 0.05 * (q.rel.score / 100) + extra,
    topOk: q => q.rel.score >= 55 && q.ev >= -0.05, easyOrder: (a, b) => b.p - a.p || b.ev - a.ev, dayOrder: (a, b) => b.p - a.p
  };
  if (focus === 'value') return {
    minP: 0.4, score: (q, extra = 0) => q.ev + 0.05 * (q.rel.score / 100) + 0.05 * q.p + extra,
    topOk: q => q.ev >= BET_EV && q.rel.score >= BET_REL, easyOrder: (a, b) => b.ev - a.ev || b.p - a.p, dayOrder: (a, b) => b.ev - a.ev
  };
  return {
    minP: 0.6, score: (q, extra = 0) => q.p + q.ev + 0.05 * (q.rel.score / 100) + extra,
    topOk: q => q.rel.score >= 50 && q.ev >= -0.07, easyOrder: (a, b) => b.ev - a.ev, dayOrder: (a, b) => b.p - a.p
  };
}

// La mejor línea con valor positivo de un partido, para «Recomendaciones del día» de fútbol y MMA (antes salía la más fiable, que
// podía llevar valor negativo). list: las que ya son sensatas. Desde medio punto: menos se enseñaría como «+0 %»
const MIN_VALUE = 0.005, MIN_VALUE_P = 0.3;
const bestValue = (list, score) => list.filter(q => q.ev >= MIN_VALUE && q.p >= MIN_VALUE_P).sort((a, b) => score(b) - score(a))[0] ?? null;

// El foco de ahora para los servicios: lo pide a bets (/internal/model-weights lo trae) una vez cada 10 min; si no responde, el último
function focusNow(client) {
  let cache = { t: 0, v: 'balanced' };
  return async () => {
    if (Date.now() - cache.t < 600e3) return cache.v;
    try {
      const f = (await client.call('bets', 'GET', '/internal/model-weights', undefined, 5000))?.focus;
      cache = { t: Date.now(), v: FOCUS.includes(f) ? f : 'balanced' };
    } catch { cache = { t: Date.now() - 480e3, v: cache.v }; } // reintenta en 2 min
    return cache.v;
  };
}

module.exports = { bestValue, FOCUS, mondayOf, focusAt, cleanFocus, rules, focusNow, madridDay };

// Días en hora de España (igual que en tenis y fútbol). Una cartelera entera va al día de Madrid de su combate principal (el más
// tardío): las de la UFC en América empiezan a las 23:00 y acaban de madrugada, y por la hora de cada combate la de UFC 335
// (diciembre de 2026) salía partida, 4 preliminares el sábado y los otros 9 el domingo.
const tzOffset = t => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t;
};
const dayStart = ymd => { const [y, m, d] = ymd.split('-').map(Number); const g = Date.UTC(y, m - 1, d); return g - tzOffset(g); };
const madridDay = t => new Date(t + tzOffset(t)).toISOString().slice(0, 10);
const addDays = (ymd, n) => new Date(Date.UTC(...ymd.split('-').map((v, i) => +v - (i === 1 ? 1 : 0))) + n * 864e5).toISOString().slice(0, 10);
const compact = ymd => ymd.replace(/-/g, '');

// Pone a cada combate su día (day): el del combate más tardío de su cartelera (organización y evento)
function withCardDays(fights) {
  const keyOf = f => `${f.org}|${f.eventId || f.event}`;
  const last = new Map();
  for (const f of fights) {
    const t = new Date(f.date).getTime();
    if (Number.isFinite(t) && !(last.get(keyOf(f)) >= t)) last.set(keyOf(f), t);
  }
  for (const f of fights) { const t = last.get(keyOf(f)); f.day = t == null ? null : madridDay(t); }
  return fights;
}

module.exports = { dayStart, madridDay, addDays, compact, withCardDays };

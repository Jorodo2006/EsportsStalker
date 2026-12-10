// Las carteleras (eventos) de una lista de combates, para la tira de arriba de MMA: en vez de días, cada cartelera con sus
// combates y su primer y último combate, porque las de la UFC en América cogen dos días en España (23:00 a 06:00).
// Puro, sin red: server/test/mma-dias.test.js
function cardsOf(fights) {
  const by = new Map();
  for (const f of fights) {
    const key = `${f.org}|${f.eventId || f.event}`;
    const c = by.get(key) || { key, org: f.org, orgName: f.orgName, event: f.event, day: f.day, first: f.date, last: f.date, count: 0, live: 0, done: 0 };
    if (!f.cancelled) {
      c.count++;
      if (f.state === 'in') c.live++;
      if (f.state === 'post') c.done++;
    }
    if (f.date && (!c.first || f.date < c.first)) c.first = f.date;
    if (f.date && (!c.last || f.date > c.last)) c.last = f.date;
    by.set(key, c);
  }
  return [...by.values()].filter(c => c.count).sort((x, y) => String(x.first).localeCompare(String(y.first)));
}

module.exports = { cardsOf };

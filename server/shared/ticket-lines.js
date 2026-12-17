'use strict';
// Las selecciones de un ticket (Valorar una combinada, sólo administradores) como si fueran cuotas leídas, para que el modelo de cada
// deporte las calcule aunque no hayamos leído ese partido o esa línea: el modelo saca su probabilidad sin cuotas y la casa sólo
// entra para mezclar y para la fiabilidad (con una sola selección del mercado, con el margen supuesto, como cualquier línea suelta).
// Sólo se añade lo que no está leído: si las casas tienen esa selección, mandan sus cuotas. Pruebas en server/test/ticket-lines.test.js
const TICKET = 'Ticket';
const MAX = 12;
const GAP = '__ticket';

// legs del cuerpo de la petición → [{ match, date, key, out, odds, selection }] válidas (como mucho MAX)
function ticketLegs(body) {
  const legs = Array.isArray(body?.legs) ? body.legs : [];
  return legs.slice(0, MAX).filter(l => l && typeof l.key === 'string' && l.key.length < 200 && l.out != null && String(l.out).length < 120
    && typeof l.match === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(String(l.date)) && Number(l.odds) > 1 && Number(l.odds) < 1000)
    .map(l => ({ match: l.match, date: l.date, key: l.key, out: String(l.out), odds: Number(l.odds), selection: typeof l.selection === 'string' ? l.selection.slice(0, 120) : '' }));
}

// odds: lo de /api/odds/match (o null); extra: las de ese partido → las mismas cuotas con las del ticket que faltaban
function withTicketLines(odds, extra) {
  if (!extra?.length) return odds;
  const markets = (odds?.markets || []).map(l => ({ ...l, outcomes: l.outcomes.map(o => ({ ...o, prices: { ...o.prices } })) }));
  for (const x of extra) {
    let line = markets.find(l => l.key === x.key);
    if (!line) {
      const [, per, , raw = ''] = x.key.split('|');
      const v = raw === '' ? null : Number(raw);
      // Con una selección vacía al lado: el mercado queda incompleto y la probabilidad de la casa sale con el margen supuesto. Sólo
      // con la del ticket, el quitar el margen de cada deporte la daría por mercado entero (100 %)
      line = { key: x.key, group: '', period: Number(per) || 0, line: Number.isFinite(v) ? v : null, main: true, outcomes: [{ id: GAP, label: '', prices: {} }] };
      markets.push(line);
    }
    const o = line.outcomes.find(y => String(y.id) === x.out);
    if (o && Object.values(o.prices).some(v => v > 1)) continue;
    if (o) o.prices[TICKET] = x.odds;
    else line.outcomes.push({ id: x.out, label: x.selection || x.out, prices: { [TICKET]: x.odds } });
  }
  // Sin ninguna lectura, la cuota del ticket es de ahora (si no, la antigüedad saldría de 1970 y bajaría la fiabilidad)
  const read = Object.keys(odds?.sources || {}).length > 0;
  return { ...(odds || {}), markets, sources: read ? odds.sources : { [TICKET]: { ts: Date.now() } } };
}

// Los partidos distintos de las selecciones, con las suyas: [{ match, date, extra }]
function byMatch(legs) {
  const out = new Map();
  for (const l of legs) {
    const k = `${l.date}|${l.match}`;
    if (!out.has(k)) out.set(k, { match: l.match, date: l.date, extra: [] });
    out.get(k).extra.push(l);
  }
  return [...out.values()];
}

module.exports = { TICKET, ticketLegs, withTicketLines, byMatch };

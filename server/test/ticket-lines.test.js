// Las selecciones de un ticket como cuotas leídas (Valorar una combinada): sólo lo que falta, sin tocar lo leído
const test = require('node:test');
const assert = require('node:assert');
const { ticketLegs, withTicketLines, byMatch, TICKET } = require('../shared/ticket-lines');

const READ = { sources: { winamax: { ts: 1000 } }, markets: [
  { key: 'moneyline|0||', group: 'Resultado', period: 0, line: null, outcomes: [{ id: 'a', label: 'A', prices: { winamax: 1.5 } }, { id: 'b', label: 'B', prices: { winamax: 2.6 } }] }
] };

test('una selección ya leída no cambia; la que falta entra con la cuota del ticket', () => {
  const r = withTicketLines(READ, [{ key: 'moneyline|0||', out: 'a', odds: 1.45 }, { key: 'total|0||2.5', out: 'over', odds: 1.9, selection: 'Más de 2,5' }]);
  assert.deepStrictEqual(r.markets[0].outcomes[0].prices, { winamax: 1.5 });
  const t = r.markets.find(l => l.key === 'total|0||2.5');
  assert.strictEqual(t.line, 2.5);
  // Con una selección vacía al lado, para que no cuente como mercado completo (la casa saldría al 100 %)
  assert.deepStrictEqual(t.outcomes.map(o => [o.id, o.prices]), [['__ticket', {}], ['over', { [TICKET]: 1.9 }]]);
  const fb = require('../services/football/picks').marketProb(t, t.outcomes[1]);
  assert.ok(fb > 0.45 && fb < 0.52, String(fb));
  assert.deepStrictEqual(r.sources, READ.sources);
  // No toca el original
  assert.strictEqual(READ.markets.length, 1);
});

test('el empate de un mercado leído sin él, y un partido sin ninguna lectura', () => {
  const r = withTicketLines(READ, [{ key: 'moneyline|0||', out: 'x', odds: 3.4 }]);
  assert.deepStrictEqual(r.markets[0].outcomes.map(o => o.id), ['a', 'b', 'x']);
  const none = withTicketLines(null, [{ key: 'moneyline|0||', out: 'b', odds: 1.11 }]);
  assert.strictEqual(none.markets.length, 1);
  assert.strictEqual(none.markets[0].line, null);
  assert.ok(none.sources[TICKET].ts > 1000);
});

test('ticketLegs se queda con las válidas y byMatch las junta por partido', () => {
  const legs = ticketLegs({ legs: [
    { match: 'cdr:1', date: '2026-12-15', key: 'moneyline|0||', out: 'b', odds: 1.11 },
    { match: 'cdr:1', date: '2026-12-15', key: 'total|0||2.5', out: 'over', odds: '1.9' },
    { match: 'x', date: 'ayer', key: 'moneyline|0||', out: 'a', odds: 2 },
    { match: 'y', date: '2026-12-15', key: 'moneyline|0||', out: 'a', odds: 1 }
  ] });
  assert.strictEqual(legs.length, 2);
  assert.strictEqual(legs[1].odds, 1.9);
  assert.deepStrictEqual(byMatch(legs).map(g => [g.match, g.extra.length]), [['cdr:1', 2]]);
});

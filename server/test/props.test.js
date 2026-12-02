// Pruebas de «Jugadores: remates y faltas» (server/services/football/props.js) y de cómo se resuelven sus líneas (fprop en settle.js)
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { streakOf, lineupOf, winamaxLines } = require('../services/football/props');
const { COUNT_MARKETS } = require('../services/football/picks');
const { evaluate } = require('../services/bets/settle');

// [fecha, rival, minutos, remates, a puerta, faltas hechas, faltas recibidas, titular], el más reciente primero
const g = (shots, sot, fouls, suffered) => ['2026-11-01', 'X', 90, shots, sot, fouls, suffered, 1];

test('racha: la línea más alta que cumplió en sus 5 últimos partidos', () => {
  const games = [g(3, 1, 0, 2), g(2, 2, 1, 3), g(4, 1, 0, 2), g(2, 1, 2, 2), g(5, 0, 0, 4), g(0, 0, 0, 0)];
  assert.equal(streakOf(games, 3), 2); // remates: 3, 2, 4, 2, 5 → 2 o más en los cinco
  assert.equal(streakOf(games, 4), null); // a puerta: el quinto no tuvo ninguno
  assert.equal(streakOf(games, 5), null); // faltas hechas: 0 → no hay racha
  assert.equal(streakOf(games, 6), 2); // faltas recibidas: 2, 3, 2, 2, 4
});

test('racha: con menos de 5 partidos no hay, y 1 remate en todos no es racha (lo hace cualquier delantero)', () => {
  assert.equal(streakOf([g(3, 1, 0, 2), g(3, 1, 0, 2)], 3), null);
  assert.equal(streakOf([g(1, 1, 0, 0), g(1, 1, 0, 0), g(1, 1, 0, 0), g(1, 1, 0, 0), g(1, 1, 0, 0)], 3), null);
  // A puerta sí cuenta desde 1
  assert.equal(streakOf([g(1, 1, 0, 0), g(1, 1, 0, 0), g(1, 1, 0, 0), g(1, 1, 0, 0), g(1, 1, 0, 0)], 4), 1);
  // Como mucho 3 (las líneas que se calculan)
  assert.equal(streakOf([g(6, 1, 0, 0), g(5, 1, 0, 0), g(4, 1, 0, 0), g(7, 1, 0, 0), g(5, 1, 0, 0)], 3), 3);
});

test('alineación: confirmada con once titulares; por id o por nombre', () => {
  const players = Array.from({ length: 11 }, (_, i) => ({ id: String(i), name: `Jugador ${i}`, starter: true })).concat([{ id: '99', name: 'Suplente Uno', starter: false }]);
  const of = lineupOf([{ team: '86', players }], '86');
  assert.equal(of({ id: '3', key: 'otro' }).name, 'Jugador 3');
  assert.equal(of({ id: '', key: 'suplente uno' }).starter, false);
  assert.equal(of({ id: '500', key: 'no convocado' }), null);
  assert.equal(lineupOf([{ team: '86', players: players.slice(0, 5) }], '86'), null); // sin once titulares, aún no
  assert.equal(lineupOf([], '86'), null);
});

test('cuotas de Winamax: «Realiza 2 o más remates» por jugador; la mejor de cada uno', () => {
  const odds = { markets: [
    { key: 'wmx|Realiza 2 o más remates|', outcomes: [{ label: 'Kylian Mbappé', prices: { Winamax: 1.65 } }, { label: 'Vinícius Júnior', prices: { Winamax: 2.1 } }] },
    { key: 'wmx|Recibe 1 o más faltas|', outcomes: [{ label: 'Vinícius Júnior', prices: { Winamax: 1.3 } }] },
    { key: 'moneyline|0||', outcomes: [] }
  ] };
  const m = winamaxLines(odds, COUNT_MARKETS);
  assert.deepEqual(m.get('kylian mbappe|shots|2'), { price: 1.65, book: 'Winamax' });
  assert.deepEqual(m.get('vinicius junior|suffered|1'), { price: 1.3, book: 'Winamax' });
  assert.equal(m.size, 3);
});

test('resolución fprop: por el id del jugador, «N o más»; si no salió con la alineación dada, perdida', () => {
  const R = { sport: 'football', playedIds: new Set(['86|7']), lineupTeams: new Set(['86', '83']) };
  const ref = (key, stats) => ({ sport: 'football', key, out: 'yes', stats });
  assert.deepEqual(evaluate(ref('fprop|shots|2|86|7', { totalShots: 3 }), R), { status: 'won', text: '3 remates' });
  assert.deepEqual(evaluate(ref('fprop|suffered|2|86|7', { foulsSuffered: 1 }), R), { status: 'lost', text: '1 faltas recibidas' });
  assert.deepEqual(evaluate(ref('fprop|sot|1|86|8', null), R), { status: 'lost', text: 'No jugó' });
  // Sin sus estadísticas todavía, o sin alineación de ese equipo, no se resuelve
  assert.equal(evaluate(ref('fprop|shots|2|86|7', null), R), null);
  assert.equal(evaluate(ref('fprop|shots|2|99|7', { totalShots: 3 }), R), null);
  assert.equal(evaluate(ref('fprop|otra|2|86|7', { totalShots: 3 }), R), null);
});

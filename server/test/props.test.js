// Pruebas de «Jugadores: remates y faltas» (server/services/football/props.js) y de cómo se resuelven sus líneas (fprop en settle.js)
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { streakOf, lineupOf, winamaxLines, comboLegs } = require('../services/football/props');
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
    { key: 'wmx|Realiza 2 o más remates|', outcomes: [{ id: '11', label: 'Kylian Mbappé', prices: { Winamax: 1.65 } }, { id: '12', label: 'Vinícius Júnior', prices: { Winamax: 2.1 } }] },
    { key: 'wmx|Recibe 1 o más faltas|', outcomes: [{ id: '13', label: 'Vinícius Júnior', prices: { Winamax: 1.3 } }] },
    { key: 'moneyline|0||', outcomes: [] }
  ] };
  const m = winamaxLines(odds, COUNT_MARKETS);
  // key y out: la línea y la selección en el histórico de cuotas, para la cuota de cierre (bets/closing.js)
  assert.deepEqual(m.get('kylian mbappe|shots|2'), { price: 1.65, book: 'Winamax', key: 'wmx|Realiza 2 o más remates|', out: '11' });
  assert.deepEqual(m.get('vinicius junior|suffered|1'), { price: 1.3, book: 'Winamax', key: 'wmx|Recibe 1 o más faltas|', out: '13' });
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

test('combinadas de jugadores: las líneas de 33 % a 91 %, con 5 partidos o más, sin suplentes y con la cuota de la casa elegida', () => {
  const g = (shots, fouls) => ['2026-11-01', 'X', 90, shots, 1, fouls, 1, 1];
  const games = [g(3, 1), g(2, 0), g(4, 2), g(1, 1), g(2, 1), g(3, 0)];
  const pl = (name, extra = {}) => ({ key: name.toLowerCase(), id: '1', name, pos: 'F', lineup: null, apps: 10, min: 80, games, streak: {},
    p: { shots: { mu: 2.2, rate90: 2.4, q: 0.9, lines: [0.95, 0.6, 0.3] } }, odds: { 'shots|2': { price: 1.7, book: 'Winamax' } }, ...extra });
  const data = { ready: true, teams: [{ side: 'home', id: '83', name: 'Barcelona', logo: '', n: 10, confirmed: false, players: [
    pl('Lamine Yamal'), pl('Suplente', { lineup: 'bench' }), pl('Nuevo', { games: games.slice(0, 3) })
  ] }] };
  const m = { id: 'esp.1:1', date: '2026-12-06T20:00:00Z', league: 'esp.1', leagueName: 'LaLiga', home: { id: '83', name: 'Barcelona', logo: '' }, away: { id: '86', name: 'Real Madrid', logo: '' } };
  const legs = comboLegs(m, data);
  // 1 o más (95 %) paga menos de 1,10 y 3 o más (30 %) acierta poco: sólo «2 o más»
  assert.deepEqual(legs.map(l => [l.player, l.stat, l.n]), [['Lamine Yamal', 'shots', 2]]);
  assert.deepEqual(legs[0].odds, { price: 1.7, book: 'Winamax' });
  assert.equal(legs[0].hits, 5); // 2 o más remates en 5 de sus 6 partidos
  assert.equal(comboLegs(m, data, 'Bet365')[0].odds, null); // la de Winamax no vale con «Casa: Bet365»
  // Con cuota se mezcla con la casa (1,7 con un 7 % de margen: 55 %) y el modelo pesa 0,3: entre los dos, más cerca de la casa
  assert.equal(legs[0].pModel, 0.6);
  assert.ok(legs[0].p > 0.55 && legs[0].p < 0.57, String(legs[0].p));
  assert.equal(comboLegs(m, data, 'Bet365')[0].p, 0.6); // sin cuota, la del modelo
});

test('modelo de jugador: el titular confirmado cuenta con sus minutos de titular, no con los de cada aparición', async () => {
  const { teamRecent, countModel, COUNT_PRIOR, COUNT_K, STARTER_MIN } = require('../services/football/scorers');
  const pl = (starter, min, shots) => ({ id: '9', name: 'Delantero', key: 'delantero', pos: 'F', starter, min, goals: 0, stats: { shots } });
  // 4 partidos: titular 90' en dos, 20' desde el banquillo en otro y en uno no juega
  const rows = [[pl(true, 90, 3)], [pl(true, 90, 2)], [pl(false, 20, 1)], []].map((x, i) => ({ id: String(i), x }));
  const recent = await teamRecent('7', rows, async r => ({ 7: r.x }));
  const p = recent.players[0];
  assert.equal(p.starts, 2); assert.equal(p.sMin, 180); assert.equal(p.apps, 3);
  const m = countModel(recent, 'shots', COUNT_PRIOR.shots, { prior90s: COUNT_K.shots }).get('delantero');
  assert.ok(Math.abs(m.muStart / m.mu - 90 / (200 / 3)) < 1e-9); // 90' de titular frente a 66,7' por aparición
  assert.ok(m.atLeastStarter(1) > m.atLeast(1));
  // Sin ninguna titularidad en la ventana, STARTER_MIN
  const sub = await teamRecent('7', rows.slice(2), async r => ({ 7: r.x }));
  const s = countModel({ ...sub, n: 4 }, 'shots', COUNT_PRIOR.shots, { prior90s: COUNT_K.shots }).get('delantero');
  assert.ok(Math.abs(s.muStart / s.mu - STARTER_MIN / 20) < 1e-9);
});

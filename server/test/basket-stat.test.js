// Estadística de una línea de jugador por su título (odds/basket-stat.js), en los dos idiomas y en cualquier orden, y que la línea de
// tres estadísticas no pase por la de dos en Betway ni en Bet365 (Josh Giddey, 30,5 «Pts + Reb» cuando la suya era 20,5)
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { basketStat } = require('../services/odds/basket-stat');
const { Book, intoBook } = require('../services/odds/odds');
const { convert } = require('../services/odds/oddspapi-map');

const WORDS = { P: ['Puntos', 'Points'], R: ['Rebotes', 'Rebounds'], A: ['Asistencias', 'Assists'], S: ['Robos', 'Steals'], B: ['Tapones', 'Blocks'] };
const orders = s => (s.length <= 1 ? [s] : [...s].flatMap((c, i) => orders(s.slice(0, i) + s.slice(i + 1)).map(r => c + r)));

test('las sumas, en español e inglés, en cualquier orden y con cualquier separador', () => {
  const want = { PRA: 'Pts + Reb + Ast', PR: 'Pts + Reb', PA: 'Pts + Ast', RA: 'Reb + Ast', SB: 'Robos + Tapones' };
  for (const [k, name] of Object.entries(want)) for (const o of orders(k)) for (const lang of [0, 1]) for (const sep of [' + ', ' Plus ', ', ', ' y ']) {
    const title = [...o].map(c => WORDS[c][lang]).join(sep);
    assert.equal(basketStat(title), name, title);
  }
});

test('las sueltas, los triples y lo que no se reconoce', () => {
  const list = {
    Puntos: 'Puntos', Points: 'Puntos', 'Número de rebotes': 'Rebotes', Assists: 'Asistencias', Steals: 'Robos', Tapones: 'Tapones', Pérdidas: 'Pérdidas',
    'Three Points Made': 'Triples anotados', 'Three Pointers Made': 'Triples anotados', 'triples o más': 'Triples anotados', 'Over Under Player 3 Point FG (incl. overtime)': 'Triples anotados',
    'Tiros de 3 puntos': 'Triples anotados', 'Anota 23 puntos': 'Puntos'
  };
  for (const [t, s] of Object.entries(list)) assert.equal(basketStat(t), s, t);
  for (const t of ['Puntos + Robos', 'Doble-doble', '']) assert.equal(basketStat(t), null, t);
});

test('Betway: los tres de Giddey en inglés no son Pts + Reb', () => {
  const m = { a: { name: 'Cleveland Cavaliers', code: 'CLE' }, b: { name: 'Chicago Bulls', code: 'CHI' } };
  const ou = (title, l) => ({ title, map: 0, line: '', outcomes: [{ name: 'Más de', hcap: `O ${l}`, price: 1.85 }, { name: 'Menos de', hcap: `U ${l}`, price: 1.87 }] });
  const b = new Book(m.a, m.b, 'basket');
  intoBook(b, m, { book: 'betway', sport: 'basket', page: '/x', markets: [ou('Josh Giddey Points + Assists + Rebounds', 30.5), ou('Josh Giddey Puntos + Rebotes', 20.5), ou('Josh Giddey Assists + Rebounds', 14.5)] });
  assert.deepEqual([...b.markets.keys()].sort(), ['player|Pts + Reb + Ast|josh giddey|30.5', 'player|Pts + Reb|josh giddey|20.5', 'player|Reb + Ast|josh giddey|14.5']);
});

test('Bet365: las sumas no pasan por Rebotes', () => {
  // La escalera («31+» = más de 30,5): los «Over Under» de jugador no se usan, bet365.es no los tiene
  const dict = { 1: { marketType: 'x', marketName: 'Player Points + Assists + Rebounds (incl. overtime)', period: 'result', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 1, outcomeName: '31+' }] } };
  const { props } = convert({ 1: { outcomes: { 1: { players: { 9: { active: true, price: 1.9, playerName: 'Giddey, Josh' } } } } } }, dict, 'basket');
  assert.deepEqual(props, [{ stat: 'Pts + Reb + Ast', who: 'Josh Giddey', line: 30.5, over: 1.9 }]);
});

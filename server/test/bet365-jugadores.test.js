// Jugadores de fútbol de Bet365 por OddsPapi (oddspapi-map.js) con los títulos de Winamax, y su mezcla con los de Winamax en el
// comparador (Book.add en odds.js). Los nombres de los mercados en OddsPapi se suponen por los de baloncesto: si una lectura de verdad
// trae otros, salen en unknown (Administración → Bet365). Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { convert } = require('../services/odds/oddspapi-map');
const { Book, intoBook } = require('../services/odds/odds');

const dict = {
  5000: { marketType: 'playertotals-shots', marketName: 'Over Under Player Shots', period: 'fulltime', handicap: 1.5, playerProp: true, outcomes: [{ outcomeId: 5000, outcomeName: 'Over' }, { outcomeId: 5001, outcomeName: 'Under' }] },
  5100: { marketType: 'players-shotsontarget', marketName: 'Player Shots On Target', period: 'fulltime', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 5100, outcomeName: '1+' }, { outcomeId: 5101, outcomeName: '2+' }] },
  5200: { marketType: 'players-foulswon', marketName: 'Player Fouls Won', period: 'fulltime', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 5200, outcomeName: '2+' }] },
  5300: { marketType: 'players-fouls', marketName: 'Player Fouls Committed', period: 'fulltime', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 5300, outcomeName: '1+' }] },
  5400: { marketType: 'anytimegoalscorer', marketName: 'Anytime Goalscorer', period: 'fulltime', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 5400, outcomeName: 'Yes' }] },
  5500: { marketType: 'players-offsides', marketName: 'Player Offsides', period: 'fulltime', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 5500, outcomeName: '1+' }] },
  5600: { marketType: 'playertotals-shots', marketName: 'Over Under Player Shots 1st Half', period: 'p1', handicap: 0.5, playerProp: true, outcomes: [{ outcomeId: 5600, outcomeName: 'Over' }] }
};
const byPlayer = list => ({ players: Object.fromEntries(list.map(([name, price], i) => [String(2000 + i), { active: true, price, playerName: name }])) });

test('jugadores de fútbol: remates (más de 1,5 = 2 o más), a puerta y faltas con escalera, goleador; lo desconocido, aparte', () => {
  const markets = {
    5000: { outcomes: { 5000: byPlayer([['Mbappé, Kylian', 1.6]]), 5001: byPlayer([['Mbappé, Kylian', 2.2]]) } },
    5100: { outcomes: { 5100: byPlayer([['Mbappé, Kylian', 1.3]]), 5101: byPlayer([['Mbappé, Kylian', 2.6]]) } },
    5200: { outcomes: { 5200: byPlayer([['Vinícius Júnior', 2.1]]) } },
    5300: { outcomes: { 5300: byPlayer([['Tchouaméni, Aurélien', 1.5]]) } },
    5400: { outcomes: { 5400: byPlayer([['Mbappé, Kylian', 1.9]]) } },
    5500: { outcomes: { 5500: byPlayer([['Mbappé, Kylian', 3]]) } },
    5600: { outcomes: { 5600: byPlayer([['Mbappé, Kylian', 1.8]]) } } // de la 1.ª mitad: no tiene título en Winamax
  };
  const { wmx, unknown, props } = convert(markets, dict, 'football');
  const t = Object.fromEntries(wmx.map(w => [w.title, w.players]));
  // Con el sufijo de la clave de Winamax, para caer en su misma fila
  assert.deepEqual(Object.fromEntries(wmx.map(w => [w.title, w.suffix]))['Realiza 2 o más remates'], 'count=2');
  assert.equal(wmx.find(w => w.title === 'Goleador').suffix, 'type=prematch');
  assert.deepEqual(t['Realiza 2 o más remates'], [{ name: 'Kylian Mbappé', price: 1.6 }]); // el «menos» no entra
  assert.deepEqual(t['Realiza 1 o más remates a puerta'], [{ name: 'Kylian Mbappé', price: 1.3 }]);
  assert.deepEqual(t['Realiza 2 o más remates a puerta'], [{ name: 'Kylian Mbappé', price: 2.6 }]);
  assert.deepEqual(t['Recibe 2 o más faltas'], [{ name: 'Vinícius Júnior', price: 2.1 }]);
  assert.deepEqual(t['Comete 1 o más faltas'], [{ name: 'Aurélien Tchouaméni', price: 1.5 }]);
  assert.deepEqual(t.Goleador, [{ name: 'Kylian Mbappé', price: 1.9 }]);
  assert.equal(Object.keys(t).length, 6);
  assert.deepEqual(unknown, ['Player Offsides']);
  assert.equal(props.length, 0);
});

test('en el comparador, el mismo jugador de Winamax y de Bet365 va en una fila, con el id de Winamax', () => {
  const book = new Book({ name: 'Real Madrid' }, { name: 'Barcelona' }, 'football');
  const winamax = { key: 'wmx|Realiza 2 o más remates|count=2', group: 'Realiza 2 o más remates', period: 98, line: null, main: true, outcomes: [{ id: '771', label: 'Kylian Mbappé' }] };
  // Bet365 llega antes: su jugador entra con su id; luego Winamax pone el suyo
  intoBook(book, {}, { source: 'oddspapi', book: 'bet365', wmx: [{ title: 'Realiza 2 o más remates', suffix: 'count=2', players: [{ name: 'Kylian Mbappe', price: 1.65 }, { name: 'Vinícius Júnior', price: 2.4 }] }] });
  book.add(winamax, 'Winamax', { 771: 1.55 });
  const m = book.markets.get('wmx|Realiza 2 o más remates|count=2');
  assert.equal(m.outcomes.length, 2);
  const kylian = m.outcomes.find(o => o.id === '771');
  assert.deepEqual(kylian.prices, { Bet365: 1.65, Winamax: 1.55 });
  assert.match(m.outcomes.find(o => o.label === 'Vinícius Júnior').id, /^b365-/);
});

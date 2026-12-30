// Conversor de OddsPapi a las claves de la app (server/services/odds/oddspapi-map.js): la misma forma que devuelve la API
// (bookmakerOdds[casa].markets[id].outcomes[id].players["0"].price) y su diccionario de /v4/markets. Sin red: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { convert, playerName, tennisTournaments } = require('../services/odds/oddspapi-map');

// Diccionario con la forma de /v4/markets (los ids son los de verdad de esos mercados)
const dict = {
  101: { marketType: '1x2', period: 'fulltime', handicap: 0, outcomes: [{ outcomeId: 101, outcomeName: '1' }, { outcomeId: 102, outcomeName: 'X' }, { outcomeId: 103, outcomeName: '2' }] },
  104: { marketType: 'bothteamsscore', period: 'fulltime', handicap: 0, outcomes: [{ outcomeId: 104, outcomeName: 'Yes' }, { outcomeId: 105, outcomeName: 'No' }] },
  1012: { marketType: 'totals', period: 'fulltime', handicap: 2.5, outcomes: [{ outcomeId: 1012, outcomeName: 'Over' }, { outcomeId: 1013, outcomeName: 'Under' }] },
  1050: { marketType: 'doublechance', period: 'fulltime', handicap: 0, outcomes: [{ outcomeId: 1050, outcomeName: '1X' }, { outcomeId: 1051, outcomeName: '12' }, { outcomeId: 1052, outcomeName: '2X' }] },
  1060: { marketType: '1x2', period: 'p1', handicap: 0, outcomes: [{ outcomeId: 1060, outcomeName: '1' }, { outcomeId: 1061, outcomeName: 'X' }, { outcomeId: 1062, outcomeName: '2' }] },
  1070: { marketType: 'correctscore', period: 'fulltime', handicap: 0, outcomes: [{ outcomeId: 1070, outcomeName: '1:0' }] },
  1080: { marketType: 'teamtotals-team2', period: 'fulltime', handicap: 1.5, outcomes: [{ outcomeId: 1080, outcomeName: 'Over' }, { outcomeId: 1081, outcomeName: 'Under' }] },
  1090: { marketType: 'totals-corners', period: 'fulltime', handicap: 9.5, outcomes: [{ outcomeId: 1090, outcomeName: 'Over' }, { outcomeId: 1091, outcomeName: 'Under' }] },
  // Baloncesto
  2001: { marketType: 'moneyline', period: 'result', handicap: 0, outcomes: [{ outcomeId: 2001, outcomeName: '1' }, { outcomeId: 2002, outcomeName: '2' }] },
  2010: { marketType: 'spreads', period: 'result', handicap: -3.5, outcomes: [{ outcomeId: 2010, outcomeName: '1' }, { outcomeId: 2011, outcomeName: '2' }] },
  2020: { marketType: 'totals', period: 'p1+p2', handicap: 115.5, outcomes: [{ outcomeId: 2020, outcomeName: 'Over' }, { outcomeId: 2021, outcomeName: 'Under' }] },
  3000: { marketType: 'playertotals-points', marketName: 'Over Under Player Points (incl. overtime)', period: 'result', handicap: 24.5, playerProp: true, outcomes: [{ outcomeId: 3000, outcomeName: 'Over' }, { outcomeId: 3001, outcomeName: 'Under' }] },
  3100: { marketType: 'players-points', marketName: 'Player Points (incl. overtime)', period: 'result', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 3100, outcomeName: '20+' }] },
  3200: { marketType: 'playertotals-points', marketName: 'Over Under Player Points First Quarter', period: 'p1', handicap: 6.5, playerProp: true, outcomes: [{ outcomeId: 3200, outcomeName: 'Over' }] },
  3300: { marketType: 'playertotals-3pt', marketName: 'Over Under Player 3 Point FG (incl. overtime)', period: 'result', handicap: 2.5, playerProp: true, outcomes: [{ outcomeId: 3300, outcomeName: 'Over' }, { outcomeId: 3301, outcomeName: 'Under' }] },
  3400: { marketType: 'players-doubledouble', marketName: 'Player Double - Double', period: 'result', handicap: 0, playerProp: true, outcomes: [{ outcomeId: 3400, outcomeName: 'Yes' }] }
};
const one = (price, main = false) => ({ players: { 0: { active: true, price, mainLine: main } } });
const byPlayer = list => ({ players: Object.fromEntries(list.map(([name, price], i) => [String(1000 + i), { active: true, price, playerName: name }])) });

test('nombres de jugador: «Apellido, Nombre» al revés', () => {
  assert.equal(playerName('Mitchell, Donovan'), 'Donovan Mitchell');
  assert.equal(playerName('Oubre Jr., Kelly'), 'Kelly Oubre Jr.');
  assert.equal(playerName('Nikola Jokic'), 'Nikola Jokic');
});

test('fútbol: 1X2, ambos marcan, total, doble oportunidad, mitad, goles de equipo y córners; el resultado exacto no', () => {
  const markets = {
    101: { outcomes: { 101: one(6), 102: one(5.25), 103: one(1.41, true) } },
    104: { outcomes: { 104: one(1.44), 105: one(2.62) } },
    1012: { outcomes: { 1012: one(1.8), 1013: one(2) } },
    1050: { outcomes: { 1050: one(2.6), 1051: one(1.12), 1052: one(1.07) } },
    1060: { outcomes: { 1060: one(5.5), 1061: one(2.6), 1062: one(1.9) } },
    1070: { outcomes: { 1070: one(9) } },
    1080: { outcomes: { 1080: one(1.75), 1081: one(2.05) } },
    1090: { outcomes: { 1090: one(1.83), 1091: one(1.95) } }
  };
  const { std, props } = convert(markets, dict, 'football');
  const get = (type, period = 0) => std.find(s => s.type === type && s.period === period);
  assert.deepEqual(get('moneyline').prices, { a: 6, x: 5.25, b: 1.41 });
  assert.equal(get('moneyline').main, true);
  assert.deepEqual(get('btts').prices, { yes: 1.44, no: 2.62 });
  assert.deepEqual([get('total').line, get('total').prices], [2.5, { over: 1.8, under: 2 }]);
  assert.deepEqual(get('double').prices, { '1x': 2.6, 12: 1.12, x2: 1.07 });
  assert.deepEqual(get('moneyline', 1).prices, { a: 5.5, x: 2.6, b: 1.9 });
  assert.deepEqual([get('team_total').side, get('team_total').line], ['b', 1.5]);
  assert.deepEqual([get('corners').line, get('corners').prices], [9.5, { over: 1.83, under: 1.95 }]);
  assert.equal(std.length, 7); // el resultado exacto se queda fuera
  assert.equal(props.length, 0);
});

test('con los equipos al revés que en la app se cambian lados, doble oportunidad y hándicap', () => {
  const fb = convert({ 101: { outcomes: { 101: one(6), 102: one(5.25), 103: one(1.41) } }, 1050: { outcomes: { 1050: one(2.6), 1051: one(1.12), 1052: one(1.07) } } }, dict, 'football', true);
  assert.deepEqual(fb.std.find(s => s.type === 'moneyline').prices, { b: 6, x: 5.25, a: 1.41 });
  assert.deepEqual(fb.std.find(s => s.type === 'double').prices, { x2: 2.6, 12: 1.12, '1x': 1.07 });
  // Baloncesto: en OddsPapi el primero es el local; en la app, el visitante (a)
  const bk = convert({ 2001: { outcomes: { 2001: one(1.4), 2002: one(3) } }, 2010: { outcomes: { 2010: one(1.86), 2011: one(1.9) } } }, dict, 'basket', true);
  assert.deepEqual(bk.std.find(s => s.type === 'moneyline').prices, { b: 1.4, a: 3 });
  const sp = bk.std.find(s => s.type === 'spread');
  assert.equal(sp.line, 3.5); // el local −3,5 es el visitante +3,5
  assert.deepEqual(sp.prices, { a: 1.9, b: 1.86 });
});

test('baloncesto: periodos y líneas de jugador sólo de la escalera (bet365.es no tiene más/menos de jugador); sin cuartos ni dobles-dobles', () => {
  const markets = {
    2020: { outcomes: { 2020: one(1.87), 2021: one(1.87) } },
    3000: { outcomes: { 3000: byPlayer([['Mitchell, Donovan', 1.83]]), 3001: byPlayer([['Mitchell, Donovan', 1.95]]) } },
    3100: { outcomes: { 3100: byPlayer([['Haliburton, Tyrese', 4.75]]) } },
    3200: { outcomes: { 3200: byPlayer([['Mitchell, Donovan', 1.9]]) } },
    3300: { outcomes: { 3300: byPlayer([['Mitchell, Donovan', 2.1]]), 3301: byPlayer([['Mitchell, Donovan', 1.7]]) } },
    3400: { outcomes: { 3400: byPlayer([['Allen, Jarrett', 3]]) } }
  };
  const { std, props } = convert(markets, dict, 'basket');
  assert.deepEqual(std.map(s => [s.type, s.period, s.line]), [['total', 1, 115.5]]);
  const find = (stat, who, line) => props.find(p => p.stat === stat && p.who === who && p.line === line);
  assert.deepEqual(find('Puntos', 'Tyrese Haliburton', 19.5), { stat: 'Puntos', who: 'Tyrese Haliburton', line: 19.5, over: 4.75 });
  assert.equal(find('Puntos', 'Donovan Mitchell', 24.5), undefined); // el «Over Under» no se puede apostar en bet365.es
  assert.equal(find('Triples anotados', 'Donovan Mitchell', 2.5), undefined);
  assert.equal(props.length, 1); // ni más/menos, ni el 1.er cuarto, ni el doble-doble
});

test('baloncesto: los mercados de jugador que no se convierten quedan apuntados una vez, con su formato y el motivo', () => {
  const m = (marketName, outcomes, period = 'result') => ({ marketType: 'x', marketName, period, handicap: 0, playerProp: true, outcomes: outcomes.map(([outcomeId, outcomeName]) => ({ outcomeId, outcomeName })) });
  const d = { ...dict, 1: m('Player Points + Rebounds', [[11, 'Over 30.5'], [12, 'Under 30.5']]), 2: m('Over Under Player Points + Assists', [[21, 'Over'], [22, 'Under']]),
    3: m('Player Dunks', [[31, '1+'], [32, '2+']]), 4: m('Player Rebounds + Assists', [[41, '10+'], [42, '15+']]) };
  const p = byPlayer([['Mitchell, Donovan', 1.9], ['Allen, Jarrett', 2]]);
  const { props, unknown } = convert({ 1: { outcomes: { 11: p, 12: p } }, 2: { outcomes: { 21: p, 22: p } }, 3: { outcomes: { 31: p, 32: p } }, 4: { outcomes: { 41: p, 42: p } },
    3200: { outcomes: { 3200: p } }, 3400: { outcomes: { 3400: p } }, 999: { outcomes: { 9991: p } } }, d, 'basket');
  assert.deepEqual([...unknown].sort(), [
    'Baloncesto · Over Under Player Points + Assists · Over/Under · más/menos',
    'Baloncesto · Player Double - Double · Yes',
    'Baloncesto · Player Dunks · N+ · estadística sin reconocer',
    'Baloncesto · Player Points + Rebounds · Over N/Under N · no es una escalera',
    'Baloncesto · mercado 999 · ? · sin nombre en OddsPapi'
  ]); // el de un cuarto (3200) no se apunta y la escalera de rebotes + asistencias se convierte
  assert.equal(props.filter(x => x.stat === 'Reb + Ast').length, 4);
});

test('una selección cerrada o sin cuota no entra', () => {
  const { std } = convert({ 101: { outcomes: { 101: { players: { 0: { active: false, price: 3 } } }, 102: one(1), 103: one(2) } } }, dict, 'football');
  assert.deepEqual(std[0].prices, { b: 2 });
  assert.equal(convert({ 101: { marketActive: false, outcomes: { 101: one(2) } } }, dict, 'football').std.length, 0);
});

test('torneos de tenis: ATP, WTA y Challenger (con su previa), en ese orden; ni dobles, ni ITF, ni previa del ATP, ni sin partidos', () => {
  const list = [
    { tournamentId: 1, tournamentName: 'Brisbane', categoryName: 'ATP', upcomingFixtures: 8 },
    { tournamentId: 2, tournamentName: 'Brisbane, Doubles', categoryName: 'ATP', upcomingFixtures: 4 },
    { tournamentId: 3, tournamentName: 'Auckland', categoryName: 'WTA', upcomingFixtures: 6 },
    { tournamentId: 4, tournamentName: 'M25 Antalya', categoryName: 'ITF Men', upcomingFixtures: 20 },
    { tournamentId: 5, tournamentName: 'Noumea', categoryName: 'Challenger', upcomingFixtures: 9 },
    { tournamentId: 6, tournamentName: 'Hong Kong', categoryName: 'ATP', upcomingFixtures: 0, futureFixtures: 0 },
    { tournamentId: 7, tournamentName: 'Brisbane, Qualification', categoryName: 'ATP', upcomingFixtures: 12 },
    { tournamentId: 8, tournamentName: 'Noumea, Qualification', categoryName: 'Challenger', upcomingFixtures: 10 },
    { tournamentId: 9, tournamentName: 'Challenger Canberra', categoryName: 'ATP', upcomingFixtures: 3 }
  ];
  assert.deepEqual(tennisTournaments(list).map(t => t.tournamentId), [1, 3, 8, 5, 9]);
  assert.deepEqual(tennisTournaments(list).map(t => t.circuit), ['atp', 'wta', 'challenger', 'challenger', 'challenger']);
});

test('torneos de tenis: sin el WTA fuera de la primera lectura del día, y primero los que llevan más sin leerse', () => {
  const list = [
    { tournamentId: 1, tournamentName: 'Brisbane', categoryName: 'ATP', upcomingFixtures: 8 },
    { tournamentId: 3, tournamentName: 'Auckland', categoryName: 'WTA', upcomingFixtures: 6 },
    { tournamentId: 5, tournamentName: 'Noumea', categoryName: 'Challenger', upcomingFixtures: 9 },
    { tournamentId: 10, tournamentName: 'Maia', categoryName: 'Challenger', upcomingFixtures: 4 }
  ];
  assert.deepEqual(tennisTournaments(list, { wta: false }).map(t => t.tournamentId), [1, 5, 10]);
  // Noumea leído hace 2 h y Maia nunca: Maia va antes aunque tenga menos partidos. El ATP siempre delante
  const lastRead = new Map([[5, Date.now() - 2 * 3600e3], [1, Date.now() - 1 * 3600e3]]);
  assert.deepEqual(tennisTournaments(list, { wta: false, lastRead }).map(t => t.tournamentId), [1, 10, 5]);
});

test('fútbol: si falta una de las tres opciones se apunta cuál y por qué, y el resto se guarda (Tottenham - Brighton, 29-12-2026)', () => {
  const off = price => ({ players: { 0: { active: false, price } } });
  const full = convert({ 101: { outcomes: { 101: one(3.1), 102: one(3.4), 103: one(2.25) } } }, dict, 'football');
  assert.deepEqual(full.gaps, []);
  const { std, gaps } = convert({ 101: { outcomes: { 101: one(3.1), 102: off(3.4), 103: one(2.25) } }, 1050: { outcomes: { 1050: one(1.57), 1052: one(1.36) } } }, dict, 'football');
  assert.deepEqual(gaps, [{ type: '1x2', period: 0, out: 'X', why: 'desactivada' }, { type: 'doublechance', period: 0, out: '12', why: 'no viene' }]);
  assert.deepEqual(std.find(s => s.type === 'moneyline').prices, { a: 3.1, b: 2.25 });
});

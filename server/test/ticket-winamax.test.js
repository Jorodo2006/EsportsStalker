// El cupón de Winamax antes de apostar: el texto es el del OCR de una captura real, y los títulos de mercado, los que manda la casa
const test = require('node:test');
const assert = require('node:assert');
const { parseTicket, linkTicket, gameOf, marketOf, aliasesOf, readOk } = require('../services/bets/ticket');

const team = (name, abbr = '') => ({ name, abbr, alt: [] });
const nba = (id, away, home) => gameOf('basket', { id, league: 'nba', date: '2026-12-23T00:00Z', away, home });
const GAMES = [nba('nba:1', team('Washington Wizards', 'WSH'), team('Toronto Raptors', 'TOR')), nba('nba:2', team('Oklahoma City Thunder', 'OKC'), team('Detroit Pistons', 'DET'))];
const NOW = +new Date('2026-12-22T20:00:00Z');
const slip = (a, b, total = '') => `2 selecciones
Simple Combinada (2)
7) Washington Wizards - Toronto Raptors X
Número de puntos del jugador 1,33
(logros) - Anthony Davis - Más de
${a}
(5] Oklahoma City Thunder - Detroit X
Pistons
Número de puntos del jugador 1,17
(logros) - Shai Gilgeous-Alexander -
Más de ${b}
${total}
2 € 5 € 10 € All-in
Ganancias potenciales 4,67 €
Apostar 3,00 €`;

test('cupón de Winamax: cada tarjeta con su partido, su jugador y su cuota', () => {
  const t = parseTicket(slip('19,5', '24,5', '[156]'));
  assert.deepStrictEqual([t.book, t.kind, t.stake, t.payout, t.odds, t.legs.length], ['Winamax', 'combo', 3, 4.67, 1.56, 2]);
  assert.ok(readOk(t));
  const l = linkTicket(t, GAMES, NOW);
  assert.deepStrictEqual(l.draft.legs.map(x => [x.ref?.key, x.odds]), [['player|Puntos|anthony davis|19.5', 1.33], ['player|Puntos|shai gilgeous-alexander|24.5', 1.17]]);
});

test('cupón de Winamax: la coma que se come el OCR («195») es medio punto', () => {
  assert.match(parseTicket(slip('195', '245')).legs.map(l => l.text).join('|'), /Más de 19,5\|.*Más de 24,5$/);
});

test('cupón de Winamax: cuotas sin coma o a medias y restos de la total detrás de la selección', () => {
  const t = parseTicket(slip('19,5', '24,5 Be [156').replace('jugador 1,33', 'jugador 33').replace('jugador 1,17', 'jugador 117 (5'));
  assert.deepStrictEqual(t.legs.map(l => l.odds), [1.33, 1.17]);
  assert.match(t.legs[1].text, /Más de 24,5$/);
  assert.strictEqual(t.legs[0].text, 'Número de puntos del jugador (logros) - Anthony Davis - Más de 19,5');
});

test('cupón de Winamax: una lectura con una tarjeta de menos no se da por buena', () => {
  assert.ok(!readOk(parseTicket(slip('19,5', '24,5').replace(/^\(5\][\s\S]*?Más de 24,5$/m, ''))));
});

test('cupón de Winamax, fútbol: con un solo equipo reconocido y otro rival, no es ese partido; «cómeres» y «2 0 más» son del OCR', () => {
  const fb = (id, h, a) => gameOf('football', { id, date: '2026-12-26T15:00Z', leagueName: 'Premier League', home: team(h), away: team(a) });
  const t = parseTicket(`3 selecciones
Simple Combinada (3)
O Everton - Sunderland Xx
Número total cómeres - Más de 9,5 1,85
O Aston Villa - Leeds United -— XX
Ambos equipos marcan - Si 1,72
O Everton - Sunderland Xx
Realiza 2 0 más remates - lliman 1,60
Ndiaye
2€ 5€ 10€ 20€ ALLIN
Ganancias potenciales 25,46 €
Apostar 5,00 €`);
  const keys = games => linkTicket(t, games, NOW).draft.legs.map(x => x.ref?.key ?? null);
  assert.deepStrictEqual(keys([fb('1', 'Everton', 'Sunderland'), fb('2', 'Aston Villa', 'Leeds United')]), ['corners|0||9.5', 'btts|0||', 'wmx|Realiza 2 o más remates|']);
  assert.strictEqual(linkTicket(t, [fb('1', 'Everton', 'Sunderland')], NOW).draft.legs[2].selection, 'Iliman Ndiaye');
  assert.strictEqual(linkTicket(t, [fb('1', 'Everton', 'Sunderland'), fb('3', 'Chelsea', 'Aston Villa')], NOW).draft.legs[1].ref?.match === '3', false);
});

const read = (sport, a, b, text) => {
  const G = gameOf(sport, { id: 'x', date: '2026-12-26T00:00Z', league: 'premier', home: team(a), away: team(b), a: team(a), b: team(b) });
  const m = marketOf(text, G, aliasesOf(G.a, sport), aliasesOf(G.b, sport));
  return m && `${m.key}#${m.out}`;
};
test('títulos de Winamax, baloncesto: lo de un jugador nunca es el total del partido', () => {
  const r = t => read('basket', 'Toronto Raptors', 'Washington Wizards', t);
  assert.strictEqual(r('Total del jugador (puntos + rebotes + asistencias) (logros) - Trae Young - Más de 29,5'), 'player|Pts + Reb + Ast|trae young|29.5#over');
  assert.strictEqual(r('Total del jugador (asistencias + rebotes) - Trae Young - Menos de 13,5'), 'player|Reb + Ast|trae young|13.5#under');
  assert.strictEqual(r('Total de triples del jugador (logros) - Trae Young - Más de 1,5'), 'player|Triples anotados|trae young|1.5#over');
  assert.strictEqual(r('Número de cosas raras del jugador - Trae Young - Más de 1,5'), null);
  for (const t of ['Resultado - Toronto Raptors', 'Carrera a 50 puntos - Toronto Raptors', 'Toronto Raptors gana todos los cuartos - Sí', 'Total de triples anotados por Toronto Raptors - Más de 10,5']) assert.strictEqual(r(t), null, t);
});
test('títulos de Winamax, fútbol: córneres y tarjetas no son goles', () => {
  const r = t => read('football', 'Everton', 'Sunderland', t);
  assert.strictEqual(r('Número total córneres - Más de 9,5'), 'corners|0||9.5#over');
  assert.strictEqual(r('Número total de tarjetas de Everton - Más de 1,5'), 'team_cards|0|a|1.5#over');
  assert.strictEqual(r('Hándicap asiático córner - Everton -0.5'), null);
  assert.strictEqual(r('Ganador sin empate - Everton'), 'dnb|0||#a');
  assert.strictEqual(r('1ª mitad - Resultado - Empate'), 'moneyline|1||#x');
  assert.strictEqual(r('1ª mitad - Ambos equipos marcan - Sí'), 'btts|1||#yes');
  assert.strictEqual(r('Realiza 2 o más remates - Iliman Ndiaye'), 'wmx|Realiza 2 o más remates|#yes');
  assert.strictEqual(r('Número total de goles - Más de 2,5'), 'total|0||2.5#over');
});
test('títulos de Winamax, tenis: un set no es el partido, ni los sets son juegos', () => {
  const r = t => read('tennis', 'Carlos Alcaraz', 'Jannik Sinner', t);
  assert.strictEqual(r('1er set - Ganador - J. Sinner'), 'moneyline|21||#b');
  assert.strictEqual(r('Número total de juegos - Más de 22,5'), 'total|0||22.5#over');
  for (const t of ['Número total de sets - Menos de 3,5', 'Hándicap de sets - C. Alcaraz -1,5', 'Número total de aces - Más de 12,5']) assert.strictEqual(r(t), null, t);
});
test('títulos de Winamax, MMA: ganar por KO no es ganar', () => {
  const r = t => read('mma', 'Ciryl Gane', 'Josh Hokit', t);
  assert.strictEqual(r('Ganador y método de victoria - C. Gane gana por KO/TKO/DSQ'), 'method|0|ko|#a');
  assert.strictEqual(r('Número total de asaltos - Más de 2,5'), 'total_rounds|0||2.5#over');
  assert.strictEqual(r('El combate llegará al final - No'), 'distance|0||#no');
  assert.strictEqual(r('Ganador y número total de asaltos - C. Gane y 2'), null);
});

test('una captura de la propia app no se lee como si fuera un ticket', async () => {
  const { readTicket } = require('../services/bets/scan');
  await assert.rejects(readTicket(async () => 'Valorar una combinada Sólo administradores\nWinamax · sencilla\n(5) (logros) - Anthony Davis - Más de 19,5\nTOR @ WSH'), /es de Sharpex/);
  assert.strictEqual((await readTicket(async () => slip('19,5', '24,5'))).legs.length, 2);
});

test('cupón de Winamax: restos del escudo delante del partido, la ✕ leída «XK» y un hándicap sin signo, que se vuelve a leer', () => {
  const t = parseTicket(`2 selecciones
Simple Combinada (2)
7; Oklahoma City Thunder - Detroit x
Pistons
Número total de puntos - Menos de 1,87
228,5
- Washington Wizards - Toronto Raptors XK
Hándicap (handicap) - Toronto 1,90
Raptors -4,5
2€ 5€ 10€ 20€ ALLAN
Ganancias potenciales 17,77 €
Apostar 5,00 €`);
  assert.deepStrictEqual(t.legs.map(l => [l.text, l.odds]), [['Número total de puntos - Menos de 228,5', 1.87], ['Hándicap (handicap) - Toronto Raptors -4,5', 1.9]]);
  assert.strictEqual(readOk(t), true);
  t.legs[1].text = 'Hándicap (handicap) - Toronto Raptors 4,5';
  assert.strictEqual(readOk(t), false);
});

// «MyMatch» recortada: sólo la tarjeta, con la cuota de todas arriba (los textos son los de una captura real, leída de tres maneras)
const NYK = [nba('nba:9', team('San Antonio Spurs', 'SA'), team('New York Knicks', 'NY'))];
const MM = `MATCH 2,05
New York Knicks - San Antonio Spurs ——X
* Número de asistencias del jugador — Xx
(logros) - Mikal Bridges Más de 2,5
* Total de triples del jugador (logros) - — x
06 Anunoby Más de 1,5
Apuesta Freebets Dv co`;
const MM_RAW = `— MATCH 2,05
7) New York Knicks - San Antonio Spurs *
(5) € Número de asistencias del jugador — x.

(logros) - Mikal Bridges Más de 2,5
(5) O Total de triples del jugador (logros) -— x
06 Anunoby Más de 1,5
Apuesta Freebets Av | 205 |`;
const MM_KEYS = ['player|Asistencias|mikal bridges|2.5', 'player|Triples anotados|og anunoby|1.5'];
test('MyMatch de Winamax recortada: una cuota para todas y cada selección con su jugador limpio', () => {
  for (const text of [MM, MM_RAW, MM.replace('MATCH', 'Mare'), MM.replace('MATCH', 'MYMATCH')]) {
    const t = parseTicket(text), l = linkTicket(t, NYK, NOW);
    assert.deepStrictEqual([t.book, t.kind, t.odds, readOk(t)], ['Winamax', 'builder', 2.05, true], text);
    assert.deepStrictEqual(l.draft.legs.map(x => x.ref?.key), MM_KEYS);
  }
  // Sin la cabecera: falta la cuota, pero las selecciones salen igual
  const t = parseTicket(MM.replace(/^.*\n/, ''));
  assert.deepStrictEqual([t.book, t.kind, t.odds, readOk(t)], ['Winamax', 'builder', null, false]);
  assert.deepStrictEqual(linkTicket(t, NYK, NOW).draft.legs.map(x => x.ref?.key), MM_KEYS);
});
test('MyMatch de Winamax dentro del cupón entero, con otra selección de otro partido', () => {
  const t = parseTicket(`2 selecciones
Simple Combinada (2)
${MM.split('\n').slice(0, 6).join('\n')}
7) Washington Wizards - Toronto Raptors X
Número de puntos del jugador 1,33
(logros) - Anthony Davis - Más de
19,5
2 € 5 € 10 € All-in
Ganancias potenciales 13,65 €
Apostar 5,00 €`);
  assert.deepStrictEqual([t.kind, t.odds, readOk(t)], ['combo', 2.73, true]);
  assert.deepStrictEqual(linkTicket(t, [...NYK, ...GAMES], NOW).draft.legs.map(x => [x.ref?.key, x.odds]), [[MM_KEYS[0], 0], [MM_KEYS[1], 0], ['player|Puntos|anthony davis|19.5', 1.33]]);
});

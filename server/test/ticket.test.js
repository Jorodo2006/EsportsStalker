// Leer tickets de las casas: el texto es el que da el OCR (Tesseract) de capturas reales de Winamax y bet365, con sus errores
// («B05 Celtics», «19 cuarto», «Gananciss», un 8 leído como 6). Las referencias de los tickets son inventadas.
const test = require('node:test');
const assert = require('node:assert');
const { parseTicket, linkTicket, gameOf, periodOf, guessRef, ticketScore, slipOk } = require('../services/bets/ticket');

const team = (name, abbr) => ({ name, abbr, alt: [] });
const nba = (id, away, home, date) => gameOf('basket', { id, league: 'nba', date, away, home });
const GAMES = [
  nba('nba:1', team('Sacramento Kings', 'SAC'), team('Boston Celtics', 'BOS'), '2026-11-21T20:00Z'),
  nba('nba:2', team('Brooklyn Nets', 'BKN'), team('Orlando Magic', 'ORL'), '2026-11-21T00:30Z'),
  nba('nba:3', team('Chicago Bulls', 'CHI'), team('Washington Wizards', 'WSH'), '2026-11-21T01:00Z'),
  nba('nba:4', team('Denver Nuggets', 'DEN'), team('Houston Rockets', 'HOU'), '2026-11-21T02:00Z'),
  nba('nba:5', team('Charlotte Hornets', 'CHA'), team('Atlanta Hawks', 'ATL'), '2026-11-21T00:00Z'),
  // Otros «Kings» (NBL): con un solo equipo leído no tienen que confundirse con Sacramento
  gameOf('basket', { id: 'nbl:9', league: 'nbl', date: '2026-11-21T21:00Z', away: team('Sydney Kings', 'SYD'), home: team('Brisbane Bullets', 'BRI') })
];
const NOW = +new Date('2026-11-21T22:30:00Z');

const WMX_TOTAL = `Simple [- A
——————————. 48 4:09486 %) ——————
Sacramento Kings 176 - 75 Boston Celtics
Número total de puntos Más de 214,5 [1,74
151 214.5
—l) ;——| [o
Importe 12,00 €
Ganancias potenciales 20,88 €
COMPLETAR
Ref: AAAAAAAA / 1111111111 22:03 - 21 noviembre 2026`;

const WMX_PLAYER = `Simple . Y
22m... UM ÁL —————————
| Brooklyn Nets 111 - M3 Orlando Magic
Total del jugador (asistencias + rebotes) (logros) - Danny Wolf [1,94 |
Más de 5,5
55 7
Importe ————————————————_—_r_r_r_rr......— 6,00€
Gananciss ————————— 15,52€
Ref: BBBBBBBB / 2222222222 0:06 - 21 noviembre 2026`;

const WMX_COMBO = `Combinada (2) % . MO
Perdida 18: 4
_——"———;—Ñ—]|
Chicago Bulls 94 - 98 Washington Wizards
Hándicap de puntos (handicap) Washington Wizards +7.5 1,42
_——"———;—Ñ—]|
| Denver Nuggets 133 - 124 Houston Rockets |

Total del jugador (asistencias + rebotes) (logros) - DeMar

DeRozan 2,10
Más de 4,5

4 45

cual ED
Importe ———————————— 10,00€
Ganancias —— — ————— ——........— 1,00€
Ref: CCCCCCCC / 3333333333 1:59 - 21 noviembre 2026`;

const B365_SINGLE = `10,00€ Simple
) Reutilizar selecciones

9 Domantas Sabonis - 17+ rebotes 7.00

Rebotes

165

——————————————]———2 KT [

ra CA A —

NM B05 Celtics 27 27 54 13 8 75

|. SACKings 25 16 41 35 0 76 [9
Imp:
10,00€ 50,00€ 50,00€ Apuesta cerrada`;

const B365_BUILDER = `GANADOR
10,00€ Crear apuesta
 Reutilizar selecciones

o CREAR APUESTA 7.00

19 cuarto - Hándicap - SAC Kings +4.5 puntos

19 cuarto - Hándicap

De'Andre Hunter - 2+ triples

Triples anotados

—£—]]————————]—— E

Darius Acuff Jr. - 7+ asistencias

ED

LI

Domantas Sabonis - 10+ rebotes

Rebotes

2. -.i..mm mee mee]_moáa.m5sss5s4zTT-—-.—6
49 C 0930 1 2Mt3 4 T
M0 Celtics 27 27 54 13 8 75

|. SACKings 25 16 41 35 0 76 [9
Imp: Ganancias
mon 70,00€ (Y) 70,00€ Ganancias`;

const B365_BUILDER2 = `a
8,27€ Crear apuesta
f) Reutilizar selecciones
9 CREAR APUESTA 2.70
Domantas Sabonis - 10+ rebotes
———————;;—;————————————-ed ——]Ñ——l e 15
Zach LaVine - 3+ asistencias
E
25
Lo) '
49 C 0923 1 2Mt3 4 T
MN B05 Celtics 27 27 54 13 8 75
|. SACKings 25 16 41 35 0 76 [9
Imp: Ganancias
8,27€ 22,32€`;

const scan = text => linkTicket(parseTicket(text), GAMES, NOW);

test('Winamax, total del partido: importe, cuota, fecha y enlazada a su partido', () => {
  const r = scan(WMX_TOTAL);
  assert.strictEqual(r.book, 'Winamax');
  assert.deepStrictEqual(r.legs.map(l => l.linked), [true]);
  const d = r.draft;
  assert.strictEqual(d.stake, 12);
  assert.strictEqual(d.odds, 1.74);
  assert.strictEqual(d.date, '2026-11-21');
  assert.strictEqual(d.event, 'SAC @ BOS');
  assert.strictEqual(d.selection, 'Más de 214.5');
  assert.deepStrictEqual(d.ref, { sport: 'basket', match: 'nba:1', key: 'total|0||214.5', out: 'over', start: '2026-11-21T20:00Z' });
});

test('Winamax, línea de jugador; el importe mal leído se corrige con las ganancias', () => {
  const r = scan(WMX_PLAYER);
  assert.strictEqual(r.draft.stake, 8); // 15,52 / 1,94
  assert.strictEqual(r.warnings.length, 1);
  assert.strictEqual(r.draft.ref.key, 'player|Reb + Ast|danny wolf|5.5');
  assert.strictEqual(r.draft.ref.match, 'nba:2');
  assert.strictEqual(r.draft.market, 'Reb + Ast · Danny Wolf');
});

test('Winamax, combinada de dos partidos: cada selección con el suyo; una perdida no cambia el importe', () => {
  const r = scan(WMX_COMBO);
  assert.strictEqual(r.kind, 'combo');
  assert.strictEqual(r.draft.stake, 10);
  assert.strictEqual(r.draft.odds, 2.98);
  const [a, b] = r.draft.legs;
  assert.deepStrictEqual([a.ref.match, a.ref.key, a.ref.out, a.odds, a.selection], ['nba:3', 'spread|0||-7.5', 'b', 1.42, 'WSH +7.5']);
  assert.deepStrictEqual([b.ref.match, b.ref.key, b.odds], ['nba:4', 'player|Reb + Ast|demar derozan|4.5', 2.1]);
});

test('bet365, simple de jugador cerrada: «17+ rebotes» es más de 16,5, y el cobro del cierre', () => {
  const r = scan(B365_SINGLE);
  assert.strictEqual(r.book, 'bet365');
  assert.strictEqual(r.draft.stake, 10);
  assert.strictEqual(r.draft.odds, 7);
  assert.strictEqual(r.draft.status, 'cashout');
  assert.strictEqual(r.draft.cashout, 50);
  assert.strictEqual(r.draft.ref.key, 'player|Rebotes|domantas sabonis|16.5');
  assert.strictEqual(r.draft.ref.match, 'nba:1');
});

test('bet365, «Crear apuesta»: cuatro selecciones del mismo partido con una sola cuota', () => {
  const r = scan(B365_BUILDER);
  assert.strictEqual(r.kind, 'builder');
  assert.strictEqual(r.draft.stake, 10);
  const legs = r.draft.legs;
  assert.deepStrictEqual(legs.map(l => l.ref?.key), [
    'spread|11||4.5', 'player|Triples anotados|de\'andre hunter|1.5', 'player|Asistencias|darius acuff jr.|6.5', 'player|Rebotes|domantas sabonis|9.5'
  ]);
  assert.strictEqual(legs[0].ref.out, 'a'); // SAC es el visitante
  assert.strictEqual(legs[0].selection, 'SAC +4.5');
  // Una sola cuota, la de la apuesta; las selecciones van sin la suya (0)
  assert.deepStrictEqual(legs.map(l => l.odds), [0, 0, 0, 0]);
  assert.strictEqual(r.draft.odds, 7);
  assert.match(r.draft.notes, /Crear apuesta de bet365/);
  const r2 = scan(B365_BUILDER2);
  assert.strictEqual(r2.draft.stake, 8.27);
  assert.strictEqual(r2.draft.legs.length, 2);
  assert.strictEqual(r2.warnings.length, 0);
});

test('lo que no se reconoce se queda sin enlazar, sin adivinar', () => {
  const r = linkTicket(parseTicket(WMX_TOTAL), GAMES.filter(g => g.id !== 'nba:1'), NOW);
  assert.deepStrictEqual(r.legs.map(l => l.linked), [false]);
  assert.strictEqual(r.draft.ref, undefined);
  assert.strictEqual(periodOf('19 cuarto - Hándicap'), 11);
  assert.strictEqual(periodOf('2ª mitad - Total'), 2);
});

test('si el OCR se come un equipo, vale el partido del otro, con aviso', () => {
  const text = B365_BUILDER.replace('M0 Celtics', 'BETA');
  const r = scan(text);
  assert.deepStrictEqual(r.legs.map(l => l.linked), [true, true, true, true]);
  assert.strictEqual(r.draft.legs[0].ref.match, 'nba:1');
  assert.match(r.warnings.join(' '), /un solo equipo: SAC @ BOS \(sólo se lee Sacramento Kings\)/);
});

// ---------- Tenis (Winamax) y fútbol (bet365) ----------
const pl = (name, short) => ({ name, short, alt: [] });
const club = (name, short) => ({ name, short, abbr: '', alt: [], alts: [] });
const MORE = [
  gameOf('tennis', { id: 't1', tournament: 'Challenger', date: '2026-11-20T15:00Z', a: pl('Inaki Montes de la Torre', 'I. Montes de la Torre'), b: pl('Harold Mayot', 'H. Mayot') }),
  gameOf('tennis', { id: 't2', tournament: 'Challenger', date: '2026-11-10T12:00Z', a: pl('Lui Maxted', 'L. Maxted'), b: pl('Hynek Barton', 'H. Barton') }),
  gameOf('tennis', { id: 't3', tournament: 'ATP', date: '2026-11-10T13:00Z', a: pl('Holger Rune', 'H. Rune'), b: pl('Zizou Bergs', 'Z. Bergs') }),
  gameOf('tennis', { id: 't4', tournament: 'WTA', date: '2026-10-20T10:00Z', a: pl('Katarzyna Kawa', 'K. Kawa'), b: pl('Daria Snigur', 'D. Snigur') }),
  // ESPN lo llama «Celta Vigo» y el ticket «Celta de Vigo»
  gameOf('football', { id: 'f1', leagueName: 'LaLiga', date: '2026-11-21T20:00Z', home: club('Real Madrid', 'Real Madrid'), away: club('Celta Vigo', 'Celta') }),
  gameOf('football', { id: 'f2', leagueName: 'LaLiga', date: '2026-11-21T17:30Z', home: club('Sevilla', 'Sevilla'), away: club('Real Betis', 'Betis') })
];
const scan2 = text => linkTicket(parseTicket(text), MORE, NOW);

test('Winamax, tenis: «Ganador I. Montes de la Torr» (el nombre cortado por la casa)', () => {
  const r = scan2(`Simple e
201 G ————
Inaki Montes de la Torre LE
Harold Mayot [E
Ganador |. Montes de la Torr [2,05 ]
Importe ————————————_—_—_—_r_r_cnc” ..— 10,76€
Gananciss ————————....— ,00€
Ref: DDDDDDDD / 4444444444 16:21 - 20 noviembre 2026`);
  assert.strictEqual(r.draft.stake, 10.76);
  assert.strictEqual(r.draft.odds, 2.05);
  assert.deepStrictEqual([r.draft.ref.match, r.draft.ref.key, r.draft.ref.out], ['t1', 'moneyline|0||', 'a']);
});

test('Winamax, combinada de tenis y fútbol cerrada: lo cobrado, y el partido que no tenemos se queda sin enlazar', () => {
  const r = scan2(`Combinada (3) € % . ME
Cashout Y 4
—Ñ ———;;;——].>  —][———] —].o_——o——————————]; O

101 $
Lui Maxted [E

Hynek Barton 734

Ganador L. Maxted 1,68
101 $
Holger Rune 6 6

Zizou Bergs 3 4

Ganador H. Rune 1,66
NN DO

Cp Mijas-Las Lagunas 1-2 Real Jaén

Resultado Real Jaén 1,78
mal JD
[Ly] oe € == TZ Ss<ES=SSS SCS. UA:
Ganancias ————————........— 15,38€
Ref: EEEEEEEE / 5555555555 15:43 - 10 noviembre 2026`);
  assert.strictEqual(r.draft.status, 'cashout');
  assert.strictEqual(r.draft.cashout, 15.38);
  assert.strictEqual(r.draft.odds, 4.96);
  assert.deepStrictEqual(r.legs.map(l => l.linked), [true, true, false]);
  assert.deepStrictEqual(r.draft.legs.slice(0, 2).map(l => [l.ref.match, l.ref.out]), [['t2', 'a'], ['t3', 'a']]);
  assert.strictEqual(r.draft.legs[2].odds, 1.78);
});

test('Winamax, tenis: hándicap de juegos; «Resultado : 13-12» no es otra selección', () => {
  const r = scan2(`Simple . A
—————— 0/10 $
Katarzyna Kawa LE
Daria Snigur 6 24
Hándicap de juegos K. Kawa +5.5 [1,60 |
Resultado : 13-12
Importe ——————————— o 14,00€
Gananciss ———————————————.....— 22,40€
Ref: FFFFFFFF / 6666666666 12:30 - 20 octubre 2026`);
  assert.strictEqual(r.legs.length, 1);
  assert.deepStrictEqual([r.draft.ref.match, r.draft.ref.key, r.draft.ref.out, r.draft.stake], ['t4', 'spread|0||5.5', 'a', 14]);
});

test('bet365, fútbol: paradas del portero, con el mercado que resuelve settle.js', () => {
  const r = scan2(`GANADOR

10,00€ Simple
Y Thibaut Courtois - Más de 2.5 2.75

Paradas del portero - Otras opciones

———————————————ol—l—o—;o;—o—lol]ZZo;—Z—————————
Y Real Madrid 2
5 Celta de vigo 1
Imp: Ganancias
10,00€ 27,50€ (Y) 27,50€ Ganancias`);
  assert.strictEqual(r.draft.odds, 2.75);
  assert.deepStrictEqual([r.draft.ref.match, r.draft.ref.key], ['f1', 'wmx|Realiza 3 o más paradas|']);
  assert.strictEqual(r.draft.selection, 'Thibaut Courtois'); // la resolución busca al jugador por la selección
});

test('bet365, «Crear apuesta» de fútbol: ambos marcan, tarjetas, faltas; un aumento de ganancias no cambia el importe', () => {
  const r = scan2(`GANADOR

12,60€ Crear apuesta
% CREAR APUESTA 2.90

Ambos equipos anotarán

Ambos equipos anotarán

Ambos equipos recibirán 2 tarjetas o más

Ambos equipos recibirán 2 o más tarjetas

Más de 5 tarjetas

Total de tarjetas - 3 opciones

Juan Iglesias - 1+ faltas cometidas

Jugador - Faltas concedidas - Otras opciones

Danes rro
E sevilla E
TP Real Betis E
50% DE "AUMENTO DE GANANCIAS"
Imp: Ganancias
12,60€ 48,51€ ind aumento del 11.97€ O) 48,51€ Ganancias`);
  assert.strictEqual(r.draft.stake, 12.6);
  assert.strictEqual(r.warnings.length, 0);
  assert.deepStrictEqual(r.draft.legs.map(l => l.ref?.key ?? null), ['btts|0||', 'cards_both|0||2', 'cards|0||5.5', 'wmx|Comete 1 o más faltas|']);
  assert.strictEqual(r.draft.legs[0].ref.out, 'yes');
  assert.strictEqual(r.draft.legs[0].ref.match, 'f2');
  assert.strictEqual(r.draft.legs[3].selection, 'Juan Iglesias');
});

test('bet365, amonestados (con un sustituto en medio)', () => {
  const r = scan2(`5,00€ Crear apuesta Perdida
% CREAR APUESTA 7.75

Youssouf Fofana será Amonestado

Jugador - Será amonestado A

Lo) [

A Robbie Ure será Amonestado

Y tueasStassin

Jugador - Será amonestado 1

Lo) [
Y sevilla 1
Y Real Betis 1
Imp:
5,00€ 0,00€ Ganancias 0,00€`);
  assert.strictEqual(r.draft.stake, 5);
  assert.deepStrictEqual(r.draft.legs.map(l => [l.ref?.key, l.selection]), [
    ['wmx|El jugador recibe una o más tarjetas|', 'Youssouf Fofana'], ['wmx|El jugador recibe una o más tarjetas|', 'Robbie Ure']
  ]);
});

test('bet365, «Más de 4.5» con el mercado debajo («Total de goles»)', () => {
  const r = scan2(`6,01€ Simple Perdida
S% Más de 4.5 3.00

Total de goles a

———]————————[———— V E 1
Y Real Madrid 2
5 Celta de vigo 1
Imp:
6,01€ 0,00€ Ganancias 0,00€`);
  assert.strictEqual(r.draft.stake, 6.01);
  assert.strictEqual(r.draft.odds, 3);
  assert.deepStrictEqual([r.draft.ref.match, r.draft.ref.key, r.draft.ref.out, r.draft.market], ['f1', 'total|0||4.5', 'over', 'Total de goles']);
});

test('bet365, «Ambos equipos recibirán 2 tarjetas o más» con su propio mercado', () => {
  const r = scan2(`5,00€ Simple
Y Ambos equipos recibirán 2 tarjetas o más 2.10

Ambos equipos recibirán 2 o más tarjetas
E sevilla 1
Y Real Betis 1
Imp:
5,00€ 10,50€`);
  assert.deepStrictEqual([r.draft.ref.match, r.draft.ref.key, r.draft.ref.out, r.draft.selection], ['f2', 'cards_both|0||2', 'yes', 'Sí']);
});

test('bet365, sólo el equipo y la cuota con «Resultado final» debajo: ganador (y el empate)', () => {
  const games = [...MORE, gameOf('football', { id: 'f3', leagueName: 'LaLiga', date: '2026-11-22T13:00Z', home: club('Barcelona', 'Barcelona'), away: club('Villarreal', 'Villarreal') })];
  const text = `20,00€ Simple
Y Barcelona 2.00

Resultado final
“| Barcelona 3
ff villarreal 2
Imp: Ganancias
20,00€ 40,00€ (Y) 40,00€ Ganancias`;
  const r = linkTicket(parseTicket(text), games, NOW);
  assert.strictEqual(r.draft.stake, 20);
  assert.strictEqual(r.draft.odds, 2);
  assert.deepStrictEqual([r.draft.ref.match, r.draft.ref.key, r.draft.ref.out, r.draft.market], ['f3', 'moneyline|0||', 'a', 'Resultado']);
  const draw = linkTicket(parseTicket(text.replace('Y Barcelona 2.00', 'Y Empate 3.40')), games, NOW);
  assert.deepStrictEqual([draw.draft.ref.key, draw.draft.ref.out, draw.draft.odds], ['moneyline|0||', 'x', 3.4]);
});

// Apuestas guardadas sin partido (apuntadas a mano o desde un sitio que no lo guardaba): la resolución las enlaza por el texto
test('una selección sin partido se enlaza por el texto, y sólo si no hay dudas', () => {
  const games = [...MORE, gameOf('football', { id: 'f4', leagueName: 'LaLiga', date: '2026-11-22T14:15Z', home: club('Racing Santander', 'Racing'), away: club('Real Sociedad', 'Real Sociedad') })];
  const leg = { event: 'Racing Santander - Real Sociedad', market: 'Total de goles', selection: 'Más de 2.5' };
  assert.deepStrictEqual(guessRef(leg, games, '2026-11-22'), { sport: 'football', match: 'f4', key: 'total|0||2.5', out: 'over', start: '2026-11-22T14:15Z', guessed: true });
  assert.deepStrictEqual(guessRef({ event: 'Racing Santander - Real Sociedad', market: 'Resultado', selection: 'Real Sociedad' }, games, '2026-11-22')?.out, 'b');
  assert.strictEqual(guessRef({ ...leg, market: 'Mercado raro', selection: 'Algo' }, games, '2026-11-22'), null); // mercado que no se reconoce
  assert.strictEqual(guessRef({ ...leg, event: 'Racing Santander - Osasuna' }, games, '2026-11-22'), null); // sólo un equipo: no
});

// Mercados de jugador escritos a mano y los que enseña el usuario (marketAliases)
test('un mercado de jugador escrito a mano se enlaza con el jugador de la selección', () => {
  const { playerMarketOf, understands } = require('../services/bets/ticket');
  assert.strictEqual(playerMarketOf('Realiza 1 remate'), 'Realiza 1 o más remates');
  assert.strictEqual(playerMarketOf('1+ remates a puerta'), 'Realiza 1 o más remates a puerta');
  assert.strictEqual(playerMarketOf('Más de 0.5 faltas cometidas'), 'Comete 1 o más faltas');
  assert.strictEqual(playerMarketOf('Comete 1 o más faltas'), 'Comete 1 o más faltas');
  assert.strictEqual(playerMarketOf('Total de goles'), null);
  const games = [gameOf('football', { id: 'f9', leagueName: 'Premier League', date: '2026-11-22T16:30Z', home: club('Liverpool', 'Liverpool'), away: club('Manchester United', 'Man United') })];
  const leg = { event: 'Liverpool - Manchester United', market: 'Comete 1 o más faltas', selection: 'Florian Wirtz' };
  assert.deepStrictEqual(guessRef(leg, games, '2026-11-22'), { sport: 'football', match: 'f9', key: 'wmx|Comete 1 o más faltas|', out: 'yes', start: '2026-11-22T16:30Z', guessed: true });
  assert.strictEqual(guessRef({ ...leg, market: 'Realiza 1 remate', selection: 'Joshua Zirkzee' }, games, '2026-11-22')?.key, 'wmx|Realiza 1 o más remates|');
  // Lo que no se entiende, hasta que el usuario lo enseña
  const odd = { ...leg, market: 'Chuta al palo', selection: 'Joshua Zirkzee' };
  assert.strictEqual(guessRef(odd, games, '2026-11-22'), null);
  assert.deepStrictEqual(understands('football', odd, {}), { known: false, market: null });
  const taught = { 'chuta al palo': 'Realiza 1 o más remates' };
  assert.strictEqual(guessRef(odd, games, '2026-11-22', taught)?.key, 'wmx|Realiza 1 o más remates|');
  assert.deepStrictEqual(understands('football', odd, taught), { known: true, market: 'Realiza 1 o más remates' });
  assert.strictEqual(understands('football', { event: 'Liverpool - Manchester United', market: 'Total de goles', selection: 'Más de 2.5' }, {}).known, true);
});

// bet365, doble de dos partidos: cada partido va debajo de su selección. Antes las dos se enlazaban al único que se reconocía
// (Inter de Milán no se encontraba: ESPN lo llama «Internazionale»), y «Equipo visitante» no decía de quién era el total
test('bet365: cada selección con el partido de debajo, y el total del equipo visitante', () => {
  const side = (name, short, abbr) => ({ name, short, abbr, alts: [name, short, abbr] });
  const games = [
    gameOf('football', { id: 'laliga:1', leagueName: 'LaLiga', date: '2026-11-22T17:30Z', home: side('Osasuna', 'Osasuna', 'OSA'), away: side('Málaga', 'Málaga', 'MCF') }),
    // Otro «Milan» del mismo fin de semana: con un solo equipo leído no tiene que colarse
    gameOf('football', { id: 'seriea:3', leagueName: 'Serie A', date: '2026-11-21T17:00Z', home: side('AC Milan', 'Milan', 'MIL'), away: side('Frosinone', 'Frosinone', 'FRO') }),
    gameOf('football', { id: 'seriea:2', leagueName: 'Serie A', date: '2026-11-22T19:45Z', home: side('Atalanta', 'Atalanta', 'ATA'), away: side('Internazionale', 'Inter Milan', 'INT') })
  ];
  const text = `15,00€ Doble
1% Reutiizar selecciones

> Menosde5 1.33

Total de goles
“+ Atalanta Dom 22 nov
AP inter de Milán 2045
* Másde0 1.57

Equipo visitante - Total de goles - 3 opciones
— Osasuna 1
MP Málaga CF. AHerrero Posesión del balón — 0
5533 per]
Imp: Ganancias
15,00€ 31,42€`;
  const r = linkTicket(parseTicket(text), games, +new Date('2026-11-22T18:30Z'));
  const [a, b] = r.draft.legs;
  assert.deepStrictEqual([a.ref.match, a.ref.key, a.ref.out, a.selection], ['seriea:2', 'total|0||5', 'under', 'Menos de 5']);
  assert.deepStrictEqual([b.ref.match, b.ref.key, b.ref.out, b.market], ['laliga:1', 'team_total|0|b|0', 'over', 'Goles de MCF']);
  assert.strictEqual(r.draft.stake, 15);
  // El OCR lee «Osasma»: vale Málaga, con su nombre entero, y se avisa
  const typo = linkTicket(parseTicket(text.replace('Osasuna', 'Osasma')), games, +new Date('2026-11-22T18:30Z'));
  assert.deepStrictEqual(typo.draft.legs.map(l => l.ref?.match), ['seriea:2', 'laliga:1']);
  assert.ok(typo.warnings.some(w => /un solo equipo/.test(w)));
  // Si el partido de una no se reconoce, se queda sin enlazar: no se le da el de la otra
  const one = linkTicket(parseTicket(text), games.filter(g => g.id === 'laliga:1'), +new Date('2026-11-22T18:30Z'));
  assert.deepStrictEqual(one.legs.map(l => l.linked), [false, true]);
});

// ---------- Cupón de bet365 antes de apostar (la captura de «Selecciones», no la de la apuesta hecha) ----------
// OCR de capturas reales, en las dos maneras en que se leen (scan.js): por bloque (psm 6) y por columnas (psm 4). La ✕ de
// quitar sale como «Xx», «»x» o «x», el círculo de «Crear apuesta» como «o», la @ entre equipos como «(0)» y la estadística
// baja a veces a la línea de abajo. Ninguna de las dos lecturas saca siempre todo: se queda la que más saca (ticketScore)
const SLIP_DOBLE_6 = `[2) Selecciones Saldo
Mostrar opciones 0,00€
Xx Donovan Mitchell - 2+ triples 1.40 | Cantidad |
anotados ——————
Triples anotados
SA Spurs (0 CLE Cavaliers
Xx Scoot Henderson - 3+ 1.86 | Cantidad |
asistencias —  F
Asistencias
DEN Nuggets (0) POR Trail Blazers
Doble 2.63 | Cantidad |
Más combinadas Y
Apostar 0,00€`;
const SLIP_DOBLE_4 = `O Selecciones
Mostrar opciones
Xx Donovan Mitchell - 2+ triples Cantidad
anotados
Triples anotados
SA Spurs (0 CLE Cavaliers
Scoot Henderson - 3+ Cantidad
asistencias
Asistencias
DEN Nuggets (0) POR Trail Blazers
Doble Cantidad
Más combinadas
Apostar 0,00€`;
const SLIP_TRIPLE_6 = `_.—Na—H;i YY YECEYC”rT fF”“Oar?yr5|Ñ icres E-«=E.FrE—<T1"r"Trrr]rr|*cerrc*CTY* YCw”r0]e€TeErcTi rr—- :IErrí"TEEIEN".Trcreeeeece|rcCrÚcretere I—=eÑÑem€erMaMcEw.—
O Selecciones Saldo
Mostrar opciones 0,00€
x Scoot Henderson - 3+ 1.86
asistencias
Asistencias
DEN Nuggets (0 POR Trail Blazers
»x Donovan Mitchell - 2+ triples 1.40
anotados
Triples anotados
SA Spurs (1 CLE Cavaliers
»x TJ Shorts - 5+ asistencias 1.27
Asistencias
Valencia v BC Dubai
m. a
Más combinadas Y
Apostar 0,00€`;
const SLIP_TRIPLE_4 = `Selecciones Saldo
o Mostrar opciones 09,00€ o
x Scoot Henderson - 3+ 1.86 Cantidad
asistencias
Asistencias
DEN Nuggets (0 POR Trail Blazers
»x Donovan Mitchell - 2+ triples 1.40 Cantidad
anotados —
Triples anotados
SA Spurs (1 CLE Cavaliers
X TJ Shorts - 5+ asistencias 1.27 Cantidad
Asistencias
Valencia v BC Dubai
Triple 3.35 Cantidad`;
const SLIP_CREAR_AJAX_6 = `O Selecciones Salio
Mostrar opciones 09,00€
CREAR APUESTA
» DEN Nuggets (1 POR Trail Blazers 3.50
x o Scoot Henderson - 3+ asistencias
Asistencias
x o Encuentro - Resultado - DEN Nuggets
Ganador [?v]
Resultado final [67]
Ajax v Getafe
Ganancias pot.
96,60€
Más combinadas Y
Sencillas Y`;
const SLIP_CREAR_AJAX_4 = `Q selecciones ==
Mostrar opciones
[ PY | 20 PUNTOS DE VENTAJA
CREAR APUESTA
» DEN Nuggets (0 POR Trail Blazers 3.50
x o Scoot Henderson - 3+ asistencias
Asistencias
x o Encuentro - Resultado - DEN Nuggets
Ganador [ ?v
x Ajax 1.38 Cantidad
Resultado final [67]
Ajax v Getafe
Doble 4.83 20,00
Ganancias pot.
96,60€
Más combinadas Y
Sencillas Y`;
const SLIP_CREAR_AJAX_SIN_IMPORTE_4 = `H Saldo
O selecciones o *
Mostrar opciones
PV | 20 PUNTOS DE VENTAJA
CREAR APUESTA
»x DEN Nuggets (0) POR Trail Blazers 3.50
x o Scoot Henderson - 3+ asistencias
Asistencias
x o Encuentro - Resultado - DEN Nuggets
Ganador [ ?v
Xx Ajax 1.38
Resultado final [GV]
Ajax v Getafe
Doble 4.83
Más combinadas Y
Sencillas Y
Apostar 0€`;
const SLIP_CREAR_6 = `TT]
O selecciones do.
Mostrar opciones o
CREAR APUESTA
» DEN Nuggets (1 POR Trail Blazers 9.75
Ganancias pot.
48,75€
x o Scoot Henderson - 3+ asistencias
Asistencias
x o Encuentro - Resultado - DEN Nuggets
Ganador [?v]
x o Robert Williams - 5+ rebotes
Rebotes
x o Deni Avdija - 3+ triples
Triples anotados
Sencillas Y`;
const SLIP_CREAR_4 = `O Selecciones OT Xx
[ PY | 20 PUNTOS DE VENTAJA
CREAR APUESTA
» DEN Nuggets (0 POR Trail Blazers 9.75
Ganancias pot.
48,75€
»x o Deni Avdija - 3+ triples
Triples anotados
Sencillas Y`;

const SLIP_GAMES = [
  nba('nba:20', team('San Antonio Spurs', 'SA'), team('Cleveland Cavaliers', 'CLE'), '2026-12-15T00:30Z'),
  nba('nba:21', team('Denver Nuggets', 'DEN'), team('Portland Trail Blazers', 'POR'), '2026-12-15T03:00Z'),
  gameOf('basket', { id: 'eurocup:7', league: 'eurocup', date: '2026-12-14T18:00Z', home: { name: 'Valencia Basket', abbr: 'PAM', alt: ['Valencia'] }, away: { name: 'Dubai Basketball', abbr: 'DUB', alt: ['Dubai'] } }),
  gameOf('football', { id: 'ere:5', leagueName: 'Eredivisie', date: '2026-12-14T19:00Z', home: { name: 'Ajax', short: 'Ajax', abbr: 'AJA', alts: ['Ajax'] }, away: { name: 'Getafe', short: 'Getafe', abbr: 'GET', alts: ['Getafe'] } })
];
const SLIP_NOW = +new Date('2026-12-14T17:00Z');
const best = (a, b) => { const x = parseTicket(a), y = parseTicket(b, { slip: true }); return ticketScore(y) > ticketScore(x) ? y : x; };

test('cupón de bet365: doble de líneas de jugador, sin la ✕ y con la estadística de la línea de abajo', () => {
  const t = best(SLIP_DOBLE_6, SLIP_DOBLE_4);
  assert.strictEqual(t.book, 'bet365');
  assert.strictEqual(t.kind, 'combo');
  assert.strictEqual(t.odds, 2.63);
  assert.deepStrictEqual(t.legs.map(l => l.odds), [1.4, 1.86]);
  const r = linkTicket(t, SLIP_GAMES, SLIP_NOW);
  assert.deepStrictEqual(r.draft.legs.map(l => l.ref?.match), ['nba:20', 'nba:21']);
  assert.deepStrictEqual(r.draft.legs.map(l => [l.ref?.key, l.ref?.out]), [
    ['player|Triples anotados|donovan mitchell|1.5', 'over'], ['player|Asistencias|scoot henderson|2.5', 'over']]);
});

test('cupón de bet365: triple, con la cuota total de la línea «Triple»', () => {
  const t = best(SLIP_TRIPLE_6, SLIP_TRIPLE_4);
  assert.strictEqual(t.kind, 'combo');
  assert.strictEqual(t.odds, 3.35);
  assert.strictEqual(t.legs.length, 3);
  const r = linkTicket(t, SLIP_GAMES, SLIP_NOW);
  assert.deepStrictEqual(r.draft.legs.map(l => l.ref?.match), ['nba:21', 'nba:20', 'eurocup:7']);
});

test('cupón de bet365: «Crear apuesta» en una doble con otra selección, con importe y sin él', () => {
  const t = best(SLIP_CREAR_AJAX_6, SLIP_CREAR_AJAX_4);
  assert.strictEqual(t.kind, 'combo');
  assert.strictEqual(t.odds, 4.83);
  assert.strictEqual(t.stake, 20);
  assert.deepStrictEqual(t.legs.map(l => [!!l.builder, l.odds]), [[true, null], [true, null], [false, 1.38]]);
  const r = linkTicket(t, SLIP_GAMES, SLIP_NOW);
  assert.deepStrictEqual(r.draft.legs.map(l => l.ref?.match), ['nba:21', 'nba:21', 'ere:5']);
  const free = parseTicket(SLIP_CREAR_AJAX_SIN_IMPORTE_4, { slip: true });
  assert.strictEqual(free.odds, 4.83);
  assert.strictEqual(free.stake, null);
});

test('cupón de bet365: «Crear apuesta» sola, con el importe sacado de lo que se gana', () => {
  const t = best(SLIP_CREAR_6, SLIP_CREAR_4);
  assert.strictEqual(t.kind, 'builder');
  assert.strictEqual(t.odds, 9.75);
  assert.strictEqual(t.stake, 5);
  assert.strictEqual(t.legs.length, 4);
  const r = linkTicket(t, SLIP_GAMES, SLIP_NOW);
  assert.ok(r.draft.legs.every(l => l.ref?.match === 'nba:21'));
});

// Triple de fútbol y baloncesto: selecciones de equipo a secas («Barcelona 1.11» + «Resultado final»). Leída por bloque con el
// umbral de toda la imagen (lo de siempre) se come dos selecciones y la línea «Triple»; con el umbral por zonas sale entera. scan.js
// sigue leyendo de otras maneras hasta que las cuotas cuadran con la total (slipOk)
const SLIP_FUTBOL_6 = `O Selecciones Salio
Mostrar opciones 0,00€
e D
Resultado final [GV]
Real Zaragoza v Barcelona
Resultado final [GV]
CE Europa v Málaga C.F.
motas aubaio-80 106
asistencias
Asistencias
Real Madrid v Bayern de Múnich
Triple 59
Ganancias pot.
119,91€
Más combinadas Y`;
const SLIP_FUTBOL_6_ZONAS = `O selecciones saldo
Mostrar opciones 09,00€
x Barcelona 1.11 Cantidad
Resultado final [GV]
Real Zaragoza v Barcelona
»x CE Europa 3.10 Cantidad |
Resultado final [GV]
CE Europa v Málaga C.F.
»x Rokas Jokubaitis - 5+ 1.74 Cantidad
asistencias
Asistencias
Real Madrid v Bayern de Múnich |
Triple 5.99 | 20,00 |
Ganancias pot.
11991€
Más combinadas Y
E “u Ñ Fr rn Apostar 20,00€
Ganancias pot. 119,91€`;
// La «Crear apuesta» con el importe escrito en la casilla, detrás de la cuota del bloque
const SLIP_CREAR_6_ZONAS = `O) selecciones sao
Mostrar opciones 09,00€
CREAR APUESTA
> DEN Nuggets (1 POR Trail Blazers 9.75 | 5,00 |
Ganancias pot.
48,75€
x o Scoot Henderson - 3+ asistencias
Asistencias
x o Encuentro - Resultado - DEN Nuggets
Ganador [?v]
x o Robert Williams - 5+ rebotes
Rebotes
x o Deni Avdija - 3+ triples
Triples anotados
Sencillas Y
Apostar 5,00€
“ O Gananciaspot 48,75€`;
// Una lectura de la doble que se come la estadística de una selección: cuadra la cuota, pero no se puede reconocer el mercado
const SLIP_DOBLE_SIN_ESTADISTICA = `[2) Selecciones Saldo — y
Mostrar opciones 09,00€
Xx Donovan Mitchell - 2+ triples 1.40 Cantidad
anotados - -
Triples anotados
SA Spurs (0 CLE Cavaliers
Xx Scoot Henderson - 3+ 1.86 Cantidad
asistencias - -
Asistencias
DEN Nuggets (0) POR Trail Blazers
Doble 2.63 Cantidad
Más combinadas Y
Apostar 0,00€`;

test('cupón de bet365: triple con selecciones de equipo, sólo vale la lectura que cuadra', () => {
  assert.strictEqual(slipOk(parseTicket(SLIP_FUTBOL_6)), false);
  const t = parseTicket(SLIP_FUTBOL_6_ZONAS, { slip: true });
  assert.strictEqual(slipOk(t), true);
  assert.ok(ticketScore(t) > ticketScore(parseTicket(SLIP_FUTBOL_6)));
  assert.strictEqual(t.odds, 5.99);
  assert.strictEqual(t.stake, 20);
  const side = (name, short, abbr) => ({ name, short, abbr, alts: [name, short, abbr] });
  const games = [
    gameOf('football', { id: 'cdr:1', leagueName: 'Copa del Rey', date: '2026-12-15T20:00Z', home: side('Real Zaragoza', 'Zaragoza', 'ZAR'), away: side('Barcelona', 'Barcelona', 'BAR') }),
    gameOf('football', { id: 'cdr:2', leagueName: 'Copa del Rey', date: '2026-12-15T18:00Z', home: side('CE Europa', 'Europa', 'EUR'), away: side('Málaga', 'Málaga', 'MAL') }),
    gameOf('basket', { id: 'el:3', league: 'euroleague', date: '2026-12-15T19:45Z', home: { name: 'Real Madrid', abbr: 'MAD', alt: ['Real Madrid'] }, away: { name: 'FC Bayern Munich', abbr: 'MUN', alt: ['Bayern'] } }),
    // El Real Madrid de fútbol el día antes: la de Jokubaitis es la de baloncesto
    gameOf('football', { id: 'laliga:9', leagueName: 'LaLiga', date: '2026-12-14T20:00Z', home: side('Real Madrid', 'Real Madrid', 'RMA'), away: side('Alavés', 'Alavés', 'ALA') })
  ];
  const r = linkTicket(t, games, +new Date('2026-12-15T10:00Z'));
  assert.deepStrictEqual(r.draft.legs.map(l => [l.ref?.match, l.ref?.key, l.ref?.out]), [
    ['cdr:1', 'moneyline|0||', 'b'], ['cdr:2', 'moneyline|0||', 'a'], ['el:3', 'player|Asistencias|rokas jokubaitis|4.5', 'over']]);
});

test('cupón de bet365: la cuota del bloque de «Crear apuesta» con el importe detrás, y lecturas que no cuadran', () => {
  const t = parseTicket(SLIP_CREAR_6_ZONAS, { slip: true });
  assert.strictEqual(t.kind, 'builder');
  assert.strictEqual(t.odds, 9.75);
  assert.strictEqual(t.stake, 5);
  assert.strictEqual(t.legs.length, 4);
  assert.strictEqual(slipOk(t), true);
  assert.strictEqual(slipOk(parseTicket(SLIP_DOBLE_SIN_ESTADISTICA)), false);
  // Una «Crear apuesta» con el importe sacado de las ganancias no basta: la selección de Ajax se había perdido
  assert.strictEqual(slipOk(parseTicket(SLIP_CREAR_AJAX_6)), false);
});

const test = require('node:test');
const assert = require('node:assert');
const { lastMoves, movesOf } = require('../services/odds/moves');
const { targetsOf, moveText, mentionsTeam, cleanWatch, cleanPrefs, isValue, urlOf, sureItems, settledItem, pushMax } = require('../services/bets/alerts');
const { cleanSub, failureOf } = require('../services/bets/push');

const prev = new Map([
  ['moneyline|0||\u0000a', { price: 2.1 }],
  ['moneyline|0||\u0000b', { price: 1.8 }],
  ['player|Puntos|jake laravia|14.5\u0000over', { price: 1.9 }],
  ['wmx|Algo raro|\u0000x', { price: 3 }],
  ['moneyline|0||\u0000x', { price: 12 }]
]);

test('histórico ligero: de cada cuota que ha cambiado en 24 h, sólo la de antes y la de ahora', () => {
  const now = Date.parse('2026-12-25T12:00:00Z'), row = (outcome_id, price, h, book = 'winamax') => ({ book, market_key: 'total|0||220.5', outcome_id, price, ts: now - h * 3600e3 });
  const out = lastMoves([
    row('over', 1.7, 60), row('over', 1.8, 30), row('over', 1.9, 5), row('over', 1.9, 1), // la repetida no es un cambio
    row('under', 2.1, 60), row('under', 2, 30), // cambió hace más de 24 h
    row('over', 1.85, 3, 'betway') // sin cambios
  ].sort((a, b) => a.ts - b.ts), now);
  assert.deepStrictEqual(out, [row('over', 1.8, 30), row('over', 1.9, 5)]);
});

test('movimientos: sólo los fuertes de mercados que se siguen, sin cuotas muy altas', () => {
  const m = movesOf(prev, [
    { market_key: 'moneyline|0||', outcome_id: 'a', price: 1.85, market: 'Ganador', outcome: 'UTAH' }, // −12 %
    { market_key: 'moneyline|0||', outcome_id: 'b', price: 1.85, market: 'Ganador', outcome: 'LAC' }, // +3 %: no
    { market_key: 'player|Puntos|jake laravia|14.5', outcome_id: 'over', price: 2.2, market: 'Puntos', outcome: 'Más' }, // +16 %
    { market_key: 'wmx|Algo raro|', outcome_id: 'x', price: 2, market: 'Raro', outcome: 'x' }, // mercado propio: no
    { market_key: 'moneyline|0||', outcome_id: 'x', price: 9, market: 'Ganador', outcome: 'Empate' }, // de 12: no
    { market_key: 'total|0||212.5', outcome_id: 'over', price: 1.5, market: 'Total', outcome: 'Más' } // sin lectura anterior: no
  ]);
  assert.deepStrictEqual(m.map(x => [x.market_key, x.outcome_id]), [['moneyline|0||', 'a'], ['player|Puntos|jake laravia|14.5', 'over']]);
  assert.ok(m[0].change < -0.1 && m[1].change > 0.1);
});

const match = { a: { name: 'Utah Jazz', code: 'UTAH' }, b: { name: 'LA Clippers', code: 'LAC' }, start: '2026-11-18T03:30:00Z', sport: 'basket' };
const drop = { market_key: 'moneyline|0||', outcome_id: 'a', market: 'Ganador', outcome: 'UTAH', from: 2.1, to: 1.85, change: -0.119 };

test('el partido de una apuesta se reconoce por nombre, abreviatura o apellido', () => {
  assert.ok(mentionsTeam('UTAH @ LAC', match.a) && mentionsTeam('UTAH @ LAC', match.b));
  assert.ok(mentionsTeam('Carlos Alcaraz vs Jannik Sinner', { name: 'Jannik Sinner', code: '' }));
  assert.ok(mentionsTeam('Alcaraz vs Sinner', { name: 'Jannik Sinner', code: '' }));
  assert.ok(!mentionsTeam('BOS @ NY', match.a));
});

test('a quién le importa: su apuesta, su cupón y sus favoritos; una vez por persona', () => {
  const t = targetsOf(match, [drop], {
    bets: [
      { user_id: 1, event: 'UTAH @ LAC', ref: { sport: 'basket', match: 'g1', key: 'moneyline|0||', out: 'a', start: '2026-11-18T03:30:00Z' } },
      { user_id: 2, event: 'BOS @ NY', ref: { sport: 'basket', match: 'g2', key: 'moneyline|0||', out: 'a', start: '2026-11-18T03:30:00Z' } }, // otro partido
      { user_id: 3, event: 'UTAH @ LAC', ref: { sport: 'basket', match: 'g1', key: 'moneyline|0||', out: 'b', start: '2026-11-18T03:30:00Z' } } // la otra selección
    ],
    watch: [{ user_id: 1, sport: 'basket', a: 'Utah Jazz', b: 'LA Clippers', key: 'moneyline|0||', out: 'a' }, { user_id: 4, sport: 'basket', a: 'Utah Jazz', b: 'LA Clippers', key: 'moneyline|0||', out: 'a', id: 'g1' }],
    favorites: [{ user_id: 5, sport: 'basket', name: 'LA Clippers' }, { user_id: 6, sport: 'football', name: 'LA Clippers' }]
  });
  assert.deepStrictEqual(t.map(x => [x.userId, x.why]), [['1', 'bet'], ['4', 'watch'], ['5', 'fav']]);
  assert.strictEqual(t[0].open.id, 'g1');
});

test('el texto dice cuánto ha cambiado y por qué te avisa', () => {
  const x = moveText(match, 'Winamax', { move: drop, why: 'bet' });
  assert.strictEqual(x.kind, 'drop');
  assert.match(x.title, /Cae UTAH: 2,10 → 1,85/);
  assert.match(x.body, /Winamax, −12 %\. Tienes una apuesta\./);
  const up = moveText(match, 'Betway', { move: { ...drop, from: 1.85, to: 2.1, change: 0.135 }, why: 'bet' });
  assert.match(up.body, /el mercado va en contra/);
});

test('cupón, preferencias y valor', () => {
  const w = cleanWatch([{ sport: 'basket', a: 'Utah Jazz', b: 'LA Clippers', key: 'moneyline|0||', out: 'a', id: 'g1', date: '2026-11-18T03:30:00Z' }, { sport: 'golf', a: 'x', b: 'y', key: 'k', out: 'a' }, { a: '', b: 'y' }]);
  assert.strictEqual(w.length, 1);
  assert.deepStrictEqual(cleanPrefs({ drop: false }), { drop: false, rise: true, value: true, news: true, sure: true, lines: true, chat: true, settled: true });
  assert.ok(isValue({ ev: 0.05, rel: { score: 60 }, price: 2 }, 'tennis'));
  assert.ok(isValue({ ev: 0.05, rel: 60, price: 1.5 }, 'tennis') && !isValue({ ev: 0.05, rel: 60, price: 1.45 }, 'tennis')); // la cuota mínima del tenis
  assert.ok(isValue({ ev: 0.05, rel: 60, price: 1.45 }, 'football'));
  assert.ok(!isValue({ ev: 0.05, rel: 60, price: 2 }, 'basket')); // en baloncesto, sólo las fuertes
  assert.ok(isValue({ ev: 0.09, rel: 70, price: 2 }, 'basket'));
});

test('suscripciones: sólo servicios de push de los navegadores', () => {
  const keys = { p256dh: 'B'.repeat(80), auth: 'a'.repeat(22) };
  assert.ok(cleanSub({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys }));
  assert.ok(cleanSub({ endpoint: 'https://web.push.apple.com/QWERTY123456', keys }));
  assert.strictEqual(cleanSub({ endpoint: 'https://bets:4003/internal/settings', keys }), null);
  assert.strictEqual(cleanSub({ endpoint: 'http://fcm.googleapis.com/fcm/send/abc', keys }), null);
  assert.strictEqual(cleanSub({ endpoint: 'https://fcm.googleapis.com.evil.com/x123456789', keys }), null);
});

test('push: el motivo del rechazo, de Apple (JSON) y de Google (texto), para la prueba de Tu cuenta y el registro', () => {
  // Así llegan los errores de web-push (WebPushError: statusCode, body)
  assert.deepStrictEqual(failureOf({ statusCode: 410, body: '{"reason":"Unregistered"}', message: 'Received unexpected response code' }), { status: 410, reason: 'Unregistered' });
  assert.deepStrictEqual(failureOf({ statusCode: 403, body: '{"reason":"BadJwtToken"}' }), { status: 403, reason: 'BadJwtToken' });
  assert.deepStrictEqual(failureOf({ statusCode: 403, body: 'the key in the authorization header does not correspond to the sender ID' }), { status: 403, reason: 'the key in the authorization header does not correspond to the sender ID' });
  // Sin respuesta del servicio (la red): el mensaje del error
  assert.deepStrictEqual(failureOf(new Error('getaddrinfo ENOTFOUND web.push.apple.com')), { status: 0, reason: 'getaddrinfo ENOTFOUND web.push.apple.com' });
});

test('la notificación lleva a la dirección del partido (la de src/lib/route.ts), con el día en España', () => {
  assert.strictEqual(urlOf(40, { sport: 'football', id: 'laliga:401882805', date: '2026-11-20T23:30Z' }), '/futbol/partido/laliga:401882805?dia=2026-11-21&aviso=40');
  assert.strictEqual(urlOf(7, { sport: 'basket', id: '401810123', date: '2026-11-21T01:00Z' }), '/baloncesto/partido/401810123?dia=2026-11-21&aviso=7');
  // Sin partido, o de LoL: la lista de su día
  assert.strictEqual(urlOf(8, { sport: 'tennis', date: '2026-11-21T10:00Z' }), '/tenis?dia=2026-11-21&aviso=8');
  // La cara de la notificación de valor: el tenista o el luchador de la selección, o el escudo en fútbol; la de ESPN, pequeña
  const { photoOf, iconOf } = require('../services/bets/alerts');
  assert.strictEqual(photoOf('tennis', { a: { id: '3623' }, b: { id: '9' } }, { who: 'a' }), 'https://a.espncdn.com/i/headshots/tennis/players/full/3623.png');
  assert.strictEqual(photoOf('mma', { a: { photo: 'https://a.espncdn.com/i/headshots/mma/players/full/1.png' }, b: {} }, { side: 'a' }), 'https://a.espncdn.com/i/headshots/mma/players/full/1.png');
  assert.strictEqual(photoOf('football', { home: { logo: 'L' }, away: { logo: 'V' } }, { side: 'b' }), 'V');
  assert.strictEqual(photoOf('football', { home: { logo: 'L' } }, { side: null }), null);
  assert.strictEqual(iconOf('https://a.espncdn.com/i/headshots/nba/players/full/1966.png'), 'https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/1966.png&w=192');
  assert.strictEqual(iconOf('http://x.com/a.png'), null);
  // Un aviso de valor lleva su línea: la ficha abre su análisis
  assert.strictEqual(urlOf(9, { sport: 'basket', id: '401810123', date: '2026-11-21T01:00Z', pick: { key: 'player|Puntos|nikola jokić|28.5', out: 'over' } }),
    '/baloncesto/partido/401810123?dia=2026-11-21&aviso=9&linea=player%7CPuntos%7Cnikola+joki%C4%87%7C28.5&lado=over');
  assert.strictEqual(urlOf(9, { sport: 'lol', id: '1129', date: '2026-11-21T10:00Z' }), '/lol?dia=2026-11-21&aviso=9');
  // Sin nada que abrir, o algo raro: la portada, como antes
  assert.strictEqual(urlOf(10, null), '/?aviso=10');
  assert.strictEqual(urlOf(11, { sport: 'x', id: '1' }), '/?aviso=11');
  assert.strictEqual(urlOf(12, { sport: 'mma', id: 'ufc:1/../x' }), '/mma/partido/ufc:1%2F..%2Fx?aviso=12');
});

test('surebets: un aviso por mercado, de más a menos beneficio, con coma y la pantalla de surebets', () => {
  const match = { a: { name: 'Real Madrid' }, b: { name: 'FC Barcelona' }, start: '2026-11-28T20:00:00Z', sport: 'football', league: 'LaLiga' };
  const legs = [{ label: 'Más de 2.5', book: 'Winamax', price: 2.1 }, { label: 'Menos de 2.5', book: 'Betway', price: 2.05 }];
  const list = sureItems([
    { match, arbs: [{ key: 'total|0||2.5', market: 'Total de goles', edge: 0.0368, check: true, legs }] },
    { match: { ...match, sport: 'tennis', league: '' }, arbs: [{ key: 'moneyline|0||', market: 'Ganador', edge: 0.012, check: false, legs }] },
    { match: { ...match, sport: 'x' }, arbs: [{ key: 'k', market: 'm', edge: 0.05, legs }] }, // deporte que no existe
    { match, arbs: [{ key: 'btts|0||', market: 'Ambos marcan', edge: 0.02, legs: [legs[0]] }] } // una sola selección
  ]);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].title, 'Surebet +3,7 %: Real Madrid - FC Barcelona');
  assert.match(list[0].body, /^Fútbol · LaLiga · Total de goles: Más de 2,5 a 2,10 en Winamax, Menos de 2,5 a 2,05 en Betway\. Es mucho/);
  assert.strictEqual(list[0].dedupe, 'sure|football|real madrid|fc barcelona|total|0||2.5');
  assert.strictEqual(list[1].sport, 'tennis');
  assert.strictEqual(urlOf(5, list[0].open), '/surebets?aviso=5');
});

test('han salido líneas: un aviso por tanda y deporte, con el partido si es uno', () => {
  const { linesItems } = require('../services/bets/alerts');
  const g = (a, b, id) => ({ id, sport: 'basket', start: '2026-12-04T01:00:00Z', a, b });
  const [two] = linesItems({ book: 'Betway', list: [g('Cleveland Cavaliers', 'Chicago Bulls', 'nba:1'), g('Utah Jazz', 'Portland Trail Blazers', 'nba:2')] });
  assert.strictEqual(two.title, 'Betway ha sacado líneas: Cleveland Cavaliers - Chicago Bulls y 1 más');
  assert.strictEqual(two.open.id, undefined);
  assert.strictEqual(linesItems({ book: 'Winamax', list: [g('Utah Jazz', 'Portland Trail Blazers', 'nba:2')] })[0].open.id, 'nba:2');
  assert.deepStrictEqual(linesItems({}), []);
});

test('línea rara: dice lo que tiene cada casa y lleva a su pantalla', () => {
  const { oddLineItems, urlOf } = require('../services/bets/alerts');
  const match = { a: { name: 'Cleveland Cavaliers' }, b: { name: 'Chicago Bulls' }, sport: 'basket', start: '2026-12-04T01:00:00Z' };
  const [x] = oddLineItems({ match, lines: [{ kind: 'line', id: 'player|Pts + Reb|josh giddey', market: 'Josh Giddey · Pts + Reb', gap: 10, lines: [{ book: 'Winamax', line: 20.5 }, { book: 'Betway', line: 30.5 }] }] });
  assert.match(x.body, /Winamax 20,5, Betway 30,5/);
  assert.strictEqual(urlOf(7, x.open), '/lineas-raras?aviso=7');
  assert.deepStrictEqual(oddLineItems({ match, lines: [{}] }), []);
});

test('apuesta resuelta: qué dice, sin dinero, y adónde lleva', () => {
  const bet = { id: 7, sport: 'basket', status: 'won', market: 'Puntos', selection: 'Luka Doncic más de 24.5', event: 'Lakers - Mavs', stake: 10, odds: 1.9 };
  const it = settledItem(bet);
  assert.equal(it.title, 'Apuesta ganada: Luka Doncic más de 24,5');
  assert.ok(!/10|€/.test(it.title + it.body));
  assert.equal(urlOf(3, it.open), '/baloncesto/apuestas?aviso=3');
  assert.equal(settledItem({ ...bet, status: 'pending' }), null);
  assert.match(settledItem({ ...bet, sport: 'mix', status: 'lost', legs: [bet, bet] }).title, /perdida: combinada de 2/);
});

test('cada tipo tiene su tope: las líneas nuevas no dejan sin avisos a lo demás', () => {
  assert.ok(pushMax('lines') < pushMax('settled') && pushMax('value') > 0);
});

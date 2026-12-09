// Vigilancia del modelo (server/services/bets/model-watch.js): qué se avisa y qué no
const test = require('node:test');
const assert = require('node:assert');
const { checks } = require('../services/bets/model-watch');

const calm = { group: 'basket_player', n: 0, nm: 0, mm: 0, d: 0, dv: null, b28: null, b7: null, clvN: 0, clv: 0, stuck: 0, recentDone: 0, unk7: 0, done7: 0 };
const ids = r => r.map(x => x.id).sort();

test('nada raro, ningún aviso', () => {
  const g = { ...calm, n: 1000, nm: 1000, mm: 300, d: -2, dv: 40, b28: { n: 1000, y: 520, p: 515, v: 245, m: 300 }, b7: { n: 200, y: 101, p: 103, v: 49, m: 60 }, clvN: 300, clv: 3, recentDone: 400 };
  assert.deepStrictEqual(checks({ groups: [g], feed: [{ sport: 'basket', recent: 300, before: 900 }], lastTuning: '2026-12-09', today: '2026-12-09' }), []);
});

test('acierta peor que la casa, con significación', () => {
  // 0,01 de pérdida peor por línea, con poca dispersión entre partidos (t = 8 / √1,28 ≈ 7)
  const g = { ...calm, n: 800, nm: 800, mm: 200, d: 8, dv: 800 * 0.04 * 0.04 };
  assert.deepStrictEqual(ids(checks({ groups: [g] })), ['worse|basket_player']);
  // Lo mismo con mucha dispersión no es significativo
  assert.deepStrictEqual(checks({ groups: [{ ...g, dv: 800 * 0.5 }] }), []);
  // Ni con pocos partidos, aunque sean muchas líneas
  assert.deepStrictEqual(checks({ groups: [{ ...g, mm: 12 }] }), []);
});

test('descalibrado en 28 días, y una rotura de golpe en 7', () => {
  const b28 = { n: 600, y: 240, p: 330, v: 148, m: 200 }; // dice 55 %, acierta 40 %
  assert.deepStrictEqual(ids(checks({ groups: [{ ...calm, b28, b7: { n: 100, y: 40, p: 55, v: 24, m: 30 } }] })), ['bias|basket_player|28']);
  const b7 = { n: 150, y: 20, p: 80, v: 37, m: 40 }; // en 7 días: dice 53 %, acierta 13 %
  assert.deepStrictEqual(ids(checks({ groups: [{ ...calm, b28: { n: 600, y: 300, p: 310, v: 148, m: 200 }, b7 }] })), ['bias|basket_player|7']);
  // Con pocas líneas, nada
  assert.deepStrictEqual(checks({ groups: [{ ...calm, b7: { n: 30, y: 2, p: 16, v: 7, m: 10 } }] }), []);
});

test('la varianza de la pérdida por partido (dvOf)', () => {
  const { dvOf } = require('../services/bets/model-watch');
  // Dos partidos: uno con 2 líneas que suman 0,4 y otro con 2 que suman −0,2; media 0,05 por línea → desvíos 0,3 y −0,3
  assert.ok(Math.abs(dvOf({ d: 0.2, nm: 4, dd: 0.16 + 0.04, dn: 0.4 * 2 - 0.2 * 2, nn: 8 }) - 0.18) < 1e-12);
});

test('cuotas en contra, sin resolver y sin poder resolver', () => {
  const r = checks({ groups: [{ ...calm, group: 'fb_match', clvN: 150, clv: -6, stuck: 60, recentDone: 40, unk7: 30, done7: 60 }] });
  assert.deepStrictEqual(ids(r), ['clv|fb_match', 'stuck|fb_match', 'unknown|fb_match']);
  assert.match(r.find(x => x.id === 'clv|fb_match').title, /Fútbol · partido/);
});

test('un deporte que deja de guardar líneas y el reajuste parado', () => {
  const r = checks({ feed: [{ sport: 'football', recent: 0, before: 120 }, { sport: 'tennis', recent: 0, before: 10 }], lastTuning: '2026-12-06', today: '2026-12-09' });
  assert.deepStrictEqual(ids(r), ['feed|football', 'tuning']);
  assert.deepStrictEqual(checks({ lastTuning: '2026-12-08', today: '2026-12-09' }), []);
});

test('los «más» y los «menos» de una parte van por separado, con su nombre', () => {
  const { nameOf } = require('../services/bets/model-watch');
  assert.strictEqual(nameOf('basket_team|over'), 'Baloncesto · totales y puntos de equipo (más)');
  assert.strictEqual(nameOf('fb_match'), 'Fútbol · partido');
  const r = checks({ groups: [{ ...calm, group: 'basket_team|over', b28: { n: 3000, y: 1380, p: 1500, v: 750, m: 600 } }] });
  assert.deepStrictEqual(ids(r), ['bias|basket_team|over|28']);
  assert.match(r[0].title, /\(más\): acierta menos/);
});

test('las líneas de un mismo partido no cuentan como independientes', () => {
  // Los totales de equipo de noviembre de 2026: 6.282 «más» (46 % diciendo 50 %) de unos 120 partidos con su escalera. Cada partido
  // sale entero arriba o abajo: la varianza es la de los partidos (unas 35 líneas cada uno), no la de las líneas, y no hay aviso
  const lineas = { n: 6282, y: 2883, p: 3160, v: 1570, m: 6282 };
  assert.strictEqual(ids(checks({ groups: [{ ...calm, group: 'basket_team|over', b28: lineas }] }))[0], 'bias|basket_team|over|28');
  const partidos = { ...lineas, v: 120 * (35 * 0.5) ** 2, m: 120 };
  assert.deepStrictEqual(checks({ groups: [{ ...calm, group: 'basket_team|over', b28: partidos }] }), []);
});

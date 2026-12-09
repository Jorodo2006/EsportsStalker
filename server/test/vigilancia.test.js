// Vigilancia del modelo (server/services/bets/model-watch.js): qué se avisa y qué no
const test = require('node:test');
const assert = require('node:assert');
const { checks } = require('../services/bets/model-watch');

const calm = { group: 'basket_player', n: 0, nm: 0, d: 0, d2: null, b28: null, b7: null, clvN: 0, clv: 0, stuck: 0, recentDone: 0, unk7: 0, done7: 0 };
const ids = r => r.map(x => x.id).sort();

test('nada raro, ningún aviso', () => {
  const g = { ...calm, n: 1000, nm: 1000, d: -2, d2: 40, b28: { n: 1000, y: 520, p: 515, v: 245 }, b7: { n: 200, y: 101, p: 103, v: 49 }, clvN: 300, clv: 3, recentDone: 400 };
  assert.deepStrictEqual(checks({ groups: [g], feed: [{ sport: 'basket', recent: 300, before: 900 }], lastTuning: '2026-12-09', today: '2026-12-09' }), []);
});

test('acierta peor que la casa, con significación', () => {
  // 0,01 de pérdida peor por línea, con poca dispersión
  const g = { ...calm, n: 800, nm: 800, d: 8, d2: 800 * (0.01 * 0.01 + 0.04 * 0.04) };
  assert.deepStrictEqual(ids(checks({ groups: [g] })), ['worse|basket_player']);
  // Lo mismo con mucha dispersión no es significativo
  assert.deepStrictEqual(checks({ groups: [{ ...g, d2: 800 * 0.5 }] }), []);
});

test('descalibrado en 28 días, y una rotura de golpe en 7', () => {
  const b28 = { n: 600, y: 240, p: 330, v: 148 }; // dice 55 %, acierta 40 %
  assert.deepStrictEqual(ids(checks({ groups: [{ ...calm, b28, b7: { n: 100, y: 40, p: 55, v: 24 } }] })), ['bias|basket_player|28']);
  const b7 = { n: 150, y: 20, p: 80, v: 37 }; // en 7 días: dice 53 %, acierta 13 %
  assert.deepStrictEqual(ids(checks({ groups: [{ ...calm, b28: { n: 600, y: 300, p: 310, v: 148 }, b7 }] })), ['bias|basket_player|7']);
  // Con pocas líneas, nada
  assert.deepStrictEqual(checks({ groups: [{ ...calm, b7: { n: 30, y: 2, p: 16, v: 7 } }] }), []);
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
  // Los totales de equipo de noviembre de 2026: los «más» aciertan el 46 % diciendo 50 %
  const r = checks({ groups: [{ ...calm, group: 'basket_team|over', b28: { n: 6282, y: 2883, p: 3160, v: 1570 } }] });
  assert.deepStrictEqual(ids(r), ['bias|basket_team|over|28']);
  assert.match(r[0].title, /\(más\): acierta menos/);
});

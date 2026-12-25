// Foco de las recomendaciones (server/shared/focus.js): qué foco vale cada semana, lo que se guarda y qué sale arriba con cada uno
const test = require('node:test');
const assert = require('node:assert');
const { focusAt, cleanFocus, rules, mondayOf } = require('../shared/focus');

test('el foco vale desde su lunes hasta que otro lo cambia; sin ninguno, Equilibrado', () => {
  const plan = { '2026-12-14': 'hit', '2026-12-21': 'value' };
  assert.strictEqual(focusAt(plan, '2026-12-13'), 'balanced'); // domingo de antes
  assert.strictEqual(focusAt(plan, '2026-12-18'), 'hit');
  assert.strictEqual(focusAt(plan, '2026-12-21'), 'value'); // el lunes ya vale el nuevo
  assert.strictEqual(focusAt(plan, '2027-01-05'), 'value');
  assert.strictEqual(focusAt({}, '2026-12-18'), 'balanced');
  assert.strictEqual(mondayOf('2026-12-20'), '2026-12-14');
});

test('sólo se guardan lunes con un foco conocido', () => {
  assert.deepStrictEqual(cleanFocus({ '2026-12-21': 'hit', '2026-12-22': 'value', '2026-12-28': 'otro', x: 'hit' }), { '2026-12-21': 'hit' });
  assert.deepStrictEqual(cleanFocus('hit'), {});
  assert.deepStrictEqual(cleanFocus(null), {});
});

// Tres líneas: la más probable paga poco, otra con valor y probabilidad media, y una mezcla
const lines = [
  { id: 'segura', p: 0.78, ev: -0.04, rel: { score: 70 } },
  { id: 'valor', p: 0.48, ev: 0.06, rel: { score: 62 } },
  { id: 'media', p: 0.64, ev: 0.0, rel: { score: 60 } }
];
const topWith = focus => { const R = rules(focus); return lines.filter(q => q.p >= R.minP).sort((a, b) => R.score(b) - R.score(a)).find(R.topOk)?.id ?? null; };

test('cada foco elige una mejor opción distinta', () => {
  assert.strictEqual(topWith('balanced'), 'segura');
  assert.strictEqual(topWith('hit'), 'segura');
  assert.strictEqual(topWith('value'), 'valor');
});

test('con «Más beneficio» no sale arriba nada sin valor, aunque sea muy probable', () => {
  const R = rules('value');
  assert.strictEqual(R.topOk(lines[0]), false);
  assert.strictEqual(R.topOk({ p: 0.5, ev: 0.03, rel: { score: 50 } }), false); // valor, pero fiabilidad baja
});

test('con «Más acierto» las listas van de más a menos probable y con Equilibrado, de más valor', () => {
  assert.deepStrictEqual([...lines].sort(rules('hit').easyOrder).map(q => q.id), ['segura', 'media', 'valor']);
  assert.deepStrictEqual([...lines].sort(rules('balanced').easyOrder).map(q => q.id), ['valor', 'media', 'segura']);
});

test('MMA: Equilibrado deja la mejor opción como estaba y «Más beneficio» la cambia o la deja vacía', () => {
  const M = require('../services/mma/model');
  const { buildPicks } = require('../services/mma/picks');
  const fight = { id: 'ufc:1', org: 'ufc', state: 'pre', rounds: 3, a: { name: 'Ilia Topuria', alt: ['Topuria'] }, b: { name: 'Max Holloway', alt: ['Holloway'] } };
  const pred = M.predict({ elo: 1650, fights: 12, record: '' }, { elo: 1500, fights: 12, record: '' }, { org: 'ufc', rounds: 3 });
  const o = (id, label, prices) => ({ id, label, prices });
  const odds = { sources: { winamax: { ts: Date.now() } }, markets: [
    { key: 'moneyline|0||', group: 'Ganador', period: 0, line: null, outcomes: [o('a', 'Ilia Topuria', { winamax: 1.4 }), o('b', 'Max Holloway', { winamax: 3.1 })] },
    { key: 'distance|0||', group: 'El combate llega a decisión', period: 0, line: null, outcomes: [o('yes', 'Sí', { winamax: 2.1 }), o('no', 'No', { winamax: 1.7 })] }
  ] };
  const before = buildPicks(fight, pred, odds), same = buildPicks(fight, pred, odds, 'balanced'), value = buildPicks(fight, pred, odds, 'value');
  assert.strictEqual(same.top?.id, before.top?.id);
  assert.ok(value.top == null || (value.top.ev >= 0.02 && value.top.rel.score >= 55));
});

test('recomendaciones del día: sólo con valor positivo, y ninguna si no hay', () => {
  const { bestValue } = require('../shared/focus');
  const score = rules('balanced').score;
  const q = (id, p, ev) => ({ id, p, ev, rel: { score: 70 } });
  // La más probable paga poco: no sale; de las que tienen valor, la de más puntuación
  assert.strictEqual(bestValue([q('segura', 0.8, -0.03), q('media', 0.55, 0.02), q('difícil', 0.35, 0.04)], score).id, 'media');
  assert.strictEqual(bestValue([q('segura', 0.8, -0.009), q('cero', 0.7, 0), q('casi', 0.7, 0.002)], score), null);
  // Una muy improbable no es una recomendación del día por mucho valor que diga
  assert.strictEqual(bestValue([q('lotería', 0.1, 0.3)], score), null);
});

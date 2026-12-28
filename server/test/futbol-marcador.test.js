// Goles, tanda, ida y puestos de un partido de fútbol (services/football/marcador.js), con la forma de las respuestas de ESPN. Sin red
const test = require('node:test');
const assert = require('node:assert/strict');
const { stageOf, statusOf, incidents, firstLeg, ranksOf } = require('../services/football/marcador');

const d = (text, minute, team, player, o = {}) => ({
  type: { text }, clock: { displayValue: minute }, team: { id: team }, athletesInvolved: player ? [{ displayName: player }] : [],
  scoringPlay: false, redCard: false, yellowCard: false, penaltyKick: false, ownGoal: false, shootout: false, ...o
});

test('Roma - Juventus 0-3: el penalti marcado también es un gol', () => {
  const r = incidents({ details: [d('Goal', "18'", '111', 'Randal Kolo Muani', { scoringPlay: true }), d('Penalty - Scored', "42'", '111', 'Dusan Vlahovic', { scoringPlay: true, penaltyKick: true }),
    d('Goal - Header', "79'", '111', 'Francisco Conceição', { scoringPlay: true })] });
  assert.deepEqual(r.map(e => [e.kind, e.minute, e.team]), [['goal', "18'", '111'], ['penalty', "42'", '111'], ['goal', "79'", '111']]);
});

test('en propia puerta cuenta para el equipo que suma; la tanda y los fallados no son goles', () => {
  const r = incidents({ details: [d('Own Goal', "17'", '97', 'Un defensa', { scoringPlay: true, ownGoal: true }), d('Penalty - Scored', "120'", '89', 'Uno', { scoringPlay: true, penaltyKick: true, shootout: true }),
    d('Penalty - Saved', "60'", '89', 'Otro', { penaltyKick: true }), d('Red Card', "70'", '89', 'Tercero', { redCard: true }), d('Yellow Card', "71'", '89', 'Cuarto', { yellowCard: true })] });
  assert.deepEqual(r.map(e => e.kind), ['owngoal', 'red', 'yellow']);
  assert.equal(r[0].team, '97');
});

test('fase y estados', () => {
  assert.deepEqual(['regular-season', '2026-27-laliga', 'round-of-16', 'second-round'].map(stageOf), ['', '', 'Octavos de final', '2.ª ronda']);
  const st = (name, state, displayClock) => statusOf({ displayClock, type: { name, state } });
  assert.deepEqual([st('STATUS_FINAL_PEN', 'post'), st('STATUS_FINAL_AET', 'post'), st('STATUS_SHOOTOUT', 'in'), st('STATUS_EXTRA_TIME', 'in', "105'"), st('STATUS_POSTPONED', 'post'), st('STATUS_ABANDONED', 'post')],
    ['Final (penaltis)', 'Final (prórroga)', 'Penaltis', "Prórroga 105'", 'Aplazado', 'Suspendido']);
});

// Bayern 1-1 PSG, vuelta de la semifinal: 5-6 en el global
const leg2 = (state, o = {}) => ({
  id: '401862895', leg: { value: 2 }, status: { type: { state } }, series: [{ events: [{ id: '401862893' }, { id: '401862895' }] }],
  competitors: [{ homeAway: 'home', team: { id: '132' }, score: '1', aggregateScore: 5 }, { homeAway: 'away', team: { id: '160' }, score: '1', aggregateScore: 6 }], ...o
});
const past = (id, score) => ({ id, score });

test('la ida: del global al terminar y, antes, del partido de ida', () => {
  assert.deepEqual(firstLeg(leg2('post'), {}), [4, 5]);
  assert.deepEqual(firstLeg(leg2('in'), { 132: [past('9', '3-0'), past('401862893', '4-5')] }), [4, 5]);
  assert.deepEqual(firstLeg(leg2('pre'), { 160: [past('401862893', '5-4')] }), [4, 5]);
});

test('sin ida que se pueda saber, nada', () => {
  assert.equal(firstLeg(leg2('in'), {}), null);
  assert.equal(firstLeg(leg2('post', { leg: { value: 1 } }), {}), null);
  assert.equal(firstLeg({ competitors: [] }, {}), null);
});

test('el puesto sale de la clasificación de la propia ficha', () => {
  const entry = (id, rank) => ({ id, stats: [{ name: 'points', value: 40 }, { name: 'rank', value: rank }] });
  assert.deepEqual(ranksOf({ groups: [{ standings: { entries: [entry('112', 1), entry('104', 4), entry('111', 6)] } }] }, ['104', '111']), { 104: 4, 111: 6 });
  assert.deepEqual(ranksOf(undefined, ['104']), {});
});

'use strict';
// Lo que aprende el lector de tickets (services/bets/learn.js): la forma de un texto, sin el jugador, el equipo ni el número
const test = require('node:test');
const assert = require('node:assert');
const L = require('../services/bets/learn');
const { gameOf, linkTicket, parseTicket } = require('../services/bets/ticket');

const now = Date.parse('2026-12-22T17:00:00Z');
const F = (id, home, away) => gameOf('football', { id, date: '2026-12-22T20:00Z', leagueName: 'x', home, away });
const INTER = F('1', { name: 'Internazionale', short: 'Inter', alts: ['Inter Milan'] }, { name: 'Lazio' });
const MADRID = F('2', { name: 'Real Madrid' }, { name: 'Getafe' });
const learnt = (text, sub, means, G = INTER) => ({ kind: 'market', sport: G.sport, pattern: L.lookAt(text, sub, G).pattern, means });

test('un mercado enseñado con un jugador vale para otro jugador, otro número y otro partido', () => {
  const r = learnt('Ivan Provedel: 3+ intervenciones', 'Intervenciones del guardameta', 'p_saves');
  assert.ok(!/provedel|3/.test(r.pattern));
  const got = L.recall([r], 'Thibaut Courtois: 5+ intervenciones', 'Intervenciones del guardameta', MADRID);
  assert.deepStrictEqual([got.key, got.out, got.selection], ['wmx|Realiza 5 o más paradas|', 'yes', 'Thibaut Courtois']);
  assert.strictEqual(L.recall([r], 'Thibaut Courtois: 5+ pases', 'Pases', MADRID), null);
});
test('un mercado de equipo enseñado con uno vale para el otro, con su lado', () => {
  const r = learnt('Lazio - Más de 11.5 disparos totales', '', 'shots');
  const got = L.recall([r], 'Inter - Menos de 9.5 disparos totales', '', INTER);
  assert.deepStrictEqual([got.key, got.out], ['team_shots|0|a|9.5', 'under']);
});
test('no se aprende de un texto que no dice de qué es', () => {
  assert.strictEqual(L.teachable(L.lookAt('Más de 2.5', '', INTER).pattern), false);
  assert.strictEqual(L.teachable(L.lookAt('Ivan Provedel: 3+ intervenciones', '', INTER).pattern), true);
});
test('si al texto le falta lo que pide ese mercado, se dice qué falta', () => {
  assert.deepStrictEqual(L.readAs('p_saves', L.lookAt('Más de 2.5 intervenciones', '', INTER), INTER), { missing: 'el nombre del jugador' });
});
test('de una corrección se saca qué era', () => {
  const seen = L.lookAt('Ivan Provedel: 3+ intervenciones', '', INTER);
  assert.strictEqual(L.meaningOf(seen, INTER, { key: 'wmx|Realiza 3 o más paradas|', out: 'yes', selection: 'Ivan Provedel' }), 'p_saves');
  assert.strictEqual(L.meaningOf(seen, INTER, { key: 'moneyline|0||', out: 'a', selection: 'Inter' }), null);
});
test('el nombre que da la casa a un equipo se aprende y sirve para encontrar su partido', () => {
  const G = F('3', { name: 'Wolverhampton Wanderers' }, { name: 'Sunderland' });
  const names = L.teamsOf('Lobos v Sunderland 2.10', G);
  assert.deepStrictEqual(names, [{ pattern: 'lobos', means: 'Wolverhampton Wanderers' }]);
  const rules = names.map(x => ({ kind: 'team', sport: 'football', ...x }));
  const t = () => parseTicket('O) Selecciones\nMostrar opciones\nCREAR APUESTA\nX Lobos v Everton 3.00\nx O Lobos: 5+ córners\nEquipo local - Córners\nx O Más de 2.5\nTotal de goles\nApostar 10,00€', { now });
  const next = F('4', { name: 'Wolverhampton Wanderers' }, { name: 'Everton' });
  assert.strictEqual(linkTicket(t(), L.withTeams([next, INTER], rules), now, rules).draft.legs[0].ref?.key, 'team_corners|0|a|4.5');
});
test('que el modelo no la calcula también se aprende: no se adivina otra cosa y no se vuelve a preguntar qué es', () => {
  const r = learnt('Alessandro Bastoni: 60+ pases', 'Pases del jugador', L.NONE);
  assert.strictEqual(L.recall([r], 'Nicolo Barella: 50+ pases', 'Pases del jugador', INTER), null);
  const t = parseTicket('O) Selecciones\nMostrar opciones\nCREAR APUESTA\nX Inter de Milán v Lazio 3.00\nx O Nicolo Barella: 50+ pases\nPases del jugador\nx O Más de 2.5\nTotal de goles\nApostar 10,00€', { now });
  const out = linkTicket(t, [INTER], now, [r]);
  assert.deepStrictEqual(out.legs.map(l => !!l.none), [true, false]);
});

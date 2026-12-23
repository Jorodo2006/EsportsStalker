'use strict';
// Las estadísticas que sólo se calculan para «Valorar una combinada» (services/football/ticket-stats.js)
const test = require('node:test');
const assert = require('node:assert');
const S = require('../services/football/ticket-stats');
const { samePlayer } = require('../services/football/picks');

// Liga de mentira: 1 remata mucho y 2 poco. t: [id, …, córneres, remates, a puerta, amarillas, rojas, faltas]; p: [id, nombre, equipo, titular, remates, a puerta, goles, asist., …]
const shots = { 1: 18, 2: 7, 3: 12, 4: 12 };
const rows = [];
for (let r = 0; r < 10; r++) for (const [h, a] of [['1', '3'], ['2', '4'], ['1', '4'], ['3', '2'], ['4', '3']]) {
  const t = id => [id, 0, 0, 5, shots[id], Math.round(shots[id] / 3), 2, 0, 12];
  const p = [h, a].flatMap(id => Array.from({ length: 11 }, (_, i) => [`${id}-${i}`, `Jugador ${'ABCDEFGHIJK'[i].repeat(4)}de${'xabcd'[id]}`, id, 1, i === 0 ? 3 : 1, 0, i === 0 && r % 2 ? 1 : 0, 0, 1, 1, i === 5 && r % 3 === 0 ? 1 : 0, 0]));
  rows.push({ t: [t(h), t(a)], p });
}
const m = { home: { id: '1', name: 'Uno' }, away: { id: '2', name: 'Dos' } };
const price = (key, out, selection = '') => S.ticketStatPicks(m, [rows], [{ key, out, selection, odds: 2 }], samePlayer)[0];

test('el que más remata tiene más probabilidad, y más y menos suman 1', () => {
  assert.ok(price('team_shots|0|a|11.5', 'over').p > price('team_shots|0|b|11.5', 'over').p + 0.2);
  assert.ok(Math.abs(price('shots|0||24.5', 'over').p + price('shots|0||24.5', 'under').p - 1) < 1e-6);
});
test('las paradas del portero salen de lo que tira el rival', () => {
  const him = price('wmx|Realiza 3 o más paradas|', 'yes', 'Jugador AAAAdeb'), other = price('wmx|Realiza 3 o más paradas|', 'yes', 'Jugador AAAAdea');
  assert.ok(him.p > other.p);
});
test('un goleador pasa por encima de quien no marca, y nunca por encima de lo que ha hecho', () => {
  const a = price('wmx|Goleador|', 'yes', 'Jugador AAAAdea'), b = price('wmx|Goleador|', 'yes', 'Jugador BBBBdea');
  assert.ok(a.p > b.p && a.p < 0.6);
  assert.ok(a.rel.score < 55); // nunca puede salir «Buena»
});
test('lo que no se puede calcular no sale: por mitades, línea redonda o un jugador que no está', () => {
  for (const x of [price('team_shots|1|a|5.5', 'over'), price('shots|0||24', 'over'), price('wmx|Goleador|', 'yes', 'Nadie Conocido')]) assert.strictEqual(x, undefined);
});

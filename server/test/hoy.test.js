'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesOf, factOf, pageOf, sitemapOf, baseOf } = require('../services/gateway/hoy');

const g = (id, o = {}) => ({ id, league: 'nba', date: '2026-12-22T19:00Z', state: 'pre', home: { id: '1', name: 'Local', record: '20-8' }, away: { id: '2', name: 'Visitante', record: '18-9' }, ...o });
const day = sports => ({ day: '2026-12-22', label: 'hoy', sports });

test('matchesOf: cada deporte en la misma forma y por hora; lo cancelado o a medias, fuera', () => {
  assert.deepEqual(matchesOf('basket', [g('nba:2', { state: 'post', home: { name: 'A', score: '101' }, away: { name: 'B', score: '99' } }), g('nba:1', { date: '2026-12-22T01:00Z' })]).map(m => [m.id, m.group, m.score]),
    [['nba:1', 'NBA', ''], ['nba:2', 'NBA', '101-99']]);
  assert.deepEqual(matchesOf('tennis', [{ id: 'atp:1', date: '2026-12-22T10:00Z', state: 'in', tournament: 'París', a: { name: 'X', setWins: [true, false] }, b: { name: 'Y', setWins: [false, true] } }])[0].score, '1-1');
  assert.equal(matchesOf('mma', [{ id: 'ufc:1', date: '2026-12-22T10:00Z', state: 'pre', cancelled: true, a: { name: 'X' }, b: { name: 'Y' } }]).length, 0);
  assert.equal(matchesOf('football', [{ id: 'x', date: 'nada', home: { name: 'A' }, away: { name: 'B' } }]).length, 0);
  assert.deepEqual(matchesOf('football', undefined), []);
});

test('factOf: primero quien vuelve tras más partidos; si no, el mejor cruce; y nada si no hay de qué hablar', () => {
  const backs = [{ game: 'nba:1', name: 'Fulano', teamId: '2', missed: 9 }, { game: 'nba:1', name: 'Mengano', teamId: '1', missed: 4 }, { game: 'nba:9', name: 'Otro', teamId: '1', missed: 40 }];
  const f = factOf({ basket: [g('nba:1')], backs, now: Date.parse('2026-12-22T10:00Z') });
  assert.match(f.title, /Fulano puede volver tras 9/);
  assert.match(f.text, /el Visitante contra Local, hoy a las 20:00/);
  assert.match(factOf({ basket: [g('nba:1', { date: '2026-12-23T00:00Z' })], now: Date.parse('2026-12-22T10:00Z') }).text, /mañana a las 01:00/);
  assert.match(factOf({ basket: [g('nba:1')] }).title, /mejor balance/);
  assert.equal(factOf({ basket: [g('nbl:1', { league: 'nbl', home: { name: 'A', record: '19-1' } }), g('nba:1')] }).id, 'nba:1');
  assert.equal(factOf({ basket: [g('nba:1', { state: 'post' })] }), null);
  assert.equal(factOf({ basket: [g('nba:1', { home: { name: 'A', record: '3-1' }, away: { name: 'B', record: '4-0' } })] }), null);
});

test('pageOf: enlaces con su día, los avisos de juego y nada sin escapar', () => {
  const html = pageOf({ days: [day({ basket: matchesOf('basket', [g('nba:1', { home: { name: '<script>alert(1)</script>' } })]) })], fact: null, base: 'https://ejemplo.es' });
  assert.ok(html.includes('href="/baloncesto/partido/nba:1?dia=2026-12-22"'));
  assert.ok(!html.includes('<script'));
  assert.match(html, /\+18/);
  assert.match(html, /juegoseguro\.es/);
  assert.match(html, /1 partido de baloncesto/);
  assert.ok(html.includes('rel="canonical" href="https://ejemplo.es/partidos-hoy"'));
});

test('pageOf: un día sin partidos lo dice, y más de 40 enlaza al resto', () => {
  assert.match(pageOf({ days: [day({})], fact: null }), /Hoy no hay partidos/);
  const many = Array.from({ length: 45 }, (_, i) => ({ id: `atp:${i}`, date: '2026-12-22T10:00Z', state: 'pre', group: 'París', a: 'X', b: 'Y', score: '' }));
  assert.match(pageOf({ days: [day({ tennis: many })], fact: null }), /Ver los 45 de tenis/);
});

test('sitemap y PUBLIC_URL', () => {
  assert.ok(sitemapOf('https://ejemplo.es').includes('<loc>https://ejemplo.es/partidos-hoy</loc>'));
  assert.equal(baseOf({ PUBLIC_URL: 'https://ejemplo.es/algo' }), 'https://ejemplo.es');
  assert.equal(baseOf({}), '');
});

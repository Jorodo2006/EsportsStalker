'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { clean, stateOf } = require('../services/bets/combos');
const { linkText } = require('../services/bets/ticket');

const NOW = Date.parse('2026-12-22T12:00:00Z');
const leg = (o = {}) => ({ sport: 'football', match: '1', key: 'total|0||2.5', out: 'over', selection: 'Más de 2,5', start: '2026-12-22T20:00:00Z', event: 'A - B', title: 't', p: 0.5, rel: 70, odds: 1.9, ...o });
const body = (o = {}) => ({ book: 'Winamax', kind: 'combo', level: 'good', p: 0.3, low: 0.2, high: 0.4, product: 0.25, odds: 3.8, legs: [leg(), leg({ key: 'btts|0||', out: 'yes' })], ...o });

test('valoración: se guarda lo justo, sin nada de quién la hizo', () => {
  const c = clean(body({ user: 'x', stake: 50, image: 'data:' }), NOW);
  assert.strictEqual(c.linked, true);
  assert.deepStrictEqual(Object.keys(c).sort(), ['book', 'digest', 'high', 'kind', 'legs', 'level', 'linked', 'low', 'odds', 'p', 'product', 'starts']);
  // Las mismas selecciones en otro orden son la misma valoración; con otra cuota, no
  assert.strictEqual(clean(body({ legs: [...body().legs].reverse() }), NOW).digest, c.digest);
  assert.notStrictEqual(clean(body({ odds: 4 }), NOW).digest, c.digest);
});
test('valoración: ni partidos empezados, ni una sola selección, ni probabilidades raras', () => {
  assert.strictEqual(clean(body({ legs: [leg(), leg({ start: '2026-12-22T11:00:00Z' })] }), NOW), null);
  assert.strictEqual(clean(body({ legs: [leg()] }), NOW), null);
  assert.strictEqual(clean(body({ p: 1.2 }), NOW), null);
  assert.strictEqual(clean(body({ level: 'otra' }), NOW), null);
});
test('valoración: cómo queda según sus selecciones', () => {
  const s = (...x) => stateOf(x.map(status => ({ status })));
  assert.strictEqual(s('won', 'won'), 'won');
  assert.strictEqual(s('won', 'pending'), 'pending');
  assert.strictEqual(s('lost', 'pending'), 'lost');
  assert.strictEqual(s('won', 'void'), 'void');
});
test('una selección escrita a mano se enlaza al partido elegido', () => {
  const G = { sport: 'football', id: '9', event: 'Liverpool - Arsenal', league: 'Premier', start: '2026-12-22T20:00:00Z', a: { name: 'Liverpool', alt: [] }, b: { name: 'Arsenal', alt: [] } };
  assert.deepStrictEqual(linkText('Más de 2,5 goles', { id: '9' }, [G]).ref, { sport: 'football', match: '9', key: 'total|0||2.5', out: 'over', start: G.start });
  assert.strictEqual(linkText('algo que no existe', { id: '9' }, [G]), null);
  assert.strictEqual(linkText('Más de 2,5 goles', { event: 'Otro - Partido' }, [G]), null);
});
test('baloncesto escrito a mano: el «más de» de un jugador no es el total del partido', () => {
  const G = { sport: 'basket', id: '3', event: 'PAR @ HTA', league: 'Euroliga', start: '2026-12-22T20:00:00Z', a: { name: 'Paris Basketball', alt: ['Paris'] }, b: { name: 'Hapoel Tel Aviv', alt: [] } };
  const key = s => { const r = linkText(s, { id: '3' }, [G]); return r && `${r.ref.key} ${r.ref.out}`; };
  assert.strictEqual(key('Elijah Bryant - Más de 14,5 puntos'), 'player|Puntos|elijah bryant|14.5 over');
  assert.strictEqual(key('Elijah Bryant menos de 4,5 rebotes'), 'player|Rebotes|elijah bryant|4.5 under');
  assert.strictEqual(key('Más de 170,5 puntos'), 'total|0||170.5 over');
  assert.strictEqual(key('Total de puntos - Más de 170,5 puntos'), 'total|0||170.5 over');
  assert.strictEqual(key('Hapoel Tel Aviv - Más de 85,5 puntos'), 'team_total|0|b|85.5 over');
});

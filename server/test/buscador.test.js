// Pruebas del buscador (server/shared/search.js): cómo se compara lo escrito con los nombres. Sin base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { hits, queryOf } = require('../shared/search');

const q = s => queryOf(s);

test('cada palabra al principio de alguna palabra del nombre, sin tildes ni mayúsculas', () => {
  assert.equal(hits(q('barc'), ['FC Barcelona']), true);
  assert.equal(hits(q('real mad'), ['Real Madrid']), true);
  assert.equal(hits(q('atletico'), ['Atlético Madrid']), true);
  assert.equal(hits(q('SABALENKA'), ['Aryna Sabalenka']), true);
  assert.equal(hits(q('drid'), ['Real Madrid']), false);
  assert.equal(hits(q('real betis'), ['Real Madrid']), false);
});

test('vale cualquiera de los nombres (abreviatura, otros nombres)', () => {
  assert.equal(hits(q('lal'), ['Los Angeles Lakers', 'LAL']), true);
  assert.equal(hits(q('holanda'), ['Países Bajos', 'Holanda']), true);
  assert.equal(hits(q('t1'), ['T1', 'T1']), true);
});

test('consultas demasiado cortas o vacías no buscan', () => {
  assert.equal(queryOf('a'), null);
  assert.equal(queryOf('   '), null);
  assert.equal(queryOf(undefined), null);
  assert.equal(queryOf('  Liga F '), 'liga f');
});

test('jugadores: encuentra el equipo de un jugador, sin pedir nada al buscar y sin perder lo que había si la fuente falla', async () => {
  const { playerIndex } = require('../shared/search');
  let list = [{ key: 'nba:24' }, { key: 'nba:18' }], asked = 0, broken = false;
  const names = { 'nba:24': ['Victor Wembanyama', 'Stephon Castle'], 'nba:18': ['Jalen Brunson'] };
  const ix = playerIndex({ name: 'prueba', teams: async () => list, rosterOf: async t => { asked++; if (broken) throw new Error('caída'); return names[t.key]; }, gap: 0, ttl: 0 });
  assert.equal(ix.find('wembanyama', ['nba:24']), ''); // todavía sin plantillas
  await ix.fill();
  assert.equal(ix.find('wemb', ['nba:24', 'nba:18']), 'Victor Wembanyama');
  assert.equal(ix.find('jalen bru', ['nba:18']), 'Jalen Brunson');
  assert.equal(ix.find('wembanyama', ['nba:18']), '');
  assert.equal(ix.find('we', ['nba:24']), '');
  assert.equal(asked, 2);
  broken = true;
  await ix.fill();
  assert.equal(ix.find('wembanyama', ['nba:24']), 'Victor Wembanyama');
  list = [{ key: 'nba:18' }]; // ya no juega pronto
  await ix.fill();
  assert.equal(ix.find('wembanyama', ['nba:24']), '');
});

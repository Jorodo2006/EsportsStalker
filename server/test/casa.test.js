// Filtro «Casa» de las recomendaciones de tenis, fútbol y MMA: sólo las lecturas de esa casa (odds.js) y lo que se acepta en ?book=
// (shared/books.js). Así la probabilidad sin margen y la cuota son de la misma web. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const { onlyBookImports } = require('../services/odds/odds');
const { bookParam } = require('../shared/books');

test('sólo las lecturas de la casa elegida; sin casa o con una desconocida, todas', () => {
  const list = [{ id: 1, book: 'winamax' }, { id: 2, book: 'betway' }, { id: 3, book: 'bet365', source: 'oddspapi' }, { id: 4, book: 'betway' }];
  assert.deepEqual(onlyBookImports(list, 'Betway').map(x => x.id), [2, 4]);
  assert.deepEqual(onlyBookImports(list, 'Bet365').map(x => x.id), [3]);
  assert.equal(onlyBookImports(list, ''), list);
  assert.equal(onlyBookImports(list, 'Pinnacle'), list);
});

test('?book= sólo admite las tres casas, con su nombre exacto', () => {
  assert.equal(bookParam('Winamax'), 'Winamax');
  assert.equal(bookParam('Bet365'), 'Bet365');
  assert.equal(bookParam('bet365'), '');
  assert.equal(bookParam(undefined), '');
  assert.equal(bookParam('all'), '');
});

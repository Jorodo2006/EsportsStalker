// Los cruces sin jugadores de los cuadros de tenis no salen ni cuentan
const test = require('node:test');
const assert = require('node:assert/strict');
const { decided } = require('../services/tennis/cruces');

test('un cruce sin ninguno de los dos jugadores no sale; con uno, sí', () => {
  const m = (a, b) => ({ a: { name: a }, b: { name: b } });
  const list = [m('TBD', 'TBD'), m('Por determinar', ''), m('TBD / TBD', 'TBD / TBD'), m('Carlos Alcaraz', 'TBD'), m('Aryna Sabalenka', 'Iga Swiatek'), m('Marcel Granollers / Horacio Zeballos', 'TBD / TBD')];
  assert.deepEqual(decided(list).map(x => x.a.name), ['Carlos Alcaraz', 'Aryna Sabalenka', 'Marcel Granollers / Horacio Zeballos']);
});

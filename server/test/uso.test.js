// Pruebas del uso de las pantallas (bets/usage.js): sólo pantallas y deportes conocidos, y un límite por IP. Sin base de datos
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const usage = require('../services/bets/usage');

test('sólo se cuentan pantallas y deportes de la lista', () => {
  assert.deepEqual(usage.clean({ screen: 'recomendaciones', sport: 'football' }), { screen: 'recomendaciones', sport: 'football' });
  assert.deepEqual(usage.clean({ screen: 'plan', sport: 'futbol' }), { screen: 'plan', sport: '' });
  assert.equal(usage.clean({ screen: '<script>' }), null);
  assert.equal(usage.clean(null), null);
});

test('como mucho 60 por minuto desde la misma IP', () => {
  let ok = 0;
  for (let i = 0; i < 80; i++) if (usage.hit({ screen: 'partidos', sport: 'basket' }, { member: false, ip: '10.0.0.1' }).ok) ok++;
  assert.equal(ok, 60);
  assert.equal(usage.hit({ screen: 'partidos' }, { member: true, ip: '10.0.0.2' }).ok, true);
});

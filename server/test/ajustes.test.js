// Ajustes de la app: comunes y sólo del administrador. Lo de cada usuario es su banca inicial, su unidad, su filtro de ligas, sus
// favoritos y si ya vio la bienvenida.
// Sin base de datos: el permiso se comprueba antes de guardar nada
const test = require('node:test');
const assert = require('node:assert');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const store = require('../services/bets/store');

test('de cada usuario sólo quedan la banca inicial, la unidad, el filtro de ligas, los favoritos, las apuestas favoritas, la bienvenida, los mercados enseñados y el perfil público', () => {
  assert.deepStrictEqual([...store.USER_KEYS].sort(), ['favoriteLeagues', 'favorites', 'initialBankroll', 'marketAliases', 'publicProfile', 'savedPicks', 'unitSize', 'walletFrom', 'welcomed']);
});

test('la unidad se guarda como cantidad: de 0 en adelante y con dos decimales', () => {
  assert.strictEqual(store.cleanAmount(10), 10);
  assert.strictEqual(store.cleanAmount('12.345'), 12.35);
  assert.strictEqual(store.cleanAmount(-5), 0);
  assert.strictEqual(store.cleanAmount('diez'), 0);
  assert.strictEqual(store.cleanAmount(null), 0);
  assert.strictEqual(store.cleanAmount(Infinity), 1e9);
});

test('los favoritos se limpian: deporte conocido, sin repetidos y el escudo sólo con https', () => {
  const out = store.cleanFavorites([
    { sport: 'basket', name: ' Los Angeles Lakers ', logo: 'https://a.espncdn.com/lal.png' },
    { sport: 'basket', name: 'los angeles lakers' },
    { sport: 'tennis', name: 'Aryna Sabalenka', logo: 'javascript:alert(1)' },
    { sport: 'golf', name: 'Tiger Woods' },
    { sport: 'mma', name: '' },
    'basura'
  ]);
  assert.deepStrictEqual(out, [
    { sport: 'basket', name: 'Los Angeles Lakers', logo: 'https://a.espncdn.com/lal.png' },
    { sport: 'tennis', name: 'Aryna Sabalenka' }
  ]);
  assert.throws(() => store.cleanFavorites('Lakers'), /lista/);
  assert.strictEqual(store.cleanFavorites(Array.from({ length: 100 }, (_, i) => ({ sport: 'lol', name: `Equipo ${i}` }))).length, 60);
});

test('las apuestas favoritas se limpian: deporte con recomendaciones, sin repetidas, imágenes https y fuera las de hace más de 36 h', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const ok = {
    id: 'basket:401:x', sport: 'basket', match: 'basket:401', event: ' MIL @ PHI ', league: 'NBA', title: 'Rollins: más de 19,5 pts + reb + ast',
    start: '2026-12-02T19:00:00Z', book: 'Winamax', price: 2.25, p: 0.48, ev: 0.089, rel: 80, market: 'PRA · Ryan Rollins', selection: 'Más de 19.5',
    ref: { sport: 'basket', match: '401', key: 'player|PRA|ryan rollins|19.5', out: 'over', start: '2026-12-02T19:00:00Z' },
    face: { photo: 'https://a.espncdn.com/rollins.png', name: 'Ryan Rollins', badge: 'javascript:alert(1)', pair: ['https://a.png', 'http://b.png'] }
  };
  const out = store.cleanSavedPicks([
    ok, { ...ok, title: 'repetida' },
    { ...ok, id: 'lol:1', sport: 'lol' },
    { ...ok, id: 'vieja', start: '2026-11-30T12:00:00Z' },
    { ...ok, id: 'sin cuota', price: 'mucha' },
    { ...ok, id: 'ref de otro deporte', ref: { ...ok.ref, sport: 'tennis' } },
    'basura'
  ], now);
  assert.deepStrictEqual(out.map(x => x.id), ['basket:401:x', 'ref de otro deporte']);
  assert.strictEqual(out[0].event, 'MIL @ PHI');
  assert.deepStrictEqual(out[0].face, { photo: 'https://a.espncdn.com/rollins.png', name: 'Ryan Rollins', pair: ['https://a.png'] });
  assert.deepStrictEqual(out[0].ref, { ...ok.ref, start: '2026-12-02T19:00:00.000Z' });
  assert.strictEqual(out[1].ref, undefined);
  assert.throws(() => store.cleanSavedPicks('Rollins'), /lista/);
  assert.strictEqual(store.cleanSavedPicks(Array.from({ length: 60 }, (_, i) => ({ ...ok, id: `n${i}` })), now).length, 40);
});

test('quien no es administrador no puede cambiar un ajuste común', async () => {
  for (const patch of [{ currency: '$' }, { featuredBooks: 'Betway' }, { refreshSeconds: 10 }, { signupOpen: false }, { oddsAutoEnabled: false }, { initialBankroll: 50, currency: '$' }]) {
    await assert.rejects(store.setSettings('1', false, patch), e => e.status === 403 && /administrador/.test(e.message), JSON.stringify(patch));
  }
});

test('desde cuándo cuenta la cartera: este año, un día de verdad o todas', () => {
  assert.strictEqual(store.cleanFrom('year'), 'year');
  assert.strictEqual(store.cleanFrom('2027-01-15'), '2027-01-15');
  for (const v of ['2027-02-31', '2027-13-01', 'ayer', null, undefined, 5, {}]) assert.strictEqual(store.cleanFrom(v), '');
});

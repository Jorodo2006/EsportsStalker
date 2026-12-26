// Pruebas del registro de recomendaciones (server/services/bets/predictions.js): lo que manda el navegador se valida
// antes de guardarse, porque cualquiera con sesión puede mandarlo. Sin base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { clean, cell, BOOKS_APART } = require('../services/bets/predictions');
const { modelo } = require('../shared/modelo');

const ok = {
  sport: 'basket', match: 'nba:401909956', key: 'player|Puntos|demar derozan|10.5', out: 'over', start: '2026-11-10T01:30:00Z',
  group: 'Puntos', title: 'DeRozan: más de 10,5 puntos', event: 'DEN @ HOU', league: 'NBA', book: 'Winamax',
  price: 1.82, p: 0.58, pModel: 0.61, pMarket: 0.53, ev: 0.055, rel: 62
};

test('una recomendación bien formada se guarda con sus campos', () => {
  const r = clean(ok);
  assert.equal(r.match, ok.match);
  assert.equal(r.grp, 'Puntos');
  assert.equal(r.price, 1.82);
  assert.equal(r.rel, 62);
  assert.equal(r.start, '2026-11-10T01:30:00.000Z');
});

test('se descarta lo que no cuadra: deporte, partido, selección, probabilidad, cuota o EV', () => {
  assert.equal(clean({ ...ok, sport: 'golf' }), null);
  assert.equal(clean({ ...ok, match: 'nba:1; DROP TABLE' }), null);
  assert.equal(clean({ ...ok, out: 'más de' }), null);
  assert.equal(clean({ ...ok, p: 1.4 }), null);
  assert.equal(clean({ ...ok, p: 'abc' }), null);
  assert.equal(clean({ ...ok, price: 1 }), null);
  assert.equal(clean({ ...ok, ev: 99 }), null);
  assert.equal(clean(null), null);
});

test('los textos largos se recortan y lo opcional puede faltar', () => {
  const r = clean({ ...ok, title: 'x'.repeat(500), pModel: undefined, pMarket: null, rel: undefined, start: 'no es fecha' });
  assert.equal(r.title.length, 160);
  assert.equal(r.pModel, null);
  assert.equal(r.pMarket, null);
  assert.equal(r.rel, null);
  assert.equal(r.start, null);
});

test('línea de «Remates y faltas»: guarda su línea en las casas para la cuota de cierre, sólo si es de Winamax y con selección', () => {
  const base = { sport: 'football', match: 'esp.1:1', key: 'fprop|shots|2|83|9', out: 'yes', start: '2026-12-08T20:00:00Z', price: 2.1, p: 0.5, ev: 0.05 };
  const ok = clean({ ...base, closeKey: 'wmx|Realiza 2 o más remates|count=2', closeOut: '2345615647' });
  assert.equal(ok.closeKey, 'wmx|Realiza 2 o más remates|count=2');
  assert.equal(ok.closeOut, '2345615647');
  assert.equal(clean({ ...base, closeKey: 'moneyline|0||', closeOut: 'a' }).closeKey, null);
  assert.equal(clean({ ...base, closeKey: 'wmx|Realiza 2 o más remates|count=2' }).closeKey, null);
  assert.equal(clean({ ...base, closeKey: 'wmx|x', closeOut: 'a b' }).closeOut, null);
});

test('la selección (el nombre del jugador de las líneas wmx de fútbol) se guarda recortada, y sin ella queda en null', () => {
  assert.equal(clean({ ...ok, selection: '  Lamine Yamal ' }).selection, 'Lamine Yamal');
  assert.equal(clean({ ...ok, selection: 'x'.repeat(200) }).selection.length, 80);
  assert.equal(clean(ok).selection, null);
});

test('el CSV de la descarga: comillas y nada que Excel ejecute como fórmula', () => {
  assert.equal(cell(null), '');
  assert.equal(cell('Más de 9,5'), '"Más de 9,5"');
  assert.equal(cell('=1+1'), "'=1+1");
  assert.equal(cell('-0.031'), '-0.031');
  assert.equal(cell('di "hola"'), '"di ""hola"""');
});

test('lo que se separan las casas se guarda, y el límite del servidor es el del modelo', async () => {
  const r = clean({ ...ok, booksGap: 0.539, booksAvg: 0.467, booksLow: 0.197 });
  assert.deepEqual([r.booksGap, r.booksAvg, r.booksLow], [0.539, 0.467, 0.197]);
  assert.deepEqual([clean(ok).booksGap, clean({ ...ok, booksGap: 3 }).booksGap], [null, null]);
  assert.equal(BOOKS_APART, (await modelo('value')).BOOKS_APART);
});

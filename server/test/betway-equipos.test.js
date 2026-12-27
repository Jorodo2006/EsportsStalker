// Baloncesto en Betway: de quién es cada total y de qué partido es la página. Casos reales de Grizzlies–Clippers (26-12-2026): ESPN dice
// «LA Clippers» y Betway «Los Angeles Clippers», así que «Los Angeles Clippers Puntos totales» (27,5 en el 1.er cuarto) pasaba por el
// total de los dos, y su página se guardó también como la de Grizzlies–Lakers. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { Book, intoBook } = require('../services/odds/odds');
const { otherTeams } = require('../services/odds/otro-partido');

const MEM = { name: 'Memphis Grizzlies', code: 'MEM', alt: ['Grizzlies'] }, LAC = { name: 'LA Clippers', code: 'LAC', alt: ['Clippers'] };
const LAL = { name: 'Los Angeles Lakers', code: 'LAL', alt: ['Lakers'] };
const ou = (title, line) => ({ title, line: '', map: 0, outcomes: [{ name: 'Más de', hcap: `O ${line}`, price: 1.9 }, { name: 'Menos de', hcap: `U ${line}`, price: 1.74 }] });
const keys = (tab, markets, a = MEM, b = LAC) => {
  const book = new Book(a, b, 'basket');
  intoBook(book, { a, b }, { book: 'betway', sport: 'basket', page: `https://betway.es/es/es/sports/event/1?marketGroup=${tab}`, markets });
  return [...book.markets.keys()].sort();
};

for (const [tab, period, line, pre] of [['quarter', 11, 27.5, ''], ['half', 1, 53.5, '1ª mitad - '], ['main-markets', 0, 106.5, '']]) {
  test(`los puntos de Los Angeles Clippers son de su equipo (${tab})`, () => {
    assert.deepEqual(keys(tab, [ou(`${pre}Los Angeles Clippers Puntos totales`, line)]), [`team_total|${period}|b|${line}`]);
    assert.deepEqual(keys(tab, [ou(`${pre}Los Angeles Clippers Puntos totales`, line)], LAC, LAL), [`team_total|${period}|a|${line}`]);
  });
}

test('«Puntos totales» a secas sigue siendo el total de los dos, y el del otro equipo, suyo', () => {
  assert.deepEqual(keys('quarter', [ou('Puntos totales', 55.5), ou('Memphis Grizzlies Puntos totales', 29.5)]), ['team_total|11|a|29.5', 'total|11||55.5']);
});

test('un nombre que no se reconoce no es ni el total del partido ni un jugador', () => {
  assert.deepEqual(keys('quarter', [ou('Seattle Sonics Puntos totales', 27.5)]), []);
  assert.deepEqual(keys('main-markets', [ou('Seattle Sonics Puntos totales', 107.5)]), []);
});

test('los puntos de un jugador siguen siendo suyos', () => {
  assert.deepEqual(keys('main-markets', [ou('Cameron Boozer Puntos', 16.5)]), ['player|Puntos|cameron boozer|16.5']);
});

test('por si se cuela: un total de cuarto, mitad o partido demasiado bajo es el de un equipo', () => {
  const b = new Book(MEM, LAC, 'basket'), pr = { over: 1.9, under: 1.8 };
  for (const l of [216.5, 220.5, 224.5]) b.addStd('total', 0, l, 'Betway', pr, true);
  for (const [p, l] of [[0, 112.5], [1, 112.5], [1, 53.5], [11, 55.5], [11, 27.5]]) b.addStd('total', p, l, 'Betway', pr, true);
  assert.deepEqual(b.result({}).markets.map(m => m.key).sort(), ['total|0||216.5', 'total|0||220.5', 'total|0||224.5', 'total|11||55.5', 'total|1||112.5'].sort());
});

const title = t => `Cuotas para apostar en ${t}, Apuestas de Baloncesto | Betway`;
test('la página de Clippers–Grizzlies no es la de Grizzlies–Lakers', () => {
  const t = title('Los Angeles Clippers - Memphis Grizzlies');
  assert.equal(otherTeams({ a: MEM, b: LAL }, t), 'Los Angeles Clippers - Memphis Grizzlies');
  assert.equal(otherTeams({ a: MEM, b: LAC }, t), null);
});

test('los nombres que cada casa escribe a su manera no se rechazan, ni un título que no se entiende', () => {
  assert.equal(otherTeams({ a: { name: 'South East Melbourne Phoenix' }, b: { name: 'Melbourne United' } }, title('Melbourne United - S.E. Melbourne Phoenix')), null);
  assert.equal(otherTeams({ a: { name: 'Real', alt: ['Real Madrid'] }, b: { name: 'Riga Zelli' } }, title('R. Madrid - Rigas Zelli')), null);
  assert.equal(otherTeams({ a: MEM, b: LAL }, 'Betway'), null);
  assert.equal(otherTeams({ a: MEM, b: LAL }, undefined), null);
});

// Fotos y ranking hasta el 1000 de Tenis → Jugadores (server/services/tennis/fotos.js y ranking.js): las claves por nombre, cuándo
// se busca una foto, qué imagen se admite y cómo se arma el ranking. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { claveDe, urlDe, buscar, leerImagen, fichaDe } = require('../services/tennis/fotos');
const { lastRanks, atpList, wtaList } = require('../services/tennis/ranking');

test('la clave: circuito y nombre sin acentos ni signos; los Challenger van con la ATP', () => {
  assert.equal(claveDe('atp', 'Imanol López Morillo'), 'atp|imanol lopez morillo');
  assert.equal(claveDe('challenger', 'Max Wiskandt'), 'atp|max wiskandt');
  assert.equal(claveDe('wta', 'Kaat Coppez'), 'wta|kaat coppez');
});

// La versión es la fecha y, detrás, la forma en que se sirve (sin el fondo blanco: shared/recorte.js), para que el navegador no se quede
// con la de antes
test('la dirección de la foto: la subida, servida aquí con su versión; la de ESPN, tal cual; sin foto, null', () => {
  const t = '2026-12-04T09:00:00Z';
  assert.equal(urlDe({ clave: 'atp|max wiskandt', origen: 'subida', updated_at: t }), `/api/tennis/foto/atp%7Cmax%20wiskandt?v=${Date.parse(t)}2`);
  assert.equal(urlDe({ origen: 'espn', url: 'https://a.espncdn.com/i/headshots/tennis/players/full/1.png' }), 'https://a.espncdn.com/i/headshots/tennis/players/full/1.png');
  assert.equal(urlDe({ origen: 'ninguna', url: null }), null);
  assert.equal(urlDe(undefined), null);
});

// La ficha lleva la misma foto que la fila de Jugadores: al cambiarla allí, cambia también dentro
test('la foto de la ficha: la de Jugadores; la quitada a mano, ninguna; si allí no tiene, la de siempre (null)', () => {
  const t = '2026-12-04T09:00:00Z';
  assert.deepEqual(fichaDe({ clave: 'atp|max wiskandt', origen: 'subida', updated_at: t }), { photo: `/api/tennis/foto/atp%7Cmax%20wiskandt?v=${Date.parse(t)}2`, photoFrom: '' });
  assert.deepEqual(fichaDe({ clave: 'atp|x', origen: 'sofascore', updated_at: t }).photoFrom, 'SofaScore');
  assert.deepEqual(fichaDe({ origen: 'espn', url: 'https://a.espncdn.com/x.png' }), { photo: 'https://a.espncdn.com/x.png', photoFrom: 'ESPN' });
  assert.deepEqual(fichaDe({ origen: 'ninguna', por: '1' }), { photo: '', photoFrom: '' });
  assert.equal(fichaDe({ origen: 'ninguna', por: null }), null);
  assert.equal(fichaDe(undefined), null);
});

test('se busca sola: sin fila, o sin foto hace más de 30 días; nunca si la quitó un administrador', () => {
  const now = Date.parse('2026-12-04T09:00:00Z');
  assert.equal(buscar(undefined, now), true);
  assert.equal(buscar({ origen: 'ninguna', updated_at: '2026-11-30T00:00:00Z' }, now), false);
  assert.equal(buscar({ origen: 'ninguna', updated_at: '2026-10-01T00:00:00Z' }, now), true);
  assert.equal(buscar({ origen: 'ninguna', por: '1', updated_at: '2026-01-01T00:00:00Z' }, now), false);
  assert.equal(buscar({ origen: 'espn', updated_at: '2026-01-01T00:00:00Z' }, now), false);
});

test('la imagen subida: JPEG, PNG o WebP de verdad y de 600 KB como mucho', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  assert.equal(leerImagen(`data:image/jpeg;base64,${jpeg.toString('base64')}`).mime, 'image/jpeg');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(8)]);
  assert.equal(leerImagen(`data:image/png;base64,${png.toString('base64')}`).mime, 'image/png');
  const err = v => assert.throws(() => leerImagen(v), e => e.status === 400);
  err(`data:image/png;base64,${jpeg.toString('base64')}`); // dice PNG y es JPEG
  err(`data:image/gif;base64,${jpeg.toString('base64')}`);
  err('data:text/html;base64,PGgxPg==');
  err(`data:image/jpeg;base64,${Buffer.concat([jpeg, Buffer.alloc(700e3)]).toString('base64')}`);
  err('nada');
});

const row = (date, num, w, wr, l, lr) => ({ tourney_date: date, match_num: String(num), winner_name: w, winner_rank: String(wr), winner_rank_points: '100', winner_ioc: 'ESP', loser_name: l, loser_rank: String(lr), loser_rank_points: '50', loser_ioc: 'GER' });

test('ATP: el puesto de su último partido del último año, detrás de los 150 de ESPN y sin repetir a nadie', () => {
  const rows = [
    row('20251001', 1, 'Viejo Partido', 300, 'Otro Uno', 400), // fuera del año
    row('20261102', 5, 'Max Wiskandt', 320, 'Leo Borg', 280),
    row('20261123', 2, 'Max Wiskandt', 301, 'Carlos Alcaraz', 1),
    row('20261123', 7, 'Pablo Llamas', 1200, 'Leo Borg', 266)
  ];
  const last = lastRanks(rows, '20251204');
  assert.equal(last.get('max wiskandt').rank, 301);
  assert.equal(last.get('leo borg').rank, 266);
  assert.equal(last.has('viejo partido'), false);
  const espn = [{ rank: 1, previous: 1, points: 12000, id: '3782', name: 'Carlos Alcaraz', flag: '', country: 'Spain' }, { rank: 150, previous: 151, points: 380, id: '9', name: 'Otro', flag: '', country: '' }];
  const list = atpList(espn, last);
  assert.deepEqual(list.map(p => [p.rank, p.name, p.profile]), [[1, 'Carlos Alcaraz', 'atp'], [150, 'Otro', 'atp'], [266, 'Leo Borg', 'challenger'], [301, 'Max Wiskandt', 'challenger']]);
  assert.equal(list[2].approx, '2026-11-23');
  assert.equal(list[2].id, 'Leo Borg'); // su ficha de TennisMyLife va por el nombre
});

test('WTA: la lista oficial, con el id de ESPN de las del top 150 y su subida o bajada', () => {
  const rows = [{ ranking: 2, points: 9000, movement: 1, player: { id: 1, fullName: 'Iga Swiatek', countryCode: 'POL' } }, { ranking: 901, points: 27, movement: -51, player: { id: 321292, fullName: 'Katarina Jokic', countryCode: 'SRB' } }];
  const list = wtaList(rows, [{ rank: 2, id: '1001', name: 'Iga Świątek', short: 'I. Świątek', flag: 'f', country: 'Poland' }]);
  assert.deepEqual(list.map(p => [p.rank, p.id, p.profile, p.previous]), [[2, '1001', 'wta', 3], [901, '321292', null, 850]]);
  assert.equal(list[1].country, 'Serbia');
});

// Fotos de SofaScore de fútbol y MMA (shared/sofascore.js, football/sofascore.js y mma/sofascore.js): qué se lee de lo pegado, de qué
// equipo es la página y con quién se empareja cada uno. Sin red ni base de datos (la de verdad se cambia por una de mentira)
const test = require('node:test');
const assert = require('node:assert');

const db = require.resolve('../shared/db');
const filas = { 'mma.fotos': [] };
require.cache[db] = {
  id: db, filename: db, loaded: true,
  exports: { query: async sql => ({ rows: /FROM mma\.fotos/.test(sql) ? filas['mma.fotos'] : [] }) }
};
const S = require('../shared/sofascore');
const F = require('../services/football/sofascore');
const M = require('../services/mma/sofascore');
const store = require('../services/bets/store');

test('sofascore: parecido entre el slug o el nombre de SofaScore y el nuestro', () => {
  assert.strictEqual(S.parecido('cherki-rayan', 'Rayan Cherki'), 3);
  assert.strictEqual(S.parecido('vinicius-junior', 'Vinícius José Júnior'), 2);
  assert.strictEqual(S.parecido('rodrygo', 'Rodrygo Goes'), 1);
  assert.strictEqual(S.parecido('jon', 'Jon Jones'), 0, 'un nombre de menos de 4 letras no basta');
  assert.strictEqual(S.parecido('bruno-silva', 'Bruno Silva'), 3);
  assert.strictEqual(S.parecido('bruno-silva', 'Bruno Fernandes'), 0);
});

test('sofascore: emparejar no repite ni elige entre dos iguales', () => {
  const nuestros = [{ id: '1', name: 'Bruno Silva' }, { id: '2', name: 'Bruno Silva' }, { id: '3', name: 'Ilia Topuria' }];
  const r = S.emparejar([
    { id: '10', slug: 'bruno-silva', name: 'Bruno Silva', kind: 'team' },
    { id: '11', slug: 'ilia-topuria', name: '', kind: 'team' },
    { id: '12', slug: 'topuria-ilia', name: '', kind: 'team' }
  ], nuestros, 2);
  assert.deepStrictEqual(r.found.map(f => [f.id, f.sofa, f.kind]), [['3', '11', 'team']]);
  assert.deepStrictEqual(r.missing, ['Bruno Silva', 'topuria ilia']);
});

test('sofascore: entradas limpia, sin repetidos y con el tipo de la imagen', () => {
  const e = S.entradas([
    { id: '123', slug: 'Pedri', name: ' Pedri  González ', img: 'player' },
    { id: '123', slug: 'pedri', name: 'Otro' },
    { id: 'x1', slug: 'malo' },
    { id: '456', slug: 'con espacio' },
    { id: '789', slug: 'gavi', img: 'raro' }
  ], 'player');
  assert.deepStrictEqual(e, [
    { id: '123', slug: 'pedri', name: 'Pedri González', kind: 'player' },
    { id: '789', slug: 'gavi', name: '', kind: 'player' }
  ]);
  assert.strictEqual(S.entradas([{ id: '5', slug: 'a', img: 'team' }], 'player')[0].kind, 'team', 'manda la imagen que se vio en la página');
});

test('sofascore: fútbol lee el JSON del marcador y los enlaces sueltos', () => {
  const j = F.leer(JSON.stringify({
    pagina: { url: '/es/football/team/real-madrid/2829', titulo: 'Real Madrid resultados', h1: 'Real Madrid' },
    sofascore: [{ id: '1', slug: 'carlos-alcaraz' }],
    futbol: [{ id: '868812', slug: 'vinicius-junior', name: 'Vinícius Júnior', img: 'player' }]
  }));
  assert.strictEqual(j.pagina.url, '/es/football/team/real-madrid/2829');
  assert.deepStrictEqual(j.jugadores.map(x => x.id), ['868812'], 'sólo los futbolistas, no los tenistas');
  const s = F.leer('https://www.sofascore.com/es/football/player/pedri/992587\nhttps://www.sofascore.com/football/player/gavi/1093425 y https://www.sofascore.com/tennis/player/carlos-alcaraz/275923');
  assert.strictEqual(s.pagina, null);
  assert.deepStrictEqual(s.jugadores.map(x => [x.slug, x.id, x.kind]), [['pedri', '992587', 'player'], ['gavi', '1093425', 'player']]);
});

const equipos = [
  { id: '86', name: 'Real Madrid', nombres: ['Real Madrid', 'Madrid', 'R. Madrid'] },
  { id: '1068', name: 'Atlético de Madrid', nombres: ['Atlético de Madrid', 'Atlético Madrid', 'Atlético', 'Madrid'] },
  { id: '83', name: 'Barcelona', nombres: ['Barcelona', 'FC Barcelona'] },
  { id: '9001', name: 'Real Madrid Femenino', nombres: ['Real Madrid Femenino', 'Real Madrid'] }
];

test('sofascore: de qué equipo es la página', () => {
  const rm = F.equiposDePagina({ url: '/es/football/team/real-madrid/2829', titulo: 'Real Madrid: plantilla', h1: 'Real Madrid' }, equipos);
  assert.deepStrictEqual(rm.map(t => t.id).sort(), ['86', '9001'], 'el masculino y el femenino se llaman igual: deciden las plantillas');
  const atm = F.equiposDePagina({ url: '/football/team/atletico-madrid/2836', titulo: 'Atlético Madrid', h1: '' }, equipos);
  assert.strictEqual(atm[0].id, '1068', 'gana el nombre más largo, no «Madrid»');
  const partido = F.equiposDePagina({ url: '/football/match/barcelona-real-madrid/rgbsEgb', titulo: 'Barcelona - Real Madrid', h1: '' }, equipos);
  assert.ok(partido.some(t => t.id === '83') && partido.some(t => t.id === '86'));
  assert.deepStrictEqual(F.equiposDePagina({ url: '/football/team/sevilla/2833', titulo: 'Sevilla', h1: '' }, equipos), []);
  assert.deepStrictEqual(F.equiposDePagina(null, equipos), []);
});

test('sofascore: con las plantillas, un equipo que sólo sale por el nombre no se lleva a nadie', () => {
  const jugadores = [
    { id: '1', slug: 'vinicius-junior', name: 'Vinícius Júnior', kind: 'player' },
    { id: '2', slug: 'jude-bellingham', name: 'Jude Bellingham', kind: 'player' },
    { id: '3', slug: 'rodrygo', name: 'Rodrygo', kind: 'player' },
    { id: '4', slug: 'nadie-conocido', name: '', kind: 'player' }
  ];
  const plantillas = [
    { equipo: { id: '86', name: 'Real Madrid' }, jugadores: [{ id: '100', name: 'Vinícius José Júnior' }, { id: '101', name: 'Jude Bellingham' }, { id: '102', name: 'Rodrygo Goes' }] },
    { equipo: { id: '9001', name: 'Real Madrid Femenino' }, jugadores: [{ id: '200', name: 'Linda Caicedo' }, { id: '201', name: 'Olga Carmona' }] }
  ];
  const r = F.emparejarConPlantillas(jugadores, plantillas);
  assert.deepStrictEqual(r.equipos, ['Real Madrid']);
  assert.deepStrictEqual(r.found.map(f => [f.sofa, f.id, f.equipo]), [['1', '100', '86'], ['2', '101', '86'], ['3', '102', '86']], 'con un solo equipo, «rodrygo» basta');
  assert.deepStrictEqual(r.missing, ['nadie conocido']);
  const nada = F.emparejarConPlantillas([{ id: '9', slug: 'pedri', name: 'Pedri', kind: 'player' }], plantillas);
  assert.deepStrictEqual([nada.found, nada.equipos], [[], []]);
});

test('sofascore: MMA lee sus luchadores, que son «team» salvo que la imagen diga otra cosa', () => {
  const j = M.leer(JSON.stringify({ pagina: { url: '/mma/tournament/ufc/19906' }, mma: [{ id: '465091', slug: 'ilia-topuria', name: 'Ilia Topuria' }, { id: '7', slug: 'x-y', img: 'player' }] }));
  assert.deepStrictEqual(j.jugadores.map(x => [x.id, x.kind]), [['465091', 'team'], ['7', 'player']]);
  const s = M.leer('https://www.sofascore.com/mma/fighter/alex-pereira/1086537');
  assert.deepStrictEqual(s.jugadores.map(x => [x.slug, x.id, x.kind]), [['alex-pereira', '1086537', 'team']]);
});

test('sofascore: conFotos pone la de SofaScore a los luchadores que la tienen, y a nadie más', async () => {
  filas['mma.fotos'] = [{ id: '4350812', updated_at: '2026-12-30T10:00:00Z' }, { id: 'wow:ana-perez', updated_at: '2026-12-30T10:00:00Z' }];
  await M.cargarIndice();
  const v = `${Date.parse('2026-12-30T10:00:00Z')}2`; // la fecha y la forma en que se sirve (shared/recorte.js)
  const combate = { a: { id: '4350812', name: 'Ilia Topuria', photo: 'https://a.espncdn.com/x.png' }, b: { id: '1', name: 'Otro', photo: '' }, c: { id: 'wow:ana-perez', name: 'Ana Pérez', photo: '' }, d: { id: '4350812', name: 'Sin foto' } };
  const lista = M.conFotos([combate, combate]);
  assert.strictEqual(lista[0].a.photo, `/api/mma/foto/4350812?v=${v}`);
  assert.strictEqual(combate.b.photo, '');
  assert.strictEqual(combate.c.photo, `/api/mma/foto/wow%3Aana-perez?v=${v}`);
  assert.ok(!('photo' in combate.d), 'sólo cambia la foto que ya había, no la añade');
  assert.strictEqual(M.fotoPropia('9'), null);
});

test('sofascore: las apuestas favoritas guardan la foto propia de SofaScore, no otra dirección sin dominio', () => {
  const base = { sport: 'mma', id: 'a', match: 'A vs B', start: new Date(Date.now() + 3600e3).toISOString(), price: 1.8 };
  const [ok] = store.cleanSavedPicks([{ ...base, face: { photo: '/api/mma/foto/4350812?v=1767100000000', name: 'Ilia Topuria' } }]);
  assert.strictEqual(ok.face.photo, '/api/mma/foto/4350812?v=1767100000000');
  const [mal] = store.cleanSavedPicks([{ ...base, face: { photo: '/api/admin/users', name: 'X', logo: '/api/football/foto/1' } }]);
  assert.deepStrictEqual(mal.face, { name: 'X' });
});

// La cola: lo que se pega con otra descarga en marcha espera su turno en vez de rechazarse; lo que ya está (o ya va en la cola) no se baja
test('sofascore: la cola descarga tanda tras tanda, sin repetir ni bajar lo que ya está', async () => {
  const pedidas = [];
  const fetchAntes = global.fetch;
  global.fetch = async url => {
    pedidas.push(String(url));
    return new Response(Buffer.from(`imagen ${url}`), { status: 200, headers: { 'content-type': 'image/png' } });
  };
  try {
    const guardadas = [];
    const imp = S.importador({
      nombre: 'prueba', entre: 0,
      guardar: async (p, d) => { guardadas.push(`${p.id}:${d.mime}`); },
      siluetasGuardadas: async () => new Set(),
      apuntarSilueta: async () => {},
      omitir: async found => new Set(found.filter(p => p.id === 'ya').map(p => p.id))
    });
    const j = (id, sofa, kind = 'player') => ({ id, name: id, sofa, kind });
    const a = await imp.empezar(3, { found: [j('a', '1'), j('b', '2'), j('ya', '3')], missing: [] }, 'admin');
    assert.deepStrictEqual([a.emparejados, a.nuevos, a.yaEstaban, a.espera], [3, 2, 1, 0]);
    const b = await imp.empezar(2, { found: [j('b', '2'), j('c', '4', 'team')], missing: ['x'] }, 'admin');
    assert.deepStrictEqual([b.nuevos, b.yaEstaban, b.sinEmparejar], [1, 1, 1], 'b ya va en la cola');
    assert.ok(b.espera > 0, 'espera a la tanda de antes');
    assert.strictEqual(imp.estado().total, 3);
    while (imp.estado().activa) await new Promise(r => setTimeout(r, 5));
    assert.deepStrictEqual(guardadas.sort(), ['a:image/png', 'b:image/png', 'c:image/png']);
    assert.deepStrictEqual(pedidas, [
      'https://img.sofascore.com/api/v1/player/1/image', 'https://img.sofascore.com/api/v1/player/2/image', 'https://img.sofascore.com/api/v1/team/4/image'
    ]);
    const e = imp.estado();
    assert.deepStrictEqual([e.activa, e.hechas, e.guardadas, e.enCola], [false, 3, 3, 0]);
    const c = await imp.empezar(1, { found: [j('a', '1')], missing: [] }, 'admin');
    assert.strictEqual(c.nuevos, 1, 'acabada la cola, se puede volver a pegar');
    while (imp.estado().activa) await new Promise(r => setTimeout(r, 5));
  } finally { global.fetch = fetchAntes; }
});

test('sofascore: al quitar la de un luchador vuelve la que tenía antes', async () => {
  filas['mma.fotos'] = [{ id: '777', updated_at: '2026-12-30T10:00:00Z' }];
  await M.cargarIndice();
  const ranking = [{ id: '777', name: 'Uno', photo: 'https://a.espncdn.com/777.png' }];
  M.conFotos(ranking);
  assert.match(ranking[0].photo, /^\/api\/mma\/foto\/777\?v=/);
  assert.strictEqual(JSON.stringify(ranking), JSON.stringify([{ id: '777', name: 'Uno', photo: ranking[0].photo }]), 'la de antes no sale en el JSON');
  filas['mma.fotos'] = [];
  await M.cargarIndice();
  M.conFotos(ranking);
  assert.strictEqual(ranking[0].photo, 'https://a.espncdn.com/777.png');
});

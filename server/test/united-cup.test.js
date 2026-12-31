const test = require('node:test');
const assert = require('node:assert');
const { cupRound, playersIndex, assignCup, espnFromSearch, isEspn } = require('../services/tennis/united-cup');

// Los rankings en la forma de listOf (ranking.js): los de ESPN con su id y profile del circuito; los de más abajo, sin ficha
const RANKINGS = {
  atp: [
    { rank: 9, id: '3782', name: 'Félix Auger-Aliassime', short: 'F. Auger-Aliassime', flag: 'https://a.espncdn.com/i/teamlogos/countries/500/can.png', country: 'Canada', profile: 'atp' },
    { rank: 23, id: '9001', name: 'Flavio Cobolli', short: 'F. Cobolli', flag: 'https://a.espncdn.com/ita.png', country: 'Italy', profile: 'atp' },
    { rank: 412, id: 'Jerome Kym', name: 'Jerome Kym', short: '', flag: '', country: 'Switzerland', profile: 'challenger' }
  ],
  wta: [
    { rank: 107, id: '3398', name: 'Emma Raducanu', short: 'E. Raducanu', flag: 'https://a.espncdn.com/gbr.png', country: 'Great Britain', profile: 'wta' },
    { rank: 3, id: '2400', name: 'Coco Gauff', short: 'C. Gauff', flag: 'https://a.espncdn.com/usa.png', country: 'USA', profile: 'wta' },
    { rank: 160, id: '318222', name: 'Zhang Shuai', short: '', flag: '', country: 'China', profile: null }
  ]
};
const p = (name, id) => ({ id: `ls${id}`, name, short: name, flag: '', country: '', rank: null, sets: [], setWins: [], tiebreaks: [], winner: false, alt: [] });
const match = (a, b) => ({ id: `uc:${a.length}${b.length}`, tour: null, tournament: 'United Cup', round: 'Grupo B', a: p(a, 1), b: p(b, 2) });

test('la ronda sale del nombre de la fase', () => {
  assert.strictEqual(cupRound('United Cup: Group A'), 'Grupo A');
  assert.strictEqual(cupRound('United Cup: Group f'), 'Grupo F');
  assert.strictEqual(cupRound('United Cup: Quarter-finals'), 'Cuartos de final');
  // «Semi Finals» lleva «final»: no puede quedarse en «Final»
  assert.strictEqual(cupRound('United Cup: Semi Finals'), 'Semifinales');
  assert.strictEqual(cupRound('United Cup: Final'), 'Final');
  assert.strictEqual(cupRound('United Cup: Algo nuevo'), 'Algo nuevo');
});

test('cada individual va a su circuito y el de ESPN se queda con su ficha, sin tildes ni guiones de por medio', () => {
  const { list, skipped } = assignCup([match('Felix Auger Aliassime', 'Flavio Cobolli')], playersIndex(RANKINGS));
  assert.strictEqual(skipped.length, 0);
  const [m] = list;
  assert.strictEqual(m.tour, 'atp');
  assert.strictEqual(m.a.id, '3782');
  assert.strictEqual(m.a.rank, 9);
  assert.strictEqual(m.a.short, 'F. Auger-Aliassime');
  assert.match(m.a.flag, /can\.png$/);
  // El nombre de LiveScore se queda: es con el que lo buscan las casas y el que se ha enseñado siempre
  assert.strictEqual(m.a.name, 'Felix Auger Aliassime');
  assert.strictEqual(m.b.id, '9001');
});

test('el que no está en el ranking de ESPN cuenta para el circuito pero sigue sin ficha', () => {
  const { list } = assignCup([match('Jerome Kym', 'Flavio Cobolli')], playersIndex(RANKINGS));
  assert.strictEqual(list[0].tour, 'atp');
  assert.strictEqual(list[0].a.id, 'ls1');
  assert.strictEqual(list[0].a.rank, 412);
  assert.strictEqual(list[0].a.country, 'Switzerland');
});

test('el país, el del ranking: LiveScore pone England a quien juega por Gran Bretaña', () => {
  const m = match('Emma Raducanu', 'Coco Gauff');
  m.a.country = 'England';
  const { list } = assignCup([m], playersIndex(RANKINGS));
  assert.strictEqual(list[0].a.country, 'Great Britain');
});

test('basta con uno de los dos, y el nombre puede venir al revés', () => {
  const { list } = assignCup([match('Shuai Zhang', 'Alguien Desconocida')], playersIndex(RANKINGS));
  assert.strictEqual(list[0].tour, 'wta');
  assert.strictEqual(list[0].a.rank, 160);
  assert.strictEqual(list[0].a.id, 'ls1');
  assert.strictEqual(list[0].b.rank, null);
});

test('sin saber el circuito no sale: ni ninguno de los dos, ni uno en cada uno', () => {
  const idx = playersIndex(RANKINGS);
  const { list, skipped } = assignCup([match('Nadie Uno', 'Nadie Dos'), match('Coco Gauff', 'Flavio Cobolli')], idx);
  assert.strictEqual(list.length, 0);
  assert.strictEqual(skipped.length, 2);
});

test('el id de ESPN de quien no está en su ranking sale de su buscador: sólo un tenista de ese circuito y con ese nombre', () => {
  const r = { results: [
    { type: 'article', contents: [{ displayName: 'Holger Rune confirmó…', uid: '' }] },
    { type: 'player', contents: [
      { displayName: 'Holger Rune', uid: 's:850~l:851~a:3659', sport: 'tennis', defaultLeagueSlug: 'atp' },
      { displayName: 'Holger Runé', uid: 's:20~l:28~a:777', sport: 'football', defaultLeagueSlug: 'nfl' }
    ] }
  ] };
  assert.equal(espnFromSearch(r, 'atp', 'Holger Rune'), '3659');
  assert.equal(espnFromSearch(r, 'atp', 'Rune Holger'), '3659');
  assert.equal(espnFromSearch(r, 'wta', 'Holger Rune'), null);
  assert.equal(espnFromSearch(r, 'atp', 'Holger Ruud'), null);
  assert.equal(espnFromSearch(null, 'atp', 'Holger Rune'), null);
  assert.ok(isEspn({ id: '3659' }));
  assert.ok(!isEspn({ id: 'ls585' }));
});

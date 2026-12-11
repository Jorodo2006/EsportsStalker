// Esports desde el 10-12-2026: escudos de Dota 2 (OpenDota) y Valorant (vlr.gg), lecturas programadas sólo de los torneos principales
// de CS2, Valorant y Dota 2, y Bet365 por OddsPapi con su propia clave. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const logos = require('../services/esports/logos');
const { keyFor } = require('../services/odds/oddspapi');
const { convert, esportsTournaments } = require('../services/odds/oddspapi-map');
const { isMain, everyMinutes } = require('../services/odds/scheduler');

test('escudos: el nombre se compara sin «Team», «Esports» ni signos', () => {
  const index = logos.indexOf([
    { name: 'Team Spirit', tag: 'TSpirit', logo: 'https://cdn.steamusercontent.com/a' },
    { name: 'Tundra Esports', tag: 'Tundra', logo: 'https://cdn.steamusercontent.com/b' },
    { name: 'Nigma Galaxy', tag: 'NGX', logo: 'https://cdn.steamusercontent.com/c' },
    { name: 'Otro Nigma', tag: 'NGX', logo: 'https://cdn.steamusercontent.com/d' }
  ]);
  assert.equal(logos.logoOf(index, { name: 'Spirit', code: 'Spirit' }), 'https://cdn.steamusercontent.com/a');
  assert.equal(logos.logoOf(index, { name: 'Tundra', code: 'TUN' }), 'https://cdn.steamusercontent.com/b');
  assert.equal(logos.logoOf(index, { name: 'Team Tundra', code: '' }), 'https://cdn.steamusercontent.com/b');
  // Unas siglas que llevan dos equipos no sirven para elegir
  assert.equal(logos.logoOf(index, { name: 'Desconocido', code: 'NGX' }), null);
  const [e] = logos.withLogos(index, [{ id: 'x', teams: [{ name: 'Team Spirit', code: 'TS', image: 'https://liquipedia.net/a.png' }, { name: 'Nadie', code: 'N', image: 'https://liquipedia.net/b.png' }] }]);
  assert.equal(e.teams[0].image, 'https://cdn.steamusercontent.com/a');
  assert.equal(e.teams[1].image, 'https://liquipedia.net/b.png');
});

test('escudos: OpenDota sin escudo no cuenta y vlr.gg se lee de su clasificación', () => {
  assert.deepEqual(logos.parseOpenDota([{ name: 'A', tag: 'A', logo_url: 'https://x/a.png' }, { name: 'B', logo_url: null }]).map(t => t.name), ['A']);
  const html = `<a href="/team/2059/team-vitality" class="rank-item-team fc-flex">
			<img src="//owcdn.net/img/6466d79e1ed40.png" alt="Team Vitality" loading="lazy">
		<a href="/team/1/sin" class="rank-item-team fc-flex">
			<img src="/img/vlr/tmp/vlr.png" alt="Sin escudo" loading="lazy">`;
  assert.deepEqual(logos.parseVlr(html), [{ name: 'Team Vitality', logo: 'https://owcdn.net/img/6466d79e1ed40.png' }]);
});

test('lecturas programadas: sólo los torneos principales, y como el tenis (cada 3 h lejos, cada 8 a más de un día)', () => {
  assert.ok(isMain('cs2', 'BLAST Premier: World Final 2026'));
  assert.ok(isMain('cs2', 'IEM Cologne 2026'));
  assert.ok(!isMain('cs2', 'CCT Season 3 Europe Series 12'));
  assert.ok(isMain('valorant', 'VCT 2026: EMEA Stage 1'));
  assert.ok(!isMain('valorant', 'Challengers 2026: Spain Rising'));
  assert.ok(isMain('dota2', 'DreamLeague Season 27'));
  assert.ok(!isMain('dota2', 'European Pro League Season 30'));
  assert.ok(!isMain('lol', 'LEC'));
  const at = h => ({ game: 'cs2', start: new Date(Date.now() + h * 3600e3).toISOString() });
  assert.equal(everyMinutes(at(10), 5, 6), 180);
  assert.equal(everyMinutes(at(30), 5, 6), 480);
  assert.equal(everyMinutes(at(1), 5, 6), 5);
});

test('Bet365: los esports sólo con su propia clave, nunca con la general', () => {
  assert.equal(keyFor('esports', { ODDSPAPI_KEY: 'general' }), null);
  assert.equal(keyFor('esports', { ODDSPAPI_KEY: 'general', ODDSPAPI_KEY_ESPORTS: 'suya' }), 'suya');
  assert.equal(keyFor('football', { ODDSPAPI_KEY_ESPORTS: 'suya' }), null);
});

test('Bet365: de esports, ganador, hándicap y total de mapas y ganador de cada mapa; no rondas', () => {
  const dict = {
    1: { marketType: 'moneyline', period: 'result', handicap: 0, outcomes: [{ outcomeId: 1, outcomeName: '1' }, { outcomeId: 2, outcomeName: '2' }] },
    3: { marketType: 'spreads', period: 'result', handicap: -1.5, outcomes: [{ outcomeId: 3, outcomeName: '1' }, { outcomeId: 4, outcomeName: '2' }] },
    5: { marketType: 'totals', period: 'result', handicap: 2.5, outcomes: [{ outcomeId: 5, outcomeName: 'Over' }, { outcomeId: 6, outcomeName: 'Under' }] },
    7: { marketType: 'totals', period: 'result', handicap: 26.5, outcomes: [{ outcomeId: 7, outcomeName: 'Over' }, { outcomeId: 8, outcomeName: 'Under' }] },
    9: { marketType: 'moneyline', period: 'p1', handicap: 0, outcomes: [{ outcomeId: 9, outcomeName: '1' }, { outcomeId: 10, outcomeName: '2' }] },
    11: { marketType: 'moneyline', period: 'p1r1', handicap: 0, outcomes: [{ outcomeId: 11, outcomeName: '1' }, { outcomeId: 12, outcomeName: '2' }] },
    13: { marketType: 'totals', period: 'p1', handicap: 2.5, outcomes: [{ outcomeId: 13, outcomeName: 'Over' }, { outcomeId: 14, outcomeName: 'Under' }] }
  };
  const pr = (a, b) => ({ [a[0]]: { players: { 0: { price: a[1] } } }, [b[0]]: { players: { 0: { price: b[1] } } } });
  const markets = { 1: { outcomes: pr([1, 1.5], [2, 2.6]) }, 3: { outcomes: pr([3, 2.2], [4, 1.6]) }, 5: { outcomes: pr([5, 2.1], [6, 1.7]) },
    7: { outcomes: pr([7, 1.9], [8, 1.9]) }, 9: { outcomes: pr([9, 1.4], [10, 2.8]) }, 11: { outcomes: pr([11, 2.2], [12, 1.6]) }, 13: { outcomes: pr([13, 2], [14, 1.8]) } };
  const { std } = convert(markets, dict, 'esports', true);
  assert.deepEqual(std.map(s => [s.type, s.period, s.line]), [['moneyline', 0, null], ['spread', 0, 1.5], ['total', 0, 2.5], ['moneyline', 1, null]]);
  // swapped: el primero de OddsPapi es el b de la app
  assert.deepEqual(std[0].prices, { b: 1.5, a: 2.6 });
  assert.deepEqual(std[1].prices, { a: 1.6, b: 2.2 });
});

test('Bet365: se leen los torneos que se parecen a los de la app, primero los principales', () => {
  const lists = {
    cs2: [
      { tournamentId: 1, categoryName: 'International', tournamentName: 'CCT Europe Series', upcomingFixtures: 9 },
      { tournamentId: 2, categoryName: 'International', tournamentName: 'BLAST Premier World Final', upcomingFixtures: 4 },
      { tournamentId: 3, categoryName: 'International', tournamentName: 'Random Cup Nowhere', upcomingFixtures: 20 },
      { tournamentId: 4, categoryName: 'International', tournamentName: 'IEM Something', upcomingFixtures: 0 }
    ],
    dota2: [{ tournamentId: 5, categoryName: 'International', tournamentName: 'DreamLeague', upcomingFixtures: 3 }]
  };
  const wanted = [
    { game: 'cs2', league: 'BLAST Premier: World Final 2026', main: true },
    { game: 'cs2', league: 'CCT Season 3 Europe Series 12', main: false },
    { game: 'cs2', league: 'IEM Something 2026', main: true }
  ];
  // Dota 2 no tiene partidos en la app: su torneo no se lee
  assert.deepEqual(esportsTournaments(lists, wanted).map(t => t.tournamentId), [2, 1]);
});

// Las recomendaciones de baloncesto en el servidor (services/basket/picks.js), que ejecuta el modelo de src/lib: que sus ficheros se
// carguen sin compilar, que guarde las líneas sin que nadie abra la pantalla, que no repita las que no cambian y que un fallo no lo pare
const test = require('node:test');
const assert = require('node:assert/strict');
const { modelo } = require('../shared/modelo');
const { basketPicks } = require('../services/basket/picks');

const NOW = Date.parse('2026-12-22T12:00:00Z'), DAY = 864e5;
const iso = d => new Date(NOW - d * DAY).toISOString();
const side = (id, abbr) => ({ id, abbr, name: `Equipo ${abbr}`, logo: '', score: null, record: '' });
const game = (n, over = {}) => ({ id: `nba:${n}`, league: 'nba', date: iso(-0.5), state: 'pre', status: '', clock: '', home: side('1', 'AAA'), away: side('2', 'BBB'), ...over });
const log = (team, i) => ({ id: `g${team}${i}`, date: iso(2 * i + 2), season: 2027, type: 'reg', home: i % 2 === 0, opp: 'CCC', team, teamId: team, result: 'W', score: '', min: 34, pts: 22 + (i % 7), reb: 7 + (i % 3), ast: 5, stl: 1, blk: 0, tov: 2, fg3m: 2 });
const logs = team => ({ currentSeason: 2027, players: [{ id: `p${team}`, name: `Jugador ${team}`, pos: 'G', jersey: '1', headshot: '', injury: null, games: Array.from({ length: 30 }, (_, i) => log(team, i)) }] });
const odds = (price = 1.9) => ({ books: ['Betway'], sources: { Betway: { ok: true, msg: '', ts: NOW - 60e3 } }, markets: ['1', '2'].map(t => ({
  key: `player|Puntos|jugador ${t}|23.5`, market: 'Puntos', period: 98, line: 23.5,
  outcomes: [{ id: 'over', name: 'Más', prices: { Betway: price } }, { id: 'under', name: 'Menos', prices: { Betway: 1.9 } }]
})) });

function setup({ games = [game(1)], price = () => 1.9, teamLogs = async (_, t) => logs(t), newsFor } = {}) {
  const saved = [], published = [], clock = { t: NOW };
  const svc = basketPicks({
    teamLogs, leagueGames: async () => ({ games: [] }), injuries: async () => [], gamesOf: async () => games,
    dayOf: t => new Date(t).toISOString().slice(0, 10), now: () => clock.t, newsFor,
    call: async (service, _m, path, body) => {
      if (path === '/internal/model-weights') return { player: 0.3, team: 0.25, markets: {}, teamKinds: {} };
      if (service === 'odds') return odds(price());
      if (path === '/internal/published') { published.push(...body.list); return { saved: body.list.length }; }
      saved.push(...body.list);
      return { saved: body.list.length };
    }
  });
  return { svc, saved, published, clock };
}

test('guarda las líneas de los partidos por jugar sin que nadie abra la pantalla, y no repite las que no cambian', async () => {
  let price = 1.9;
  const { svc, saved, clock } = setup({ price: () => price });
  const r = await svc.record();
  assert.equal(r.failed, 0);
  assert.equal(saved.length, 4); // más y menos de los dos jugadores
  assert.ok(saved.every(x => x.sport === 'basket' && x.match === 'nba:1' && x.p > 0 && x.p < 1 && x.pMarket > 0));
  assert.equal(saved[0].key, 'player|Puntos|jugador 2|23.5');
  await svc.record();
  assert.equal(saved.length, 4);
  price = 2.1; clock.t += 60e3;
  await svc.record();
  assert.ok(saved.length > 4, 'con otra cuota se guardan otra vez');
});

test('los partidos empezados o a más de 48 h no se guardan', async () => {
  const { svc, saved } = setup({ games: [game(1, { state: 'in', date: iso(0.05) }), game(2, { date: iso(-3) })] });
  assert.equal((await svc.record()).games, 0);
  assert.equal(saved.length, 0);
});

test('si falla la fuente de un equipo salen las del otro, y a la siguiente se vuelve a intentar', async () => {
  let down = true;
  const { svc, clock } = setup({ teamLogs: async (_, t) => { if (down && t === '1') throw new Error('ESPN caído'); return logs(t); } });
  const ask = () => svc.reply({ ids: ['nba:1'], days: ['2026-12-23'] });
  const err = console.error; console.error = () => {};
  const a = await ask();
  console.error = err;
  assert.equal(a.considered, 2);
  down = false; clock.t += 10e3;
  assert.equal((await ask()).considered, 4);
});

test('la respuesta da la misma probabilidad que el modelo de la interfaz y va sin repetir el partido', async () => {
  const { svc } = setup();
  const r = await svc.reply({ ids: ['nba:1', 'nba:99'], days: ['2026-12-23'] });
  const { playerPicks } = await modelo('basket-picks');
  const [mine] = playerPicks(game(1), 'home', logs('1'), odds(), []);
  const same = r.picks.find(p => p.id === mine.id);
  assert.equal(same.game, 'nba:1');
  assert.ok(Math.abs(same.p - mine.p) < 1e-4 && Math.abs(same.ev - mine.ev) < 1e-4);
  assert.deepEqual(r.games, { 'nba:1': { read: NOW - 60e3, any: true, book: true } });
});

test('con una casa elegida que no tiene cuotas, se dice', async () => {
  const { svc } = setup();
  const r = await svc.reply({ ids: ['nba:1'], days: ['2026-12-23'], book: 'Winamax' });
  assert.equal(r.considered, 0);
  assert.deepEqual([r.games['nba:1'].any, r.games['nba:1'].book], [true, false]);
});

test('publica las que enseña y salen a cuenta, una vez cada una, y con la cuota de entonces', async () => {
  let price = 2.6;
  const { svc, published, clock } = setup({ price: () => price });
  const ask = (book) => svc.reply({ ids: ['nba:1'], days: ['2026-12-23'], book });
  const r = await ask(), { top, rest } = r.best['nba:1'], good = [top, ...rest].filter(p => p && p.ev >= 0.02);
  assert.ok(good.length >= 1 && rest.length <= 4);
  assert.deepEqual(published.map(x => x.title).sort(), good.map(p => p.title).sort());
  assert.equal(published[0].price, 2.6);
  // Con otra cuota no se vuelve a mandar la misma línea; con una casa elegida no se publica nada
  const n = published.length;
  price = 2.7; clock.t += 60e3;
  await ask(); await svc.record();
  assert.equal(published.filter(x => x.title === published[0].title).length, 1);
  assert.equal((await ask('Betway')).best, undefined);
  assert.ok(published.length >= n);
});

test('el jugador que según las noticias no juega no sale entre las mejores, y el que duda va marcado', async () => {
  const about = (name, status) => ({ title: `${name} noticia`, summary: '', source: 'x', url: 'https://x', published: new Date(NOW - 36e5).toISOString(), teams: ['nba:1', 'nba:2'], players: [name], tags: ['baja'], outs: [{ name, team: 'nba:1', status }] });
  const { svc } = setup({ price: () => 2.6, newsFor: async () => [about('Jugador 1', 'out'), about('Jugador 2', 'doubt')] });
  const { top, rest } = (await svc.reply({ ids: ['nba:1'], days: ['2026-12-23'] })).best['nba:1'], list = [top, ...rest].filter(Boolean);
  assert.ok(list.every(p => p.who.name !== 'Jugador 1'));
  assert.ok(list.every(p => p.newsNote === 'En duda'));
});

test('tras una baja pide sólo las cuotas de después y, mientras no llegan, lo dice y no recomienda nada', async () => {
  const asked = [];
  const svc = basketPicks({
    teamLogs: async (_, t) => logs(t), leagueGames: async () => ({ games: [] }), injuries: async () => [], gamesOf: async () => [game(1)], dayOf: t => new Date(t).toISOString().slice(0, 10), now: () => NOW,
    call: async (service, _m, path, body) => {
      if (path === '/internal/model-weights') return { player: 0.3, team: 0.25, markets: {}, teamKinds: {} };
      if (service === 'odds') { asked.push(body.since); return body.since ? { books: [], sources: {}, markets: [] } : odds(); }
      return { saved: 0 };
    }
  });
  const ask = () => svc.reply({ ids: ['nba:1'], days: ['2026-12-23'] });
  assert.ok((await ask()).considered > 0);
  svc.since('nba:1', NOW, 'Jugador 9 no juega');
  const r = await ask();
  assert.deepEqual(asked, [undefined, NOW]);
  assert.equal(r.considered, 0);
  assert.equal(r.games['nba:1'].wait, 'Jugador 9 no juega');
});

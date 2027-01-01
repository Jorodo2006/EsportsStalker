// Bajas de la NBA al momento (services/basket/bajas.js). Los titulares son reales, de RotoWire NBA en Bluesky
const test = require('node:test');
const assert = require('node:assert/strict');
const { readPost, statusOf, mergeInjuries, changes, paces, absenceWatch } = require('../services/basket/bajas');
const { sinceImports } = require('../services/odds/odds');

const NOW = Date.parse('2027-01-01T22:00:00Z'), HOUR = 3600e3; // viernes, 17:00 en Nueva York
const iso = t => new Date(t).toISOString();
const st = t => readPost(`Josh Giddey: ${t}\n\nhttps://www.rotowire.com/basketball/player/josh-giddey-5366`)?.status ?? null;

test('titulares: no juega, juega y los que no dicen nada seguro', () => {
  for (const t of ["Won't play Friday", 'Ruled out for Friday', 'Resting Friday', 'Late scratch Friday', 'Downgraded to out', 'Out again Friday', 'To miss at least two more weeks', 'Remains sidelined Friday', 'Officially ruled out Friday']) assert.equal(st(t), 'out', t);
  for (const t of ['Good to go Friday', 'Will play Friday', 'Cleared from injury report', 'Upgraded to available', 'Returning Friday', 'Available and starting Friday']) assert.equal(st(t), 'play', t);
  for (const t of ['Questionable for Friday', 'Doubtful to play Friday', 'Expected to play Friday', "Won't return Friday", 'Dishes out 12 assists in loss', 'Just misses triple-double Friday', 'Missing from injury report', 'Out Friday, will play Saturday', 'Cleared for on-court activity', 'Scores 24 before fouling out', "Won't play in preseason finale", 'To miss back-to-backs', 'Not starting Friday', 'Returning to Warriors']) assert.equal(st(t), null, t);
});

const team = (id, name, date) => ({ id, abbr: id, game: { id: 'nba:1', date: iso(date) }, players: [{ id: `p${id}`, name }] });
const post = (text, at) => ({ text, at, url: 'u' });
test('sólo cuenta para el partido del que habla, y manda lo último', () => {
  const friday = [team('1', 'Luka Dončić', NOW + 4 * HOUR)];
  const of = (...posts) => statusOf(posts, friday).get('p1')?.status;
  assert.equal(of(post('Luka Doncic: Ruled out Friday', NOW - HOUR)), 'out');
  assert.equal(of(post('Luka Doncic: Ruled out Thursday', NOW - 20 * HOUR)), undefined);
  assert.equal(of(post('Luka Doncic: Downgraded to out', NOW - 22 * HOUR)), undefined, 'sin día y de ayer');
  assert.equal(of(post('Luka Doncic: Downgraded to out', NOW - HOUR)), 'out');
  assert.equal(of(post('Luka Doncic: Good to go Friday', NOW), post('Luka Doncic: Ruled out Friday', NOW - HOUR)), 'play');
  // El partido es la madrugada del sábado en España, pero viernes en EE. UU.
  assert.equal(statusOf([post('Luka Doncic: Out Friday', NOW)], [team('1', 'Luka Doncic', Date.parse('2027-01-02T03:30:00Z'))]).get('p1').status, 'out');
  assert.equal(statusOf([post('Luka Doncic: Out Friday', NOW)], [friday[0], team('2', 'Luka Doncic', NOW + 4 * HOUR)]).size, 0, 'dos con el mismo nombre');
});

test('RotoWire sobre el parte de ESPN: gana el más nuevo', () => {
  const espn = (status, at) => [{ playerId: 'p1', name: 'A B', teamId: '1', team: 'AAA', status, detail: '', date: iso(at) }];
  const fast = (status, at) => new Map([['p1', { playerId: 'p1', name: 'A B', teamId: '1', team: 'AAA', status, at, url: 'u', head: 'x', source: 'RotoWire' }]]);
  assert.equal(mergeInjuries(espn('Day-To-Day', NOW - HOUR), fast('out', NOW))[0].status, 'Out');
  assert.equal(mergeInjuries(espn('Day-To-Day', NOW), fast('out', NOW - HOUR))[0].status, 'Day-To-Day');
  assert.equal(mergeInjuries(espn('Out', NOW - HOUR), fast('play', NOW)).length, 0);
  assert.equal(mergeInjuries(espn('Out', NOW), fast('play', NOW - HOUR))[0].status, 'Out');
  assert.equal(mergeInjuries([], fast('out', NOW))[0].status, 'Out');
  assert.deepEqual(mergeInjuries(espn('Out', NOW), new Map()), espn('Out', NOW));
});

test('la primera mirada a un partido no es noticia; luego, lo que cambia', () => {
  const m = (...ids) => new Map(ids.map(id => [id, { playerId: id }]));
  assert.deepEqual(changes(null, m('a')), []);
  assert.deepEqual(changes(m('a'), m('a', 'b')).map(c => c.kind + c.i.playerId), ['outb']);
  assert.deepEqual(changes(m('a', 'b'), m('a')).map(c => c.kind + c.i.playerId), ['backb']);
});

test('más seguido en las 3 horas de antes y nada sin partidos', () => {
  assert.equal(paces(Infinity), null);
  assert.ok(paces(2 * HOUR).espn < paces(10 * HOUR).espn && paces(2 * HOUR).feed < paces(10 * HOUR).feed);
});

test('tras una baja sólo valen las cuotas leídas después', () => {
  const list = [{ ts: 100 }, { ts: 200 }];
  assert.deepEqual(sinceImports(list, 150), [{ ts: 200 }]);
  assert.equal(sinceImports(list, 0), list);
});

// El recorrido entero, con las fuentes de prueba
function setup({ key = true } = {}) {
  const clock = { t: NOW }, calls = [], since = [], rows = [];
  let list = [], feed = [], read = 0, accept = true;
  const g = { id: 'nba:1', league: 'nba', state: 'pre', date: iso(NOW + 2 * HOUR), home: { id: '1', abbr: 'AAA', name: 'Equipo A' }, away: { id: '2', abbr: 'BBB', name: 'Equipo B' } };
  const w = absenceWatch({
    games: async () => [g], rosterOf: async id => [{ id: `p${id}`, name: id === '1' ? 'Luka Doncic' : 'Otro Cualquiera' }], refresh: async () => {}, now: () => clock.t,
    injuries: async () => mergeInjuries(list, w.fast()), logsOf: async () => ({ currentSeason: 2027, players: [] }), lib: async () => ({ keyAbsentee: () => (key ? {} : null), matchOfGame: () => ({ a: {}, b: {} }) }),
    picks: { since: (...a) => since.push(a), recordGame: async () => ({ saved: 0, any: read > 0, read }) },
    call: async (_s, _m, path, body) => { calls.push({ path, body }); return path === '/internal/odds/reread' ? { ok: accept } : {}; },
    query: async (sql, p) => { rows.push({ sql, p }); return { rows: [] }; },
    fetcher: async () => ({ ok: true, json: async () => ({ feed }) })
  });
  const say = (text, at = clock.t) => feed.push({ post: { uri: `at://x/${feed.length}`, author: { handle: 'rotowirenba.bsky.social' }, indexedAt: iso(at), record: { text, createdAt: iso(at) } } });
  const step = async (ms = 60e3) => { clock.t += ms; await w.tick(); };
  return { w, clock, calls, since, rows, say, step, set: o => { if ('list' in o) list = o.list; if ('read' in o) read = o.read; if ('accept' in o) accept = o.accept; }, paths: p => calls.filter(c => c.path === p) };
}
const quiet = async fn => { const l = console.log; console.log = () => {}; try { await fn(); } finally { console.log = l; } };

test('una baja nueva: deja de valer lo leído, pide releer, y avisa una vez por lectura', () => quiet(async () => {
  const s = setup();
  await s.w.tick();
  assert.equal(s.calls.length, 0);
  s.set({ accept: false }); s.say("Luka Doncic: Won't play Friday");
  await s.step();
  assert.deepEqual(s.since.map(x => x[2]), ['Luka Doncic no juega']);
  assert.equal(s.paths('/internal/alerts/news')[0].body.items[0].outs[0].name, 'Luka Doncic');
  assert.equal(s.paths('/internal/alerts/value').length, 0, 'sin cuotas nuevas no se avisa de valor');
  // Con el tope de lecturas lleno, se insiste; aceptada, no se repite
  s.set({ accept: true }); await s.step(); await s.step();
  assert.equal(s.paths('/internal/odds/reread').length, 2);
  s.set({ read: s.clock.t }); await s.step(); await s.step();
  assert.equal(s.paths('/internal/alerts/value').length, 1);
  assert.equal(s.paths('/internal/alerts/value')[0].body.why, 'Luka Doncic no juega');
  s.set({ read: s.clock.t }); await s.step();
  assert.equal(s.paths('/internal/alerts/value').length, 2, 'ha llegado la otra casa');
  // ESPN lo confirma: no es otra baja
  s.set({ list: [{ playerId: 'p1', name: 'Luka Doncic', teamId: '1', status: 'Out', date: iso(s.clock.t) }] }); await s.step();
  assert.equal(s.rows.filter(r => /INSERT/.test(r.sql)).length, 1);
}));

test('lo que ya estaba al arrancar no es noticia, y quien no es habitual se apunta sin gastar una lectura', () => quiet(async () => {
  const a = setup(); a.say('Luka Doncic: Ruled out Friday', NOW - HOUR);
  await a.w.tick(); await a.step();
  assert.equal(a.calls.length, 0);
  const b = setup({ key: false }); await b.w.tick(); b.say('Luka Doncic: Ruled out Friday'); await b.step();
  assert.equal(b.paths('/internal/odds/reread').length, 0);
  assert.equal(b.rows.filter(r => /INSERT/.test(r.sql)).length, 1);
}));

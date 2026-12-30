// Córners, remates, a puerta, faltas y tarjetas de los equipos (team-lines.js), con los títulos que mandan las casas de verdad
const test = require('node:test');
const assert = require('node:assert');
const TL = require('../services/football/team-lines');
const { kindsOfRow } = require('../services/bets/tuning');

const m = { id: '1', home: { id: '1', name: 'Tottenham Hotspur', short: 'Tottenham', logo: '' }, away: { id: '2', name: 'AFC Bournemouth', short: 'Bournemouth', logo: '' } };
// Una liga de 6 equipos a doble vuelta: el 1 hace muchos córners y al 2 le hacen muchos
const FOR = { 1: 8, 2: 4, 3: 5, 4: 5, 5: 5, 6: 5 }, AGAINST = { 2: 3 };
const league = () => {
  const out = [];
  for (let r = 0; r < 2; r++) for (let h = 1; h <= 6; h++) for (let a = 1; a <= 6; a++) {
    if (h === a) continue;
    const c = (x, y) => FOR[x] + (AGAINST[y] || 0);
    out.push({ date: new Date(Date.UTC(2026, 7, 1 + out.length)).toISOString(), t: [[String(h), `E${h}`, '', c(h, a), 12, 4, 2, 0, 11], [String(a), `E${a}`, '', c(a, h), 12, 4, 2, 0, 11]], p: [] });
  }
  return out;
};

test('lo esperado cuenta lo que hace uno y lo que concede el otro', () => {
  const x = TL.expected(league(), 'corners', '1', '2');
  assert.ok(x.a > x.b + 2 && x.a > x.avg, JSON.stringify(x));
  assert.equal(TL.expected(league().slice(0, 5), 'corners', '1', '2'), null, 'con cuatro partidos no se calcula');
});

test('el perfil separa contra quién: a los que más conceden les hace más', () => {
  const G = TL.byTeam(TL.usable(league()), TL.STATS.corners.of), p = TL.profile(G, '3', true);
  assert.equal(p.games, 20);
  assert.equal(p.last.length, 5);
  assert.ok(p.split.f.high > p.split.f.low);
  assert.equal(p.topC[0].c, 8, 'el que más le hizo es el 1');
});

test('las líneas de las casas se reconocen por su título, del equipo que es y nunca las de una mitad ni los tiros libres', () => {
  const real = require('./fixtures/futbol-equipos.json');
  const lines = TL.bookLines(real.odds, real.m), keys = new Set(lines.map(l => l.key));
  for (const k of real.keys) assert.ok(keys.has(k), k);
  assert.ok(lines.every(l => /^(team_)?(corners|shots|sot|fouls|cards)\|0\|[ab]?\|\d+\.5$/.test(l.key)), 'claves que sabe resolver settle.js');
  assert.ok(lines.some(l => l.over.Betway) && lines.some(l => l.over.Winamax));
  for (const l of lines) for (const dir of ['over', 'under']) for (const s of Object.values(l.src[dir])) assert.ok(!/libre|mitad|tiempo|parte/i.test(s.key), s.key);
});

test('la probabilidad de la casa: con las dos cuotas se reparte el margen', () => {
  const p = TL.marketP({ over: { A: 1.9 }, under: { A: 1.9 } }, 'over');
  assert.ok(Math.abs(p.p - 0.5) < 1e-6 && p.twoWay);
  assert.equal(TL.marketP({ over: { A: 3 }, under: {} }, 'over').twoWay, false);
  assert.equal(TL.marketP({ over: { A: 3 }, under: {} }, 'under'), null);
});

test('el tablero: sin cuotas enseña lo del modelo; con una cuota alta sale un pick con valor y su clave en la casa', () => {
  const none = TL.teamBoard(m, [league()], null, 0.2);
  assert.ok(none.ready && !none.picks.length);
  assert.equal(none.stats.length, 5);
  assert.ok(none.stats[0].lines.every(l => l.price === null && l.pMarket === null && l.p === l.pModel));
  const ex = none.stats.find(s => s.stat === 'corners'), line = Math.round(ex.a + ex.b) - 0.5;
  const odds = { sources: { Winamax: { ts: Date.now() }, Betway: { ts: Date.now() } }, markets: [{ key: `corners|0||${line}`, line, label: 'Córners', outcomes: [{ id: 'over', label: 'Más', prices: { Winamax: 2.2, Betway: 1.7 } }, { id: 'under', label: 'Menos', prices: { Winamax: 1.65, Betway: 2.1 } }] }] };
  const b = TL.teamBoard(m, [league()], odds, 0.2), pick = b.stats.flatMap(s => s.lines).find(l => l.id === b.picks[0]);
  assert.ok(pick, JSON.stringify(b.stats.flatMap(s => s.lines).filter(l => l.price).map(l => [l.id, l.pModel, l.pMarket, l.ev, l.rel.score])));
  assert.equal(pick.id, `corners|0||${line}#over`);
  assert.equal(pick.book, 'Winamax');
  assert.ok(pick.ev >= 0.02);
  assert.match(pick.why, /Se esperan/);
});

test('la línea que la casa no manda en medio de las suyas sale con lo del modelo, sin cuota ni pick; en una escalera a saltos no se inventa ninguna', () => {
  const ou = line => ({ key: `corners|0||${line}`, line, outcomes: [{ id: 'over', prices: { Bet365: 1.9 } }, { id: 'under', prices: { Bet365: 1.9 } }] });
  const over = lines => TL.teamBoard(m, [league()], { markets: lines.map(ou), sources: {} }, 0.2);
  const b = over([7.5, 8.5, 10.5, 11.5]), L = b.stats.find(s => s.stat === 'corners').lines.filter(l => !l.side && l.dir === 'over');
  assert.deepEqual(L.map(l => l.line), [7.5, 8.5, 9.5, 10.5, 11.5]);
  assert.ok(L[2].price === null && L[2].pMarket === null && L[2].p === L[2].pModel && !b.picks.includes(L[2].id));
  assert.deepEqual(over([9.5, 11.5, 13.5]).stats.find(s => s.stat === 'corners').lines.filter(l => !l.side && l.dir === 'over').map(l => l.line), [9.5, 11.5, 13.5]);
});

test('las tarjetas nunca llegan a tener valor y lo que se aleja mucho de la casa no es un pick', () => {
  const base = { price: 2, stat: 'cards', side: null, rel: { score: 50 }, pModel: 0.55, pMarket: 0.5, ev: 0.05 };
  assert.equal(TL.reliability({ stat: 'cards', games: 20, pModel: 0.5, pMarket: 0.5, books: 3, age: 0 }).score, 50);
  assert.deepEqual(TL.picksOf([{ ...base, id: 'a' }, { ...base, id: 'b', stat: 'shots', pModel: 0.8 }, { ...base, id: 'c', stat: 'sot', pModel: 0.45 }]), ['a']);
});

test('las claves tienen su propio peso en el reajuste', () => {
  for (const k of ['team_corners|0|a|4.5', 'cards|0||4.5', 'team_shots|0|b|11.5', 'sot|0||8.5']) assert.deepEqual(kindsOfRow('football', k), ['fb_teams'], k);
  assert.deepEqual(kindsOfRow('football', 'corners|0||9.5'), ['fb_corners']);
});

test('las líneas se guardan solas: las de dos lados sin casa, las que tienen valor con ella, y sólo lo que cambia', async () => {
  const { recorder } = require('../services/football/record');
  const T0 = Date.UTC(2026, 11, 27, 10), l = x => ({ title: 't', book: 'Winamax', price: 2, p: 0.52, pModel: 0.6, pMarket: 0.5, ev: -0.02, rel: { score: 70 }, twoWay: true, side: 'a', dir: 'over', ...x, id: `${x.key}#over` });
  const value = l({ key: 'team_shots|0|a|11.5', ev: 0.04, src: { key: 'wmx|Número de tiros por A|total=11.5', out: 'over' } });
  const board = { ready: true, picks: [value.id], stats: [{ stat: 'shots', what: 'remates', lines: [value, l({ key: 'team_shots|0|a|12.5' }), l({ key: 'shots|0||27.5', twoWay: false }), l({ key: 'shots|0||30.5', price: null })] }] };
  const all = [{ ...l({ key: 'corners|0||9.5' }), market: 'Total de córners' }, l({ key: 'total|0||2.5' })];
  const games = [{ id: '1', state: 'pre', date: new Date(T0 + 3600e3).toISOString() }, { id: '2', state: 'pre', date: new Date(T0 + 60 * 3600e3).toISOString() }, { id: '3', state: 'in', date: new Date(T0 - 3600e3).toISOString() }, { id: 'mal', state: 'pre', date: new Date(T0 + 7200e3).toISOString() }]
    .map(x => ({ ...x, home: { name: 'A' }, away: { name: 'B' }, leagueName: 'L' }));
  const got = [], r = recorder({ matches: async () => games, teams: async x => { if (x.id === 'mal') throw new Error('prueba'); return board; }, picks: async () => ({ all }), send: async x => { got.push(...x); }, now: () => T0, wait: async () => {} });
  const err = console.error; console.error = () => {};
  try {
    assert.deepEqual(await r.record(), { games: 2, saved: 3, failed: 1 });
    assert.deepEqual(got.map(x => [x.match, x.key, x.book, x.closeKey]), [['1', 'team_shots|0|a|11.5', 'Winamax', 'wmx|Número de tiros por A|total=11.5'], ['1', 'team_shots|0|a|12.5', '', undefined], ['1', 'corners|0||9.5', '', undefined]]);
    assert.equal((await r.record()).saved, 0, 'si no cambia nada, no se vuelve a mandar');
  } finally { console.error = err; }
});

// El historial de todos los niveles del tenis (server/services/tennis/niveles.js), cómo se quita el margen (picks.js) y las líneas que se
// guardan para medir (record.js). Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada';
const M = require('../services/tennis/model');
const { createLevels, mergeLevels, rowsOf, cutOf, pack, unpack, VERSION } = require('../services/tennis/niveles');
const { fairOf, marketProb } = require('../services/tennis/picks');
const { recorder, rowsOf: linesOf } = require('../services/tennis/record');

const row = (date, w, l, o = {}) => ({
  tourney_id: date, surface: 'Clay', indoor: 'O', tourney_date: date, match_num: '1', round: 'R32', score: '6-4 6-4', best_of: '3', winner_name: w, winner_rank: '100', winner_rank_points: '600', winner_age: '22.5',
  loser_name: l, loser_rank: '200', loser_rank_points: '300', loser_age: '30.1', w_ace: '5', w_svpt: '60', w_1stWon: '30', w_2ndWon: '10', l_ace: '2', l_svpt: '65', l_1stWon: '26', l_2ndWon: '11', ...o
});

test('mergeLevels: un partido que está en dos fuentes cuenta una vez, y manda el circuito principal', () => {
  const main = [row('20260105', 'Ana Uno', 'Bea Dos')], archive = [row('20260106', 'Ana Uno', 'Bea Dos', { surface: 'Hard' }), row('20260106', 'Cris Tres', 'Bea Dos')];
  const out = mergeLevels([{ rows: main }, { rows: archive, low: true }]);
  assert.equal(out.length, 2);
  assert.equal(out[0].surface, 'Clay');
  // Dos cruces en el mismo mes del circuito principal son dos partidos
  assert.equal(mergeLevels([{ rows: [...main, row('20260119', 'Ana Uno', 'Bea Dos')] }]).length, 2);
});

test('rowsOf: lee un CSV con comillas y sin columnas que falten', () => {
  const [r] = rowsOf('tourney_id,tourney_name,tourney_date,winner_name,loser_name,score\r\n7,"Lima, Peru",20260105,Ana Uno,Bea Dos,6-4 6-4\r\n');
  assert.equal(r.winner_name, 'Ana Uno');
  assert.equal(r.score, '6-4 6-4');
  assert.equal(r.w_ace, '');
  assert.throws(() => rowsOf('<!DOCTYPE html>\n<html>'), /formato/);
});

test('la foto se guarda y se recupera: seguir desde ella da lo mismo que contarlo todo de una vez', () => {
  const P = M.paramsOf('atp', true), names = ['Ana Uno', 'Bea Dos', 'Cris Tres', 'Dani Cuatro'];
  const all = Array.from({ length: 60 }, (_, i) => row(`2026${String(1 + Math.floor(i / 6)).padStart(2, '0')}${String(1 + (i % 6) * 4).padStart(2, '0')}`, names[i % 4], names[(i + 1 + (i % 3)) % 4] === names[i % 4] ? names[(i + 3) % 4] : names[(i + 1 + (i % 3)) % 4]));
  const cut = '20260701', whole = M.replay(all, null, P);
  const base = M.replay(all.filter(r => r.tourney_date < cut), null, P);
  const later = M.replay(all.filter(r => r.tourney_date >= cut), null, P, unpack(JSON.parse(JSON.stringify(pack(base, cut)))));
  const day = M.daysOf('20261101'), prob = st => M.predict(st.players.get('ana uno'), st.players.get('bea dos'), 'Clay', day, st.avgOf('Clay'), 3, P);
  assert.ok(Math.abs(prob(whole).pModel - prob(later).pModel) < 0.002, `${prob(whole).pModel} y ${prob(later).pModel}`);
  assert.ok(Math.abs(prob(whole).aces.a - prob(later).aces.a) < 1e-3);
});

test('cutOf: el primer día de hace dos meses, también al cambiar de año', () => {
  assert.equal(cutOf(Date.UTC(2026, 11, 31)), '20261001');
  assert.equal(cutOf(Date.UTC(2027, 0, 2)), '20261101');
});

test('createLevels: prepara la foto una vez, la guarda y luego sólo avanza lo que falta', async () => {
  const head = Object.keys(row('20250106', 'a', 'b')), csv = rows => [head.join(','), ...rows.map(r => head.map(k => r[k]).join(','))].join('\n');
  const files = { '2025.csv': [row('20250106', 'Ana Uno', 'Bea Dos')], '2026_challenger.csv': [row('20260302', 'Cris Tres', 'Bea Dos'), row('20261116', 'Ana Uno', 'Cris Tres')] };
  const store = new Map(), asked = [];
  let today = Date.UTC(2026, 11, 31);
  const make = () => createLevels({ now: () => today, pause: async () => {}, log: () => {}, load: async k => (store.has(k) ? JSON.parse(store.get(k)) : undefined), save: async (k, v) => { store.set(k, JSON.stringify(v)); },
    fetchText: async url => { const f = url.split('/').pop(); asked.push(f); return csv(files[f] || []); } });
  const L = make();
  assert.equal(await L.stateOf('atp', []), null, 'sin foto no hay estado');
  await L.prepare('atp');
  assert.equal(L.readyTo('atp'), '20261001');
  assert.equal(JSON.parse(store.get('niveles:atp')).v, VERSION);
  const st = await L.stateOf('atp', [{ rows: files['2026_challenger.csv'], low: true }]);
  assert.deepEqual([...st.players.values()].map(p => p.n), [2, 2, 2], 'el de marzo está en la foto y no se cuenta otra vez');
  // Reiniciado el mismo mes: no pide nada. Al mes siguiente, sólo el año que toca
  asked.length = 0;
  const again = make(); await again.prepare('atp');
  assert.equal(asked.length, 0);
  today = Date.UTC(2027, 1, 3); await again.prepare('atp');
  assert.equal(again.readyTo('atp'), '20261201');
  assert.ok(asked.length && asked.every(f => /2026/.test(f)), asked.join());
  assert.equal((await again.stateOf('atp', [])).players.get('ana uno').n, 2);
});

test('activity: torneos de las cinco últimas semanas, sin contar el de ahora, y vuelta de un parón', () => {
  const day = M.daysOf('20260601'), log = ds => ({ log: ds });
  assert.deepEqual(M.activity(log([day - 60, day - 28, day - 14, day - 7, day - 1, day]), day), { weeks: 3, away: false });
  assert.deepEqual(M.activity(log([day - 60, day]), day), { weeks: 0, away: true });
  assert.deepEqual(M.activity({}, day), { weeks: 0, away: true });
});

test('sin margen: la potencia quita más a la cuota alta, y en totales y hándicaps se reparte por igual', () => {
  const even = fairOf([1.3, 3.4], 1, true), power = fairOf([1.3, 3.4], 1, false);
  assert.ok(power < even, `${power} < ${even}`);
  assert.ok(Math.abs(fairOf([1.3, 3.4], 0, false) + power - 1) < 1e-6);
  const line = (key, prices) => ({ key, group: '', outcomes: prices.map(p => ({ prices: p })) });
  const t = line('total|0||21.5', [{ winamax: 1.5 }, { winamax: 2.4 }]);
  assert.ok(Math.abs(marketProb(t, t.outcomes[0]) - (1 / 1.5) / (1 / 1.5 + 1 / 2.4)) < 1e-9);
});

test('Winamax manda sobre Betway: si Betway paga de más, sale como valor', () => {
  const l = { key: 'moneyline|0||', group: 'Ganador', outcomes: [{ prices: { winamax: 1.8, betway: 2.1 } }, { prices: { winamax: 1.9, betway: 1.68 } }] };
  const p = marketProb(l, l.outcomes[0]), wmx = fairOf([1.8, 1.9], 0, false), btw = fairOf([2.1, 1.68], 0, false);
  assert.ok(Math.abs(p - (wmx + 0.25 * btw) / 1.25) < 1e-9);
  assert.ok(p * 2.1 > 1.02, 'con valor en Betway');
});

test('las líneas guardadas: sólo las que se saben resolver, con casa las que tienen valor, y sin repetir lo que no cambia', async () => {
  const m = { id: 'uc:1', state: 'pre', date: '2027-01-02T10:00:00Z', tournament: 'United Cup', a: { name: 'Ana Uno' }, b: { name: 'Bea Dos' } };
  const pick = (id, o = {}) => ({ id, title: id, market: 'M', selection: 'Sí', book: 'betway', price: 1.8, p: 0.6, pModel: 0.6, pMarket: 0.55, ev: 0.08, rel: { score: 70 }, ...o });
  const picks = [pick('moneyline|0||#a'), pick('moneyline|0||#b', { ev: -0.05 }), pick('betway|Ganará un set|#x'), pick('wmx|Tiebreak|#yes'), pick('total|0||20.5#over', { p: 0.99 })];
  const rows = linesOf(m, picks, x => x.ev >= 0.02);
  assert.deepEqual(rows.map(r => r.key), ['moneyline|0||', 'moneyline|0||', 'wmx|Tiebreak|']);
  assert.deepEqual(rows.map(r => r.book), ['betway', '', 'betway']);
  assert.equal(rows[2].selection, 'Sí');
  assert.equal(linesOf({ ...m, level: 'challenger' }, picks, () => true)[0].group, 'Challenger · M');
  const sent = [], R = recorder({ now: () => Date.parse('2027-01-01T10:00:00Z'), matches: async () => [m, { ...m, id: 'x', state: 'in' }], picks: async () => ({ ready: true, picks }), isPick: () => true, send: async l => sent.push(...l), wait: async () => {} });
  assert.equal((await R.record()).saved, 3);
  assert.equal((await R.record()).saved, 0);
  assert.equal(sent.length, 3);
});

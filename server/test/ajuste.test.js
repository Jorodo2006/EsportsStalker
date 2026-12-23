// Reajuste diario del modelo de baloncesto (server/services/bets/tuning.js): sólo cambia si mejora en días que no se usaron para
// ajustar, poco a poco y con muestra suficiente
const test = require('node:test');
const assert = require('node:assert');
const { fitWeight, blend } = require('../services/bets/tuning');

// Líneas inventadas: la verdad es la mezcla con peso `truth`; el modelo y la casa difieren al azar
function lines(n, truth, seed) {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, () => {
    const f = 0.3 + 0.4 * rnd(), m = Math.min(0.95, Math.max(0.05, f + (rnd() - 0.5) * 0.3));
    return { m, f, y: rnd() < blend(m, f, truth) ? 1 : 0 };
  });
}

test('si el modelo acierta más de lo que se le deja pesar, sube, pero como mucho 0,05', () => {
  const r = fitWeight(lines(20000, 1, 1), lines(3000, 1, 2), 0.3);
  assert.ok(r.fitW >= 0.6, `ajuste ${r.fitW}`);
  assert.strictEqual(r.w, 0.35);
  assert.strictEqual(r.applied, true);
  assert.ok(r.ll.next < r.ll.prev);
});

test('si en los días de prueba no mejora, no cambia (lo que ajusta bien y prueba mal es sobreentrenarse)', () => {
  // Ajuste con datos en los que el modelo vale; prueba con datos en los que sólo vale la casa
  const r = fitWeight(lines(6000, 0.8, 3), lines(1500, 0, 4), 0.3);
  assert.strictEqual(r.applied, false);
  assert.strictEqual(r.w, 0.3);
  assert.match(r.reason, /no mejora/);
});

test('con poca muestra no se toca', () => {
  const r = fitWeight(lines(800, 0.6, 5), lines(100, 0.6, 6), 0.3);
  assert.deepStrictEqual([r.applied, r.w], [false, 0.3]);
  assert.match(r.reason, /poca muestra/);
});

test('nunca pasa de 0,5', () => {
  const r = fitWeight(lines(6000, 1, 7), lines(1500, 1, 8), 0.48);
  assert.ok(r.w <= 0.5);
});

// ---------- Desde el 9-12-2026: fútbol y un peso por mercado en baloncesto ----------
const T = require('../services/bets/tuning');

test('la rebaja de una línea de fútbol se saca de lo que guardó', () => {
  const m = 0.6, f = 0.45, base = 0.25;
  // Con la rebaja de 0,5 (el modelo se alejaba de la casa en el 1X2): peso 0,125
  const p = T.plain(m, f, base * 0.5);
  assert.ok(Math.abs(T.scaleOf(p, m, f, base) - 0.5) < 1e-6);
  // Si el modelo y la casa coinciden, el peso no importa
  assert.strictEqual(T.scaleOf(0.5, 0.5, 0.5, base), 1);
});

test('cada línea va a su tipo: el general y, en baloncesto, el de su mercado', () => {
  assert.deepStrictEqual(T.kindsOfRow('basket', 'player|Rebotes|nikola jokic|11.5'), ['player', 'player:Rebotes']);
  assert.deepStrictEqual(T.kindsOfRow('basket', 'total|0||221.5'), ['team', 'team:total']);
  assert.deepStrictEqual(T.kindsOfRow('basket', 'team_total|0|a|110.5'), ['team', 'team:team_total']);
  assert.deepStrictEqual(T.kindsOfRow('football', 'moneyline|0||'), ['fb_match']);
  assert.deepStrictEqual(T.kindsOfRow('football', 'wmx|Realiza 2 o más remates|count=2'), ['fb_player']);
  assert.deepStrictEqual(T.kindsOfRow('football', 'corners|0||9.5'), ['fb_corners']);
  // Las de «Remates y faltas» no llevan la casa: no se reajustan
  assert.deepStrictEqual(T.kindsOfRow('football', 'fprop|shots|2|83|1234'), []);
  assert.deepStrictEqual(T.kindsOfRow('tennis', 'moneyline|0||'), []);
});

test('un mercado sin cambio aplicado sigue al general; con uno, se queda el suyo', () => {
  const h = [
    { day: '2026-12-01', kind: 'player', w: 0.3, applied: false },
    { day: '2026-12-01', kind: 'player:Rebotes', w: 0.3, applied: false },
    { day: '2026-12-02', kind: 'player', w: 0.35, applied: true },
    { day: '2026-12-02', kind: 'player:Puntos', w: 0.25, applied: true }
  ];
  const w = T.weightsOf(h);
  assert.strictEqual(w.player, 0.35);
  assert.deepStrictEqual(w.sub, { 'player:Puntos': 0.25 });
  assert.strictEqual(w.fb_match, T.DEFAULTS.fb_match);
  assert.strictEqual(T.weightAt(h, 'player', '2026-12-02'), 0.3);
  assert.strictEqual(T.weightAt(h, 'player', '2026-12-03'), 0.35);
});

// Líneas resueltas inventadas para plan(): la verdad es la mezcla con peso truth (de la interfaz o de fútbol)
function rowsOf(n, truth, seed, kinds, mix, now, days = 40) {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, () => {
    const f = 0.3 + 0.4 * rnd(), m = Math.min(0.95, Math.max(0.05, f + (rnd() - 0.5) * 0.3));
    const t = now - rnd() * days * 864e5;
    const pt = mix === 'plain' ? T.plain(m, f, truth) : T.blend(m, f, truth);
    // p: lo que enseñó la app con el peso de partida
    const p = mix === 'plain' ? T.plain(m, f, T.DEFAULTS[kinds[0]]) : T.blend(m, f, 0.3);
    return { kinds, t, day: new Date(t).toISOString().slice(0, 10), m, f, p, y: rnd() < pt ? 1 : 0 };
  });
}

test('el reajuste del día: generales siempre, un mercado sólo con muestra propia, y fútbol con su mezcla', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const rows = [
    ...rowsOf(6000, 0.8, 11, ['player', 'player:Rebotes'], 'ui', now),
    ...rowsOf(200, 0.8, 12, ['player', 'player:Robos'], 'ui', now),
    ...rowsOf(4000, 0.9, 13, ['fb_match'], 'plain', now)
  ];
  const out = T.plan(rows, [], now);
  const by = Object.fromEntries(out.map(r => [r.kind, r]));
  assert.ok(by.player && by.team && by.fb_match && by.fb_player && by.fb_corners);
  assert.ok(by['player:Rebotes'], 'Rebotes tiene muestra');
  assert.strictEqual(by['player:Robos'], undefined, 'Robos no: no se apunta cada día sin muestra');
  assert.match(by.team.reason, /poca muestra/);
  // El modelo de fútbol acierta más de lo que se le deja: sube un paso (de 0,25 a 0,3)
  assert.strictEqual(by.fb_match.w, 0.3);
  assert.strictEqual(by.fb_match.applied, true);
  assert.strictEqual(by['player:Rebotes'].w, 0.35);
});

test('las escaleras (sólo «más») llevan su propio peso, con el margen quitado como en la interfaz', async () => {
  const { modelo } = require('../shared/modelo');
  assert.equal(T.LADDER_POWER, (await modelo('value')).LADDER_POWER);
  assert.deepStrictEqual(T.kindsOfRow('basket', 'player|Puntos|x|19.5', true), ['player:Escaleras']);
  const row = (key, out, over = {}) => ({ sport: 'basket', match: 'nba:1', key, out, start: '2026-12-01T00:00:00Z', price: '2.00', one_sided: null, p: '0.45', p_model: '0.5', p_market: '0.48', status: 'won', ...over });
  const a = 'player|Puntos|x|19.5', b = 'player|Puntos|y|9.5';
  const xs = T.tuningRows([row(a, 'over'), row(b, 'over'), row(b, 'under'), row(b, 'over', { one_sided: true })]);
  assert.deepStrictEqual(xs.map(x => x.kinds[0]), ['player:Escaleras', 'player', 'player', 'player:Escaleras']);
  assert.ok(Math.abs(xs[0].f - Math.pow(0.5, 1.24)) < 1e-9); // lo guardado antes llevaba un margen fijo
  assert.equal(xs[1].f, 0.48);
});

test('una mejora que viene de un solo partido no cambia el peso', () => {
  // 20 partidos de 40 líneas: en 19 el modelo y la casa dicen lo mismo y en uno, con todas acertadas, el modelo decía más
  const rows = Array.from({ length: 800 }, (_, i) => { const g = Math.floor(i / 40); return g ? { g, m: 0.5, f: 0.5, y: i % 2 } : { g, m: 0.75, f: 0.5, y: 1 }; });
  const r = T.fitWeight([...rows, ...rows, ...rows, ...rows], rows, 0.3, T.RULES);
  assert.equal(r.applied, false);
  assert.match(r.reason, /puede ser suerte/);
  assert.ok(T.gainT(rows, 0.3, 0.35) < 1.5);
  // La misma ventaja en todos los partidos sí lo cambia
  const all = rows.map((x, i) => ({ g: x.g, m: 0.75, f: 0.5, y: i % 4 ? 1 : 0 }));
  assert.equal(T.fitWeight([...all, ...all, ...all, ...all], all, 0.3, T.RULES).applied, true);
});

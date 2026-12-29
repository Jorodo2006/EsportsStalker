// Plan de un partido: lo que se apunta desde él lo tiene que entender el lector de apuestas con la misma clave
const test = require('node:test');
const assert = require('node:assert');
const { MENU, menuText } = require('../services/football/menu');
const { gameOf, guessRef } = require('../services/bets/ticket');

const FAMILY = { moneyline: 'Resultado', double: 'Doble oportunidad', btts: 'Ambos marcan', total: 'Total de goles' };
test('cada mercado del menú se apunta con palabras que se vuelven a leer igual', () => {
  const m = { home: { name: 'Internazionale' }, away: { name: 'Lazio' } };
  const G = gameOf('football', { id: 'm', date: '2026-12-22T20:00Z', leagueName: 'x', ...m });
  for (const l of MENU) {
    const [type, , side] = l.key.split('|');
    const t = menuText({ id: `${l.key}#${l.out}`, family: FAMILY[type] ?? `Goles de ${side === 'a' ? m.home.name : m.away.name}` }, m);
    const ref = guessRef({ event: 'Internazionale vs Lazio', ...t }, [G], '2026-12-22');
    assert.deepStrictEqual([ref?.key, ref?.out], [l.key, l.out], JSON.stringify(t));
  }
});

// Las líneas de córners, tarjetas, remates y faltas del plan (planOf de team-lines.js), sin cuotas de ninguna casa
const TL = require('../services/football/team-lines');
const liga = () => {
  const out = [];
  for (let r = 0; r < 2; r++) for (let h = 1; h <= 6; h++) for (let a = 1; a <= 6; a++) if (h !== a) {
    const t = x => [String(x), `E${x}`, '', x === 1 ? 8 : 5, 12, 4, 2, 0, 11];
    out.push({ date: new Date(Date.UTC(2026, 7, 1 + out.length)).toISOString(), goals: { [h]: 2, [a]: 1 }, t: [t(h), t(a)], p: [] });
  }
  return out;
};
test('sin cuotas salen todas las líneas con su probabilidad y las medias de cada equipo', () => {
  const m = { home: { id: '1', name: 'Internazionale' }, away: { id: '2', name: 'Lazio' } }, d = TL.planOf(m, [liga()], null, 0.3);
  assert.deepStrictEqual(d.stats.map(s => s.stat), ['corners', 'shots', 'sot', 'fouls', 'cards']);
  const k = d.stats[0], of = (key, out) => k.lines.find(l => l.key === key && l.out === out);
  assert.equal(k.prof.a.f, 8);
  assert.ok(of('corners|0||9.5', 'over').p > of('corners|0||9.5', 'over').usual, 'el 1 hace más córners que la media');
  assert.ok(Math.abs(of('corners|0||9.5', 'over').p + of('corners|0||9.5', 'under').p - 1) < 1e-9);
  assert.ok(k.lines.every(l => l.price === undefined));
  assert.deepStrictEqual([d.goals.avg, d.goals.prof.a.f, d.goals.prof.a.c], [1.5, 1.5, 1.5]);
  // Y se apuntan con palabras que se vuelven a leer igual
  const G = gameOf('football', { id: 'm', date: '2026-12-22T20:00Z', leagueName: 'x', ...m });
  for (const l of d.stats.flatMap(s => s.lines)) {
    const ref = guessRef({ event: 'Internazionale vs Lazio', market: l.market, selection: l.selection }, [G], '2026-12-22');
    assert.deepStrictEqual([ref?.key, ref?.out], [l.key, l.out], `${l.market} · ${l.selection}`);
  }
  assert.deepStrictEqual(TL.planOf(m, [[]], null, 0.3), { stats: [], goals: null });
});

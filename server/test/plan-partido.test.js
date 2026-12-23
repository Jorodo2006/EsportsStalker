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

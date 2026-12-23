'use strict';
// Los mercados que tiene cualquier casa en «Crear apuesta», para el plan de un partido (/picks/match). La cuota es de relleno: de estos
// sólo se usa lo que dice el modelo solo
const MENU = [['moneyline|0||', ['a', 'b']], ['double|0||', ['1x', 'x2', '12']], ['btts|0||', ['yes', 'no']], ['total|0||1.5', ['over']], ['total|0||2.5', ['over', 'under']], ['total|0||3.5', ['over', 'under']],
  ['team_total|0|a|0.5', ['over']], ['team_total|0|a|1.5', ['over', 'under']], ['team_total|0|b|0.5', ['over']], ['team_total|0|b|1.5', ['over', 'under']]].flatMap(([key, outs]) => outs.map(out => ({ key, out, odds: 2, selection: '' })));
// Cómo se apunta cada uno: mercado y selección con las palabras que entiende el lector de apuestas (readMarket de bets/ticket.js; prueba en
// server/test/plan-partido.test.js). Con el título («Inter: más de 0,5 goles») lo tomaba por «Goleador»
function menuText(x, m) {
  const [key, out] = x.id.split('#'), [type, , , line] = key.split('|'), a = m.home.name, b = m.away.name;
  const selection = type === 'moneyline' ? (out === 'a' ? a : b) : type === 'double' ? { '1x': `${a} o empate`, x2: `Empate o ${b}`, 12: `${a} o ${b}` }[out] : type === 'btts' ? (out === 'yes' ? 'Sí' : 'No') : `${out === 'over' ? 'Más' : 'Menos'} de ${line}`;
  return { market: x.family, selection };
}

module.exports = { MENU, menuText };

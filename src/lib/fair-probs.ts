// Probabilidad sin margen de cada selección de un mercado del comparador, para enseñarla al lado de las cuotas. Sólo se puede calcular
// si están TODAS las selecciones con cuota: el 29-12-2026 Bet365 vino sin el empate en Tottenham - Brighton y la tabla repartía el
// 100 % entre los otros dos (42,1 % y 57,9 %). Si falta una, o no se sabe si están todas, null: se enseña la cuota y un guion.
import type { MarketLine } from './types';

type Line = Pick<MarketLine, 'key' | 'outcomes'>;

// Mercados de la app en los que gana una selección y sólo una (sus claves, en odds.js). Fuera: el método de MMA (A por KO y B por KO
// pierden los dos si va a decisión)
const CLOSED = new Set(['moneyline', 'dnb', 'btts', 'spread', 'total', 'team_total', 'player', 'corners', 'cards', 'distance', 'total_rounds']);
// Los propios de una casa (goleador, marcador exacto, remates…): no hay forma de saber si la lista está entera, y en muchos ganan varias
// a la vez. Sólo si son dos y una es lo contrario de la otra
const OPPOSITE: [RegExp, RegExp][] = [[/^s[ií]$/i, /^no$/i], [/^par$/i, /^impar$/i], [/^m[aá]s de ([\d.,]+)$/i, /^menos de ([\d.,]+)$/i]];
function opposite(x: string, y: string) {
  return OPPOSITE.some(([p, q]) => [[x, y], [y, x]].some(([m, n]) => {
    const a = p.exec(m.trim()), b = q.exec(n.trim());
    return !!a && !!b && a[1] === b[1];
  }));
}

// Con todas las selecciones, las cuotas suman más del 100 % (el margen) o, juntando la mejor de cada casa, muy poco menos. Bastante
// menos es que falta una que no se ve (el empate de una serie a dos mapas)
const MIN_SUM = 0.92;

// Lo que suman de verdad las probabilidades del mercado, o null si no se puede saber. En la doble oportunidad cada resultado sale en dos
// selecciones: suman 2 (como sumOf en server/services/football/picks.js)
function totalOf({ key, outcomes }: Line): number | null {
  const type = key.split('|')[0], ids = outcomes.map(o => o.id);
  if (type === 'double') return ['1x', '12', 'x2'].every(id => ids.includes(id)) ? 2 : null;
  if (outcomes.length < 2) return null;
  if (CLOSED.has(type)) return 1;
  return outcomes.length === 2 && opposite(outcomes[0].label, outcomes[1].label) ? 1 : null;
}

// prices: la cuota con la que se calcula cada selección, en el orden del mercado (0 si no hay). Todas o ninguna
export function fairProbs(line: Line, prices: number[]): number[] | null {
  const total = totalOf(line);
  if (total == null || prices.length !== line.outcomes.length || !prices.every(p => p > 1)) return null;
  const inv = prices.map(p => 1 / p), sum = inv.reduce((s, x) => s + x, 0);
  return sum < MIN_SUM * total ? null : inv.map(x => (total * x) / sum);
}

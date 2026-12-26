// Las cuentas de la ficha de un partido de baloncesto: los dos equipos cara a cara, y las cuotas de ganador, total y hándicap.
// Un dato que falta es null, nunca 0. Puro: pruebas en basket-match.test.ts
import type { BasketTeamInfo, MarketLine, MatchOdds } from './types';
import { devig } from './value';
import { isStale } from './book-age';

// ---------- los dos equipos ----------
// win: quién va mejor (null si empatan, falta uno o no hay mejor ni peor); share: lo que llena la barra, desde cero y con la misma escala
export interface Duel { label: string; a: number | null; b: number | null; win: 'a' | 'b' | null; diff: number | null; share: { a: number; b: number }; digits: number }
export function duel(label: string, a: number | null, b: number | null, o: { better?: 'low' | 'none'; max?: number; digits?: number } = {}): Duel {
  const both = a != null && b != null, digits = o.digits ?? 1;
  const max = o.max ?? Math.max(a ?? 0, b ?? 0) * 1.1, share = (v: number | null) => (v == null || !(max > 0) ? 0 : Math.min(1, Math.max(0, v / max)));
  const same = both && a.toFixed(digits) === b.toFixed(digits);
  const win = !both || same || o.better === 'none' ? null : (o.better === 'low' ? a < b : a > b) ? 'a' : 'b';
  return { label, a, b, win, diff: win ? (o.better === 'low' ? -1 : 1) * Math.abs(a! - b!) : null, share: { a: share(a), b: share(b) }, digits };
}

const num = (s?: string) => { const n = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
type Team = Pick<BasketTeamInfo, 'stats' | 'standing'>;
type Of = (t: Team) => number | null;
const stat = (label: string): Of => t => num(t.stats.find(s => s.label === label)?.value);
const total: Of = t => (t.standing?.pf != null && t.standing.pa != null ? t.standing.pf + t.standing.pa : null);
type Row = [label: string, of: Of, o?: Parameters<typeof duel>[3]];
const PF: Row = ['Anotados', t => t.standing?.pf ?? null], PA: Row = ['Encajados', t => t.standing?.pa ?? null, { better: 'low' }];
const DEF: Row = ['Rating defensivo', stat('Rating defensivo'), { better: 'low' }], REB: Row = ['Rebotes', stat('Rebotes')], T3: Row = ['Triples anotados', stat('Triples anotados')];
const GROUPS: [string, Row[]][] = [
  ['Puntos', [PF, PA, ['Total de sus partidos', total, { better: 'none' }]]],
  ['Ritmo y eficiencia', [['Posesiones', stat('Posesiones'), { better: 'none' }], ['Rating ofensivo', stat('Rating ofensivo')], DEF]],
  ['Juego', [REB, ['Rebotes ofensivos', stat('Rebotes ofensivos')], ['Asistencias', stat('Asistencias')], ['Pérdidas', stat('Pérdidas'), { better: 'low' }]]],
  ['Tiro', [['Tiros de campo %', stat('Tiros de campo %'), { max: 100 }], T3, ['Triples %', stat('Triples %'), { max: 100 }], ['Tiros libres %', stat('Tiros libres %'), { max: 100 }]]]
];
// Sólo las que tiene al menos uno de los dos (la NBL no trae estadísticas de equipo)
const rowsOf = (rows: Row[], a: Team, b: Team) => rows.map(([l, of, o]) => duel(l, of(a), of(b), o)).filter(r => r.a != null || r.b != null);
export const keyRows = (a: Team, b: Team) => rowsOf([PF, PA, DEF, REB, T3], a, b);
export const teamGroups = (a: Team, b: Team) => GROUPS.map(([title, rows]) => ({ title, rows: rowsOf(rows, a, b) })).filter(g => g.rows.length);

// ---------- las cuotas ----------
export interface Price { book: string; price: number; stale: boolean }
export interface TwoWay { market: MarketLine; line: number | null; prob: number; sides: [TwoSide, TwoSide] }
export interface TwoSide { id: string; label: string; prices: Price[]; best: Price }

// Un mercado de dos selecciones con sus casas, de mejor a peor, y la probabilidad de la primera sin margen. Una cuota de lectura vieja se ve,
// pero no es la mejor ni cuenta para la probabilidad. Si falta un lado, null
export function twoWay(odds: MatchOdds | undefined, m: MarketLine | undefined, ids: [string, string]): TwoWay | null {
  if (!odds || !m) return null;
  const side = (id: string): TwoSide | null => {
    const o = m.outcomes.find(x => x.id === id);
    const prices = Object.entries(o?.prices ?? {}).filter(([, p]) => p > 1).map(([book, price]) => ({ book, price, stale: isStale(odds, book) }))
      .sort((x, y) => Number(x.stale) - Number(y.stale) || y.price - x.price);
    return o && prices.length && !prices[0].stale ? { id, label: o.label, prices, best: prices[0] } : null;
  };
  const a = side(ids[0]), b = side(ids[1]);
  return a && b ? { market: m, line: m.line, prob: devig(a.best.price, b.best.price).over!, sides: [a, b] } : null;
}
export const winnerOf = (odds?: MatchOdds) => twoWay(odds, odds?.markets.find(m => m.key === 'moneyline|0||'), ['a', 'b']);
const linesOf = (odds: MatchOdds | undefined, prefix: string, ids: [string, string]) => (odds?.markets ?? []).filter(m => m.key.startsWith(prefix) && m.line != null)
  .map(m => twoWay(odds, m, ids)).filter((x): x is TwoWay => !!x).sort((x, y) => x.line! - y.line!);
export const totalsOf = (odds?: MatchOdds) => linesOf(odds, 'total|0||', ['over', 'under']);
// La más igualada es la principal de las casas
const even = (x: TwoWay) => Math.abs(x.prob - 0.5);
export const mainIndex = (l: TwoWay[]) => l.reduce((best, x, i) => (even(x) < even(l[best]) ? i : best), 0);
// Los hándicaps más igualados, por orden de línea
export const spreadsOf = (odds?: MatchOdds, n = 3) => linesOf(odds, 'spread|0||', ['a', 'b']).sort((x, y) => even(x) - even(y)).slice(0, n).sort((x, y) => x.line! - y.line!);

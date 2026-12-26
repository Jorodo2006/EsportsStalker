// Las cuentas de la ficha de un partido de baloncesto: los dos equipos cara a cara, y las cuotas de ganador, total y hándicap.
// Un dato que falta es null, nunca 0. Puro: pruebas en basket-match.test.ts
import type { BasketTeamInfo, MarketLine, MatchOdds } from './types';
import { devig } from './value';
import { decimal, sameOdd } from './format';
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
const DEF: Row = ['Encajados cada 100 ataques', stat('Rating defensivo'), { better: 'low' }], REB: Row = ['Rebotes', stat('Rebotes')], T3: Row = ['Triples anotados', stat('Triples anotados')];
const PACE: Row = ['Ataques por partido', stat('Posesiones'), { better: 'none' }], ATT: Row = ['Puntos cada 100 ataques', stat('Rating ofensivo')];
const GROUPS: [string, Row[]][] = [
  ['Puntos', [PF, PA, ['Total de sus partidos', total, { better: 'none' }]]],
  ['Ritmo, ataque y defensa', [PACE, ATT, DEF]],
  ['Juego', [REB, ['Rebotes ofensivos', stat('Rebotes ofensivos')], ['Asistencias', stat('Asistencias')], ['Pérdidas', stat('Pérdidas'), { better: 'low' }]]],
  ['Tiro', [['Tiros de campo %', stat('Tiros de campo %'), { max: 100 }], T3, ['Triples %', stat('Triples %'), { max: 100 }], ['Tiros libres %', stat('Tiros libres %'), { max: 100 }]]]
];
// Sólo las que tiene al menos uno de los dos (la NBL no trae estadísticas de equipo)
const rowsOf = (rows: Row[], a: Team, b: Team) => rows.map(([l, of, o]) => duel(l, of(a), of(b), o)).filter(r => r.a != null || r.b != null);
export const keyRows = (a: Team, b: Team) => rowsOf([PF, PA, DEF, REB, T3], a, b);
export const teamGroups = (a: Team, b: Team) => GROUPS.map(([title, rows]) => ({ title, rows: rowsOf(rows, a, b) })).filter(g => g.rows.length);

// Ritmo, ataque y defensa en una frase cada uno, para quien no conoce los ratings. Menos de 2 de diferencia es ir igualados
const CLOSE = 2;
export function styleOf(a: Team, b: Team, names: [string, string]): string[] {
  const [pace, att, def] = rowsOf([PACE, ATT, DEF], a, b).length === 3 ? [PACE, ATT, DEF].map(([l, of, o]) => duel(l, of(a), of(b), o)) : [];
  if (!pace || [pace, att, def].some(d => d.a == null || d.b == null)) return [];
  const gap = (d: Duel) => Math.abs(d.a! - d.b!), txt = (d: Duel) => decimal(gap(d), 1), who = (first: boolean) => names[first ? 0 : 1];
  return [
    gap(pace) < CLOSE ? 'Juegan a un ritmo parecido.' : `Juega más rápido: ${who(pace.a! > pace.b!)}, con ${txt(pace)} ataques más por partido.`,
    gap(att) < CLOSE ? 'En ataque están igualados.' : `Mejor ataque: ${who(att.a! > att.b!)}, con ${txt(att)} puntos más cada 100 ataques.`,
    gap(def) < CLOSE ? 'En defensa están igualados.' : `Mejor defensa: ${who(def.a! < def.b!)}, encaja ${txt(def)} puntos menos cada 100 ataques.`
  ];
}

// ---------- las cuotas ----------
export interface Price { book: string; price: number; stale: boolean }
// book: la casa de las dos cuotas y de la probabilidad; prob: la de la primera selección, sin el margen de esa casa
export interface TwoWay { market: MarketLine; line: number | null; prob: number; book: string; sides: [TwoSide, TwoSide] }
// prices: primero la de book y luego las demás, de mejor a peor. best: la que más paga; bests: las que empatan en ella
export interface TwoSide { id: string; label: string; prices: Price[]; best: Price; bests: Price[] }

// Winamax primero (decisión del equipo, 26-12-2026); lo que no tenga, de otra. Las dos cuotas siempre de la misma casa: con una de cada,
// la probabilidad no es la de nadie y la suma casi no lleva margen. Las demás casas se enseñan al lado, para comparar
const FIRST = ['Winamax', 'Betway', 'Bet365'];
const rank = (book: string) => { const i = FIRST.indexOf(book); return i < 0 ? FIRST.length : i; };

// Un mercado de dos selecciones. Una cuota de lectura vieja se ve, pero no es la mejor ni cuenta para la probabilidad. Null si ninguna casa
// tiene los dos lados
export function twoWay(odds: MatchOdds | undefined, m: MarketLine | undefined, ids: [string, string]): TwoWay | null {
  if (!odds || !m) return null;
  const outs = ids.map(id => m.outcomes.find(x => x.id === id)), price = (i: number, b: string) => outs[i]?.prices[b] ?? 0;
  const book = Object.keys(outs[0]?.prices ?? {}).filter(b => price(0, b) > 1 && price(1, b) > 1 && !isStale(odds, b)).sort((x, y) => rank(x) - rank(y))[0];
  if (!book) return null;
  const side = (i: number): TwoSide => {
    const prices = Object.entries(outs[i]!.prices).filter(([, p]) => p > 1).map(([b, p]) => ({ book: b, price: p, stale: isStale(odds, b) }))
      .sort((x, y) => Number(y.book === book) - Number(x.book === book) || Number(x.stale) - Number(y.stale) || y.price - x.price);
    const live = prices.filter(p => !p.stale), best = live.reduce((t, p) => (p.price > t.price ? p : t));
    return { id: ids[i], label: outs[i]!.label, prices, best, bests: live.filter(p => sameOdd(p.price, best.price)) };
  };
  return { market: m, line: m.line, book, prob: devig(price(0, book), price(1, book)).over!, sides: [side(0), side(1)] };
}
export const winnerOf = (odds?: MatchOdds) => twoWay(odds, odds?.markets.find(m => m.key === 'moneyline|0||'), ['a', 'b']);
const linesOf = (odds: MatchOdds | undefined, prefix: string, ids: [string, string]) => (odds?.markets ?? []).filter(m => m.key.startsWith(prefix) && m.line != null)
  .map(m => twoWay(odds, m, ids)).filter((x): x is TwoWay => !!x).sort((x, y) => x.line! - y.line!);
export const totalsOf = (odds?: MatchOdds) => linesOf(odds, 'total|0||', ['over', 'under']);
// La más igualada es la principal de las casas, mirando antes las de Winamax
const even = (x: TwoWay) => Math.abs(x.prob - 0.5);
const before = (x: TwoWay, y: TwoWay) => rank(x.book) - rank(y.book) || even(x) - even(y);
export const mainIndex = (l: TwoWay[]) => l.reduce((best, x, i) => (before(x, l[best]) < 0 ? i : best), 0);
// Los hándicaps más igualados, por orden de línea
export const spreadsOf = (odds?: MatchOdds, n = 3) => linesOf(odds, 'spread|0||', ['a', 'b']).sort(before).slice(0, n).sort((x, y) => x.line! - y.line!);

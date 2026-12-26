// «Todas las recomendaciones» de un partido de baloncesto (views/basket/match/AllPicks.tsx): qué tarjetas salen en cada lista, el título
// según el resultado y lo que dice el botón de filtros. No calcula nada del modelo. Puro: pruebas en basket-all.test.ts
import { arrangePicks, isGood, type BasketPick, type PickBook, type PickFilters } from './basket-picks';
import type { Focus } from './focus';
import { decimal, odd } from './format';
import { BET_REL, LEAN_REL, MIN_PICK_EV } from './value';

export type Tier = 'easy' | 'mid' | 'hard';
export type AllLists = Record<Tier, BasketPick[]>;
export const TIER_ORDER: Tier[] = ['easy', 'mid', 'hard'];
const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${decimal(Math.abs(v) * 100, 1)} %`;

// Las tres listas. Aquí no hay una destacada aparte: la mejor va en su lista, en su puesto
export function allLists(picks: BasketPick[], f: PickFilters, focus: Focus = 'balanced') {
  const a = arrangePicks(picks, f, focus, false), lists: AllLists = { easy: a.easy, mid: a.mid, hard: a.hard }, cards = [...a.easy, ...a.mid, ...a.hard];
  return { lists, far: a.far, count: a.count, cards, good: cards.filter(isGood).length, best: cards.length ? Math.max(...cards.map(x => x.ev)) : null };
}

// El título y lo de debajo. today: el partido es hoy. minOdds: sólo se cuentan las que pagan eso o más
export function headline({ good, count, cards, best, far }: Pick<ReturnType<typeof allLists>, 'good' | 'count' | 'cards' | 'best' | 'far'>, book: PickBook, today: boolean, minOdds: number) {
  const of = book === 'all' ? '' : ` de ${book}`, min = `+${Math.round(MIN_PICK_EV * 100)} %`;
  const none = today ? `Hoy ninguna${of} sale a cuenta` : `Ninguna${of} sale a cuenta`;
  if (best == null) return { title: none, sub: far.length ? 'Sólo quedan líneas en las que el modelo y la casa no coinciden.' : `No hay ninguna línea que pague ${odd(minOdds)} o más.` };
  if (good) return { title: `${good}${of} ${good === 1 ? 'sale' : 'salen'} a cuenta`, sub: `La mejor llega a ${pct(best)}. El mínimo es ${min}.` };
  // Con valor de sobra pero un cálculo poco fiable no cuentan: hay que decirlo, o la cifra contradice al título
  const shaky = cards.filter(x => x.ev >= MIN_PICK_EV).length;
  if (shaky) return { title: none, sub: `${shaky === 1 ? 'Hay una que pasa' : `Hay ${shaky} que pasan`} del ${min}, pero con un cálculo poco fiable.` };
  return { title: none, sub: `La mejor de las ${count} se queda en ${pct(best)}. Hace falta un ${min}.` };
}

// La lista que se abre al llegar: la que tenga la de más valor de las que salen a cuenta. null si no sale ninguna
export const bestTier = (lists: AllLists): Tier | null =>
  TIER_ORDER.flatMap(t => lists[t].filter(isGood).map(x => ({ t, ev: x.ev }))).sort((a, b) => b.ev - a.ev)[0]?.t ?? null;

// Pasa del 2 % pero el cálculo es poco fiable: hay que decir que es por eso por lo que no se recomienda
export const isShaky = (p: Pick<BasketPick, 'rel' | 'ev'>) => p.rel.score < LEAN_REL && p.ev >= MIN_PICK_EV;
// Entre 45 y 54 sale a cuenta con la fiabilidad justa; por debajo de 45 nunca se recomienda
export const relNote = (p: Pick<BasketPick, 'rel' | 'ev'>) => (p.rel.score < LEAN_REL ? `Fiabilidad baja (${Math.floor(p.rel.score)})${isShaky(p) ? ': por eso no la recomendamos' : ''}` : p.rel.score < BET_REL ? `Fiabilidad justa: ${Math.floor(p.rel.score)}` : null);

// Dónde cae un valor en la barra, en %: el mínimo para que salga a cuenta, siempre en VALUE_MARK. De ahí hacia la derecha es verde
export const VALUE_MARK = 80;
export const valueAt = (ev: number) => Math.min(97, Math.max(3, VALUE_MARK + (ev - MIN_PICK_EV) * 600));

// La barra sólo tiene zona verde si con más valor saldría a cuenta: con fiabilidad baja o las casas en desacuerdo, ninguna cuota la hace verde
export const canGreen = (p: BasketPick) => isGood({ ...p, ev: 1 });

// Lo que hay puesto en los filtros que están dentro del botón
export const filterText = (f: PickFilters, book: PickBook) => [
  book === 'all' ? 'todas las casas' : book, `desde ${odd(f.minOdds)}`, f.side === 'over' && 'sólo más', f.side === 'under' && 'sólo menos', f.line != null && `línea ${decimal(f.line, f.line % 1 ? 1 : 0)}`, f.onlyValue && 'sólo con valor'
].filter(Boolean).join(', ');

// Las barras de «Con él / Sin él / Sharpex espera» y la línea de la casa, todas en la misma escala desde cero (0 a 1)
export function scaleOf(values: (number | null | undefined)[]) {
  const max = Math.max(...values.filter((v): v is number => v != null), 0.1) * 1.12;
  return (v: number) => v / max;
}

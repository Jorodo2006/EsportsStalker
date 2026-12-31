// Recomendaciones de tenis: el servicio (server/services/tennis/picks.js) calcula la probabilidad de cada línea de las casas con el
// modelo y la mezcla con la de la casa; aquí se filtran y se separan por perfil de riesgo, como en el baloncesto (basket-picks.ts).
// Funciones puras: components/TennisPicks.tsx pide los datos y lo enseña. Es una estimación: no hay cuotas históricas de tenis con
// las que comprobar si a la larga se gana dinero (desde el 31-12-2026 el servicio guarda solo todas las líneas para medirlo).
import type { TennisBoardMatch, TennisPick } from './types';
import { focusRules, type Focus } from './focus';
import { verdictOf } from './value';

export type TennisGroup = 'win' | 'hcp' | 'games' | 'sets' | 'serve' | 'aces' | 'other';
export const TENNIS_GROUPS: { value: TennisGroup | 'all'; label: string; title?: string }[] = [
  { value: 'all', label: 'Todo' },
  { value: 'win', label: 'Ganador', title: 'Del partido y de cada set' },
  { value: 'hcp', label: 'Hándicap de juegos', title: 'Del partido y del 1.er set' },
  { value: 'games', label: 'Total de juegos', title: 'Del partido, de cada set y de cada jugador' },
  { value: 'sets', label: 'Sets', title: 'Hándicap de sets, número de sets, resultado en sets, ganar un set y set a cero' },
  { value: 'serve', label: 'Saque y primeros juegos', title: 'Primer juego al saque de cada uno y su marcador, cómo van tras 2, 4 o 6 juegos y quién rompe primero' },
  { value: 'aces', label: 'Aces', title: 'De cada jugador y entre los dos (sólo en los partidos en que las casas los dan)' },
  { value: 'other', label: 'Otras', title: 'Tie-break, resultado del 1.er set, par o impar y combinadas' }
];
export type TennisScope = 'all' | 'match' | 'set';
export const TENNIS_SCOPES: { value: TennisScope; label: string; title?: string }[] = [
  { value: 'all', label: 'Partido y sets' }, { value: 'match', label: 'Partido entero' }, { value: 'set', label: 'Un set', title: '1.er o 2.º set' }
];
export type TennisOrder = 'p' | 'value';

export interface TennisBoardPick extends TennisPick {
  match: TennisBoardMatch; group: TennisGroup; scope: 'match' | 'set';
  fav: boolean | null; // a favor del favorito, en contra o de ninguno de los dos (totales, tie-break)
  warn: string | null; // lo que le falta al modelo en ese partido
}

const groupOf = (f: string): TennisGroup =>
  /aces/i.test(f) ? 'aces' : /saque|^Tras \d|^Primer break$/.test(f) ? 'serve'
    : /(^|· )Ganador$/.test(f) ? 'win' : /Hándicap de juegos/.test(f) ? 'hcp' : /Total de juegos|Juegos de /.test(f) ? 'games'
      : /^(Hándicap de sets|Número de sets|Gana un set|Resultado en sets|Set a cero)$/.test(f) ? 'sets' : 'other';
const scopeOf = (f: string) => (/^(1\.er|2\.º) set · /.test(f) ? 'set' as const : 'match' as const);

// Las líneas de un partido con lo que hace falta para filtrarlas
export function boardPicks(x: TennisBoardMatch): TennisBoardPick[] {
  const fav = x.summary.pFinal >= 0.5 ? 'a' : 'b';
  const missing = x.warnings.map(w => w.match(/^Sin histórico de (.+?) en el circuito/)?.[1]).filter(Boolean);
  const warn = missing.length ? `Sin histórico de ${missing.join(' ni de ')}` : null;
  return x.picks.map(p => ({ ...p, match: x, group: groupOf(p.family), scope: scopeOf(p.family), fav: p.side ? p.side === fav : null, warn }));
}

// La cuota más baja que se recomienda (decisión de Hugo, 31-12-2026; en el servicio, MIN_PICK de picks.js y MIN_PRICE de bets/alerts.js).
// Las líneas que pagan menos siguen llegando, para el plan y para abrir una desde un aviso, pero no salen en ninguna lista
export const MIN_PRICE = 1.5;
// Los tramos cuentan con ese mínimo: a 1,50 la casa ya dice como mucho un 63 o 64 %, y con el 60 % de antes «Más fáciles» se quedaba vacía
const EASY = 0.55, MID = 0.42, HARD_MIN_PRICE = 2.2;
// En grande, hasta 3 como en el baloncesto (BIG_ODDS): lo que paga más sale muy poco y es donde más margen se queda la casa
const TOP_MAX = 3, TOP_MIN_P = 0.35;

// Sólo se llama valor a lo que lo tiene y además tiene detrás un cálculo fiable (lo mismo que en baloncesto)
export const hasValue = (x: TennisPick) => verdictOf(x.ev, x.rel.score) === 'BET';
// El margen de la casa se come algo siempre, pero no se recomienda lo que se lo come todo: apostando a ciegas entre 1,50 y 3 se pierde un
// 10 % (medido con nuestras cuotas de noviembre y diciembre de 2026), así que sólo sale lo que se queda en la mitad. Con un tipo de apuesta
// elegido se quiere comparar sus líneas, y ahí se deja algo más
const decent = (x: TennisBoardPick, min = -0.05) => x.ev >= min && x.rel.score >= 40;
// La más fiable: probable, sin regalar margen y con un cálculo en el que se pueda confiar. Puede no haber ninguna
const worthTop = (x: TennisBoardPick) => x.p >= EASY && x.rel.score >= 55 && x.ev >= -0.03;
// La de más valor, si la hay: valor de verdad (hasValue) y una cuota que salga a menudo
const valueTop = (x: TennisBoardPick) => hasValue(x) && x.price <= TOP_MAX && x.p >= TOP_MIN_P;
// Un set suelto cuenta menos que el partido: tiene más azar y la casa cobra más margen
const score = (x: TennisBoardPick) => x.p + x.ev + 0.05 * (x.rel.score / 100) - (x.scope === 'set' ? 0.03 : 0);
// Las complicadas pagan de verdad, y contra el favorito sólo si hay valor
const hardOk = (x: TennisBoardPick) => x.price >= HARD_MIN_PRICE && (x.fav !== false || x.ev >= 0.03);

export interface TennisFilters { group: TennisGroup | 'all'; scope: TennisScope; minOdds: number; onlyValue: boolean; order: TennisOrder }

// Al mejor de tres, la misma apuesta se llama de varias maneras («Gana Shelton 2-0», «Shelton -1,5 sets», «Shevchenko no gana ningún set»):
// son una sola idea, y con «Todo» sale la que mejor paga. En las demás, su tipo de apuesta
export function ideaOf(x: TennisBoardPick): string {
  const id = x.match.m.id, own = `${id}|${x.family}`, t = x.title;
  if (x.match.bestOf !== 3 || x.scope === 'set') return own;
  if (/^(Se juegan 2 sets|Menos de 2,5 sets)$/.test(t)) return `${id}|dos sets`;
  if (/^(Se juegan 3 sets|Más de 2,5 sets)$/.test(t)) return `${id}|tres sets`;
  const named = (['a', 'b'] as const).find(k => t.includes(x.match.m[k].name.trim().split(/\s+/).at(-1)!));
  if (!named) return own;
  const other = named === 'a' ? 'b' : 'a';
  if (/ no gana (ningún|un) set$/.test(t)) return `${id}|2-0 ${other}`;
  if (/ -1,5 sets$|^Gana .+ 2-0$/.test(t)) return `${id}|2-0 ${named}`;
  return / \+1,5 sets$| gana un set$/.test(t) ? `${id}|un set ${named}` : own;
}

// Con "Todo", una línea por tipo de apuesta y partido: cinco hándicaps seguidos del mismo partido no son cinco ideas. Con un tipo
// elegido salen todas sus líneas para comparar. Con varios partidos, como mucho unas pocas de cada uno por lista (capOf), para que
// uno no tape a los demás
// ideas: las que ya han salido en otra lista o en grande
function diversify(list: TennisBoardPick[], oneMatch: boolean, group: TennisFilters['group'], cap: number, ideas: Set<string>) {
  const families = new Set<string>(), perMatch = new Map<string, number>();
  return list.filter(x => {
    const id = x.match.m.id, family = `${id}|${x.family}`, idea = ideaOf(x), n = perMatch.get(id) ?? 0;
    if ((group === 'all' && (families.has(family) || (idea !== family && ideas.has(idea)))) || (!oneMatch && n >= cap)) return false;
    families.add(family); ideas.add(idea); perMatch.set(id, n + 1);
    return true;
  });
}

// Cuántas de cada partido por lista: con dos de cada uno, un día con pocos partidos (fuera de temporada o con un solo torneo, como
// diciembre) dejaba cuatro o cinco opciones en total frente a las decenas del baloncesto. Con muchos, dos, para que se vean todos
export const capOf = (matches: number) => (matches <= 3 ? 8 : matches <= 8 ? 4 : 2);

// La mejor según el foco de la semana (src/lib/focus.ts). Con Equilibrado, como en el baloncesto (desde el 31-12-2026): la de más valor y, si
// ninguna lo tiene, la más fiable. by: por qué sale arriba, para decirlo (PickWhy) y ponerle nombre
export interface TennisTop { pick: TennisBoardPick; by: 'value' | 'reliability' }
const setLess = (x: TennisBoardPick) => (x.scope === 'set' ? -0.03 : 0);
function topOf(list: TennisBoardPick[], focus: Focus): TennisTop | null {
  const best = (l: TennisBoardPick[], s: (x: TennisBoardPick) => number, by: TennisTop['by']) => (l.length ? { pick: l.reduce((a, b) => (s(b) > s(a) ? b : a)), by } : null);
  const V = focusRules('value'), value = best(list.filter(valueTop), x => V.score(x, setLess(x)), 'value');
  if (focus === 'value') return value;
  if (focus === 'hit') { const R = focusRules('hit'); return best(list.filter(x => x.p >= EASY && R.topOk(x)), x => R.score(x, setLess(x)), 'reliability'); }
  return value ?? best(list.filter(worthTop), score, 'reliability');
}

export function arrangeTennis(all: TennisBoardPick[], f: TennisFilters, oneMatch: boolean, focus: Focus = 'balanced') {
  const shown = all.filter(x => x.price >= Math.max(f.minOdds, MIN_PRICE) && (f.group === 'all' || x.group === f.group) && (f.scope === 'all' || x.scope === f.scope) && (!f.onlyValue || hasValue(x)));
  // Si ninguna llega al nivel se dice, en vez de presentar como buena la que menos pierde
  const best = topOf(shown, focus), top = best?.pick ?? null;
  const by = f.order === 'p' ? (a: TennisBoardPick, b: TennisBoardPick) => b.p - a.p || b.ev - a.ev : (a: TennisBoardPick, b: TennisBoardPick) => b.ev - a.ev || b.p - a.p;
  const rest = shown.filter(x => x !== top).sort(by);
  const cap = capOf(new Set(all.map(x => x.match.m.id)).size);
  const ok = rest.filter(x => decent(x, f.group === 'all' ? undefined : -0.1));
  const ideas = new Set(top ? [ideaOf(top)] : []);
  const d = (l: TennisBoardPick[]) => diversify(l, oneMatch, f.group, cap, ideas);
  return {
    top, topBy: best?.by ?? 'reliability' as const,
    easy: d(ok.filter(x => x.p >= EASY)),
    mid: d(ok.filter(x => x.p >= MID && x.p < EASY)),
    hard: d(ok.filter(x => x.p < MID && hardOk(x))),
    count: shown.length, withValue: shown.filter(hasValue).length, bestEv: shown.length ? Math.max(...shown.map(x => x.ev)) : null
  };
}

// La mejor de cada partido: primero las que tienen valor y luego de más a menos probable. La banda de la lista de partidos
export const dayBest = (matches: TennisBoardMatch[], minOdds: number, n: number, focus: Focus = 'balanced') =>
  matches.flatMap(x => topOf(boardPicks(x).filter(p => p.price >= Math.max(minOdds, MIN_PRICE)), focus) ?? [])
    .sort((a, b) => Number(b.by === 'value') - Number(a.by === 'value') || focusRules(focus).dayOrder(a.pick, b.pick)).map(t => t.pick).slice(0, n);

// La línea sin el nombre de su jugador, que en la tarjeta va encima («Jiri Lehecka -3,5 juegos» → «-3,5 juegos»). El servicio lo escribe
// entero, con la inicial o sólo el apellido. Si la línea habla del rival («Kym no gana ningún set»), se queda como está
export function shortTitle(title: string, name: string): string {
  const [first, ...more] = name.trim().split(/\s+/), rest = more.join(' ');
  const who = [name.trim(), rest && `${first[0]}. ${rest}`, rest, more.at(-1)].filter((x): x is string => !!x)
    .find(x => new RegExp(`(^|[^\\p{L}])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'u').test(title));
  if (!who) return title;
  const t = title.replace(who, '').replace(/\s+/g, ' ').trim();
  if (t === 'Gana') return 'Gana el partido';
  const set = t.match(/^(1\.er|2\.º) set: gana$/);
  if (set) return `Gana el ${set[1]} set`;
  // Sin «gana», «Más de 12,5 juegos» parecería el total del partido
  const s = t.replace(/^: (más|menos) de ([\d,.]+) juegos$/, 'gana $1 de $2 juegos').replace(/^: /, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

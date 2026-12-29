// Plan de un partido (pestaña «Plan» de la ficha, fútbol y baloncesto): combinadas de varias selecciones de ese partido, para «Crear
// apuesta» de la casa. La cuota de esas la pone la casa y no la leemos, así que se hace al revés: se elige a qué cuota se quiere llegar,
// salen combinadas que a esa cuota ya compensarían según el modelo y se dice desde qué cuota (needOf). Quien la usa mira en su casa lo que
// le pagan, lo escribe y sale si compensa (judge). La probabilidad cuenta con lo ligadas que van (combo-corr.ts), y sólo entran
// selecciones de las que eso está medido. Puro: pruebas en match-plan.test.ts
import { ALONE_REL, FAIR_EV, GOOD_EV, GOOD_REL } from './combo-check';
import { chance, fitGoals, goalsOf, jointOf, measured, rangeOf, type CorrLeg } from './combo-corr';
import { PROP_STATS } from './football-props';
import type { PlanPick } from './plan';
import type { BetDraft, FootballComboLeg, FootballPlanTeams, PickFaceData } from './types';

export const MATCH_TARGETS = [2, 3, 5, 10] as const;
const MAX_LEGS = 4;
const MIN_P = 0.4, MAX_P = 0.88, MIN_REL = 40, MIN_EV = -0.1;
// Cuánto más abajo que la cuota pedida puede quedar la mínima: con «3», las que compensan desde 2,40 a 3,00
const SLACK = 0.8;
const GROUPS = 16, PER_GROUP = 4, FINALISTS = 60;
// Dos que casi siempre salen juntas («más de 2,5» y «más de 1,5») son una sola apuesta con otro nombre
const SAME = 0.93;

export interface MatchCombo { legs: PlanPick[]; p: number; range: [number, number]; need: number }
// La cuota desde la que compensa, con el mismo listón que «Buena» en Valorar una combinada (GOOD_EV), redondeada hacia arriba
export const needOf = (p: number) => Math.ceil(((1 + GOOD_EV) / p) * 100 - 1e-9) / 100;

// Una línea de jugador de «Remates y faltas» en la forma del plan. Sin cuota leída, sólo lo que dice el modelo
export function propPick(l: FootballComboLeg): PlanPick {
  const cfg = PROP_STATS.find(s => s.value === l.stat)!, market = cfg.winamax(l.n), side = l.team === l.home.name ? 'a' : l.team === l.away.name ? 'b' : null;
  return {
    id: `football:${l.match}:${l.stat}|${l.n}#${l.playerId}`, sport: 'football', match: `football:${l.match}`, event: `${l.home.name} vs ${l.away.name}`, league: l.leagueName,
    title: `${l.player}: ${l.n} o más ${cfg.what}`, start: l.date, book: l.odds?.book ?? 'Ticket', price: l.odds?.price ?? 0, p: l.odds ? l.p : l.pModel, pm: l.pModel,
    ev: l.odds ? l.p * l.odds.price - 1 : 0, rel: l.odds ? (l.played >= 10 ? 70 : 55) : l.played >= 10 ? ALONE_REL : MIN_REL, market, selection: l.player, side,
    note: `lo hizo en ${l.hits} de sus ${l.played} últimos partidos${l.starter ? ' · titular' : ''}`,
    face: { name: l.player, ...(l.teamLogo.startsWith('https://') ? { badge: l.teamLogo } : {}) },
    ref: { sport: 'football', match: l.match, start: l.date, key: `wmx|${market}|`, out: 'yes' }
  };
}

// ---------- Lo que hace y concede cada equipo ----------
const n1 = (v: number | null | undefined) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
export interface PlanGame { id: string; date: string; leagueName: string; home: { name: string; short?: string; logo?: string }; away: { name: string; short?: string; logo?: string } }
const shortOf = (t: PlanGame['home']) => t.short || t.name;
// Las tarjetas las decide sobre todo el árbitro, que no tenemos: menos fiabilidad que lo demás
const CARDS_REL = MIN_REL;
const facesOf = (m: PlanGame, side: 'a' | 'b' | null): PickFaceData => {
  const ok = (u?: string) => (u?.startsWith('https://') ? u : undefined), a = ok(m.home.logo), b = ok(m.away.logo);
  return side ? { logo: side === 'a' ? a : b, name: (side === 'a' ? m.home : m.away).name } : a && b ? { pair: [a, b] } : { name: m.home.name };
};
// Las líneas de córners, tarjetas, remates y faltas (con cuota o sin ella) en la forma del plan, con por qué sale cada una
export function teamPicks(t: FootballPlanTeams | null | undefined, m: PlanGame): PlanPick[] {
  return (t?.stats ?? []).flatMap(s => s.lines.map(l => {
    const mine = l.side ? s.prof[l.side] : null, other = l.side ? s.prof[l.side === 'a' ? 'b' : 'a'] : null, rival = l.side === 'a' ? m.away : m.home;
    return {
      id: `football:${m.id}:${l.key}#${l.out}`, sport: 'football' as const, match: `football:${m.id}`, event: `${m.home.name} vs ${m.away.name}`, league: m.leagueName, title: l.title, start: m.date,
      book: l.book ?? 'Ticket', price: l.price ?? 0, p: l.price ? l.p : l.pModel, pm: l.pModel, ev: l.price ? l.p * l.price - 1 : 0, rel: l.price ? l.rel ?? MIN_REL : s.stat === 'cards' ? CARDS_REL : ALONE_REL,
      market: l.market, selection: l.selection, side: l.side, lean: l.pModel - l.usual, face: facesOf(m, l.side),
      note: mine && other ? `hace ${n1(mine.f)} por partido y a ${shortOf(rival)} le hacen ${n1(other.c)}: se esperan ${n1(s[l.side!])}` : `se esperan ${n1(s.a + s.b)} (${shortOf(m.home)} ${n1(s.a)}, ${shortOf(m.away)} ${n1(s.b)}); lo normal, ${n1(2 * s.avg)}`,
      ref: { sport: 'football' as const, match: m.id, start: m.date, key: l.key, out: l.out }
    };
  }));
}
const goalLines = (pool: PlanPick[]) => pool.filter(l => l.sport === 'football' && l.ref && goalsOf(l.ref.key, String(l.ref.out))).slice(0, 12).map(l => ({ key: l.ref!.key, out: String(l.ref!.out), p: l.p }));
// Los goles que se esperan de cada equipo, los que cuadran con las líneas de goles de ese partido
export function goalsExpected(pool: PlanPick[]): [number, number] | null { const g = goalLines(pool); return g.length > 2 ? fitGoals(g) : null; }
// A las de goles se les pone también por qué salen y lo que tienen de propio (quién gana no tiene un «normal»)
export function withGoals(picks: PlanPick[], t: FootballPlanTeams | null | undefined, m: PlanGame): PlanPick[] {
  const g = t?.goals;
  if (!g) return picks;
  const text = (p: 'a' | 'b') => `${shortOf(p === 'a' ? m.home : m.away)} marca ${n1(g.prof[p].f)} y encaja ${n1(g.prof[p].c)}`;
  return picks.map(l => {
    const key = l.ref?.key ?? '', ok = /^(total|team_total|btts)\|/.test(key) ? goalsOf(key, String(l.ref!.out)) : null;
    if (!goalsOf(key, String(l.ref?.out))) return l;
    return { ...l, note: `${text('a')}; ${text('b')}`, ...(ok ? { lean: (l.pm ?? l.p) - chance(g.avg, g.avg, ok) } : {}) };
  });
}
// En qué se sale este partido de uno normal de su liga, de más a menos. up: más de lo normal
export interface PlanRead { stat: string; up: boolean; text: string }
const APART = 0.07;
export function readsOf(t: FootballPlanTeams | null | undefined, goals: [number, number] | null, m: PlanGame): PlanRead[] {
  const all = [...(t?.stats ?? []).map(s => ({ stat: s.stat as string, what: s.what, sum: s.a + s.b, avg: 2 * s.avg })), ...(goals && t?.goals ? [{ stat: 'goals', what: 'goles', sum: goals[0] + goals[1], avg: 2 * t.goals.avg }] : [])];
  const out = all.map(x => ({ ...x, r: Math.log(x.sum / x.avg) })).filter(x => Math.abs(x.r) >= APART).sort((x, y) => Math.abs(y.r) - Math.abs(x.r))
    .map(x => ({ stat: x.stat, up: x.r > 0, text: `${x.r > 0 ? 'Más' : 'Menos'} ${x.what} de lo normal: se esperan ${n1(x.sum)} y en esta liga lo normal son ${n1(x.avg)}` }));
  const s = t?.stats.find(x => x.stat === 'shots');
  if (s && Math.max(s.a, s.b) / Math.min(s.a, s.b) >= 1.3) {
    const [top, low] = s.a > s.b ? [m.home, m.away] : [m.away, m.home];
    out.push({ stat: 'side', up: true, text: `${shortOf(top)} tiene que llevar el partido: ${n1(Math.max(s.a, s.b))} remates por ${n1(Math.min(s.a, s.b))} de ${shortOf(low)}` });
  }
  return out;
}

// ---------- De qué es cada línea ----------
export type PlanKind = 'goals' | 'corners' | 'cards' | 'shots' | 'fouls' | 'players';
export const PLAN_KINDS: { value: PlanKind; label: string }[] = [
  { value: 'goals', label: 'Resultado y goles' }, { value: 'corners', label: 'Córners' }, { value: 'cards', label: 'Tarjetas' }, { value: 'shots', label: 'Remates' }, { value: 'fouls', label: 'Faltas' }, { value: 'players', label: 'Jugadores' }
];
export function kindOf(l: PlanPick): PlanKind {
  const type = (l.ref?.key ?? '').split('|')[0].replace(/^team_/, '');
  return type === 'wmx' || type === 'player' ? 'players' : type === 'corners' || type === 'cards' || type === 'fouls' ? type : type === 'shots' || type === 'sot' ? 'shots' : 'goals';
}

// La probabilidad de unas selecciones cualesquiera del partido, contando con lo ligadas que van. loose: de alguna no está medido
export interface Joined { p: number; product: number; range: [number, number]; need: number; loose: boolean; clash: boolean }
export function joinLegs(legs: PlanPick[], pool: PlanPick[]): Joined {
  const j = jointOf(legs.map(corrOf), goalLines(pool));
  return { p: j.p, product: legs.reduce((a, l) => a * l.p, 1), range: rangeOf(j.p, legs), need: j.p > 0 ? needOf(j.p) : 0, loose: j.loose, clash: j.clash };
}

const corrOf = (l: PlanPick): CorrLeg => ({ sport: l.sport, key: l.ref!.key, out: String(l.ref!.out), p: l.p, who: l.selection, side: l.side });
// De qué es: de cada grupo entra una (una por jugador, una de quién gana, una de los goles o puntos del partido…)
function groupOf(l: PlanPick) {
  const [type, , side] = l.ref!.key.split('|');
  if (type === 'wmx') return `j:${(l.selection ?? '').toLowerCase()}`;
  if (type === 'player') return `j:${l.ref!.key.split('|')[2]}`;
  // Córners, tarjetas, remates… una por estadística, sea del partido o de un equipo
  if (/^(team_)?(corners|cards|shots|sot|fouls|saves)$/.test(type)) return type.replace('team_', '');
  return ['moneyline', 'double', 'dnb', 'spread'].includes(type) ? 'gana' : type === 'team_total' ? `equipo:${side}` : type;
}
// Las líneas enteras se pueden devolver: fuera. Y las que no se sabe cuánto van ligadas con lo demás (mitades, córneres…)
const whole = (l: PlanPick) => { const k = l.ref!.key.split('|'); return ['total', 'team_total', 'spread', 'player'].includes(k[0]) && Math.abs((Number(k[3]) * 2) % 2) !== 1; };
export const usable = (l: PlanPick) => !!l.ref && l.p >= MIN_P && l.p <= MAX_P && l.rel >= MIN_REL && (l.price <= 1 || l.ev >= MIN_EV) && !whole(l) && measured(corrOf(l));
// Las que se pueden meter a mano en una combinada: las mismas, sin mirar si convienen
export const pickable = (l: PlanPick) => !!l.ref && l.p > 0 && !whole(l) && measured(corrOf(l));
// Lo que se prefiere: más valor con la cuota leída (sin ella, como si la casa cobrara su margen de siempre), más fiabilidad y, en fútbol,
// lo que tiene de propio este partido: si estos dos equipos hacen más córners que los demás, el plan sale de ahí
// De probabilidad alta, media y baja: para que se pueda llegar a cualquier cuota (de un jugador, sin cuotas, salían sólo las casi seguras)
const band = (p: number) => Math.min(PER_GROUP - 1, Math.floor(((p - MIN_P) / (MAX_P - MIN_P)) * PER_GROUP));
// De cuántas cosas distintas hay líneas que valgan (jugadores, puntos de cada equipo…)
export const groupsIn = (pool: PlanPick[]) => new Set(pool.filter(usable).map(groupOf)).size;
const LEAN = 0.5;
const quality = (l: PlanPick) => (l.price > 1 ? l.ev : -0.06) + l.rel / 500 + (l.lean ?? 0) * LEAN;

// Las combinadas de un partido para esa cuota: primero las que miran cosas distintas (una de remates y goles, otra de córners y tarjetas…),
// después las que no repiten selección ni número de selecciones, luego las que no repiten
// selección y, si faltan, las que repiten como mucho la mitad. pool: las líneas de ese partido. size: cuántas selecciones (0, las que sean)
export function matchCombos(pool: PlanPick[], target: number, max = 3, size = 0): MatchCombo[] {
  const groups = new Map<string, PlanPick[]>(), lines = new Map<string, number>(), seen = new Set<string>();
  for (const l of pool.filter(usable).sort((a, b) => quality(b) - quality(a) || b.p - a.p)) {
    // La misma línea en dos casas, una vez
    const id = `${l.ref!.key}|${l.ref!.out}|${l.selection ?? ''}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const k = groupOf(l), g = groups.get(k);
    lines.set(k, (lines.get(k) ?? 0) + 1);
    if (!g) groups.set(k, [l]); else if (!g.some(x => band(x.p) === band(l.p))) g.push(l);
  }
  // Los que no son de jugador, siempre: si no, con treinta jugadores no salía nunca el resultado ni los goles. Entre jugadores iguales, los
  // que tienen más líneas (los importantes)
  const list = [...groups].sort((a, b) => Number(a[0].startsWith('j:')) - Number(b[0].startsWith('j:')) || Math.round((quality(b[1][0]) - quality(a[1][0])) * 50) || lines.get(b[0])! - lines.get(a[0])!).slice(0, GROUPS).map(x => x[1]);
  const top = (1 + GOOD_EV) / target / SLACK, low = (1 + GOOD_EV) / target;
  // Primero multiplicando, con algo de margen porque van ligadas; las mejores, bien calculadas
  const found: { legs: PlanPick[]; q: number }[] = [];
  const walk = (i: number, legs: PlanPick[], p: number, q: number) => {
    if (legs.length > 1 && (!size || legs.length === size) && p <= top * 1.15 && p >= low * 0.6) found.push({ legs, q: q / legs.length - 0.01 * legs.length });
    if (legs.length === (size || MAX_LEGS) || p < low * 0.6) return;
    for (let g = i; g < list.length; g++) for (const l of list[g]) walk(g + 1, [...legs, l], p * l.p, q + quality(l));
  };
  walk(0, [], 1, 0);
  found.sort((a, b) => b.q - a.q);

  const pairs = new Map<string, boolean>();
  const apart = (a: PlanPick, b: PlanPick) => {
    const k = `${a.id}§${b.id}`, hit = pairs.get(k);
    if (hit != null) return hit;
    const j = jointOf([corrOf(a), corrOf(b)], [], 3000), ok = !j.clash && !j.loose && j.p / Math.min(a.p, b.p) < SAME;
    pairs.set(k, ok);
    return ok;
  };
  const goals = goalLines(pool);
  const done = new Map<object, MatchCombo | null>();
  const calc = (f: { legs: PlanPick[] }): MatchCombo | null => {
    if (done.has(f)) return done.get(f)!;
    let c: MatchCombo | null = null;
    if (f.legs.every((a, i) => f.legs.slice(i + 1).every(b => apart(a, b)))) {
      // Primero con pocos sorteos: casi todas se descartan ahí, y en el móvil se notaba
      const legs = f.legs.map(corrOf), quick = jointOf(legs, goals, 4000);
      if (quick.clash || quick.loose || quick.p < low * 0.93 || quick.p > top * 1.07) { done.set(f, null); return null; }
      const j = jointOf(legs, goals);
      if (!j.clash && !j.loose && j.p >= low && j.p <= top) c = { legs: f.legs, p: j.p, range: rangeOf(j.p, f.legs), need: needOf(j.p) };
    }
    done.set(f, c);
    return c;
  };
  const out: MatchCombo[] = [];
  const shared = (f: { legs: PlanPick[] }, o: MatchCombo) => f.legs.filter(l => o.legs.includes(l)).length;
  const same = (f: { legs: PlanPick[] }, o: MatchCombo) => { const g = new Set(o.legs.map(groupOf)); return f.legs.filter(l => g.has(groupOf(l))).length; };
  const passes: ((f: { legs: PlanPick[] }) => boolean)[] = [
    f => out.every(o => !same(f, o)), f => out.every(o => !shared(f, o) && same(f, o) < 2),
    f => out.every(o => !shared(f, o) && o.legs.length !== f.legs.length), f => out.every(o => !shared(f, o)), f => out.every(o => shared(f, o) <= f.legs.length / 2)
  ];
  for (const ok of passes) {
    let tried = 0;
    for (const f of found) {
      if (out.length >= max || tried >= FINALISTS) break;
      if (!ok(f)) continue;
      if (!done.has(f)) tried++;
      const c = calc(f);
      if (c) out.push(c);
    }
  }
  return out;
}

// La combinada con la cuota de la casa, como borrador de apuesta (el de una captura de «Crear apuesta»)
export const draftOf = (c: MatchCombo, odds: number): BetDraft => ({
  odds, stake: 0, bookmaker: '', status: 'pending', cashout: 0, notes: 'Crear apuesta', legs: c.legs.map(l => ({ sport: l.sport, league: l.league, event: l.event, market: l.market || l.title, selection: l.selection || l.title, odds: 0, status: 'pending' as const, ref: l.ref }))
});
// good: compensa; doubt: compensaría, pero alguna selección sale sólo de la estadística o tiene poca fiabilidad; fair: justa; bad: no compensa.
// odd: paga tanto más de lo que calcula el modelo que lo normal es que no sean las mismas selecciones, o que la casa sepa algo
export type Judged = { level: 'good' | 'doubt' | 'fair' | 'bad'; ev: number; odd: boolean };
export function judge(c: MatchCombo, odds: number): Judged {
  const ev = c.p * odds - 1, odd = ev > 0.35;
  const level = odds >= c.need ? (odd || c.legs.some(l => l.rel < GOOD_REL) ? 'doubt' : 'good') : ev >= FAIR_EV ? 'fair' : 'bad';
  return { level, ev, odd };
}

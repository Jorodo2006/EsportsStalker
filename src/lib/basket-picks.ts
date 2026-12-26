// Recomendaciones de baloncesto: cruza cada línea real de las casas con el modelo (el de jugadores y el de puntos de equipo) y las
// separa por perfil de riesgo. Dentro de cada perfil manda el valor, no la probabilidad: una cuota de 1,11 muy probable no da dinero.
// Funciones puras: components/BasketPicks.tsx pide los datos y lo enseña. Es una estimación: no hay cuotas históricas de baloncesto
// con las que comprobar si a la larga se gana dinero.
import { BASKET_MARKETS, FAR_WARN, MATE_SHIFT_MARKETS, fmtLine, gameExtras, missedByPlayer, playerLines, playerOut, scanLine, type BasketMarket } from './basket-model';
import type { Focus } from './focus';
import { POINT_PERIODS, analyzePoints, pointLines, projectGame, type PointKind, type PointPeriod, type PointProjection } from './basket-teams';
import { outsText, withOuts, type TeamOuts } from './basket-absences';
import { gameCtx, teamGamesOf } from './basket-context';
import { freshKeyOuts, matesOut } from './basket-mates';
import { mateShift, shiftCtx } from './basket-mate-shift';
import type { BasketGame, BasketInjury, BasketLeagueGames, BasketTeamLogs, MatchOdds } from './types';
import { LEAN_REL, MIN_PICK_EV, SIDE_LABEL, booksApart, cheapLadder, fairOdds, farOver, tooFar, verdictOf, type Reliability, type Side } from './value';
import { gameMinutes } from './basket-leagues';
import { inPeriod } from './period-text';

export type PickGroup = 'pts' | 'reb' | 'ast' | 'fg3m' | 'combo' | 'def' | 'team';
export const PICK_GROUPS: { value: PickGroup | 'all'; label: string; title?: string }[] = [
  { value: 'all', label: 'Todo' }, { value: 'pts', label: 'Puntos' }, { value: 'reb', label: 'Rebotes' }, { value: 'ast', label: 'Asistencias' }, { value: 'fg3m', label: 'Triples' },
  { value: 'combo', label: 'Combinados', title: 'Pts + Reb + Ast y parecidos' }, { value: 'def', label: 'Defensa', title: 'Robos, tapones y pérdidas' }, { value: 'team', label: 'Equipos', title: 'Totales y puntos de cada equipo' }
];
export const GROUP_OF: Record<string, PickGroup> = { pts: 'pts', reb: 'reb', ast: 'ast', fg3m: 'fg3m', pra: 'combo', pr: 'combo', pa: 'combo', ra: 'combo', stl: 'def', blk: 'def', sb: 'def', tov: 'def' };

export interface BasketPick {
  id: string; kind: 'player' | 'team'; game: BasketGame; group: PickGroup; side: Side; line: number;
  title: string; // cómo se lee la apuesta: "Jokić: más de 9,5 asistencias"
  market: string; selection: string; // lo que se apunta en el cupón
  who: { id: string; name: string; headshot?: string; teamId: string } | null; marketKey: BasketMarket | null; // para abrir su análisis
  period: PointPeriod | null; pointKind: PointKind | null; // para abrir los puntos del partido
  book?: string; price: number; p: number; pModel: number; pMarket: number | null; fair: number; ev: number; rel: Reliability;
  why: string; injury: string | null;
  mu?: number; // lo que proyecta el modelo para esa estadística
  // Vuelve de baja: su 1.º, 2.º o 3.º partido tras perderse `missed` de su equipo (debut: la baja venía de la temporada pasada)
  back?: { k: number; missed: number; debut: boolean } | null;
  // La nula y el peso del modelo frente a la casa con que se calculó: con ellos se vuelve a calcular con otra cuota (basket-ask.ts)
  push?: number; w?: number;
  // Lo que se separan las casas en esta línea y la probabilidad media y la más baja de ellas para este lado (devigBooks): se guardan para
  // medir si BOOKS_APART es un buen límite. null con una sola casa
  gap?: number | null; pAvg?: number | null; pLow?: number | null;
  // Cuántos de sus últimos 10 partidos la habrían acertado, y de los de esta temporada (sólo jugadores): se enseñan, no cambian el cálculo
  last10?: { won: number; n: number }; season?: { won: number; n: number };
  newsNote?: string; // según las noticias, el jugador está en duda o lesionado (server/services/basket/picks.js)
  oneSided?: boolean; // de escalera: la casa sólo tiene el «más» de esa línea
}

// Las cuotas de una sola casa. Con las dos juntas, cada línea cogía la mejor cuota de cualquiera y la probabilidad de la casa
// mezclaba las dos: una recomendación así no se puede comprobar en ninguna web. Con una casa elegida, la cuota, su probabilidad sin
// margen y el valor son sólo de ella, y lo que no tiene no sale. 'all': tal cual
export type PickBook = 'all' | 'Winamax' | 'Betway' | 'Bet365';
export const PICK_BOOKS: { value: PickBook; label: string }[] = [{ value: 'all', label: 'Todas' }, { value: 'Winamax', label: 'Winamax' }, { value: 'Betway', label: 'Betway' }, { value: 'Bet365', label: 'Bet365' }];
export function onlyBook(odds: MatchOdds, book: PickBook): MatchOdds {
  if (book === 'all') return odds;
  const markets = odds.markets
    .map(m => ({ ...m, outcomes: m.outcomes.map(o => ({ ...o, prices: o.prices[book] != null ? { [book]: o.prices[book] } : {} })) }))
    .filter(m => m.outcomes.some(o => Object.keys(o.prices).length));
  return { ...odds, books: odds.books.filter(b => b === book), markets };
}

const MIN_PLAYED = 3, MIN_MINUTES = 15; // los mismos filtros del escáner
const MIN_PRICE = 1.2; // por debajo se arriesga mucho para ganar casi nada
const MAX_PRICE = 15;
const MIN_REL = 40, MIN_EV = -0.12;
const dec = (v: number) => v.toFixed(1).replace('.', ',');
const sur = (name: string) => name.split(' ').slice(1).join(' ') || name;
const word = (s: Side) => SIDE_LABEL[s].toLowerCase();
const signedPct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} %`;

// Los jugadores de un equipo que juegan hoy, con el contexto con que se calcula cada línea suya (B2B, vuelta de baja, compañeros de
// baja y los minutos que ganan sin ellos). Lo usa playerPicks; si otra pantalla calcula líneas de jugador, que lo use también: las dos
// tienen que dar la misma probabilidad
export function playerContexts(game: BasketGame, side: 'home' | 'away', data: BasketTeamLogs, injuries: BasketInjury[]) {
  const team = game[side], opp = game[side === 'home' ? 'away' : 'home'];
  const missed = missedByPlayer(data);
  const sched = teamGamesOf(data, team.id); // calendario de su equipo: el mismo contexto (B2B, vuelta de baja) que el analizador
  // Compañeros importantes de baja desde hace poco: bajan la fiabilidad de los "menos" de los demás
  const statusOf = (id: string, roster: string | null | undefined) => (game.league === 'nba' ? injuries.find(x => x.playerId === id)?.status : null) || roster;
  const outs = matesOut(data, team.id, '', game.date, statusOf, gameMinutes(game.league));
  const fresh = freshKeyOuts(outs);
  return data.players.flatMap(p => {
    const injury = statusOf(p.id, p.injury) ?? null;
    // En la NBA, quién no juega lo dicen el parte de ESPN y las noticias (statusOf): perderse los últimos partidos no lo deja fuera si
    // las casas ya tienen sus líneas, porque es que vuelve (Nurkic, 27-11-2026: 19 partidos de baja, sus líneas no salían). En las
    // demás ligas no hay parte y es la única señal de baja
    if (playerOut(injury, game.league === 'nba' ? 0 : missed.get(p.id) ?? 0)) return [];
    const mates = fresh.filter(m => m.id !== p.id).map(m => m.name);
    // Compañeros importantes de baja: cuánto cambian sus minutos sin ellos (basket-mate-shift.ts), igual que en el analizador y el escáner
    const shift = mateShift(p.games, data, team.id, outs.filter(m => m.id !== p.id).map(m => m.id), game.date);
    const ctx = { currentSeason: data.currentSeason, ...gameExtras(game, side === 'home'), opp: opp.abbr, injury, matesOut: mates, mateShift: shiftCtx(shift), ...gameCtx(p.games, sched, game.date, team.id) };
    return [{ p, team, injury, mates, shift, ctx }];
  });
}

// Lo que se lee delante del porqué de una línea de jugador: vuelve de baja y lo que cambia sin sus compañeros
export const whyPrefix = (ctx: { back?: number; missed?: number }, shift: ReturnType<typeof mateShift>, k: BasketMarket) =>
  `${ctx.back === 1 ? `Vuelve tras ${ctx.missed} partidos · ` : ''}${shift && MATE_SHIFT_MARKETS.has(k) && Math.abs(shift.f - 1) >= 0.005 ? `Sin ${shiftCtx(shift)!.names.join(', ')} ${signedPct(shift.f - 1)} · ` : ''}`;

// Las líneas de jugador de un equipo que tienen las casas, a los dos lados. all: también las que nunca se recomiendan (cuota menor de
// MIN_PRICE, el «menos» con compañeros de baja): Valorar una combinada tiene que poder calcular cualquier selección de un ticket
export function playerPicks(game: BasketGame, side: 'home' | 'away', data: BasketTeamLogs, odds: MatchOdds, injuries: BasketInjury[], { all = false } = {}): BasketPick[] {
  const out: BasketPick[] = [];
  for (const { p, team, injury, mates, shift, ctx } of playerContexts(game, side, data, injuries)) {
    const lines = playerLines(odds, p.name);
    if (!Object.keys(lines).length) continue;
    for (const k of Object.keys(BASKET_MARKETS) as BasketMarket[]) {
      const M = BASKET_MARKETS[k];
      for (const l of lines[M.label] ?? []) {
        for (const s of ['over', 'under'] as Side[]) {
          // Lo que nunca se va a recomendar no se calcula: una jornada son miles de líneas y esto corre en el móvil
          const price = s === 'over' ? l.over ?? 0 : l.under ?? 0;
          if (all ? !(price > 1) : price < MIN_PRICE) continue;
          // Con compañeros importantes de baja desde hace poco, el «menos» no se recomienda (noFreshUnder de basket-model.ts)
          if (s === 'under' && mates.length && !all) continue;
          const r = scanLine(p.games, k, l.line, s, ctx, { over: l.over, under: l.under, books: Object.values(l.books) });
          const v = r?.value;
          if (!r || !v || r.played < MIN_PLAYED || r.projMin < MIN_MINUTES) continue;
          out.push({
            id: `${game.id}:${p.id}:${k}:${l.line}:${s}`, kind: 'player', game, group: GROUP_OF[k], side: s, line: l.line,
            title: `${sur(p.name)}: ${word(s)} de ${fmtLine(l.line)} ${M.label.toLowerCase()}`,
            market: `${M.label} · ${p.name}`, selection: `${SIDE_LABEL[s]} de ${l.line}`,
            who: { id: p.id, name: p.name, headshot: p.headshot, teamId: team.id }, marketKey: k, period: null, pointKind: null,
            book: s === 'over' ? l.overBook : l.underBook, price: v.price, p: v.p, pModel: v.pModel, pMarket: v.gap == null ? null : v.pModel - v.gap, fair: r.fair, ev: v.ev, rel: r.rel, mu: r.mu, gap: r.gap, pAvg: r.gap == null ? null : r.pAvg, pLow: r.gap == null ? null : r.pLow,
            last10: r.last10, season: r.season, push: r.push, w: r.w, oneSided: !(l.under && l.under > 1),
            why: `${whyPrefix(ctx, shift, k)}Proyecta ${dec(r.mu)} · ${r.last10.won}/${r.last10.n} últimos · ${Math.round(r.projMin)} min`, injury,
            back: ctx.back ? { k: ctx.back, missed: ctx.missed ?? 0, debut: !!ctx.debut } : null
          });
        }
      }
    }
  }
  return out;
}

// Totales y puntos de cada equipo, del partido, las mitades y los cuartos. outsOf: las bajas de habituales de cada equipo con la
// muestra de esa proyección (basket-absences.ts); sin ella (sin parte médico o sin los registros), como antes
export function teamPicks(game: BasketGame, d: BasketLeagueGames, odds: MatchOdds, outsOf?: (P: PointProjection) => { away: TeamOuts; home: TeamOuts }): BasketPick[] {
  const out: BasketPick[] = [];
  for (const per of POINT_PERIODS) {
    const P0 = projectGame(d, game.away.id, game.home.id, per.id, game.date, undefined, game.neutral);
    if (!P0) continue;
    const outs = outsOf?.(P0);
    const P = outs ? withOuts(P0, outs.away, outs.home) : P0;
    // Lo que se enseña en amarillo en la fila: quién falta del equipo afectado
    const noteOf = (kind: PointKind) => {
      if (!outs) return null;
      const list = (kind === 'total' ? [['away', outs.away], ['home', outs.home]] : [[kind, kind === 'away' ? outs.away : outs.home]]) as [PointKind, TeamOuts][];
      const txt = list.filter(([, o]) => o.outs.length).map(([k, o]) => `${game[k as 'away' | 'home'].abbr} sin ${outsText(o, 2)}`);
      return txt.length ? txt.join(' · ') : null;
    };
    const when = per.id === 'game' ? '' : ` ${inPeriod(per.label)}`;
    for (const kind of ['total', 'away', 'home'] as PointKind[]) {
      const name = kind === 'total' ? 'Total' : game[kind].abbr;
      for (const l of pointLines(odds, kind, per.id)) {
        const A = analyzePoints(P, kind, l.line, l, outs);
        for (const v of A.sides) {
          const market = `${per.id === 'game' ? '' : `${per.label} · `}${kind === 'total' ? 'Total de puntos' : `Puntos de ${name}`}`;
          out.push({
            id: `${game.id}:${per.id}:${kind}:${l.line}:${v.side}`, kind: 'team', game, group: 'team', side: v.side, line: l.line,
            title: `${name}, ${word(v.side)} de ${fmtLine(l.line)} puntos${when}`, market, selection: `${SIDE_LABEL[v.side]} de ${l.line}`,
            who: null, marketKey: null, period: per.id, pointKind: kind,
            book: v.book, price: v.price, p: v.p, pModel: v.pModel, pMarket: v.gap == null ? null : v.pModel - v.gap, fair: fairOdds(v.p, A.pPush), ev: v.ev, rel: A.rel, mu: A.mu, gap: A.gap, pAvg: A.gap == null ? null : A.houses.avg![v.side], pLow: A.gap == null ? null : A.houses.low![v.side],
            push: A.pPush, w: v.weight,
            why: `Proyecta ${dec(A.mu)} (entre ${Math.round(A.mu - 1.2816 * A.sd)} y ${Math.round(A.mu + 1.2816 * A.sd)})`, injury: noteOf(kind)
          });
        }
      }
    }
  }
  return out;
}

// El modelo muy por encima de la casa en esta línea (tooFar). Hasta diciembre de 2026 no salían nunca, por si era un error del modelo;
// medidas en producción (12-11 a 2-12-2026, una por jugador y partido: −3 € por cada 100 €, ±5 €) no salieron peores que las de
// «Apostar», pero tampoco ganan seguro. Desde el 27-12-2026, una sola regla en todas las pantallas: no cuenta como recomendada
// (pickVerdict) y sale aparte, bajo FAR_LABEL, con su aviso (farNote). Se sigue midiendo aparte (Administración → Dudosas)
export const farAbove = (x: Pick<BasketPick, 'pModel' | 'pMarket'>) => farOver(x.pModel, x.pMarket);
export const farNote = (x: BasketPick) =>
  `El modelo ve mucho más que la casa (${Math.round(x.pModel * 100)} % frente a ${Math.round(x.pMarket! * 100)} %): ${x.kind === 'player' ? FAR_WARN.player : FAR_WARN.team}`;

// Las casas se separan demasiado en esta línea (BOOKS_APART de value.ts): se calcula con la más baja, se avisa y no se recomienda
export const isApart = (x: Pick<BasketPick, 'gap'>) => booksApart(x.gap);
// Lo que no se recomienda aunque tenga valor: las casas que no coinciden y las escaleras baratas (SKIP_LADDER de value.ts)
const barred = (x: BasketPick) => isApart(x) || cheapLadder(x.oneSided, x.price);

// Lo que no se recomienda nunca: el modelo muy por debajo de la casa en el lado que se apostaría y las casas que no coinciden
export const saneLine = (x: BasketPick) => !barred(x) && x.price >= MIN_PRICE && x.price <= MAX_PRICE && x.rel.score >= MIN_REL && x.ev >= MIN_EV && (x.pMarket == null || !tooFar(x.pModel, x.pMarket) || x.pModel > x.pMarket);

// Sólo se llama valor a lo que lo tiene y además tiene detrás un cálculo fiable (lo mismo que en tenis)
export const hasValue = (x: BasketPick) => pickVerdict(x) === 'BET';
// El mismo veredicto que el análisis del jugador (value.ts): Apostar, Valor ligero o No apostar
export const pickVerdict = (x: BasketPick) => (barred(x) || farAbove(x) ? 'PASS' : verdictOf(x.ev, x.rel.score, MIN_PICK_EV));
// Dudosa: tendría valor y fiabilidad de sobra, pero el modelo se aleja demasiado de la casa
export const isDoubtful = (x: BasketPick) => farAbove(x) && !barred(x) && x.ev >= MIN_PICK_EV && x.rel.score >= LEAN_REL;

// Sale a cuenta: un 2 % de valor o más y fiabilidad de 45 o más (con 55, «Apostar»; con menos, «Valor ligero»). Es lo que cuentan el título,
// «Con valor» y el filtro «Sólo con valor»: con dos listones distintos daban cifras distintas
export const isGood = (x: BasketPick) => pickVerdict(x) !== 'PASS';

export interface PickFilters { group: PickGroup | 'all'; side: Side | 'all'; line: number | null; minOdds: number; onlyValue: boolean }

// La puntuación para elegir la mejor según el foco de la semana (src/lib/focus.ts): con Equilibrado, por valor como siempre; con «Más
// acierto», la probabilidad manda; con «Más beneficio», el valor aún más
const score = (x: BasketPick, focus: Focus = 'balanced') =>
  focus === 'hit' ? x.p + 0.3 * x.ev + 0.1 * (x.rel.score / 100) : focus === 'value' ? x.ev + 0.05 * (x.rel.score / 100) + 0.05 * x.p : x.ev + 0.1 * (x.rel.score / 100) + 0.1 * x.p;
// Para destacar una: que salga rentable y sea de fiar. Robos y tapones son lo que peor calibra el modelo (docs/specs/08-baloncesto.md):
// salen en las listas, pero no como la mejor opción salvo que se pidan
// Lo que el análisis llamaría «No apostar» no se destaca nunca
// Con «Más acierto», sólo de la mitad para arriba; con «Más beneficio», sólo las de «Apostar»
const worthTop = (x: BasketPick, group?: PickGroup | 'all', focus: Focus = 'balanced') => isGood(x) && x.p >= (focus === 'hit' ? 0.5 : 0.3)
  && (focus !== 'value' || hasValue(x)) && (x.group !== 'def' || group === 'def');
const ownerOf = (x: BasketPick) => x.who?.id ?? `${x.game.id}:${x.period}:${x.pointKind}`;

// Dos líneas del mismo mercado de un jugador no son dos ideas distintas, ni cinco apuestas del mismo jugador son cinco opciones
function diversify(list: BasketPick[], perOwner = 2) {
  const markets = new Set<string>(), owners = new Map<string, number>();
  return list.filter(x => {
    const owner = ownerOf(x), market = `${owner}|${x.marketKey}`, n = owners.get(owner) ?? 0;
    if (markets.has(market) || n >= perOwner) return false;
    markets.add(market); owners.set(owner, n + 1);
    return true;
  });
}

// La de más valor de las listas si supera a la destacada, para decir por qué no es ella la mejor opción: que el modelo se aleje mucho
// de la casa (far), que es lo normal, o que se quede corta de probabilidad o fiabilidad. Medio punto de margen: menos no se ve
export interface MoreValue { ev: number; far: boolean }
export function moreValue(top: BasketPick, list: BasketPick[]): MoreValue | null {
  const x = list.slice().sort((a, b) => b.ev - a.ev)[0];
  return x && x.ev > top.ev + 0.005 ? { ev: x.ev, far: farAbove(x) } : null;
}
// Cuántas líneas con más valor que las de la banda se quedan fuera por alejarse mucho de la casa
export const farLeftOut = (all: BasketPick[], minOdds: number, shown: BasketPick[]) =>
  shown.length ? diversify(all.filter(x => x.price >= minOdds && isDoubtful(x) && x.ev > Math.min(...shown.map(s => s.ev)) && x.p >= HARD).sort((a, b) => b.ev - a.ev), 1).length : 0;

const EASY = 0.58, MID = 0.42, HARD = 0.15;
// apart: la mejor sale aparte, arriba; sin él se queda en su lista
export function arrangePicks(all: BasketPick[], f: PickFilters, focus: Focus = 'balanced', apart = true) {
  const base = all.filter(x => x.price >= f.minOdds && (f.group === 'all' || x.group === f.group) && (f.side === 'all' || x.side === f.side) && (f.line == null || x.line === f.line));
  // far: las que se alejan demasiado de la casa, aparte de las tres listas y de todas las cuentas. Con «Sólo con valor» no salen
  const far = f.onlyValue ? [] : diversify(base.filter(x => farAbove(x) && x.p >= HARD).sort((a, b) => b.ev - a.ev || b.p - a.p));
  const shown = base.filter(x => !farAbove(x) && (!f.onlyValue || isGood(x)));
  // Si ninguna sale rentable se dice, en vez de presentar como buena la que menos pierde
  const top = !apart ? null : shown.filter(x => worthTop(x, f.group, focus)).sort((a, b) => score(b, focus) - score(a, focus))[0] ?? null;
  const rest = shown.filter(x => x !== top).sort(focus === 'hit' ? (a, b) => b.p - a.p || b.ev - a.ev : (a, b) => b.ev - a.ev || b.p - a.p);
  const easy = diversify(rest.filter(x => x.p >= EASY)), mid = diversify(rest.filter(x => x.p >= MID && x.p < EASY)), hard = diversify(rest.filter(x => x.p >= HARD && x.p < MID));
  return {
    top, easy, mid, hard, far, over: top && moreValue(top, [...easy, ...mid, ...hard, ...far.filter(isDoubtful)]),
    count: shown.length, withValue: shown.filter(isGood).length, bestEv: shown.length ? Math.max(...shown.map(x => x.ev)) : null
  };
}

// Las mejores de todos los partidos, para la banda de la lista: sólo las que salen rentables y sin repetir jugador
export const bestPicks = (all: BasketPick[], minOdds: number, n: number, focus: Focus = 'balanced') =>
  diversify(all.filter(x => x.price >= minOdds && worthTop(x, undefined, focus)).sort((a, b) => score(b, focus) - score(a, focus)), 1).slice(0, n);

// La clave de mercado de una línea de jugador (la de odds.js y settle.js), para llevarla al cupón con su ref; las de equipo no la llevan
export const playerKeyOf = (p: BasketPick) => (p.kind === 'player' && p.who && p.marketKey ? `player|${BASKET_MARKETS[p.marketKey].label}|${p.who.name.toLowerCase()}|${p.line}` : undefined);

// Los que vuelven hoy de una baja (su primer partido tras perderse 3 o más): su línea con más valor, aunque el modelo se aleje
// tanto de la casa que no sale en las listas (saneLine). Es justo donde la casa puede ir tarde con alguien que vuelve, y también
// donde más se equivoca el modelo, que no sabe cuántos minutos jugará: se enseñan aparte, con ese aviso, no como recomendación
export function returningPicks(lines: BasketPick[], max = 6) {
  const by = new Map<string, BasketPick[]>();
  for (const p of lines) {
    if (p.back?.k !== 1 || !p.who || barred(p) || p.ev < MIN_PICK_EV || p.price < MIN_PRICE || p.price > MAX_PRICE) continue;
    const k = `${p.game.id}|${p.who.id}`;
    by.set(k, [...(by.get(k) ?? []), p]);
  }
  return [...by.values()].map(ps => {
    const best = ps.slice().sort((a, b) => b.ev - a.ev)[0];
    return { pick: best, more: ps.length - 1 };
  }).sort((a, b) => b.pick.ev - a.pick.ev).slice(0, max);
}

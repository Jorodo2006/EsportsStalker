// Todo lo que calculan las recomendaciones de baloncesto de un partido, en un solo sitio: las líneas de los jugadores y de los equipos,
// quién vuelve y las bajas con sus compañeros. Puro. Desde el 22-12-2026 lo ejecuta el servidor (server/services/basket/picks.js, que
// carga estos mismos ficheros sin compilar): antes lo hacía el navegador de cada uno, que se bajaba los partidos de todos los equipos,
// y sin visitas no se guardaba ninguna línea para medir ni reajustar el modelo. No importes aquí nada de React ni con el alias @/
import { BASKET_MARKETS, playerOut } from './basket-model';
import { tipOf } from './basket-names';
import { teamOuts } from './basket-absences';
import { keyAbsentee, withoutSplits, type WithoutRow } from './basket-without';
import { playerPicks, saneLine, teamPicks, returningPicks, type BasketPick } from './basket-picks';
import type { BasketGame, BasketInjury, BasketLeagueGames, BasketTeamLogs, MatchOdds } from './types';

// El partido como lo piden el comparador y el lector (visitante primero)
export const matchOfGame = (g: BasketGame) => ({
  a: { name: g.away.name, code: g.away.abbr, alt: g.away.alt },
  b: { name: g.home.name, code: g.home.abbr, alt: g.home.alt },
  start: tipOf(g), sport: 'basket' as const, league: g.league
});

export const hasPlayers = (o?: MatchOdds) => !!o?.markets.some(m => m.key.startsWith('player|'));
export const hasTeams = (o?: MatchOdds) => !!o?.markets.some(m => /^(total|team_total)\|/.test(m.key));

// Los puntos de equipo con las bajas de habituales de cada uno (parte de ESPN en la NBA; si no, el de la plantilla), sólo antes del partido
export function teamPicksOf(g: BasketGame, d: BasketLeagueGames, odds: MatchOdds, away: BasketTeamLogs | undefined, home: BasketTeamLogs | undefined, injuries: BasketInjury[]): BasketPick[] {
  const statusOf = (id: string, roster: string | null | undefined) => (g.league === 'nba' ? injuries.find(x => x.playerId === id)?.status : null) || roster;
  return teamPicks(g, d, odds, g.state === 'pre' && (away || home)
    ? P => ({ away: teamOuts(away, g.away.id, P.a, g.date, statusOf), home: teamOuts(home, g.home.id, P.b, g.date, statusOf) }) : undefined);
}

// Las líneas de un partido: jugadores de los dos equipos y puntos de equipo
export interface GameData { odds: MatchOdds; away?: BasketTeamLogs; home?: BasketTeamLogs; league?: BasketLeagueGames; injuries: BasketInjury[] }
export function gameLines(g: BasketGame, d: GameData): BasketPick[] {
  return [
    ...(d.league && hasTeams(d.odds) ? teamPicksOf(g, d.league, d.odds, d.away, d.home, d.injuries) : []),
    ...(d.away ? playerPicks(g, 'away', d.away, d.odds, d.injuries) : []),
    ...(d.home ? playerPicks(g, 'home', d.home, d.odds, d.injuries) : [])
  ];
}

// La línea de la casa de ese jugador y estadística: la más igualada (la principal) y su mejor cuota al «más»
export function bookLine(odds: MatchOdds | undefined, name: string, label: string) {
  const prefix = `player|${label}|${name.toLowerCase()}|`;
  let best: { line: number; price: number; book: string; gap: number } | null = null;
  for (const m of odds?.markets ?? []) {
    if (!m.key.startsWith(prefix) || m.line == null) continue;
    const over = m.outcomes.find(o => o.id === 'over'), under = m.outcomes.find(o => o.id === 'under');
    const top = Object.entries(over?.prices ?? {}).sort((a, b) => b[1] - a[1])[0];
    if (!top) continue;
    const u = Math.max(0, ...Object.values(under?.prices ?? {}));
    const gap = u ? Math.abs(top[1] - u) : 9;
    if (!best || gap < best.gap) best = { line: m.line, price: top[1], book: top[0], gap };
  }
  return best;
}

export interface AbsentRow extends WithoutRow { headshot?: string; line: { line: number; price: number; book: string } | null; pick: BasketPick | null }
export interface Absent { game: BasketGame; side: 'away' | 'home'; name: string; headshot?: string; injury: BasketInjury | null; rows: AbsentRow[] }

// «Sin X» (BasketWithout.tsx): las bajas importantes del partido (antes de empezar) con sus compañeros que cambian, la línea de la casa
// y lo que dice Sharpex de ella. De esa línea, primero el lado hacia el que cambia sin él (si sube, el «más»; si baja, el «menos») y, si
// ése no se calcula, el otro: en la NBA, con una baja reciente el «menos» no se recomienda (noFreshUnder) y sale el «más». Primero las
// recomendaciones y luego el resto de líneas calculadas: así toda cuota de la casa se puede llevar al cupón y abrir su análisis
export function absentsOf(g: BasketGame, d: GameData, lines: BasketPick[]): Absent[] {
  if (g.state !== 'pre') return [];
  const out: Absent[] = [];
  const nba = g.league === 'nba';
  for (const side of ['away', 'home'] as const) {
    const data = d[side];
    if (!data) continue;
    for (const p of data.players) {
      // El parte de ESPN (con las de las noticias) en la NBA; en el resto, el estado de la plantilla
      const inj = nba ? d.injuries.find(i => i.playerId === p.id && i.teamId === g[side].id) ?? null : null;
      if (!playerOut(inj?.status ?? (nba ? null : p.injury), 0) || !keyAbsentee(data, p.id, g.date)) continue;
      // Los que tampoco juegan hoy no cuentan como compañeros que ganan minutos
      const alsoOut = (id: string) => playerOut((nba ? d.injuries.find(j => j.playerId === id)?.status : data.players.find(q => q.id === id)?.injury) ?? null, 0);
      const rows = withoutSplits(data, p.id, g.date, alsoOut).slice(0, 12).map((r): AbsentRow => {
        const line = bookLine(d.odds, r.name, BASKET_MARKETS[r.market].label);
        const mine = line ? lines.filter(x => x.who?.id === r.playerId && x.marketKey === r.market && x.line === line.line) : [];
        const want = r.withoutAvg > r.withAvg ? 'over' : 'under';
        const on = (s: boolean) => { const l = mine.filter(x => (x.side === want) === s); return l.find(saneLine) ?? l[0]; };
        return { ...r, headshot: data.players.find(q => q.id === r.playerId)?.headshot, line: line && { line: line.line, price: line.price, book: line.book }, pick: on(true) ?? on(false) ?? null };
      });
      if (rows.length) out.push({ game: g, side, name: p.name, headshot: p.headshot, injury: inj, rows });
    }
  }
  return out;
}

// ---------- lo que viaja a la interfaz ----------
// Las líneas van sin su partido (la interfaz ya lo tiene: sólo el id), sin el desglose de la fiabilidad y con los decimales justos
export type SlimPick = Omit<BasketPick, 'game'> & { game: string };
export interface BasketPicksReply {
  picks: SlimPick[]; considered: number;
  returning: { pick: SlimPick; more: number }[];
  backs: { game: string; name: string; teamId: string; photo: string | null; missed: number; debut: boolean }[];
  absents: (Omit<Absent, 'game' | 'rows'> & { game: string; rows: (Omit<AbsentRow, 'pick'> & { pick: SlimPick | null })[] })[];
  // Las mejores de cada partido (basket-best.ts), que son las que se publican. Sólo con las cuotas de todas las casas
  best?: Record<string, { top: SlimPick | null; rest: SlimPick[]; doubt?: SlimPick[] }>;
  // De cada partido: cuándo se leyeron sus cuotas (0: nunca), si tiene alguna y si la tiene la casa elegida
  // wait: ha salido una baja («Luka Doncic no juega») y todavía no se han vuelto a leer sus cuotas
  games: Record<string, { read: number; any: boolean; book: boolean; wait?: string }>;
}
const r5 = <T extends number | null | undefined>(v: T) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v) as T;
export const slim = (p: BasketPick): SlimPick => ({
  ...p, game: p.game.id, p: r5(p.p), pModel: r5(p.pModel), pMarket: r5(p.pMarket), fair: r5(p.fair), ev: r5(p.ev), mu: r5(p.mu), push: r5(p.push), w: r5(p.w), gap: r5(p.gap), pAvg: r5(p.pAvg), pLow: r5(p.pLow),
  rel: { ...p.rel, factors: [] }
});

export interface GameResult { game: BasketGame; lines: BasketPick[]; absents: Absent[]; read: number; any: boolean; book: boolean; wait?: string }
export function replyOf(results: GameResult[]): BasketPicksReply {
  const lines = results.flatMap(r => r.lines);
  const seen = new Set<string>();
  return {
    picks: lines.filter(saneLine).map(slim), considered: lines.length,
    returning: returningPicks(lines).map(x => ({ pick: slim(x.pick), more: x.more })),
    backs: lines.filter(p => p.back?.k === 1 && p.who && !seen.has(`${p.game.id}|${p.who.id}`) && seen.add(`${p.game.id}|${p.who.id}`))
      .map(p => ({ game: p.game.id, name: p.who!.name, teamId: p.who!.teamId, photo: p.who!.headshot ?? null, missed: p.back!.missed, debut: p.back!.debut })),
    absents: results.flatMap(r => r.absents).map(a => ({ ...a, game: a.game.id, rows: a.rows.map(x => ({ ...x, pick: x.pick && slim(x.pick) })) })),
    games: Object.fromEntries(results.map(r => [r.game.id, { read: r.read, any: r.any, book: r.book, ...(r.wait ? { wait: r.wait } : {}) }]))
  };
}

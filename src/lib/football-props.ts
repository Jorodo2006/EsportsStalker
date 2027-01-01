// «Jugadores: remates y faltas» (FootballProps.tsx): de los datos de server/services/football/props.js, la lista de la estadística,
// la línea y los últimos N partidos elegidos; el valor de una cuota que escribe el usuario; y lo que se registra en bets.predictions
// para medir el modelo (clave fprop, que resuelve settle.js). Puro: pruebas en football-props.test.ts
import type { FootballPropPlayer, FootballPropStat, FootballPropTeam, FootballProps, PredictionIn } from './types';

export const PROP_STATS: { value: FootballPropStat; label: string; what: string; at: number; winamax: (n: number) => string }[] = [
  { value: 'shots', label: 'Remates', what: 'remates', at: 3, winamax: n => `Realiza ${n} o más remates` },
  { value: 'sot', label: 'A puerta', what: 'remates a puerta', at: 4, winamax: n => `Realiza ${n} o más remates a puerta` },
  { value: 'fouls', label: 'Faltas hechas', what: 'faltas hechas', at: 5, winamax: n => `Comete ${n} o más faltas` },
  { value: 'suffered', label: 'Faltas recibidas', what: 'faltas recibidas', at: 6, winamax: n => `Recibe ${n} o más faltas` },
  // Sólo los porteros
  { value: 'saves', label: 'Paradas', what: 'paradas', at: 8, winamax: n => `Realiza ${n} o más paradas` }
];
export const PROP_LINES = [1, 2, 3] as const;
// Las líneas que se pueden elegir de cada estadística: un portero para 3 o 4 de media, así que las suyas llegan a 6
export const linesOf = (stat: FootballPropStat): readonly number[] => (stat === 'saves' ? [1, 2, 3, 4, 5, 6] : PROP_LINES);
// La línea al cambiar de estadística: las paradas empiezan en 3 o más (1 la hace casi siempre) y al volver, en 1 si no existe
export const lineFor = (stat: FootballPropStat, n: number, from?: FootballPropStat) => (stat === 'saves' ? (from === 'saves' && linesOf(stat).includes(n) ? n : 3) : from === 'saves' || !linesOf(stat).includes(n) ? 1 : n);
export const PROP_WINDOWS = [5, 10, 15, 20] as const;

export interface PropRow {
  team: FootballPropTeam; player: FootballPropPlayer;
  p: number; // la del modelo, de hacer N o más en este partido
  fair: number;
  hits: number; played: number; avg: number; // en sus últimos N partidos
  last: { v: number; ok: boolean }[]; // los 5 últimos, el más reciente primero
  streak: number | null; // la línea que cumplió en sus 5 últimos, si llega a la elegida: «Posible recomendación»
  odds: { price: number; book: string } | null;
}

// El valor de una estadística en un partido (las posiciones 3 a 6 de la fila y la 8 son números)
const valOf = (g: FootballPropPlayer['games'][number], at: number) => Number(g[at]) || 0;

// La lista de una estadística, una línea (N o más) y los últimos `window` partidos, de más a menos probable según el modelo
export function propRows(data: FootballProps | undefined, stat: FootballPropStat, n: number, window: number, side: 'all' | 'home' | 'away' = 'all'): PropRow[] {
  const cfg = PROP_STATS.find(s => s.value === stat)!;
  const out: PropRow[] = [];
  for (const team of data?.teams ?? []) {
    if (side !== 'all' && team.side !== side) continue;
    for (const player of team.players) {
      const m = player.p[stat];
      if (!m) continue;
      const p = m.lines[n - 1] ?? 0;
      if (!(p > 0)) continue;
      const games = player.games.slice(0, window);
      const vals = games.map(g => valOf(g, cfg.at));
      const k = player.streak[stat];
      out.push({
        team, player, p, fair: 1 / p, hits: vals.filter(v => v >= n).length, played: vals.length, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0,
        last: player.games.slice(0, 5).map(g => ({ v: valOf(g, cfg.at), ok: valOf(g, cfg.at) >= n })), streak: k != null && k >= n ? k : null,
        odds: player.odds[`${stat}|${n}`] ?? null
      });
    }
  }
  return out.sort((a, b) => b.p - a.p);
}

// Todas las rachas del partido, de cualquier estadística: «Posible recomendación». De la más larga a la más corta y, a igualdad, la
// más probable según el modelo
export function streaks(data: FootballProps | undefined) {
  const out: { team: FootballPropTeam; player: FootballPropPlayer; stat: FootballPropStat; n: number; p: number }[] = [];
  for (const team of data?.teams ?? []) for (const player of team.players) {
    for (const s of PROP_STATS) {
      const n = player.streak[s.value], m = player.p[s.value];
      if (n == null || !m) continue;
      out.push({ team, player, stat: s.value, n, p: m.lines[n - 1] ?? 0 });
    }
  }
  return out.sort((a, b) => b.n - a.n || b.p - a.p);
}

// El valor de una cuota con la probabilidad del modelo: lo que se espera ganar por euro. Sin la casa para mezclar, es el modelo solo
export function valueOf(p: number, price: number) {
  if (!(price > 1) || !(p > 0)) return null;
  const ev = p * price - 1;
  return { ev, verdict: ev >= 0.02 ? 'value' : ev > -0.02 ? 'fair' : 'none' } as const;
}

// Una cuota escrita a mano ("2,10", "2.1"): sólo entre 1,01 y 100
export function parseOdds(s: string) {
  const v = Number(String(s).trim().replace(',', '.'));
  return Number.isFinite(v) && v >= 1.01 && v <= 100 ? v : null;
}

// Lo que se registra para medir el modelo: todas sus líneas (1, 2 y 3 o más de cada estadística; de los porteros, de 1 a 6 paradas) de los jugadores que juegan
// con alguna probabilidad. Con la cuota de Winamax si la tiene; sin ella, a la cuota justa y sin casa (no cuenta para el beneficio
// en Acierto del modelo: sirve para ver si acierta lo que dice)
export function propPredictions(m: { id: string; date: string; leagueName: string; home: { name: string }; away: { name: string } }, data: FootballProps | undefined): PredictionIn[] {
  const out: PredictionIn[] = [];
  for (const team of data?.teams ?? []) for (const pl of team.players) {
    if (!pl.id) continue;
    for (const s of PROP_STATS) {
      const lines = pl.p[s.value]?.lines ?? [];
      lines.forEach((p, i) => {
        const n = i + 1;
        if (!(p >= 0.02 && p <= 0.98)) return;
        const o = pl.odds[`${s.value}|${n}`];
        out.push({
          sport: 'football', match: m.id, start: m.date, key: `fprop|${s.value}|${n}|${team.id}|${pl.id}`, out: 'yes', group: `Jugador · ${s.what}`,
          title: `${pl.name}: ${n} o más ${s.what}`, event: `${m.home.name} - ${m.away.name}`, league: m.leagueName,
          book: o?.book ?? '', price: o ? o.price : Math.min(1000, 1 / p), p, pModel: p, pMarket: null, ev: o ? p * o.price - 1 : 0,
          ...(o?.key && o.out ? { closeKey: o.key, closeOut: o.out } : {})
        });
      });
    }
  }
  return out;
}

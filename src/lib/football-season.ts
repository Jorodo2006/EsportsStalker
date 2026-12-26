import type { FootballGroup, FootballSeasonPlayer, FootballSeasonStats, FootballSeasonTeam } from '@/lib/types';

// Las tablas de la temporada del fútbol (src/views/football/SeasonStats.tsx): orden, mínimo de partidos y medias por partido.
// Pruebas en football-season.test.ts

const per = (v: number, g: number) => (g ? v / g : 0);
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export type PlayerSort = 'shots' | 'onTarget' | 'goals' | 'cards' | 'fouls';
// Lo que mide cada orden: por partido (tiros, a puerta, faltas) o total (goles; tarjetas: la roja cuenta como dos amarillas)
export const PLAYER_SORTS: { value: PlayerSort; label: string; of: (p: FootballSeasonPlayer) => number }[] = [
  { value: 'shots', label: 'Tiros', of: p => per(p.shots, p.games) },
  { value: 'onTarget', label: 'A puerta', of: p => per(p.shotsOnTarget, p.games) },
  { value: 'goals', label: 'Goles', of: p => p.goals },
  { value: 'cards', label: 'Tarjetas', of: p => p.yellow + 2 * p.red },
  { value: 'fouls', label: 'Faltas', of: p => per(p.fouls, p.games) }
];

export function playerRows(stats: FootballSeasonStats, sort: PlayerSort, minGames: number, q = '') {
  const of = PLAYER_SORTS.find(s => s.value === sort)!.of;
  const teams = new Map(stats.teams.map(t => [t.id, t]));
  const f = fold(q.trim());
  return stats.players
    .filter(p => p.games >= minGames && (!f || fold(p.name).includes(f) || fold(teams.get(p.team)?.name ?? '').includes(f)))
    .map(p => ({ ...p, teamName: teams.get(p.team)?.name ?? '', logo: teams.get(p.team)?.logo ?? '', value: of(p) }))
    .sort((a, b) => b.value - a.value || b.games - a.games || a.name.localeCompare(b.name));
}

export type TeamSort = 'corners' | 'cornersFor' | 'cornersAgainst' | 'cards' | 'shots';
// Por partido. «Córneres» y «Tarjetas» son las del partido entero (las suyas y las del rival): lo que se apuesta en un total
export const TEAM_SORTS: { value: TeamSort; label: string; of: (t: FootballSeasonTeam) => number }[] = [
  { value: 'corners', label: 'Córneres del partido', of: t => per(t.cornersFor + t.cornersAgainst, t.games) },
  { value: 'cornersFor', label: 'Córneres a favor', of: t => per(t.cornersFor, t.games) },
  { value: 'cornersAgainst', label: 'Córneres en contra', of: t => per(t.cornersAgainst, t.games) },
  { value: 'cards', label: 'Tarjetas del partido', of: t => per(t.yellow + t.yellowAgainst, t.games) },
  { value: 'shots', label: 'Tiros', of: t => per(t.shots, t.games) }
];

export function teamRows(stats: FootballSeasonStats, sort: TeamSort) {
  const of = TEAM_SORTS.find(s => s.value === sort)!.of;
  return stats.teams.map(t => ({ ...t, value: of(t) })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

// Media de la competición por partido (cada partido sale dos veces, una por equipo)
export function leagueAverages(stats: FootballSeasonStats) {
  const games = stats.teams.reduce((s, t) => s + t.games, 0) / 2;
  const sum = (f: (t: FootballSeasonTeam) => number) => stats.teams.reduce((s, t) => s + f(t), 0);
  return { games, corners: per(sum(t => t.cornersFor), games), yellow: per(sum(t => t.yellow), games), shots: per(sum(t => t.shots), games) };
}

// ---------- Los dos equipos de un partido, frente a frente (pestaña Estadísticas) ----------
// null: no hay dato de ese equipo. part: la primera parte de la barra (a puerta, a favor, propias); el resto hasta value, la segunda.
// max: lo que llena la barra, el mismo para los dos equipos; todas empiezan en cero
export interface BarRow { team: 'a' | 'b'; label?: string; value: number | null; part?: number | null }
export interface BarGroup { label?: string; hint?: string; digits: number; max: number; rest?: boolean; rows: BarRow[] }
export interface StatCard { title: string; groups: BarGroup[] }

// El tope de la escala: un poco más que el mayor, para que ninguna barra llegue al borde
export const topOf = (rows: BarRow[]) => Math.max(0, ...rows.map(r => r.value ?? 0)) * 1.12 || 1;
const known = (g: BarGroup) => g.rows.some(r => r.value != null);

export function compareTeams(stats: FootballSeasonStats | undefined, groups: FootballGroup[] | undefined, home: string, away: string) {
  const rows = (groups ?? []).flatMap(g => g.rows);
  const stand = (id: string) => rows.find(r => String(r.team.id) === String(id) && r.played > 0) ?? null;
  const team = (id: string) => stats?.teams.find(t => String(t.id) === String(id) && t.games > 0) ?? null;
  const S = { a: stand(home), b: stand(away) }, T = { a: team(home), b: team(away) };
  const goals = (k: 'a' | 'b', of: 'gf' | 'ga', label: string): BarRow => ({ team: k, label, value: S[k] && S[k][of] / S[k].played });
  const avg = (k: 'a' | 'b', of: (t: FootballSeasonTeam) => number) => T[k] && of(T[k]) / T[k].games;
  const both = (of: (t: FootballSeasonTeam) => number, part?: (t: FootballSeasonTeam) => number): BarRow[] =>
    (['a', 'b'] as const).map(k => ({ team: k, value: avg(k, of), ...(part ? { part: avg(k, part) } : {}) }));
  const card = (title: string, list: Omit<BarGroup, 'max'>[], shared?: boolean): StatCard => {
    const all = topOf(list.flatMap(g => g.rows));
    return { title, groups: list.map(g => ({ ...g, max: shared ? all : topOf(g.rows) })).filter(known) };
  };
  // Goles: lo que marca uno junto a lo que encaja el otro
  const cards = [
    card('Goles', [
      { digits: 2, rows: [goals('a', 'gf', 'Marca'), goals('b', 'ga', 'Encaja')] },
      { digits: 2, rows: [goals('b', 'gf', 'Marca'), goals('a', 'ga', 'Encaja')] }
    ], true),
    card('Tiros', [
      { label: 'Hace', hint: 'A puerta / total', digits: 1, rows: both(t => t.shots, t => t.shotsOnTarget) },
      { label: 'Recibe', digits: 1, rows: both(t => t.shotsAgainst) }
    ], true),
    card('Córners y faltas', [
      { label: 'Córners', hint: 'A favor / en contra / total', digits: 1, rest: true, rows: both(t => t.cornersFor + t.cornersAgainst, t => t.cornersFor) },
      { label: 'Faltas', digits: 1, rows: both(t => t.fouls) }
    ]),
    card('Tarjetas', [{ label: 'Amarillas', hint: 'Propias / rival / total', digits: 1, rest: true, rows: both(t => t.yellow + t.yellowAgainst, t => t.yellow) }])
  ].filter(c => c.groups.length);
  return { stand: S, games: { a: T.a?.games ?? 0, b: T.b?.games ?? 0 }, reds: { a: T.a?.red ?? null, b: T.b?.red ?? null }, cards };
}

// La tabla de puestos: una casilla por equipo, con las de descenso (down) y promoción de descenso (playoff) según las zonas que da ESPN.
// null si la competición no tiene clasificación, si aún no ha empezado o si los dos no están en la misma tabla (grupos distintos)
export interface LadderCell { n: number; zone: 'down' | 'playoff' | null }
export function ladderOf(groups: FootballGroup[] | undefined, home: string, away: string): { cells: LadderCell[]; a: number; b: number } | null {
  const at = (rows: FootballGroup['rows'], id: string) => rows.findIndex(r => String(r.team.id) === String(id));
  const g = (groups ?? []).find(x => at(x.rows, home) >= 0 && at(x.rows, away) >= 0);
  if (!g || home === away || !g.rows.some(r => r.played > 0)) return null;
  const zone = (text = ''): LadderCell['zone'] => (/^(promoci[oó]n de descenso|relegation play)/i.test(text) ? 'playoff' : /^(descenso|relegat(ed|ion))$/i.test(text) ? 'down' : null);
  return { cells: g.rows.map((r, i) => ({ n: r.rank ?? i + 1, zone: zone(r.zone?.text) })), a: at(g.rows, home), b: at(g.rows, away) };
}

// ---------- Líneas: «más de 1,5 remates en 7 de sus 9 partidos» ----------
// Lo que se mira en cada partido (los índices de log, server/services/football/season.js) y las líneas típicas de las casas
export type PlayerLineStat = 'shots' | 'onTarget' | 'fouls' | 'fouled' | 'cards';
export const PLAYER_LINE_STATS: { value: PlayerLineStat; label: string; idx: number; lines: number[] }[] = [
  { value: 'shots', label: 'Remates', idx: 0, lines: [0.5, 1.5, 2.5, 3.5] },
  { value: 'onTarget', label: 'Remates a puerta', idx: 1, lines: [0.5, 1.5, 2.5] },
  { value: 'fouls', label: 'Faltas hechas', idx: 2, lines: [0.5, 1.5, 2.5] },
  { value: 'fouled', label: 'Faltas recibidas', idx: 3, lines: [0.5, 1.5, 2.5] },
  { value: 'cards', label: 'Tarjetas', idx: 4, lines: [0.5] }
];
export type TeamLineStat = 'corners' | 'cornersFor' | 'cornersAgainst' | 'cards' | 'shots';
// of: el valor de un partido sacado de log
export const TEAM_LINE_STATS: { value: TeamLineStat; label: string; of: (x: number[]) => number; lines: number[] }[] = [
  { value: 'corners', label: 'Córneres del partido', of: x => x[0] + x[1], lines: [7.5, 8.5, 9.5, 10.5, 11.5] },
  { value: 'cornersFor', label: 'Córneres a favor', of: x => x[0], lines: [2.5, 3.5, 4.5, 5.5, 6.5] },
  { value: 'cornersAgainst', label: 'Córneres en contra', of: x => x[1], lines: [2.5, 3.5, 4.5, 5.5, 6.5] },
  { value: 'cards', label: 'Tarjetas del partido', of: x => x[2] + x[3], lines: [2.5, 3.5, 4.5, 5.5, 6.5] },
  { value: 'shots', label: 'Remates', of: x => x[4], lines: [8.5, 10.5, 12.5, 14.5] }
];
export type Side = 'over' | 'under';
const hit = (v: number, line: number, side: Side) => (side === 'over' ? v > line : v < line);

// Una fila de línea: en cuántos partidos se cumplió, la media y los últimos 5 (de más antiguo a más reciente, con si se cumplió)
function lineRow(values: number[], line: number, side: Side) {
  const hits = values.filter(v => hit(v, line, side)).length;
  return {
    hits, n: values.length, rate: values.length ? hits / values.length : 0, avg: values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0,
    last: values.slice(-5).map(v => ({ v, ok: hit(v, line, side) }))
  };
}

// Por porcentaje de partidos que la cumplen y, a igualdad, por más partidos (7 de 7 vale más que 2 de 2)
const byRate = (a: { rate: number; n: number }, b: { rate: number; n: number }) => b.rate - a.rate || b.n - a.n;

export function playerLines(stats: FootballSeasonStats, stat: PlayerLineStat, line: number, side: Side, minGames: number, q = '') {
  const idx = PLAYER_LINE_STATS.find(s => s.value === stat)!.idx;
  const teams = new Map(stats.teams.map(t => [t.id, t]));
  const f = fold(q.trim());
  return stats.players
    .filter(p => p.games >= minGames && (!f || fold(p.name).includes(f) || fold(teams.get(p.team)?.name ?? '').includes(f)))
    .map(p => ({ ...p, teamName: teams.get(p.team)?.name ?? '', logo: teams.get(p.team)?.logo ?? '', ...lineRow((p.log ?? []).map(x => x[idx]), line, side) }))
    .sort((a, b) => byRate(a, b) || a.name.localeCompare(b.name));
}

export function teamLines(stats: FootballSeasonStats, stat: TeamLineStat, line: number, side: Side) {
  const of = TEAM_LINE_STATS.find(s => s.value === stat)!.of;
  return stats.teams.map(t => ({ ...t, ...lineRow((t.log ?? []).map(of), line, side) })).sort((a, b) => byRate(a, b) || a.name.localeCompare(b.name));
}

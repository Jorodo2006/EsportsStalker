// «Remates y faltas → Equipos y partido» (FootballTeamLines.tsx): lo puro sobre los datos de server/services/football/team-lines.js.
// Qué líneas se enseñan y cuáles tienen valor. Las que se guardan para medir el modelo las manda el servidor (football/record.js).
// Pruebas en football-teams.test.ts
import type { FootballTeamBoard, FootballTeamLine, FootballTeamStat } from './types';

export const TEAM_STATS: { value: FootballTeamStat; label: string }[] = [
  { value: 'corners', label: 'Córners' }, { value: 'shots', label: 'Remates' }, { value: 'sot', label: 'A puerta' }, { value: 'fouls', label: 'Faltas' }, { value: 'cards', label: 'Tarjetas' }
];

// Con valor: lo mismo que en el resto de la app (2 % o más y 55 de fiabilidad)
export const lineHasValue = (l: FootballTeamLine) => l.ev != null && l.ev >= 0.02 && (l.rel?.score ?? 0) >= 55;

// Las líneas de una estadística, de un equipo (a, b) o del partido (null), en «más» o en «menos». Las que casi seguro salen o casi seguro
// no (menos del 10 % o más del 90 %) no dicen nada; si se quedaran todas fuera, se enseñan igual
export function linesOf(d: FootballTeamBoard | undefined, stat: FootballTeamStat, side: 'a' | 'b' | null, dir: 'over' | 'under'): FootballTeamLine[] {
  const all = (d?.stats.find(s => s.stat === stat)?.lines ?? []).filter(l => l.side === side && l.dir === dir);
  const useful = all.filter(l => l.p >= 0.1 && l.p <= 0.9);
  return useful.length ? useful : all;
}

export function picksOf(d: FootballTeamBoard | undefined): FootballTeamLine[] {
  const by = new Map((d?.stats ?? []).flatMap(s => s.lines).map(l => [l.id, l]));
  return (d?.picks ?? []).map(id => by.get(id)).filter((l): l is FootballTeamLine => !!l);
}

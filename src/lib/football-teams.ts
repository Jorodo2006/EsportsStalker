// «Remates y faltas → Equipos y partido» (FootballTeamLines.tsx): lo puro sobre los datos de server/services/football/team-lines.js.
// Qué líneas se enseñan, el valor con la cuota que escribe el usuario y lo que se registra para medir el modelo. Pruebas en
// football-teams.test.ts
import type { FootballTeamBoard, FootballTeamLine, FootballTeamStat, PredictionIn } from './types';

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

// Para medir el modelo: las líneas en las que la casa tiene «más» y «menos» (con las dos se sabe qué probabilidad les da). Sólo las que
// salen con valor llevan casa y cuota: son las únicas que se recomiendan y las que cuentan para el beneficio en Acierto del modelo. Los
// córners del partido no: ya los registran las recomendaciones, con la misma clave
export function teamPredictions(m: { id: string; date: string; leagueName: string; home: { name: string }; away: { name: string } }, d: FootballTeamBoard | undefined): PredictionIn[] {
  const picks = new Set(d?.picks ?? []);
  return (d?.stats ?? []).flatMap(s => s.lines.filter(l => l.price != null && l.pMarket != null && !l.key.startsWith('corners|')).flatMap((l): PredictionIn[] => {
    const pick = picks.has(l.id) && lineHasValue(l);
    if (!pick && !(l.twoWay && l.p >= 0.05 && l.p <= 0.95)) return [];
    return [{
      sport: 'football', match: m.id, start: m.date, key: l.key, out: l.dir, group: `${l.side ? 'Equipo' : 'Partido'} · ${s.what}`, title: l.title,
      event: `${m.home.name} - ${m.away.name}`, league: m.leagueName, book: pick ? l.book : '', price: l.price!, p: l.p, pModel: l.pModel, pMarket: l.pMarket,
      ev: l.ev ?? 0, rel: l.rel?.score, ...(l.src && l.src.key !== l.key ? { closeKey: l.src.key, closeOut: l.src.out } : {})
    }];
  }));
}

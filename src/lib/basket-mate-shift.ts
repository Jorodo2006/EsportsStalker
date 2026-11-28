// «Sin X» en la proyección: cuando falta un compañero importante, cuánto más (o menos) juega este jugador sin él. Se mide con sus
// minutos de esta temporada en los partidos sin él frente a con él, y la proyección se corrige con una parte de esa diferencia,
// encogida según los partidos sin él. Medido con scripts/backtest-sinx.ts (28-11-2026): con un compañero importante de baja el
// modelo se quedaba corto con todos (+4 % en el ajuste, +5-9 % en la comprobación), y esto mejoró la log-loss de «Más» en los dos
// periodos (ajuste 0,69775 → 0,69566; comprobación 0,69735 → 0,69270). Subir lo mismo a todos casi no mejoraba: lo que sirve es lo
// de cada jugador. En triples no cambia nada medible, y robos, tapones y pérdidas no se probaron: ahí no se aplica
import { keyAbsentee } from './basket-without';
import type { BasketLogGame, BasketTeamLogs } from './types';

export const MATE_SHIFT = { alpha: 0.25, k: 2, lo: 0.7, hi: 1.4 };

export interface MateShift {
  f: number; // por cuánto se multiplica la proyección
  mates: { id: string; name: string; minWith: number; minWithout: number; n: number }[];
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const season = (d: string) => { const x = new Date(d); return x.getUTCMonth() >= 8 ? x.getUTCFullYear() + 1 : x.getUTCFullYear(); };

// Lo que entra en el contexto del modelo (BasketCtx.mateShift): el factor y de quién
export const shiftCtx = (s: MateShift | null) => (s ? { f: s.f, names: s.mates.map(m => m.name.split(' ').at(-1)!) } : null);

// games: los del jugador; outIds: los compañeros que no juegan hoy (parte médico o noticias). Sólo cuentan los importantes
// (keyAbsentee: la mitad de los partidos del equipo y 20 minutos o más), como en la prueba
export function mateShift(games: BasketLogGame[], data: BasketTeamLogs | undefined, teamId: string | null | undefined, outIds: string[], date: string): MateShift | null {
  if (!data || !teamId || !outIds.length) return null;
  const s = season(date);
  const mine = games.filter(g => g.type === 'reg' && g.teamId === teamId && g.min > 0 && g.date < date && season(g.date) === s);
  const mates: MateShift['mates'] = [];
  let f = 1;
  for (const id of outIds) {
    if (!keyAbsentee(data, id, date)) continue;
    const mate = data.players.find(p => p.id === id)!;
    const his = new Set(mate.games.filter(g => g.teamId === teamId && g.min > 0).map(g => g.id));
    const w = mine.filter(g => his.has(g.id)), wo = mine.filter(g => !his.has(g.id));
    if (!w.length || !wo.length) continue;
    const minWith = avg(w.map(g => g.min)), minWithout = avg(wo.map(g => g.min));
    const r = (minWithout + 1) / (minWith + 1);
    f *= 1 + MATE_SHIFT.alpha * (r - 1) * (wo.length / (wo.length + MATE_SHIFT.k));
    mates.push({ id, name: mate.name, minWith, minWithout, n: wo.length });
  }
  if (!mates.length) return null;
  return { f: Math.min(MATE_SHIFT.hi, Math.max(MATE_SHIFT.lo, f)), mates };
}

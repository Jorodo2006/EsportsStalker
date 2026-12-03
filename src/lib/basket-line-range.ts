// Las líneas que se pueden elegir en el escáner de líneas (pestaña Líneas del partido y pantalla Líneas), según la estadística:
// desde la línea más baja que tiene sentido (2,5 en rebotes, 9,5 en PRA) hasta lo que de verdad hace un jugador en un partido. No es lo mismo puntos (hasta 39,5) que asistencias (hasta 14,5).
// def: la línea con la que se empieza al cambiar a esa estadística (la más habitual de un titular en las casas)
import type { BasketMarket } from './basket-model';

export const LINE_RANGE: Record<BasketMarket, { min: number; max: number; def: number }> = {
  pts: { min: 0.5, max: 39.5, def: 19.5 }, reb: { min: 2.5, max: 19.5, def: 6.5 }, ast: { min: 2.5, max: 14.5, def: 4.5 },
  fg3m: { min: 0.5, max: 9.5, def: 2.5 }, pra: { min: 9.5, max: 54.5, def: 29.5 }, pr: { min: 9.5, max: 49.5, def: 24.5 },
  pa: { min: 9.5, max: 49.5, def: 24.5 }, ra: { min: 3.5, max: 24.5, def: 9.5 }, stl: { min: 0.5, max: 4.5, def: 1.5 },
  blk: { min: 0.5, max: 4.5, def: 1.5 }, sb: { min: 0.5, max: 6.5, def: 1.5 }, tov: { min: 0.5, max: 6.5, def: 2.5 }
};

// De la mínima a la máxima de esa estadística, de uno en uno (2,5, 3,5, 4,5…)
export const linesOfMarket = (m: BasketMarket): number[] => {
  const { min, max } = LINE_RANGE[m] ?? { min: 0.5, max: 39.5 };
  return Array.from({ length: Math.round(max - min) + 1 }, (_, i) => min + i);
};

// La línea al cambiar de estadística: siempre la de partida de la nueva (4,5 tiene sentido en asistencias, no en puntos)
export const lineForMarket = (m: BasketMarket): number => (LINE_RANGE[m] ?? { def: 4.5 }).def;

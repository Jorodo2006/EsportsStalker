// Qué cuotas están ya en el cupón, para marcarlas en las tablas y en las tarjetas. Puro (pruebas en slip-has.test.ts)
import type { SlipLeg } from './types';

// La misma selección: por sus textos o por su partido, mercado y lado (una puesta desde una recomendación puede llevar el mercado
// escrito de otra forma que la tabla de cuotas). La casa no cuenta: pulsar la misma selección otra vez la quita, sea de la que sea
export function sameLeg(a: SlipLeg, b: SlipLeg) {
  if (a.event === b.event && a.market === b.market && a.selection === b.selection) return true;
  const x = a.ref, y = b.ref;
  return !!x && !!y && !!x.key && x.sport === y.sport && x.match === y.match && x.key === y.key && x.out === y.out;
}

// En una tabla sólo se marca la casilla de la casa con la que se añadió
export const inSlip = (slip: SlipLeg[], l: SlipLeg) => slip.some(x => sameLeg(x, l) && (x.bookmaker || '') === (l.bookmaker || ''));

// Los lados del ganador del partido que están en el cupón, para las tarjetas: 'a', 'x' o 'b'
export const sidesInSlip = (slip: SlipLeg[], sport: string, match: string) =>
  slip.filter(l => l.ref && l.ref.sport === sport && l.ref.match === match && l.ref.key === 'moneyline|0||').map(l => l.ref!.out as string);

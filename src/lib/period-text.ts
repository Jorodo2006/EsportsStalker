// Las apuestas de un cuarto o una mitad tienen que decirlo al lado de la línea: «Más de 26,5 puntos en el 1.er cuarto». Con el periodo
// sólo en el mercado, en letra pequeña, se leían como del partido entero. Puro y sólo para enseñar: lo que se guarda en la apuesta
// («1.er cuarto · Puntos de CHA») no cambia, que el resolvedor (server/services/bets/settle.js) lee ese texto
export const inPeriod = (label: string) => `en ${/mitad/i.test(label) ? 'la' : 'el'} ${label}`;

const PART = /^(\d\.(?:ª|º|er) (?:mitad|cuarto)) · (?:Total de )?(\S+)/;
const UNITS = ['puntos', 'goles', 'córners', 'tarjetas'];
// La selección como se lee en el cupón. Las del partido entero, como están
export function selectionText(market: string, selection: string): string {
  const m = PART.exec(market);
  if (!m) return selection;
  const unit = m[2].toLowerCase();
  return `${selection}${UNITS.includes(unit) && /\d$/.test(selection) ? ` ${unit}` : ''} ${inPeriod(m[1])}`;
}

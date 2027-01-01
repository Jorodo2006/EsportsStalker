// Desde cuándo cuentan las apuestas en la cartera y en las cifras de Mis apuestas (ajuste de usuario walletFrom): '' todas, 'year' las del
// año en curso (cada 1 de enero vuelve a empezar) o un día (AAAA-MM-DD). No borra nada: el historial las enseña todas. Pruebas en
// wallet-from.test.ts
import type { Bet } from './types';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

// El primer día que cuenta, o '' si cuentan todas
export const startOf = (from: string | undefined, day = today()) => (from === 'year' ? `${day.slice(0, 4)}-01-01` : DAY.test(from || '') ? from! : '');

// Las que cuentan: por la fecha de la apuesta. Las que están en juego, siempre, que ese dinero está apostado ahora
export const countedFrom = (list: Bet[], from: string | undefined, day?: string) => {
  const start = startOf(from, day);
  return start ? list.filter(b => b.status === 'pending' || b.date >= start) : list;
};

// «en 2027», «desde el 15/01/27»; '' si cuentan todas
export function fromLabel(from: string | undefined, day?: string) {
  const s = startOf(from, day);
  return !s ? '' : from === 'year' ? `en ${s.slice(0, 4)}` : `desde el ${s.slice(8)}/${s.slice(5, 7)}/${s.slice(2, 4)}`;
}

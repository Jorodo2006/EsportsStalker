// El filtro «Casa» de las pantallas de recomendaciones de tenis, fútbol y MMA: cada deporte recuerda la suya. El cálculo con una sola
// casa lo hace el servidor (?book=), para no mezclar la cuota de una con la probabilidad de otra (AGENTS.md). Va en un almacén del
// módulo y no en un useState: en tenis lo leen la consulta de datos (useUpcomingTennis) y el panel de filtros, que no se tocan
import { useSyncExternalStore } from 'react';
import type { PickBook } from './basket-picks';

type Sport = 'tennis' | 'football' | 'mma';
const keyOf = (s: Sport) => `picks-book-${s}`;
const BOOKS: PickBook[] = ['all', 'Winamax', 'Betway', 'Bet365'];
const listeners = new Set<() => void>();
const read = (s: Sport): PickBook => { try { const v = localStorage.getItem(keyOf(s)) as PickBook | null; return v && BOOKS.includes(v) ? v : 'all'; } catch { return 'all'; } };
const mem: Partial<Record<Sport, PickBook>> = {};

export function setPickBook(s: Sport, b: PickBook) {
  mem[s] = b;
  try { localStorage.setItem(keyOf(s), b); } catch { /* sin almacenamiento */ }
  listeners.forEach(f => f());
}
export function usePickBook(s: Sport): [PickBook, (b: PickBook) => void] {
  const b = useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, () => mem[s] ?? (mem[s] = read(s)));
  return [b, v => setPickBook(s, v)];
}
// Para la petición: «todas» no se manda
export const bookQuery = (b: PickBook) => (b === 'all' ? undefined : b);

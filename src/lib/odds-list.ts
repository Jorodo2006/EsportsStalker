// Qué parte de los mercados se pinta en la pestaña de cuotas. Un partido de la Premier trae más de 3.000 cuotas de jugador (121 mercados con
// 48 jugadores): pintadas todas de golpe eran 22.000 elementos y el móvil se quedaba congelado. Puro: pruebas en odds-list.test.ts
import type { MarketLine } from './types';

export const GROUPS_STEP = 15;
// Filas de una tarjeta antes de «Ver las 48 opciones». Hasta ROWS_MAX sale entera: un botón para enseñar tres filas más sobra
export const ROWS_SHORT = 10, ROWS_MAX = 15;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/(\d)\.(\d)/g, '$1,$2');
export type OddsRow = { line: MarketLine; i: number };
export type OddsGroup = { group: string; lines: MarketLine[]; rows: OddsRow[] | null };

// Los mercados por título. Con búsqueda, todas sus palabras tienen que estar en el título o en la opción; rows son las opciones que
// coinciden, o null si el título ya coincide entero (sale la tarjeta como siempre)
export function groupMarkets(markets: MarketLine[], query = ''): OddsGroup[] {
  const map = new Map<string, MarketLine[]>();
  for (const l of markets) { const x = map.get(l.group); if (x) x.push(l); else map.set(l.group, [l]); }
  const words = norm(query).split(/\s+/).filter(Boolean), out: OddsGroup[] = [];
  for (const [group, lines] of map) {
    const title = norm(group);
    if (words.every(w => title.includes(w))) { out.push({ group, lines, rows: null }); continue; }
    const rows = rowsOf(lines).filter(({ line, i }) => { const label = norm(line.outcomes[i].label); return words.every(w => title.includes(w) || label.includes(w)); });
    if (rows.length) out.push({ group, lines, rows });
  }
  return out;
}

export const rowsOf = (lines: MarketLine[]): OddsRow[] => lines.flatMap(line => line.outcomes.map((_, i) => ({ line, i })));

// Las primeras filas de una tarjeta larga, sin separar el «más» y el «menos» de una misma línea
export function shortRows(rows: OddsRow[]): OddsRow[] {
  if (rows.length <= ROWS_MAX) return rows;
  let n = ROWS_SHORT;
  while (rows[n] && rows[n].line === rows[n - 1].line && rows[n].line.outcomes.length <= 3) n++;
  return rows.slice(0, n);
}

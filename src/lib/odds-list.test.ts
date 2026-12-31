import { describe, expect, it } from 'vitest';
import { ROWS_SHORT, groupMarkets, rowsOf, shortRows } from './odds-list';
import type { MarketLine } from './types';

const line = (group: string, labels: string[], n = 0) => ({ key: `${group}|${n}`, group, period: 98, line: n, main: false, outcomes: labels.map((label, i) => ({ id: String(i), label, prices: { Winamax: 2 } })) }) as MarketLine;
const players = Array.from({ length: 48 }, (_, i) => (i === 40 ? 'Martin Ødegaard' : i === 41 ? 'Raúl Jiménez' : `Jugador ${i}`));

describe('mercados de la pestaña de cuotas', () => {
  it('sin búsqueda salen todos, en su orden y con sus líneas juntas', () => {
    const g = groupMarkets([line('B', ['x']), line('A', ['x']), line('B', ['x'], 1)]);
    expect(g.map(x => [x.group, x.lines.length, x.rows])).toEqual([['B', 2, null], ['A', 1, null]]);
  });
  it('busca a un jugador sin tildes y deja sólo sus filas, también las que estaban escondidas', () => {
    const g = groupMarkets([line('Goleador', players), line('Córners', ['Más', 'Menos'])], 'jimenez');
    expect(g).toHaveLength(1);
    expect(g[0].rows!.map(r => r.i)).toEqual([41]);
    expect(g[0].lines[0].outcomes).toHaveLength(48); // la probabilidad necesita el mercado entero
  });
  it('junta palabras del título y de la opción, y admite la coma decimal', () => {
    expect(groupMarkets([line('Goleador', players), line('Comete 1 o más faltas', players)], 'faltas jimenez').map(x => x.group)).toEqual(['Comete 1 o más faltas']);
    expect(groupMarkets([line('Total', ['Más de 2.5'])], '2,5')).toHaveLength(1);
    expect(groupMarkets([line('Goleador', players)], 'goleador')[0].rows).toBeNull();
    expect(groupMarkets([line('Goleador', players)], 'nadie')).toEqual([]);
  });
  it('una tarjeta larga empieza corta y una de pocas filas sale entera', () => {
    expect(shortRows(rowsOf([line('Goleador', players)]))).toHaveLength(ROWS_SHORT);
    expect(shortRows(rowsOf([line('Margen', players.slice(0, 13))]))).toHaveLength(13);
  });
  it('no separa el más y el menos de una línea', () => {
    const rows = shortRows(rowsOf([line('P', ['1'], 99), ...Array.from({ length: 20 }, (_, i) => line('P', ['Más', 'Menos'], i))]));
    expect(rows).toHaveLength(ROWS_SHORT + 1);
    expect(rows.at(-1)!.i).toBe(1);
  });
});

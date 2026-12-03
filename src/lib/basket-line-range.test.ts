import { describe, expect, it } from 'vitest';
import { LINE_RANGE, lineForMarket, linesOfMarket } from './basket-line-range';
import { BASKET_MARKETS, type BasketMarket } from './basket-model';

describe('líneas del escáner por estadística', () => {
  it('puntos de 0,5 a 39,5 y asistencias hasta 14,5, de uno en uno', () => {
    const pts = linesOfMarket('pts');
    expect(pts[0]).toBe(0.5);
    expect(pts.at(-1)).toBe(39.5);
    expect(pts.length).toBe(40);
    expect(linesOfMarket('ast').at(-1)).toBe(14.5);
  });

  it('cada estadística empieza en su mínima: rebotes y asistencias en 2,5, PRA en 9,5, R+A en 3,5', () => {
    expect(linesOfMarket('reb')[0]).toBe(2.5);
    expect(linesOfMarket('ast')[0]).toBe(2.5);
    expect(linesOfMarket('fg3m')[0]).toBe(0.5);
    expect(linesOfMarket('pra')[0]).toBe(9.5);
    expect(linesOfMarket('pr')[0]).toBe(9.5);
    expect(linesOfMarket('pa')[0]).toBe(9.5);
    expect(linesOfMarket('ra')[0]).toBe(3.5);
    expect(linesOfMarket('ast')).toEqual([2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5, 14.5]);
  });

  it('todas las estadísticas tienen su tramo, y la de partida cabe en él', () => {
    for (const m of Object.keys(BASKET_MARKETS) as BasketMarket[]) {
      expect(LINE_RANGE[m]).toBeTruthy();
      expect(LINE_RANGE[m].def).toBeLessThanOrEqual(LINE_RANGE[m].max);
      expect(LINE_RANGE[m].def).toBeGreaterThanOrEqual(LINE_RANGE[m].min);
    }
  });

  it('al cambiar de estadística empieza en la línea de partida de esa estadística', () => {
    expect(lineForMarket('pts')).toBe(19.5);
    expect(lineForMarket('ast')).toBe(4.5);
    expect(lineForMarket('reb')).toBe(6.5);
  });
});

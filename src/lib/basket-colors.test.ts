import { describe, expect, it } from 'vitest';
import { NO_COLOR, apart, contrast, gameColors } from './basket-colors';

const POR = { color: '#e03a3e', alt: '#000000' }, WSH = { color: '#e31837', alt: '#002b5c' }, HOU = { color: '#ce1141', alt: '#000000' };
const DEN = { color: '#0e2240', alt: '#fec524' }, IND = { color: '#0c2340', alt: '#ffd520' }, BKN = { color: '#000000', alt: '#ffffff' };
const GS = { color: '#fdb927', alt: '#1d428a' }, PAO = { color: '#ffffff', alt: '#000000' }, ARI = { color: '#e5bf1d', alt: '#000000' };
const all = [POR, WSH, HOU, DEN, IND, BKN, GS, PAO, ARI, { color: '#552583', alt: '#fdb927' }, { color: '#f81efa', alt: null }, { color: '#cee5eb', alt: '#000000' }];

describe('gameColors', () => {
  it('siempre se lee: blanco sobre el fondo, negro sobre la barra, y la barra sobre el panel', () => {
    for (const x of all) for (const y of all) {
      const c = gameColors(x, y);
      for (const t of [c.a, c.b]) {
        expect(contrast(t.bg, '#ffffff')).toBeGreaterThan(4.5);
        expect(contrast(t.bar, '#121215')).toBeGreaterThan(4.5);
      }
    }
  });
  it('los dos lados se distinguen siempre, también un equipo contra sí mismo', () => {
    for (const x of all) for (const y of all) { const c = gameColors(x, y); expect(apart(c.a, c.b), JSON.stringify([x, y, c])).toBe(true); }
  });
  it('dos rojos: el segundo pasa a su alternativo', () => {
    const c = gameColors(POR, WSH);
    expect(c.a).toEqual(gameColors(POR, DEN).a);
    expect(c.b).not.toEqual(gameColors(DEN, WSH).b);
  });
  it('dos rojos, y el alternativo del segundo es amarillo: cambia el primero, que de fondo el amarillo se queda en marrón', () => {
    const ATL = { color: '#c8102e', alt: '#fdb927' };
    expect(gameColors(HOU, ATL).b).toEqual(gameColors(DEN, ATL).b);
  });
  it('un verde oscuro no se vuelve fluorescente en la barra', () => {
    const { bar } = gameColors({ color: '#00573f', alt: '' }, HOU).a;
    expect(contrast(bar, '#ffffff')).toBeGreaterThan(2.4);
    expect(contrast(bar, '#101014')).toBeGreaterThan(4.5);
  });
  it('amarillo con azul de alternativo: el fondo es el azul', () => {
    expect(gameColors(GS, POR).a.bg).toBe(gameColors({ color: '#1d428a', alt: null }, POR).a.bg);
  });
  it('sin color, gris; con dos sin color, dos grises distintos', () => {
    expect(gameColors(null, POR).a).toEqual(NO_COLOR);
    expect(gameColors(POR, { color: 'nada', alt: null }).b).toEqual(NO_COLOR);
    const c = gameColors(null, undefined);
    expect(apart(c.a, c.b)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { NO_COLOR, apart, contrast, distance, gameColors } from './basket-colors';
import { NBA_KITS } from './nba-colors';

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
  it('dos que se parecen: cambia siempre el visitante, y el local lleva el suyo contra quien sea', () => {
    expect(gameColors(POR, WSH).a.alt).toBe(true);
    for (const y of all) for (const x of all) expect(gameColors(x, y).b).toEqual(gameColors(null, y).b);
  });
  it('los 30 de la NBA, uno contra otro: se lee el blanco también encima de las luces, y las barras no se confunden', () => {
    const over = (l: string, bg: string) => { const t = parseInt(l.slice(7), 16) / 255, n = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
      return `#${[1, 3, 5].map(i => Math.round(n(l, i) * t + n(bg, i) * (1 - t)).toString(16).padStart(2, '0')).join('')}`; };
    const nba = Object.entries(NBA_KITS).map(([id, kit]) => ({ id, color: kit.strip[0], alt: kit.second, kit })), close: string[] = [];
    expect(nba).toHaveLength(30);
    for (const x of nba) for (const y of nba) {
      if (x === y) continue;
      const c = gameColors(x, y);
      expect(c.b.bg).toBe(y.kit.base);
      expect([x.kit.base, x.kit.alt]).toContain(c.a.bg);
      for (const t of [c.a, c.b]) for (const l of t.lights) expect(contrast(over(l, t.bg), '#ffffff'), `${x.id} ${y.id}`).toBeGreaterThan(4.5);
      expect(distance(c.a.bar, c.b.bar), `${x.id} ${y.id}`).toBeGreaterThan(0.12);
      if (distance(c.a.bg, c.b.bg) < 0.09) close.push(`${x.id}-${y.id}`);
    }
    // Los que ni con el alternativo se separan del todo: quedan las luces y la franja: Celtics en San Antonio, y Hawks, Bulls, Rockets, Heat y Raptors en Portland. Ninguno más sin mirarlo
    expect(close.sort()).toEqual(['1-22', '10-22', '14-22', '2-24', '28-22', '4-22']);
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

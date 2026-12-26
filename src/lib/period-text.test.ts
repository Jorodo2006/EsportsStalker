import { describe, expect, it } from 'vitest';
import { inPeriod, selectionText } from './period-text';

describe('el cuarto o la mitad, al lado de la línea', () => {
  it('el artículo de cada periodo', () => expect([inPeriod('1.er cuarto'), inPeriod('2.ª mitad')]).toEqual(['en el 1.er cuarto', 'en la 2.ª mitad']));
  it('en el cupón: puntos de un equipo, totales, ganador y hándicap', () => {
    expect(selectionText('1.er cuarto · Puntos de CHA', 'Más de 26.5')).toBe('Más de 26.5 puntos en el 1.er cuarto');
    expect(selectionText('1.ª mitad · Total de puntos', 'Menos de 109.5')).toBe('Menos de 109.5 puntos en la 1.ª mitad');
    expect(selectionText('1.ª mitad · Total de goles', 'Más de 0.5')).toBe('Más de 0.5 goles en la 1.ª mitad');
    expect(selectionText('2.º cuarto · Ganador', 'Hawks')).toBe('Hawks en el 2.º cuarto');
    expect(selectionText('1.er cuarto · Hándicap', 'Hawks -2.5')).toBe('Hawks -2.5 en el 1.er cuarto');
  });
  it('las del partido entero y las de un set no cambian', () => {
    expect(selectionText('Total de puntos', 'Más de 224.5')).toBe('Más de 224.5');
    expect(selectionText('Puntos · LaMelo Ball', 'Más de 20.5')).toBe('Más de 20.5');
    expect(selectionText('1.er set · Ganador', 'Alcaraz')).toBe('Alcaraz');
  });
});

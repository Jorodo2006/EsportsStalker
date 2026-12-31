import { describe, expect, it } from 'vitest';
import { AVISOS, CADA, MENORES, avisoAhora, avisoTexto, turnoDe } from './avisos-juego';

describe('avisos obligatorios del juego', () => {
  it('los tres mensajes, letra por letra como en la resolución de la DGOJ', () => {
    expect(AVISOS.map((_, i) => avisoTexto(i))).toEqual([
      'La ludopatía es un riesgo del juego',
      'La probabilidad de ser un jugador que pierde dinero es del 75 %',
      'Las pérdidas del total de jugadores superan en 4 veces sus ganancias'
    ]);
    expect(MENORES).toBe('Solo para mayores de 18 años');
  });

  it('cambia cada 5 minutos y por turnos, así los tres salen lo mismo', () => {
    const veces = [0, 0, 0];
    for (let t = 0; t < CADA * 300; t += CADA) veces[avisoAhora(t)]++;
    expect(veces).toEqual([100, 100, 100]);
    expect(avisoAhora(CADA - 1)).toBe(0);
    expect(avisoAhora(CADA)).toBe(1);
  });

  it('el turno de la ventana del arranque siempre es uno de los tres', () => {
    expect(turnoDe(null)).toBe(0);
    expect(turnoDe('4')).toBe(1);
    expect(turnoDe('basura')).toBe(0);
    expect(turnoDe('-2')).toBe(0);
  });
});

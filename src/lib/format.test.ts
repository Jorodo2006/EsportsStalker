import { describe, expect, it } from 'vitest';
import { cn, decEs, decimal, k, odd, units } from './format';

// Coma decimal en todo lo que se enseña: cuotas, líneas y cifras (antes «2.10» convivía con «4,5 puntos»)
describe('formato decimal', () => {
  it('las cuotas y las cifras van con coma', () => {
    expect(odd(2.1)).toBe('2,10');
    expect(odd(null)).toBe('–');
    expect(decimal(3.456)).toBe('3,5');
    expect(decimal(1.5, 2)).toBe('1,50');
    expect(k(12340)).toBe('12,3k');
  });
  it('decEs cambia el punto decimal de los textos del servidor y nada más', () => {
    expect(decEs('MEM -9.5')).toBe('MEM -9,5');
    expect(decEs('Más de 220.5 puntos')).toBe('Más de 220,5 puntos');
    expect(decEs('Gen.G')).toBe('Gen.G');
    expect(decEs('1.ª parte · Total')).toBe('1.ª parte · Total');
    expect(decEs(undefined)).toBe('');
  });
  it('las unidades llevan signo, coma y dos decimales, y nunca «-0,00»', () => {
    expect(units(2.5)).toBe('+2,50 u');
    expect(units(-1)).toBe('-1,00 u');
    expect(units(0)).toBe('0,00 u');
    expect(units(-0.001)).toBe('0,00 u');
    expect(units(NaN)).toBe('0,00 u');
  });
});

// cn() con los tamaños de letra propios de index.css: tailwind-merge no los conocía y los borraba al lado de un color de texto
describe('cn', () => {
  it('conserva el tamaño propio junto a un color de texto', () => {
    expect(cn('text-nota font-medium', 'text-emerald-300')).toBe('text-nota font-medium text-emerald-300');
    expect(cn('px-3 text-fila', true && 'text-zinc-50')).toBe('px-3 text-fila text-zinc-50');
  });
  it('dos tamaños siguen pisándose: gana el último', () => {
    expect(cn('text-fila', 'text-xs')).toBe('text-xs');
    expect(cn('text-sm', 'text-nota')).toBe('text-nota');
  });
});

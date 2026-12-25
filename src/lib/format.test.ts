import { describe, expect, it } from 'vitest';
import { cn, decEs, decimal, k, odd, units, moneyTick, shortDay, stakeOf } from './format';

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

describe('moneyTick', () => it('no lleva espacios por los que partir', () => expect(moneyTick(-1234.5)).toBe('-1.234,50\u00a0€'.replace('1.234', (1234).toLocaleString('es-ES')))));

describe('shortDay', () => {
  const now = Date.parse('2026-12-25T11:00:00Z');
  it('a menos de una semana, sin mes; desde una semana, con él (también hacia atrás)', () => {
    expect(shortDay('2026-12-31T20:00:00Z', now)).toBe('jue 31');
    expect(shortDay('2027-01-01T20:00:00Z', now)).toBe('vie 1 ene');
    expect(shortDay('2026-12-19T20:00:00Z', now)).toBe('sáb 19');
    expect(shortDay('2026-12-18T20:00:00Z', now)).toBe('vie 18 dic');
  });
  it('cuenta los días en hora de España', () => expect(shortDay('2026-12-30T23:30:00Z', now)).toBe('jue 31'));
});

describe('stakeOf', () => {
  it('acepta coma o punto y dos decimales', () => {
    expect(['5', '12,5', '12.50', ' 7 ', '0,01', '10,'].map(v => stakeOf(v))).toEqual([5, 12.5, 12.5, 7, 0.01, 10].map(n => ({ n, error: null })));
  });
  it('vacío no es un error: esa apuesta se queda en el cupón', () => expect(stakeOf('')).toEqual({ n: 0, error: null }));
  it('lo que no vale cuenta 0 y dice por qué', () => {
    for (const v of ['-5', '0', '0,00', 'abc', '5abc', '1.234,50', '2,555', '1e3', ',', '9999999']) { const r = stakeOf(v); expect(r.n, v).toBe(0); expect(r.error, v).toBeTruthy(); }
  });
});

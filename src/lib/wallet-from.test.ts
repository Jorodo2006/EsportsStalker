import { describe, expect, it } from 'vitest';
import { wallet } from './format';
import type { Bet } from './types';
import { countedFrom, fromLabel, startOf } from './wallet-from';

const bet = (date: string, status: string, stake = 10, odds = 2) => ({ id: date + status, date, status, stake, odds }) as unknown as Bet;
const list = [bet('2026-12-30', 'lost', 300), bet('2026-12-31', 'pending', 20), bet('2027-01-01', 'won', 10)];

describe('desde cuándo cuenta la cartera', () => {
  it('este año es el que corre, y cambia solo', () => {
    expect(startOf('year', '2027-01-01')).toBe('2027-01-01');
    expect(startOf('year', '2028-03-04')).toBe('2028-01-01');
    expect(startOf('', '2027-01-01')).toBe('');
    expect(startOf('cualquier cosa', '2027-01-01')).toBe('');
  });
  it('sólo suma lo de este año y lo que está en juego', () => {
    expect(wallet(list, 100).balance).toBe(100 - 300 - 20 + 10);
    expect(wallet(countedFrom(list, 'year', '2027-01-01'), 100)).toMatchObject({ balance: 90, profit: 10, inPlay: 20 });
  });
  it('desde un día, con ese día incluido; sin elegir, todas', () => {
    expect(countedFrom(list, '2026-12-30').length).toBe(3);
    expect(countedFrom(list, '2027-01-02').map(b => b.status)).toEqual(['pending']);
    expect(countedFrom(list, undefined)).toBe(list);
  });
  it('cómo se dice', () => {
    expect(fromLabel('year', '2027-01-01')).toBe('en 2027');
    expect(fromLabel('2027-01-15')).toBe('desde el 15/01/27');
    expect(fromLabel('')).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import { MIN_PRICE, arrangeTennis, capOf, dayBest, ideaOf, shortTitle } from './tennis-picks';
import type { TennisBoardPick } from './tennis-picks';
import type { TennisBoardMatch } from './types';

// Una línea de un partido con lo que miran las listas
const pick = (match: string, family: string, p: number, price = 1 / p): TennisBoardPick => ({
  id: `${match}:${family}`, title: family, market: family, selection: 'a', family, group: 'winner', scope: 'match', side: 'a', who: 'a', book: 'Winamax',
  price, p, pModel: p, pMarket: p, fair: 1 / p, ev: p * price - 1, rel: { score: 70 }, fav: true, match: { m: { id: match } }
} as unknown as TennisBoardPick);
const filters = { group: 'all' as const, scope: 'all' as const, minOdds: 1, onlyValue: false, order: 'p' as const };

describe('listas de tenis con pocos partidos', () => {
  it('con pocos partidos enseña más de cada uno; con muchos, dos', () => {
    expect([capOf(1), capOf(3), capOf(5), capOf(8), capOf(9), capOf(30)]).toEqual([8, 8, 4, 4, 2, 2]);
    // Dos partidos con seis tipos de apuesta probables cada uno: antes salían dos de cada uno en «Más fáciles»
    const all = ['m1', 'm2'].flatMap(m => ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'].map((f, i) => pick(m, f, 0.66 - i * 0.015)));
    const A = arrangeTennis(all, filters, false);
    const easy = A.easy.filter(x => x.match.m.id === 'm1');
    expect(easy.length).toBeGreaterThan(2);
    // Una por tipo de apuesta y partido con «Todo»
    expect(new Set(easy.map(x => x.family)).size).toBe(easy.length);
  });
});

describe('foco de la semana en tenis (focus.ts)', () => {
  // Una probable sin valor y otra con valor
  const segura = pick('m1', 'Ganador', 0.63, 1.55);
  const valor = { ...pick('m1', 'Hándicap', 0.5, 2.12), rel: { score: 62 } } as TennisBoardPick;
  it('Equilibrado y «Más beneficio» suben la de valor; «Más acierto», la probable', () => {
    expect(arrangeTennis([segura, valor], filters, true)).toMatchObject({ top: { family: 'Hándicap' }, topBy: 'value' });
    expect(arrangeTennis([segura, valor], filters, true, 'value').top?.family).toBe('Hándicap');
    expect(arrangeTennis([segura, valor], filters, true, 'hit').top?.family).toBe('Ganador');
  });
  it('sin ninguna con valor, Equilibrado enseña la más fiable y lo dice; «Más beneficio», ninguna', () => {
    expect(arrangeTennis([segura], filters, true)).toMatchObject({ top: { family: 'Ganador' }, topBy: 'reliability' });
    expect(arrangeTennis([segura], filters, true, 'value').top).toBeNull();
  });
  it('en grande, ni cuotas de más de 3 ni un cálculo poco fiable, aunque tengan valor', () => {
    const lejos = pick('m1', 'Resultado en sets', 0.17, 6.2), floja = { ...valor, rel: { score: 45 } } as TennisBoardPick;
    expect(arrangeTennis([lejos, floja], filters, true).top).toBeNull();
    // La de cuota alta sigue en su lista
    expect(arrangeTennis([lejos], filters, true).hard.map(x => x.family)).toEqual(['Resultado en sets']);
  });
});

describe('cuota mínima de 1,50 (decisión de Hugo, 31-12-2026)', () => {
  const baja = pick('m1', 'Ganador', 0.75, 1.42), justa = pick('m1', 'Hándicap', 0.66, 1.5);
  it('lo que paga menos no sale en ningún sitio, aunque tenga valor o el filtro pida menos', () => {
    expect(MIN_PRICE).toBe(1.5);
    const A = arrangeTennis([baja, justa], { ...filters, minOdds: 1.15 }, true);
    expect([A.top, ...A.easy, ...A.mid, ...A.hard].filter(Boolean).map(x => x!.family)).toEqual(['Hándicap']);
    expect(A.count).toBe(1);
  });
  it('tampoco en las mejores del día, con las de valor delante', () => {
    const board = (id: string, picks: TennisBoardPick[]) => ({ m: { id }, day: '', summary: { pFinal: 0.6 }, warnings: [], picks }) as unknown as TennisBoardMatch;
    const day = dayBest([board('m1', [baja]), board('m2', [pick('m2', 'Ganador', 0.64, 1.54)]), board('m3', [pick('m3', 'Ganador', 0.45, 2.35)])], 1.15, 5);
    expect(day.map(x => x.match.m.id)).toEqual(['m3', 'm2']);
  });
  it('fuera lo que se deja más de un 5 % en la casa, salvo al comparar un tipo de apuesta', () => {
    const cara = pick('m1', 'Total de juegos', 0.5, 1.85);
    expect(arrangeTennis([cara], filters, true).mid).toEqual([]);
    expect(arrangeTennis([{ ...cara, group: 'games' }], { ...filters, group: 'games' }, true).mid.length).toBe(1);
  });
});

describe('la misma apuesta con otro nombre (ideaOf)', () => {
  const line = (title: string, family: string, price: number) => ({
    ...pick('m1', family, 0.6, price), title, match: { m: { id: 'm1', a: { name: 'Ben Shelton' }, b: { name: 'Alexander Shevchenko' } }, bestOf: 3 }
  } as unknown as TennisBoardPick);
  const all = [line('Ben Shelton -1,5 sets', 'Hándicap de sets', 1.6), line('Gana Ben Shelton 2-0', 'Resultado en sets', 1.62), line('Shevchenko no gana ningún set', 'Set a cero', 1.59), line('Shevchenko no gana un set', 'Gana un set', 1.61)];
  it('ganar 2-0, -1,5 sets y que el otro no gane ninguno salen una sola vez, la que mejor paga', () => {
    const A = arrangeTennis(all, filters, true);
    expect([A.top, ...A.easy].filter(Boolean).map(x => x!.title)).toEqual(['Gana Ben Shelton 2-0']);
  });
  it('eligiendo «Sets» salen todas, para comparar', () => {
    const A = arrangeTennis(all.map(x => ({ ...x, group: 'sets' as const })), { ...filters, group: 'sets' }, true);
    expect(A.easy.length + (A.top ? 1 : 0)).toBe(4);
  });
  it('al mejor de cinco no son lo mismo, y «gana un set» es otra cosa', () => {
    const five = all.slice(0, 2).map(x => ({ ...x, match: { ...x.match, bestOf: 5 } }));
    expect(new Set(five.map(ideaOf)).size).toBe(2);
    expect(ideaOf(line('Shevchenko gana un set', 'Gana un set', 2))).toBe(ideaOf(line('A. Shevchenko +1,5 sets', 'Hándicap de sets', 2)));
  });
});

describe('la línea sin el nombre de su jugador (shortTitle)', () => {
  it('quita el nombre entero, con inicial o sólo el apellido', () => {
    const t = (title: string) => shortTitle(title, 'Jiri Lehecka');
    expect(t('Gana Jiri Lehecka')).toBe('Gana el partido');
    expect(t('Jiri Lehecka -3,5 juegos')).toBe('-3,5 juegos');
    expect(t('1.er set: gana Jiri Lehecka')).toBe('Gana el 1.er set');
    expect(t('1.er set: Jiri Lehecka -2,5 juegos')).toBe('1.er set: -2,5 juegos');
    expect(t('Gana Jiri Lehecka 2-0')).toBe('Gana 2-0');
    expect(t('J. Lehecka gana el 1.er set y el partido')).toBe('Gana el 1.er set y el partido');
    expect(t('Lehecka gana un set')).toBe('Gana un set');
    expect(t('Gana J. Lehecka y menos de 22,5 juegos')).toBe('Gana y menos de 22,5 juegos');
  });
  it('los juegos que gana un jugador no se confunden con el total del partido', () => {
    expect(shortTitle('Lehecka: más de 12,5 juegos', 'Jiri Lehecka')).toBe('Gana más de 12,5 juegos');
    expect(shortTitle('Lehecka: más de 8,5 aces', 'Jiri Lehecka')).toBe('Más de 8,5 aces');
  });
  it('apellidos de dos palabras, y la que habla del rival se queda igual', () => {
    expect(shortTitle('Davidovich Fokina gana un set', 'Alejandro Davidovich Fokina')).toBe('Gana un set');
    expect(shortTitle('Tsitsipas no gana ningún set', 'Jiri Lehecka')).toBe('Tsitsipas no gana ningún set');
  });
});

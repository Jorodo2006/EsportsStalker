// Valor común a los deportes (value.ts): quitar el margen, mezclar con la casa y el veredicto. Lo que se rompa aquí cambia
// lo que la app dice que hay que apostar en todas las pantallas
import { describe, expect, it } from 'vitest';
import { APART_LABEL, BOOKS_APART, MIN_PICK_EV, blendWithMarket, booksApart, devig, devigBooks, fairOdds, LADDER_POWER, lineProbs, sideValue, verdict, verdictOf } from './value';

describe('devig', () => {
  it('con las dos cuotas quita el margen exacto', () => {
    const d = devig(1.86, 1.76);
    expect(d.exact).toBe(true);
    expect(d.over! + d.under!).toBeCloseTo(1, 10);
    expect(d.margin).toBeCloseTo(1 / 1.86 + 1 / 1.76 - 1, 10);
  });
  it('con una sola cuota estima el margen y no inventa el otro lado', () => {
    const d = devig(2.3, null);
    expect(d.exact).toBe(false);
    expect(d.under).toBeNull();
    expect(d.over!).toBeLessThan(1 / 2.3);
  });
  it('en las escaleras de jugador quita más margen cuanto más larga es la cuota', () => {
    const corta = devig(1.5, null, true), larga = devig(8, null, true);
    expect(corta.over).toBeCloseTo(Math.pow(1 / 1.5, LADDER_POWER), 12);
    expect(larga.over!).toBeLessThan(devig(8, null).over!);
    // Lo que se quita, en proporción, crece con la cuota (el 7 % fijo quitaba lo mismo en todas)
    expect(larga.margin!).toBeGreaterThan(corta.margin!);
  });
  it('con las dos cuotas la escalera no cambia nada', () => {
    expect(devig(1.86, 1.76, true)).toEqual(devig(1.86, 1.76));
  });
});

describe('devigBooks', () => {
  // El caso de Reaves (noviembre de 2026): el más de Betway y el menos de Winamax juntos daban un margen del 0,3 %
  const books = [{ over: 1.86, under: 1.76 }, { over: 2.3 }];

  it('quita el margen a cada casa por separado', () => {
    const mixed = devig(2.3, 1.76), byBook = devigBooks(books);
    expect(mixed.margin!).toBeLessThan(0.01);
    expect(byBook.margin!).toBeGreaterThan(0.1);
    expect(byBook.under!).toBeLessThan(mixed.under!);
    expect(byBook.over! + byBook.under!).toBeCloseTo(1, 10);
  });
  it('no depende del orden ni de qué cuota se esté mirando', () => {
    expect(devigBooks([...books].reverse()).under).toBeCloseTo(devigBooks(books).under!, 12);
  });
  it('las casas que sólo dan un lado pesan la mitad', () => {
    const one = devigBooks([{ over: 1.86, under: 1.76 }]).over!, other = devig(2.3, null).over!;
    expect(devigBooks(books).over).toBeCloseTo((one + 0.5 * other) / 1.5, 12);
  });
  it('sin cuotas no da probabilidad', () => {
    expect(devigBooks([{}]).over).toBeNull();
  });
});

describe('blendWithMarket', () => {
  it('con peso 0 es la casa y la mezcla queda entre los dos', () => {
    expect(blendWithMarket(0.7, 0.5, 0)).toBeCloseTo(0.5, 10);
    const p = blendWithMarket(0.7, 0.5, 0.3);
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(0.7);
  });
  it('hacia los extremos el modelo pesa menos', () => {
    const near = blendWithMarket(0.2, 0.1, 0.3) - 0.1, mid = blendWithMarket(0.6, 0.5, 0.3) - 0.5;
    expect(near / 0.1).toBeLessThan(mid / 0.1);
  });
});

describe('veredicto', () => {
  it('un solo criterio: Apostar, Valor ligero o No apostar', () => {
    expect(verdictOf(0.02, 55)).toBe('BET');
    expect(verdictOf(0.019, 80)).toBe('LEAN');
    expect(verdictOf(0.05, 50)).toBe('LEAN');
    expect(verdictOf(0.05, 44)).toBe('PASS');
    expect(verdictOf(0.009, 90)).toBe('PASS');
  });
  it('si el modelo se aleja demasiado de la casa no se apuesta, aunque el valor salga alto', () => {
    const s = sideValue('under', 0.69, 0, 1.96, 0.31, 'Winamax', 1); // el modelo 69 %, la casa 31 %
    expect(s.ev).toBeGreaterThan(0.3);
    expect(verdict([s], 80, 37.5, 'under').code).toBe('PASS');
  });
  it('en baloncesto (farWarn), muy por encima de la casa lleva su veredicto de siempre y el aviso; muy por debajo, no se apuesta', () => {
    const s = sideValue('under', 0.69, 0, 1.96, 0.31, 'Winamax', 1);
    const v = verdict([s], 80, 37.5, 'under', 'mira cómo viene.');
    expect(v.code).toBe('BET');
    expect(v.far).toBe('El modelo ve mucho más que la casa (69 % frente a 31 %): mira cómo viene.');
    // Con poca fiabilidad, el veredicto que toque, también con el aviso
    expect(verdict([s], 40, 37.5, 'under', 'mira cómo viene.')).toMatchObject({ code: 'PASS', far: expect.stringContaining('mucho más') });
    // El modelo muy por debajo de la casa en el lado con más valor: no se apuesta aunque haya farWarn
    const low = sideValue('over', 0.1, 0, 12, 0.3, 'Winamax', 1);
    expect(low.ev).toBeGreaterThan(0);
    const lv = verdict([low], 80, 9.5, 'over', 'mira cómo viene.');
    expect(lv.code).toBe('PASS');
    expect(lv.far).toBeUndefined();
    expect(lv.text).toContain('se aleja demasiado');
    // Cerca de la casa no hay aviso
    expect(verdict([sideValue('over', 0.56, 0, 2.1, 0.5, 'Winamax', 1)], 80, 9.5, 'over', 'mira cómo viene.').far).toBeUndefined();
  });
  it('sin cuotas dice la tendencia', () => {
    expect(verdict([], 70, 9.5, 'over').code).toBe('NOODDS');
  });
});

describe('lineProbs', () => {
  it('más, menos y nula suman 1, con y sin nula', () => {
    for (const [mu, sd, line] of [[4, 2.2, 3.5], [4, 2.2, 4], [24, 6, 24.5], [24, 6, 25]]) {
      const p = lineProbs(mu, sd, line);
      expect(p.over + p.under + p.push).toBeCloseTo(1, 6);
      if (line % 1) expect(p.push).toBe(0);
    }
  });
});

describe('casas que no coinciden (BOOKS_APART)', () => {
  // Sidy Cissoko, más de 2,5 asistencias, 26-12-2026: Winamax a 3,70 y Bet365 a 1,28; el modelo, 25,4 %
  const cissoko = [{ over: 3.7 }, { over: 1.28 }], pModel = 0.2542522;

  it('Cissoko: con la media salía +47 %; con la más baja, −23 %, y no se recomienda', () => {
    const d = devigBooks(cissoko, true);
    const old = sideValue('over', pModel, 0, 3.7, d.avg!.over, 'Winamax', 0.3), now = sideValue('over', pModel, 0, 3.7, d.over, 'Winamax', 0.3);
    expect(d.gap!).toBeGreaterThan(0.5);
    // El margen que se enseña es el que se quita, no el 7 % de siempre
    expect(devigBooks([{ over: 3.7 }], true).margin).toBeCloseTo(devig(3.7, null, true).margin!, 12);
    expect(old.ev).toBeCloseTo(0.47, 2);
    expect(now.p).toBeCloseTo(0.207, 3);
    expect(now.ev).toBeCloseTo(-0.232, 3);
    expect(fairOdds(now.p)).toBeGreaterThan(3.7);
    const v = verdict([now], 80, 2.5, 'under', 'mira cómo viene.', { minEv: MIN_PICK_EV, gap: d.gap });
    expect(v.code).toBe('PASS');
    expect(v.text).toContain(APART_LABEL);
    // Tampoco aunque con la más baja siguiera saliendo valor
    expect(verdict([sideValue('over', 0.6, 0, 3.7, 0.5, 'Winamax', 0.3)], 90, 2.5, 'over', 'x', { gap: d.gap }).code).toBe('PASS');
  });
  it('pasado el límite, la más baja de cada lado por separado', () => {
    const d = devigBooks([{ over: 1.5, under: 2.6 }, { over: 2.6, under: 1.5 }]);
    const hi = devig(1.5, 2.6).over!, lo = devig(2.6, 1.5).over!;
    expect(d.gap).toBeCloseTo(hi - lo, 12);
    expect(d.over).toBeCloseTo(lo, 12);
    expect(d.under).toBeCloseTo(1 - hi, 12);
    expect(d.over! + d.under!).toBeLessThan(1);
    expect(d.avg!.over).toBeCloseTo(0.5, 12);
  });
  it('por debajo del límite, la media de siempre; con una sola casa no hay separación', () => {
    const d = devigBooks([{ over: 1.9, under: 1.9 }, { over: 1.7, under: 2.1 }]);
    expect(booksApart(d.gap)).toBe(false);
    expect(d.over).toBeCloseTo(d.avg!.over, 12);
    expect(devigBooks([{ over: 3.7 }], true).gap).toBeNull();
    expect(booksApart(null)).toBe(false);
    expect(booksApart(BOOKS_APART)).toBe(false);
    expect(booksApart(BOOKS_APART + 0.001)).toBe(true);
  });
});

describe('valor mínimo para recomendar (MIN_PICK_EV)', () => {
  it('por debajo del 2 % no se recomienda, con la fiabilidad que sea', () => {
    expect(verdictOf(0.001, 99, MIN_PICK_EV)).toBe('PASS');
    expect(verdictOf(MIN_PICK_EV - 0.0001, 99, MIN_PICK_EV)).toBe('PASS');
    expect(verdictOf(MIN_PICK_EV, 50, MIN_PICK_EV)).toBe('LEAN');
    expect(verdictOf(MIN_PICK_EV, 55, MIN_PICK_EV)).toBe('BET');
  });
});

describe('el valor y la cuota justa dicen lo mismo', () => {
  it('valor positivo si y sólo si la cuota supera a la justa, con y sin nula', () => {
    for (const push of [0, 0.08]) for (let m = 0.05; m < 0.95; m += 0.09) for (let h = 0.05; h < 0.95; h += 0.09) for (const price of [1.05, 1.28, 1.6, 2, 2.75, 3.7, 6, 12]) {
      const s = sideValue('over', m * (1 - push), push, price, h, 'Winamax', 0.3);
      if (Math.abs(s.ev) > 1e-9) expect(s.ev > 0).toBe(price > fairOdds(s.p, push));
    }
  });
});

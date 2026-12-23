import { describe, expect, it } from 'vitest';
import { bookPrice, checkCombo, dropLeg, legsOf, normKey, samePerson, withLegs } from './combo-check';
import type { PlanPick } from './plan';
import type { BetDraft, BetRef, TicketScan } from './types';

const NOW = Date.parse('2026-12-15T10:00:00Z');
const later = new Date(NOW + 5 * 3600_000).toISOString();
const ref = (match: string, key: string, out: string, start = later): BetRef => ({ sport: 'football', match, key, out, start });
const pick = (r: BetRef, p: number, price: number, rel = 70, book = 'Winamax'): PlanPick => ({
  id: `${r.match}${r.key}${book}`, sport: 'football', match: r.match, event: 'A vs B', league: 'LaLiga', title: 't', start: r.start!, book, price, p, ev: p * price - 1, rel, ref: r
});
function scan(legs: { ref?: BetRef; odds: number }[], total: number, kind: TicketScan['kind'] = 'combo'): TicketScan {
  const draft: BetDraft = { date: '2026-12-15', stake: 10, odds: total, legs: legs.map(l => ({ event: 'A vs B', league: 'LaLiga', market: 'Ganador', selection: 'A', odds: l.odds, status: 'pending', ...(l.ref ? { ref: l.ref } : {}) })) } as BetDraft;
  return { book: 'Winamax', kind, draft, warnings: [], legs: legs.map(l => ({ linked: !!l.ref, text: 'x', game: 'A vs B', why: l.ref ? null : 'No encuentro el partido' })) };
}

describe('checkCombo', () => {
  const a = ref('m1', 'moneyline|0||', 'a'), b = ref('m2', 'total|0||2.5', 'over');

  it('con todas en el modelo: probabilidad del producto, cuota justa y valor esperado con la cuota del ticket', () => {
    const r = checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: b, odds: 2 }], 3.6), [pick(a, 0.6, 1.8), pick(b, 0.55, 1.95)], NOW);
    expect(r.p).toBeCloseTo(0.33);
    expect(r.fair).toBeCloseTo(1 / 0.33);
    expect(r.ev).toBeCloseTo(0.33 * 3.6 - 1);
    expect(r.level).toBe('good');
    expect(r.legs[0].ev).toBeCloseTo(0.6 * 1.8 - 1);
    expect(r.weakest).toBe(0);
  });

  it('ajustada y que no compensa según el valor esperado; buena con fiabilidad baja se queda en ajustada', () => {
    const pool = [pick(a, 0.5, 1.8), pick(b, 0.5, 1.9)];
    expect(checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: b, odds: 2 }], 3.9), pool, NOW).level).toBe('fair');
    expect(checkCombo(scan([{ ref: a, odds: 1.5 }, { ref: b, odds: 2 }], 3), pool, NOW).level).toBe('bad');
    const low = checkCombo(scan([{ ref: a, odds: 2 }, { ref: b, odds: 2.2 }], 4.4), [pick(a, 0.5, 1.8, 40), pick(b, 0.5, 1.9)], NOW);
    expect(low.level).toBe('fair');
    expect(low.notes.join()).toMatch(/fiabilidad/);
  });

  it('sin todas las selecciones en el modelo no da veredicto, y dice cuáles faltan', () => {
    const c = ref('m3', 'spread|0||-1.5', 'a');
    const r = checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: c, odds: 2 }, { odds: 1.5 }], 5.4), [pick(a, 0.6, 1.8)], NOW);
    expect(r.level).toBe('unknown');
    expect(r.p).toBeNull();
    expect(r.detail).toMatch(/1 de 3/);
    expect(r.legs[1].why).toMatch(/no calcula/);
    expect(r.legs[2].why).toMatch(/No encuentro/);
  });

  it('una ya empezada no se valora', () => {
    const past = ref('m4', 'moneyline|0||', 'a', new Date(NOW - 3600_000).toISOString());
    expect(checkCombo(scan([{ ref: past, odds: 1.8 }, { ref: a, odds: 1.8 }], 3.24), [pick(a, 0.6, 1.8)], NOW).legs[0].why).toMatch(/empezado/);
  });

  it('empareja la clave sin mayúsculas, acentos ni ceros de más, y con varias casas usa la de mejor cuota', () => {
    expect(normKey('player|Puntos|Luka Dončić|25.50')).toBe(normKey('player|puntos|luka doncic|25.5'));
    const p1 = ref('m5', 'player|Puntos|Luka Dončić|25.5', 'over'), mine = ref('m5', 'player|puntos|luka doncic|25.50', 'over');
    const r = checkCombo(scan([{ ref: mine, odds: 1.9 }, { ref: a, odds: 1.8 }], 3.42), [pick(p1, 0.5, 1.85, 70, 'Betway'), pick(p1, 0.52, 1.9), pick(a, 0.6, 1.8)], NOW);
    expect(r.legs[0].pick?.book).toBe('Winamax');
  });

  it('avisa si hay dos selecciones del mismo partido o es «Crear apuesta»', () => {
    const a2 = ref('m1', 'total|0||2.5', 'over');
    const r = checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: a2, odds: 1.9 }], 3.42), [pick(a, 0.6, 1.8), pick(a2, 0.5, 1.9)], NOW);
    expect(r.notes.join()).toMatch(/mismo partido/);
  });

  it('dos que se contradicen: no puede salir', () => {
    const b2 = ref('m1', 'moneyline|0||', 'b');
    const r = checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: b2, odds: 4 }], 7.2), [pick(a, 0.5, 1.8), pick(b2, 0.25, 4)], NOW);
    expect(r.level).toBe('bad');
    expect(r.p).toBe(0);
    expect(r.title).toMatch(/No puede salir/);
  });

  it('dice cómo quedaría sin la que más resta, con margen de duda', () => {
    const d = ref('m3', 'btts|0||', 'yes');
    const r = checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: b, odds: 2 }, { ref: d, odds: 1.5 }], 5.4), [pick(a, 0.6, 1.8), pick(b, 0.55, 2), pick(d, 0.5, 1.5)], NOW);
    expect(r.without).toMatchObject({ i: 2 });
    expect(r.without!.p).toBeCloseTo(0.33);
    expect(r.without!.odds).toBeCloseTo(3.6);
    expect(r.range![0]).toBeLessThan(r.p!);
    expect(r.range![1]).toBeGreaterThan(r.p!);
  });

  it('al corregir una cuota o quitar una selección, la total se rehace; en «Crear apuesta», no; y escrita a mano, manda', () => {
    const t = scan([{ ref: a, odds: 1.8 }, { ref: b, odds: 2 }], 3.6), rows = legsOf(t);
    const fixed = withLegs(t, [rows[0], { ...rows[1], odds: 2.5 }]);
    expect(fixed.draft.odds).toBeCloseTo(4.5);
    expect(withLegs(t, [rows[1]]).draft.odds).toBe(2);
    expect(withLegs({ ...t, kind: 'builder' }, [rows[0]]).draft.odds).toBe(3.6);
    expect(withLegs(t, rows, 4).draft.odds).toBe(4);
    expect(fixed.legs).toHaveLength(2);
  });

  it('«Crear apuesta»: sin cuota por selección cuenta lo que dice el modelo solo, y nunca sale buena; ya empezada, lo dice', () => {
    const t = scan([{ ref: a, odds: 0 }, { ref: b, odds: 0 }], 9, 'builder');
    const r = checkCombo(t, [{ ...pick(a, 0.55, 2, 80, 'Ticket'), pm: 0.6 }, { ...pick(b, 0.5, 2, 80, 'Ticket'), pm: 0.5 }], NOW);
    expect(r.p).toBeCloseTo(0.3);
    expect(r.legs[0].pick).toMatchObject({ p: 0.6, price: 0, rel: 45 });
    expect(r.level).toBe('fair');
    expect(checkCombo(t, [], Date.parse(later) + 1).title).toBe('Ya ha empezado');
  });

  it('una que el modelo no calcula, con lo que paga ella sola: se valora con la probabilidad de la casa y nunca sale buena', () => {
    const t = scan([{ ref: a, odds: 0 }, { odds: 0 }], 5, 'builder');
    expect(checkCombo(t, [{ ...pick(a, 0.6, 1.8), pm: 0.6 }], NOW).level).toBe('unknown');
    const rows = legsOf(t);
    const r = checkCombo(withLegs(t, [rows[0], { ...rows[1], own: 1.6 }]), [{ ...pick(a, 0.6, 1.8), pm: 0.6 }], NOW);
    expect(r.legs[1].pick?.book).toBe('Tu casa');
    expect(r.legs[1].pick!.p).toBeLessThan(1 / 1.6);
    expect(r.p).not.toBeNull();
    expect(r.level).not.toBe('good');
  });

  it('lo que pagaría otra casa: sólo si tiene todas', () => {
    const r = checkCombo(scan([{ ref: a, odds: 1.8 }, { ref: b, odds: 2 }], 3.6), [pick(a, 0.6, 1.8), pick(b, 0.55, 1.95)], NOW);
    expect(bookPrice(r.legs, [pick(a, 0.6, 1.9, 70, 'Betway'), pick(b, 0.55, 2.1, 70, 'Betway')], 'Betway')).toBeCloseTo(3.99);
    expect(bookPrice(r.legs, [pick(a, 0.6, 1.9, 70, 'Betway')], 'Betway')).toBeNull();
  });

  it('las de jugador de fútbol se cruzan por mercado y jugador (la casa lleva su id en la clave y «sí» de selección), y la leída manda', () => {
    const leg = ref('m4', 'wmx|Realiza 2 o más remates|', 'yes');
    const t = scan([{ ref: leg, odds: 1.55 }], 1.55, 'single');
    t.draft.legs![0].selection = 'Harry Kane';
    const other = { ...pick({ ...leg, key: 'wmx|Realiza 2 o más remates|count=2', out: '123' }, 0.4, 1.6), selection: 'Michael Olise' };
    expect(checkCombo(t, [other], NOW).legs[0].pick).toBeNull();
    const read = { ...pick({ ...leg, key: 'wmx|Realiza 2 o más remates|count=2', out: '987' }, 0.5, 1.6), selection: 'H. Kane' };
    const mine = { ...pick(leg, 0.45, 1.55, 47, 'Ticket'), selection: 'Harry Kane' };
    expect(checkCombo(t, [mine, read], NOW).legs[0].pick?.book).toBe('Winamax');
    expect(checkCombo(t, [mine], NOW).legs[0].pick?.book).toBe('Ticket');
  });
});

describe('baloncesto', () => {
  it('las de jugador se cruzan aunque el ticket escriba el nombre de otra forma, con la misma estadística, línea y lado', () => {
    const t = scan([{ ref: { ...ref('b1', 'player|Puntos|d. avdija|9.5', 'over'), sport: 'basket' }, odds: 1.12 }], 1.12, 'single');
    const at = (key: string, out = 'over') => ({ ...pick({ ...ref('b1', key, out), sport: 'basket' }, 0.88, 1.12), sport: 'basket' as const });
    expect(checkCombo(t, [at('player|Puntos|deni avdija|9.5')], NOW).legs[0].pick).not.toBeNull();
    expect(checkCombo(t, [at('player|Puntos|deni avdija|10.5'), at('player|Puntos|deni avdija|9.5', 'under'), at('player|Rebotes|deni avdija|9.5')], NOW).legs[0].pick).toBeNull();
  });
});

describe('samePerson', () => {
  it('mismo apellido y la misma inicial si los dos traen nombre', () => {
    expect(samePerson('Harry Kane', 'H. Kane')).toBe(true);
    expect(samePerson('Kane', 'Harry Kane')).toBe(true);
    expect(samePerson('Iñaki Williams', 'Nico Williams')).toBe(false);
    expect(samePerson('Borja Iglesias', 'Borja Iglesias ')).toBe(true);
    expect(samePerson('Jaren Jackson Jr.', 'Jaren Jackson')).toBe(true);
  });
});

describe('dropLeg', () => {
  const a = ref('m1', 'moneyline|0||', 'a'), b = ref('m1', 'total|0||2.5', 'over'), c = ref('m2', 'moneyline|0||', 'a');
  const t = scan([{ ref: a, odds: 0 }, { ref: b, odds: 0 }, { ref: c, odds: 1.66 }], 6);
  it('la cuota total baja con la selección que se quita: dejarla igual daba un valor falso', () => {
    expect(dropLeg(t, 2).draft.odds).toBeCloseTo(6 / 1.66);
    expect(legsOf(dropLeg(t, 2))).toHaveLength(2);
  });
  it('sin su cuota (Crear apuesta) no se sabe la nueva y se pregunta; si era ruido de la lectura, la total no cambia', () => {
    expect(checkCombo(dropLeg(t, 0), [], NOW).odds).toBe(0);
    expect(dropLeg(scan([{ ref: a, odds: 0 }, { ref: b, odds: 0 }, { odds: 0 }], 6), 2).draft.odds).toBe(6);
  });
});

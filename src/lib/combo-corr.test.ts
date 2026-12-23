import { describe, expect, it } from 'vitest';
import { fitGoals, jointOf, rangeOf, type CorrLeg } from './combo-corr';

const fb = (key: string, out: string, p: number, x: Partial<CorrLeg> = {}): CorrLeg => ({ sport: 'football', key, out, p, ...x });
const bk = (key: string, out: string, p: number, side: 'a' | 'b' | null = 'a'): CorrLeg => ({ sport: 'basket', key, out, p, side });

describe('jointOf: lo ligadas que van dos selecciones del mismo partido', () => {
  it('fútbol: ambos marcan y más de 2,5 salen juntas mucho más que multiplicando; ganar sin encajar es menos de ambos marcan', () => {
    const j = jointOf([fb('btts|0||', 'yes', 0.55), fb('total|0||2.5', 'over', 0.53)]);
    expect(j.p).toBeGreaterThan(0.4);
    expect(j.p).toBeLessThanOrEqual(0.53);
    expect(jointOf([fb('moneyline|0||', 'a', 0.45), fb('btts|0||', 'yes', 0.52)]).p).toBeLessThan(0.45 * 0.52);
  });
  it('una que incluye a la otra: la menos probable; dos que se contradicen: imposible', () => {
    expect(jointOf([fb('total|0||1.5', 'over', 0.75), fb('total|0||3.5', 'over', 0.3)]).p).toBeCloseTo(0.3, 2);
    const no = jointOf([fb('moneyline|0||', 'a', 0.45), fb('moneyline|0||', 'b', 0.3)]);
    expect(no).toMatchObject({ p: 0, clash: true });
    expect(jointOf([bk('player|Puntos|x|19.5', 'over', 0.6), bk('player|Puntos|x|24.5', 'over', 0.35)]).p).toBeCloseTo(0.35, 2);
    expect(jointOf([bk('player|Puntos|x|24.5', 'over', 0.35), bk('player|Puntos|x|19.5', 'under', 0.4)]).clash).toBe(true);
  });
  it('baloncesto: el mismo jugador va ligado, y el «menos» al revés; dos jugadores rivales, casi nada', () => {
    const pts = bk('player|Puntos|x|24.5', 'over', 0.5), pra = bk('player|Pts + Reb + Ast|x|34.5', 'over', 0.5);
    expect(jointOf([pts, pra]).p).toBeGreaterThan(0.4);
    expect(jointOf([pts, { ...pra, out: 'under' }]).p).toBeLessThan(0.1);
    expect(jointOf([pts, bk('player|Rebotes|y|7.5', 'over', 0.5, 'b')]).p).toBeCloseTo(0.25, 2);
    // El total del partido y los puntos de un equipo
    expect(jointOf([bk('total|0||220.5', 'over', 0.5), bk('team_total|0|a|110.5', 'over', 0.5)]).p).toBeGreaterThan(0.35);
  });
  it('estadísticas: las paradas de un portero van con lo que tira el rival y no con lo que tira su equipo', () => {
    const saves = fb('wmx|Realiza 3 o más paradas|', 'yes', 0.5, { who: 'p', side: 'b' });
    expect(jointOf([saves, fb('team_sot|0|a|4.5', 'over', 0.5)]).p).toBeGreaterThan(0.3);
    expect(jointOf([saves, fb('team_shots|0|b|11.5', 'over', 0.5)]).p).toBeLessThanOrEqual(0.255);
    expect(jointOf([fb('team_shots|0|a|11.5', 'over', 0.5, { side: 'a' }), fb('shots|0||24.5', 'over', 0.5)]).p).toBeGreaterThan(0.3);
  });
  it('tarjetas: las de los dos equipos van algo ligadas, menos en la 2.ª mitad, y con el resultado nada', () => {
    const c = (key: string, p: number) => fb(key, 'over', p);
    const full = jointOf([c('team_cards|0|a|1.5', 0.5), c('team_cards|0|b|1.5', 0.5)]).p, half = jointOf([c('team_cards|2|a|1.5', 0.5), c('team_cards|2|b|1.5', 0.5)]).p;
    expect(full).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(0.25);
    expect(jointOf([fb('double|0||', 'x2', 0.5), c('team_cards|2|b|1.5', 0.3)]).p).toBeCloseTo(0.15, 1);
  });
  it('lo que no está medido se multiplica y se dice; MMA, lo que se sabe sin medir', () => {
    expect(jointOf([{ sport: 'tennis', key: 'moneyline|0||', out: 'a', p: 0.6 }, { sport: 'tennis', key: 'total|0||21.5', out: 'over', p: 0.5 }])).toMatchObject({ p: 0.3, loose: true });
    const ufc = (key: string, out: string, p: number): CorrLeg => ({ sport: 'mma', key, out, p });
    expect(jointOf([ufc('moneyline|0||', 'a', 0.6), ufc('method|0|ko|', 'a', 0.25)]).p).toBe(0.25);
    expect(jointOf([ufc('distance|0||', 'yes', 0.5), ufc('method|0|ko|', 'a', 0.25)]).clash).toBe(true);
  });
  it('la misma combinada da siempre la misma cifra, y no depende del orden más que el sorteo', () => {
    const l = [fb('btts|0||', 'yes', 0.55), fb('total|0||2.5', 'over', 0.53), fb('wmx|Goleador|', 'yes', 0.35, { who: 'kane', side: 'a' })];
    expect(jointOf(l).p).toBe(jointOf(l).p);
    expect(jointOf([...l].reverse()).p).toBeCloseTo(jointOf(l).p, 1);
  });
});

describe('fitGoals y rangeOf', () => {
  it('encuentra los goles que cuadran con las líneas', () => {
    const [a, b] = fitGoals([{ key: 'moneyline|0||', out: 'a', p: 0.62 }, { key: 'moneyline|0||', out: 'b', p: 0.17 }, { key: 'total|0||2.5', out: 'over', p: 0.55 }]);
    expect(a).toBeGreaterThan(b);
    expect(a + b).toBeGreaterThan(2.4);
    expect(a + b).toBeLessThan(3.2);
  });
  it('el margen crece al bajar la fiabilidad y no pasa de lo que podría dar la menos probable', () => {
    const [lo, hi] = rangeOf(0.3, [{ p: 0.6, rel: 80 }, { p: 0.5, rel: 80 }]), [lo2, hi2] = rangeOf(0.3, [{ p: 0.6, rel: 40 }, { p: 0.5, rel: 40 }]);
    expect(lo).toBeLessThan(0.3); expect(hi).toBeGreaterThan(0.3);
    expect(hi2 - lo2).toBeGreaterThan(hi - lo);
    expect(hi2).toBeLessThan(1);
  });
});

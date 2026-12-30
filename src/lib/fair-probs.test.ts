import { describe, expect, it } from 'vitest';
import { fairProbs } from './fair-probs';

const line = (key: string, ...outs: [id: string, label: string][]) => ({ key, outcomes: outs.map(([id, label]) => ({ id, label, prices: {} })) });
const sum = (xs: number[] | null) => xs!.reduce((s, x) => s + x, 0);
const x12 = line('moneyline|0||', ['a', 'Tottenham Hotspur'], ['x', 'Empate'], ['b', 'Brighton & Hove Albion']);
const doble = line('double|0||', ['1x', 'Tottenham o empate'], ['12', 'Tottenham o Brighton'], ['x2', 'Empate o Brighton']);

describe('fairProbs', () => {
  it('1X2 completo: suma 100 %', () => {
    const p = fairProbs(x12, [3.1, 3.4, 2.25]);
    expect(sum(p)).toBeCloseTo(1, 12);
    expect(p![0]).toBeCloseTo(0.304, 3);
  });
  it('1X2 sin el empate (Tottenham - Brighton, 29-12-2026): ningún porcentaje, no 42,1 y 57,9', () => {
    expect(fairProbs(x12, [3.1, 0, 2.25])).toBeNull();
  });
  it('doble oportunidad completa: suma 200 %', () => {
    const p = fairProbs(doble, [1.57, 1.3, 1.36]);
    expect(sum(p)).toBeCloseTo(2, 12);
    p!.forEach(v => expect(v).toBeLessThan(1));
  });
  it('doble oportunidad con una sin cuota: ninguno, no 46,4 y 53,6', () => {
    expect(fairProbs(doble, [1.57, 0, 1.36])).toBeNull();
  });
  it('dos opciones: completas suman 100 %; con una sola, nada (antes salía 100 %)', () => {
    const l = line('total|0||2.5', ['over', 'Más de 2.5'], ['under', 'Menos de 2.5']);
    expect(sum(fairProbs(l, [1.9, 1.95]))).toBeCloseTo(1, 12);
    expect(fairProbs(l, [1.9, 0])).toBeNull();
    expect(fairProbs(line('player|Puntos|X|19.5', ['over', 'X · Más de 19.5']), [1.9])).toBeNull();
  });
  it('mercados en los que pueden ganar varias o ninguna: sin porcentaje', () => {
    expect(fairProbs(line('method|0|ko|', ['a', 'Gane'], ['b', 'Hokit']), [2.5, 4])).toBeNull();
    expect(fairProbs(line('wmx|Goleador|type=prematch', ['1', 'Haaland'], ['2', 'Foden'], ['3', 'Doku']), [1.8, 3, 4])).toBeNull();
    expect(fairProbs(line('wmx|Ganará un set|', ['1', 'Alcaraz'], ['2', 'Sinner']), [1.2, 1.3])).toBeNull();
  });
  it('lista propia de una casa (marcador exacto): no se sabe si está entera', () => {
    expect(fairProbs(line('wmx|Resultado exacto|', ['1', '2 - 0'], ['2', '2 - 1'], ['3', '0 - 2'], ['4', '1 - 2']), [2.5, 4, 5, 6])).toBeNull();
  });
  it('propios de una casa con dos contrarias: sí; con líneas distintas: no', () => {
    expect(sum(fairProbs(line('wmx|Tiebreak|', ['1', 'Sí'], ['2', 'No']), [2.4, 1.5]))).toBeCloseTo(1, 12);
    expect(sum(fairProbs(line('wmx|Juegos par impar|', ['1', 'Impar'], ['2', 'Par']), [1.9, 1.85]))).toBeCloseTo(1, 12);
    expect(fairProbs(line('wmx|Total|', ['1', 'Más de 20.5'], ['2', 'Menos de 22.5']), [1.8, 1.8])).toBeNull();
  });
  it('la suma no llega a 100 %: falta una opción que no se ve (empate en una serie a dos mapas)', () => {
    const l = line('moneyline|0||', ['a', 'G2'], ['b', 'Fnatic']);
    expect(fairProbs(l, [2.6, 2.7])).toBeNull();
    // Las mejores cuotas de dos casas pueden bajar un poco del 100 %
    expect(sum(fairProbs(l, [2.1, 2.05]))).toBeCloseTo(1, 12);
  });
});

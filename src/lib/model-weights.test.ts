// Pesos del modelo frente a la casa que llegan del reajuste diario (server/services/bets/tuning.js): el de un mercado con peso propio
// manda sobre el general, y los demás siguen al general
import { afterEach, describe, expect, it } from 'vitest';
import { playerWeightOf, setMarketWeights, setPlayerWeight } from './basket-model';
import { footballPredictions } from './predictions';
import type { FootballPick } from './types';

afterEach(() => { setPlayerWeight(0.3); setMarketWeights({}); });

describe('pesos de baloncesto por mercado', () => {
  it('sin peso propio, el general (y la mitad con poca muestra)', () => {
    setPlayerWeight(0.35);
    expect(playerWeightOf('reb')).toBe(0.35);
    expect(playerWeightOf('reb', true)).toBeCloseTo(0.175);
  });
  it('con peso propio, el suyo; lo que se sale de 0-0,5 no se acepta', () => {
    setMarketWeights({ Rebotes: 0.2, Puntos: 0.9 });
    expect(playerWeightOf('reb')).toBe(0.2);
    expect(playerWeightOf('reb', true)).toBe(0.1);
    expect(playerWeightOf('pts')).toBe(0.3);
  });
});

describe('registro de fútbol', () => {
  const m = { id: 'laliga:1', date: '2026-12-10T20:00:00Z', leagueName: 'LaLiga', home: { name: 'A' }, away: { name: 'B' } };
  const pick = (id: string, selection: string) => ({ id, title: 't', market: 'm', selection, family: 'f', side: null, book: 'winamax', price: 2, prices: {}, p: 0.5, pModel: 0.5, pMarket: 0.5, fair: 2, ev: 0, rel: { score: 60, label: 'Media', factors: [], warnings: [] }, why: '' }) as FootballPick;
  it('guarda también córneres y líneas de jugador de Winamax, éstas con el nombre del jugador', () => {
    const out = footballPredictions(m, [pick('corners|0||9.5#over', 'Más de 9,5'), pick('wmx|Realiza 2 o más remates|count=2#123', 'Lamine Yamal'), pick('moneyline|0||#a', 'A'), pick('betway|raro|#x', 'x')]);
    expect(out.map(x => x.key)).toEqual(['corners|0||9.5', 'wmx|Realiza 2 o más remates|count=2', 'moneyline|0||']);
    expect(out[1].selection).toBe('Lamine Yamal');
    expect(out[0].selection).toBeUndefined();
  });
});

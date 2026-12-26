// Resumen semanal con objetivos (model-progress.ts): semanas seguidas, qué objetivo se cumple, la poca muestra y la racha
import { describe, expect, it } from 'vitest';
import { calibration, clvBySport, isDoubt, isPick, streak, weeklyProgress } from './model-progress';
import type { PredictionRow } from './types';

// Una recomendación de tenis (todas las de tenis con casa son recomendación) un día a mediodía
const row = (day: string, o: Partial<PredictionRow> = {}): PredictionRow => ({
  sport: 'tennis', group: 'Ganador', league: 'ATP', book: 'Winamax', price: 2, firstPrice: 2, closePrice: null, p: 0.5, pModel: 0.5,
  pMarket: 0.5, ev: 0, rel: 70, status: 'won', start: `${day}T12:00:00Z`, title: 'x', event: 'x', result: null, ...o
});
const many = (n: number, day: string, f: (i: number) => Partial<PredictionRow>) => Array.from({ length: n }, (_, i) => row(day, f(i)));

it('baloncesto: las dudosas dejan de contar como recomendadas desde el 27-12-2026; las de antes siguen', () => {
  const far = (day: string) => row(day, { sport: 'basket', ev: 0.05, rel: 70, pModel: 0.72, pMarket: 0.45 }), near = row('2026-12-27', { sport: 'basket', ev: 0.05, rel: 70, pModel: 0.55, pMarket: 0.5 });
  expect([isPick(far('2026-12-26')), isDoubt(far('2026-12-26'))]).toEqual([true, true]);
  expect([isPick(far('2026-12-27')), isDoubt(far('2026-12-27'))]).toEqual([false, true]);
  expect([isPick(near), isDoubt(near)]).toEqual([true, false]);
  expect(isPick({ ...far('2026-12-27'), sport: 'tennis' })).toBe(true);
});

describe('weeklyProgress', () => {
  it('da las semanas seguidas hasta la de hoy, también las vacías, y marca la de hoy', () => {
    const ws = weeklyProgress([row('2026-12-02')], '2026-12-18', 4);
    expect(ws.map(w => w.week)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect(ws.map(w => w.picks.n)).toEqual([0, 1, 0, 0]);
    expect(ws[3].current).toBe(true);
  });

  it('juzga cada objetivo con su muestra: beneficio, calibrado, frente a la casa y cuota de cierre', () => {
    // 120 a cuota 2 diciendo 55 %: aciertan 66 (55 %), +12 u (ROI +10 %); la casa decía 50 % y la app 55 %: falla menos la app;
    // la cuota bajó de 2,00 a 1,90 en todas (CLV +5,3 %)
    const rs = many(120, '2026-12-09', i => ({ p: 0.55, status: i < 66 ? 'won' : 'lost', closePrice: 1.9 }));
    const w = weeklyProgress(rs, '2026-12-18', 2)[0];
    expect(w.picks.roi).toBeCloseTo(12 / 120, 10);
    expect(w.goals.roi.ok).toBe(true);
    expect(w.goals.calib.value).toBeCloseTo(0, 10);
    expect(w.goals.calib.ok).toBe(true);
    expect(w.goals.market.value!).toBeGreaterThan(0);
    expect(w.goals.market.ok).toBe(true);
    expect(w.goals.clv.ok).toBe(true);
    expect([w.met, w.judged]).toEqual([4, 4]);
  });

  it('con poca muestra no dice ni sí ni no', () => {
    const w = weeklyProgress(many(10, '2026-12-09', () => ({})), '2026-12-18', 2)[0];
    expect(Object.values(w.goals).every(g => g.ok === null)).toBe(true);
    expect(w.judged).toBe(0);
  });

  it('una semana que pierde y se descalibra no cumple', () => {
    // Dicen 60 % y aciertan el 40 %: −20 u en 100
    const w = weeklyProgress(many(100, '2026-12-09', i => ({ p: 0.6, status: i < 40 ? 'won' : 'lost' })), '2026-12-18', 2)[0];
    expect(w.goals.roi.ok).toBe(false);
    expect(w.goals.calib.ok).toBe(false);
  });

  it('las líneas de baloncesto sin valor cuentan para la calibración pero no para el beneficio', () => {
    const rs = many(50, '2026-12-09', () => ({ sport: 'basket', ev: -0.05, rel: 80 }));
    const w = weeklyProgress(rs, '2026-12-18', 2)[0];
    expect(w.picks.n).toBe(0);
    expect(w.lines.n).toBe(50);
  });
});

describe('streak', () => {
  it('cuenta las semanas terminadas seguidas que lo cumplen todo, sin la de hoy', () => {
    const good = (d: string) => many(120, d, i => ({ p: 0.55, status: i < 66 ? 'won' : 'lost', closePrice: 1.9 }));
    const bad = (d: string) => many(100, d, i => ({ p: 0.6, status: i < 40 ? 'won' : 'lost' }));
    const ws = weeklyProgress([...bad('2026-11-25'), ...good('2026-12-02'), ...good('2026-12-09'), ...bad('2026-12-16')], '2026-12-18', 4);
    expect(streak(ws)).toBe(2);
  });
});

describe('calibration', () => {
  it('agrupa por tramos de 10 puntos y deja fuera los que tienen pocos casos', () => {
    const rs = [...many(30, '2026-12-09', i => ({ p: 0.62, status: i < 18 ? 'won' : 'lost' })), ...many(5, '2026-12-09', () => ({ p: 0.15 }))];
    const c = calibration(rs);
    expect(c).toHaveLength(1);
    expect(c[0].from).toBeCloseTo(0.6, 10);
    expect(c[0].hit).toBeCloseTo(0.6, 10);
  });
});

describe('clvBySport', () => {
  it('cuenta por partido, no por línea, y con pocos partidos no dice nada', () => {
    const few = many(60, '2026-12-09', () => ({ closePrice: 1.9 })); // el mismo partido 60 veces
    expect(clvBySport(few)[0]).toMatchObject({ sport: 'tennis', n: 60, matches: 1, margin: null, verdict: 'unknown' });
  });
  it('con partidos de sobra y todos hacia el mismo lado, dice si hay ventaja', () => {
    const up = many(30, '2026-12-09', i => ({ event: `p${i}`, closePrice: i % 2 ? 1.9 : 1.95 }));
    expect(clvBySport(up)[0].verdict).toBe('up');
    const down = many(30, '2026-12-09', i => ({ event: `p${i}`, closePrice: i % 2 ? 2.1 : 2.2 }));
    expect(clvBySport(down)[0]).toMatchObject({ verdict: 'down', beat: 0 });
    const noise = many(30, '2026-12-09', i => ({ event: `p${i}`, closePrice: i % 2 ? 1.9 : 2.12 }));
    expect(clvBySport(noise)[0].verdict).toBe('unknown');
  });
});

describe('extra', () => {
  it('una recomendada fuera de la muestra cuenta para el beneficio y no para la calibración', () => {
    const w = weeklyProgress([...many(100, '2026-12-09', () => ({})), ...many(50, '2026-12-09', () => ({ extra: true }))], '2026-12-18', 2)[0];
    expect([w.picks.n, w.lines.n]).toEqual([150, 100]);
  });
});

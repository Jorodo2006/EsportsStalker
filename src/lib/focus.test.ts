// Foco de las recomendaciones en la interfaz (focus.ts): la copia de server/shared/focus.js y lo que cambia en baloncesto y tenis
import { describe, expect, it } from 'vitest';
import { focusAt, focusRules, nextMonday, whyBy } from './focus';

describe('focusAt', () => {
  it('vale desde su lunes; sin ninguno, Equilibrado', () => {
    const plan = { '2026-12-14': 'hit', '2026-12-21': 'value' } as const;
    expect(focusAt(plan, '2026-12-13')).toBe('balanced');
    expect(focusAt(plan, '2026-12-20')).toBe('hit');
    expect(focusAt(plan, '2026-12-21')).toBe('value');
    expect(focusAt(undefined, '2026-12-21')).toBe('balanced');
  });
  it('el lunes siguiente', () => {
    expect(nextMonday('2026-12-18')).toBe('2026-12-21');
    expect(nextMonday('2026-12-21')).toBe('2026-12-28');
  });
});

describe('focusRules', () => {
  // Las mismas líneas que server/test/foco-recomendaciones.test.js: las dos copias tienen que elegir lo mismo
  const lines = [
    { id: 'segura', p: 0.78, ev: -0.04, rel: { score: 70 } },
    { id: 'valor', p: 0.48, ev: 0.06, rel: { score: 62 } },
    { id: 'media', p: 0.64, ev: 0, rel: { score: 60 } }
  ];
  const topWith = (f: 'balanced' | 'hit' | 'value') => { const R = focusRules(f); return lines.filter(q => q.p >= R.minP).sort((a, b) => R.score(b) - R.score(a)).find(R.topOk)?.id ?? null; };
  it('cada foco elige como en el servidor', () => {
    expect(topWith('balanced')).toBe('segura');
    expect(topWith('hit')).toBe('segura');
    expect(topWith('value')).toBe('valor');
  });
  it('el porqué cambia con el foco y, con Equilibrado, es el de cada deporte', () => {
    expect(whyBy('balanced', 'value')).toBe('value');
    expect(whyBy('balanced', 'reliability')).toBe('reliability');
    expect(whyBy('hit', 'value')).toBe('probability');
    expect(whyBy('value', 'reliability')).toBe('value');
  });
});

// Categorías de peso de MMA en español (weightEs de mma.tsx): ESPN las da en inglés y así las sigue leyendo el modelo
import { describe, expect, it } from 'vitest';
import { weightEs } from './mma';

describe('categoría de peso', () => {
  it('traduce las de ESPN, con la femenina y el peso pactado', () => {
    expect(weightEs('Lightweight')).toBe('Peso ligero');
    expect(weightEs('Light Heavyweight')).toBe('Peso semipesado');
    expect(weightEs('Heavyweight')).toBe('Peso pesado');
    expect(weightEs('W Bantamweight')).toBe('Peso gallo femenino');
    expect(weightEs("Women's Strawweight")).toBe('Peso paja femenino');
    expect(weightEs('Catch Weight')).toBe('Peso pactado');
  });
  it('lo que no reconoce sale tal cual', () => {
    expect(weightEs('Openweight')).toBe('Openweight');
    expect(weightEs('')).toBe('');
  });
});

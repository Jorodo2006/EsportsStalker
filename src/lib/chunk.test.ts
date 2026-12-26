import { describe, expect, it } from 'vitest';
import { claimReload } from './chunk';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

describe('recargar una sola vez cuando falta un trozo', () => {
  it('la primera vez sí y la segunda con la misma versión no', () => {
    const s = store();
    expect([claimReload(s, '/assets/a.js'), claimReload(s, '/assets/a.js'), claimReload(s, '/assets/a.js')]).toEqual([true, false, false]);
  });
  it('otro despliegue en la misma visita puede volver a recargar, y volver a la versión de antes no hace un bucle', () => {
    const s = store();
    expect(['a', 'b', 'a', 'b'].map(v => claimReload(s, v))).toEqual([true, true, false, false]);
  });
  it('si no se puede apuntar, no se recarga', () => {
    expect(claimReload(null, 'a')).toBe(false);
    expect(claimReload(store(), '')).toBe(false);
    expect(claimReload({ getItem: () => null, setItem: () => { throw new Error('lleno'); } }, 'a')).toBe(false);
    expect(claimReload({ getItem: () => null, setItem: () => {} }, 'a')).toBe(false);
  });
});

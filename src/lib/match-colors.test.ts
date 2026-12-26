import { describe, expect, it } from 'vitest';
import { matchColors } from './match-colors';

const main = (h: [string?, string?], a: [string?, string?]) => { const c = matchColors({ color: h[0], alt: h[1] }, { color: a[0], alt: a[1] }); return [c.a.main, c.b.main]; };

describe('matchColors', () => {
  it('el color de cada club si se lee y se distinguen', () => {
    expect(main(['f28800', 'ffffff'], ['99c5ea', '000000'])).toEqual(['#f28800', '#99c5ea']);
  });
  it('sin colores, claro el local y azul el visitante', () => {
    expect(main([], [])).toEqual(['#f4f4f1', '#3f8cff']);
  });
  it('si no se lee sobre el fondo, el alternativo; si tampoco, el de siempre', () => {
    expect(main(['0606fa', 'ffffff'], ['0606fa', '005f60'])).toEqual(['#ffffff', '#3f8cff']);
  });
  it('si se parecen, el visitante cambia', () => {
    expect(main(['f42727', '0f1c3f'], ['eb172b', 'ffb6c1'])).toEqual(['#f42727', '#ffb6c1']);
    expect(main(['ffffff'], ['ffffff', 'f5f5f5'])).toEqual(['#ffffff', '#3f8cff']);
    expect(main(['3f8cff'], ['3f8cff'])).toEqual(['#3f8cff', '#f4f4f1']);
  });
  it('un color mal escrito no rompe nada', () => {
    expect(main(['rojo', ''], ['#12', undefined])).toEqual(['#f4f4f1', '#3f8cff']);
  });
});

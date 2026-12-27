import { expect, it } from 'vitest';
import { crestBox } from './crest-box';
import { NBA_KITS } from './nba-colors';

it('los 30 de la NBA tienen su dibujo medido, dentro de la imagen y con una opacidad de 0,17 a 0,32', () => {
  for (const id of Object.keys(NBA_KITS)) {
    const c = crestBox('nba', id);
    expect(c.opacity, id).toBeGreaterThanOrEqual(0.17);
    expect(c.opacity, id).toBeLessThanOrEqual(0.32);
    expect(c.ratio, id).not.toBe(1 / 0);
    expect(parseFloat(c.img.width), id).toBeGreaterThan(100);
  }
  expect(crestBox('nba', '3').ratio).toBeGreaterThan(2);
  expect(crestBox('nba', 'nuevo')).toMatchObject({ ratio: 1, img: { width: '100.00%' } });
});

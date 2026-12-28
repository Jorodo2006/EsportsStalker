import { expect, it } from 'vitest';
import { contrast, distance } from './basket-colors';
import { APART, sideColors } from './football-colors';
import { KITS } from './football-kits';
const t = (id: string, color: string | null, alt: string | null = 'ffffff') => ({ id, color, alt });

it('las letras se leen sobre el fondo de cada equipo', () => {
  for (const c of ['d11317', 'ffffff', '000000', 'ffee00', '99c5ea', 'f28800', '0606fa', '288a00', 'f46100', '74bde7', '03915c'])
    { const { a } = sideColors(t('x', c), t('y', '000000')); expect(contrast(a.bg, a.ink), c).toBeGreaterThanOrEqual(4.5); }
});
it('si los dos se parecen cambia el visitante, nunca el local', () => {
  const { a, b } = sideColors(t('360', 'da020e', '4169e1'), t('393', 'c8102e', '1b3624'));
  expect(a.bg).toBe(sideColors(t('360', 'da020e'), t('83', null)).a.bg);
  expect(distance(a.bg, b.bg)).toBeGreaterThanOrEqual(0.13);
  // Los dos blancos y con el alternativo igual: también se separan
  const w = sideColors(t('1', 'ffffff'), t('2', 'ffffff'));
  expect(distance(w.a.bg, w.b.bg)).toBeGreaterThanOrEqual(0.13);
});
it('las franjas de un fondo claro son más oscuras y las de uno oscuro, más claras', () => {
  const { a, b } = sideColors(t('86', 'ffffff'), t('110', '00239c'));
  expect(contrast(a.stripe, '#000000')).toBeLessThan(contrast(a.bg, '#000000'));
  expect(contrast(b.stripe, '#000000')).toBeGreaterThan(contrast(b.bg, '#000000'));
});

it('todos los equipos de la tabla se leen y, cruzados entre sí, se distinguen sin tocar al local', () => {
  const ids = Object.keys(KITS);
  for (const h of ids) for (const v of ids) if (h !== v) {
    const { a, b } = sideColors(t(h, null), t(v, null));
    expect(distance(a.bg, b.bg), `${h}-${v}`).toBeGreaterThanOrEqual(APART);
    expect(a.bg).toBe(sideColors(t(h, null), t('x', '123456')).a.bg);
    if (contrast(b.bg, b.ink) < 4.5) expect.fail(`${v} no se lee`);
  }
});
it('los que ESPN da mal: la Real Sociedad B, azul; el Sunderland de visitante contra otro rojo, en blanco; y sin color, no en negro', () => {
  expect(sideColors(t('20983', '000000', 'c60000'), t('245', null)).a.bg).toBe(sideColors(t('89', null), t('245', null)).a.bg);
  expect(sideColors(t('360', null), t('366', 'eb172b', 'ffb6c1')).b.bg).toBe('#e9eaf0');
  expect(sideColors(t('999999', '000000', 'c60000'), t('245', null)).a.bg).not.toBe('#17171a');
});

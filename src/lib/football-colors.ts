// Los colores de los dos equipos en la tarjeta de un partido de fútbol: el fondo de su mitad, el tono de sus franjas (más claro, o más oscuro si el
// fondo ya es claro) y la tinta de sus letras. Si los dos se parecen cambia el visitante, nunca el local. Puro: pruebas en football-colors.test.ts.
// Las barras de Estadísticas son otra cosa (match-colors.ts)
import { contrast, distance } from './basket-colors';
import { kitOf } from './football-kits';

type Rgb = [number, number, number];
export interface SideColor { bg: string; stripe: string; ink: string; dark: boolean }
export const DARK_INK = '#10152b';
const parse = (s?: string | null): Rgb | null => { const m = /^#?([0-9a-f]{6})$/i.exec(String(s ?? '').trim()); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) as Rgb : null; };
const hex = (c: number[]) => `#${c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
const WHITE: Rgb = [255, 255, 255], BLACK: Rgb = [0, 0, 0];

// De los que no están en football-kits.ts, el color de ESPN. Un «000000» suyo con «c60000» o «000000» de segundo es que no lo sabe: gris azulado, no negro
const UNKNOWN: Rgb = [58, 66, 84];
const fromEspn = (t: Club) => (/^0{6}$/.test(t.color ?? '') && /^(0{6}|c60000)?$/.test(t.alt ?? '') ? UNKNOWN : parse(t.color));

function paint(c: Rgb): SideColor {
  const max = Math.max(...c), min = Math.min(...c);
  if (min > 225) c = [233, 234, 240]; // un blanco puro deslumbra al lado del panel
  else if (max < 30) c = [23, 23, 26]; // y un negro puro se pierde en la página
  // Un azul puro (el del Schalke o el Palace en ESPN) parece de neón
  else if (c[2] === max && max > 178 && min < 40 && c[1] < 90) c = mix(c.map(v => (v * 178) / max) as Rgb, WHITE, 0.07);
  // Tinta blanca salvo en los fondos claros (amarillo, celeste, blanco, naranja)
  const dark = contrast(hex(c), '#ffffff') < 3.2;
  if (!dark) for (let i = 0; i < 40 && contrast(hex(c), '#ffffff') < 6.6; i++) c = mix(c, BLACK, 0.03);
  const bright = dark && contrast(hex(c), '#000000') > 13;
  const top = Math.max(...c, 1);
  const stripe = bright ? mix(c, BLACK, 0.16) : dark ? mix(c, WHITE, 0.45) : mix(c.map(v => v * Math.min(1.6, 235 / top)) as Rgb, WHITE, 0.17);
  return { bg: hex(c), stripe: hex(stripe), ink: dark ? DARK_INK : '#ffffff', dark };
}

export const APART = 0.13;
interface Club { id: string; color?: string | null; alt?: string | null }
export function sideColors(home: Club, away: Club): { a: SideColor; b: SideColor } {
  const own = (t: Club) => parse(kitOf(t.id)?.[0]) ?? fromEspn(t), a = paint(own(home) ?? UNKNOWN);
  const list = [own(away), parse(kitOf(away.id)?.[1] ?? away.alt), [233, 234, 240] as Rgb, [23, 23, 26] as Rgb].filter((c): c is Rgb => !!c).map(paint);
  return { a, b: list.find(c => distance(c.bg, a.bg) >= APART) ?? list[0] };
}

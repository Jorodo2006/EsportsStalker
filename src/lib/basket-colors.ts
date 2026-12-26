// Colores de los dos equipos de un partido de baloncesto: el fondo de su mitad (oscuro, con letras blancas encima) y el de sus barras (claro,
// con letras negras). Si los dos se parecen, uno pasa a su color alternativo; sin color, gris. Puro: pruebas en basket-colors.test.ts.
// Los rótulos de las fichas de equipo son otra cosa (team-colors.ts) y las barras de fútbol también (match-colors.ts)
import type { BasketTeamColor } from './types';

type Rgb = [number, number, number];
export interface GameColor { bg: string; bar: string }

export const NO_COLOR: GameColor = { bg: '#3a3a42', bar: '#a6a6b0' };
const parse = (s?: string | null): Rgb | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(s ?? '').trim());
  return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) as Rgb : null;
};
const hex = (c: Rgb) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = (c: Rgb) => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
export const contrast = (x: string, y: string) => { const [a, b] = [lum(parse(x)!), lum(parse(y)!)].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05); };
// Distancia a ojo (OKLab): en RGB, dos azules oscuros salen lejos y parecen el mismo
const lab = (c: Rgb) => {
  const [r, g, b] = c.map(linear);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
export const distance = (x: string, y: string) => { const a = lab(parse(x)!), b = lab(parse(y)!); return Math.hypot(...a.map((v, i) => v - b[i])); };

const BLACK: Rgb = [0, 0, 0], WHITE: Rgb = [255, 255, 255];
const BG_LUM = 0.05; // letras blancas de sobra, y el escudo del mismo color todavía se distingue
const BAR_LUM = 0.24; // letras negras encima, y se ve sobre el panel
const BAR_TOP = 0.36; // un verde a tope de brillo parece fluorescente

// El mismo tono, más claro: mezclar con blanco un azul marino da un gris
function lighter(c: Rgb): Rgb {
  const max = Math.max(...c), min = Math.min(...c);
  if (max - min < 24) { let x = c; for (let i = 0; i < 40 && lum(x) < BAR_LUM; i++) x = mix(x, WHITE, 0.06); return x; }
  let x = c.map(v => (v * 235) / max) as Rgb; // el tono, a tope de brillo
  for (let i = 0; i < 40 && lum(x) < BAR_LUM; i++) x = mix(x, WHITE, 0.05);
  for (let i = 0; i < 40 && lum(x) > BAR_TOP; i++) x = mix(x, BLACK, 0.03);
  return lum(c) >= BAR_LUM ? c : x;
}
function paint(c: Rgb): GameColor {
  let bg = c;
  for (let i = 0; i < 60 && lum(bg) > BG_LUM; i++) bg = mix(bg, BLACK, 0.05);
  // Un equipo negro no se separaría del fondo de la página
  for (let i = 0; i < 10 && lum(bg) < 0.014; i++) bg = mix(bg, WHITE, 0.03);
  return { bg: hex(bg), bar: hex(lighter(c)) };
}

const APART_BG = 0.09, APART_BAR = 0.13;
export const apart = (x: GameColor, y: GameColor) => distance(x.bg, y.bg) >= APART_BG && distance(x.bar, y.bar) >= APART_BAR;

export function gameColors(a?: BasketTeamColor | null, b?: BasketTeamColor | null): { a: GameColor; b: GameColor } {
  const own = (t?: BasketTeamColor | null) => {
    const l = [t?.color, t?.alt].map(parse).filter((c): c is Rgb => !!c);
    // Amarillo de fondo se queda en marrón: si el otro color es oscuro y no es negro, va él
    if (l.length === 2 && lum(l[0]) > 0.35 && lum(l[1]) < lum(l[0]) * 0.6 && lum(l[1]) > 0.008) l.reverse();
    return l.length ? l.map(c => ({ ...paint(c), pale: lum(c) > 0.35 })) : [{ ...NO_COLOR, pale: false }];
  };
  const A = own(a), B = own(b);
  const clean = ({ bg, bar }: GameColor): GameColor => ({ bg, bar });
  // Primero los dos suyos; si se parecen, el alternativo del segundo o, si no, el del primero. Uno claro (amarillo, blanco) va el último:
  // de fondo se queda en marrón o en gris
  const pairs = ([[0, 0], [0, 1], [1, 0], [1, 1]] as const).filter(([i, j]) => A[i] && B[j] && apart(A[i], B[j]));
  const best = pairs.find(([i, j]) => !(i && A[i].pale) && !(j && B[j].pale)) ?? pairs[0];
  if (best) return { a: clean(A[best[0]]), b: clean(B[best[1]]) };
  return { a: clean(A[0]), b: apart(A[0], NO_COLOR) ? NO_COLOR : { bg: '#74747f', bar: '#ececf0' } };
}


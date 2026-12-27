// Colores de los dos equipos de un partido de baloncesto: el fondo de su mitad (oscuro, con letras blancas encima), el de sus barras (claro, con
// letras negras) y las luces y la franja del marcador. Son los mismos en la lista, la cabecera, los gráficos y los duelos. Si los dos se parecen
// cambia el visitante. Puro: pruebas en basket-colors.test.ts. Los rótulos de las fichas de equipo son otra cosa (team-colors.ts) y las barras
// de fútbol también (match-colors.ts)
import type { BasketTeamColor } from './types';

type Rgb = [number, number, number];
// lights: las dos luces de la cabecera, ya con su transparencia; strip: la franja del borde; alt: lleva su color alternativo
export interface GameColor { bg: string; bar: string; lights: [string, string]; strip: [string, string, string]; alt: boolean }

export const NO_COLOR: GameColor = { bg: '#3a3a42', bar: '#a6a6b0', lights: ['#a6a6b033', '#a6a6b033'], strip: ['#a6a6b0', '#ffffff', '#a6a6b0'], alt: false };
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
function paint(c: Rgb): { bg: string; bar: string } {
  let bg = c;
  for (let i = 0; i < 60 && lum(bg) > BG_LUM; i++) bg = mix(bg, BLACK, 0.05);
  // Un equipo negro no se separaría del fondo de la página
  for (let i = 0; i < 10 && lum(bg) < 0.014; i++) bg = mix(bg, WHITE, 0.03);
  return { bg: hex(bg), bar: hex(lighter(c)) };
}

// Lo que se ve de un color encima de otro, y la luz que se puede poner sin que el blanco deje de leerse encima
const LIGHT_MAX = 0.47, LIGHT_CONTRAST = 4.6;
function light(c: Rgb, base: Rgb): string {
  let t = LIGHT_MAX;
  while (t > 0.05 && 1.05 / (lum(mix(base, c, t)) + 0.05) < LIGHT_CONTRAST) t -= 0.02;
  return `${hex(c)}${Math.round(t * 255).toString(16).padStart(2, '0')}`;
}
const APART_BG = 0.09, APART_BAR = 0.13;
export const apart = (x: Pick<GameColor, 'bg' | 'bar'>, y: Pick<GameColor, 'bg' | 'bar'>) => distance(x.bg, y.bg) >= APART_BG && distance(x.bar, y.bar) >= APART_BAR;

// Los colores de un equipo: el suyo, el alternativo si tiene y los que valen para sus barras. Los de la NBA vienen elegidos (nba-colors.ts);
// los demás salen de los dos de su liga
interface Own { main: GameColor; alt: GameColor | null; bars: string[] }
function own(t?: BasketTeamColor | null): Own {
  const build = (bg: string, bar: string, lights: Rgb[], strip: GameColor['strip'], alt: boolean): GameColor => ({ bg, bar, lights: lights.map(l => light(l, parse(bg)!)) as [string, string], strip, alt });
  const k = t?.kit;
  if (k) {
    const ls = k.lights.map(x => parse(x)!), c = parse(t!.color) ?? parse(k.strip[0])!, bar = hex(lighter(c)), bar2 = hex(lighter(parse(k.second)!));
    return { main: build(k.base, bar, ls, k.strip, false), alt: build(k.alt, bar2, ls, k.strip, true), bars: [bar2, ...ls.map(l => hex(lighter(l))), '#ececf0'] };
  }
  const l = [t?.color, t?.alt].map(parse).filter((c): c is Rgb => !!c);
  // Amarillo de fondo se queda en marrón: si el otro color es oscuro y no es negro, va él
  if (l.length === 2 && lum(l[0]) > 0.35 && lum(l[1]) < lum(l[0]) * 0.6 && lum(l[1]) > 0.008) l.reverse();
  if (!l.length) return { main: NO_COLOR, alt: null, bars: ['#ececf0'] };
  const [c, d] = l, ls = [lighter(c), d && lum(d) > 0.02 ? d : lighter(c)], strip: GameColor['strip'] = [hex(c), '#ffffff', hex(d && lum(d) < 0.8 ? d : c)];
  const of = (x: Rgb, alt: boolean) => { const p = paint(x); return build(p.bg, p.bar, ls, strip, alt); };
  // Un blanco oscurecido es un gris que no dice nada del equipo
  return { main: of(c, false), alt: d && lum(d) < 0.8 ? of(d, true) : null, bars: [...(d ? [hex(lighter(d))] : []), '#ececf0', NO_COLOR.bar] };
}

// a, el visitante; b, el local. Si se parecen cambia siempre el visitante, a su alternativo, y el local conserva el suyo. Si aun así se parecen
// quedan las luces y la franja; sólo sin alternativo se va a un gris
export function gameColors(a?: BasketTeamColor | null, b?: BasketTeamColor | null): { a: GameColor; b: GameColor } {
  const A = own(a), B = own(b).main, near = (x: GameColor) => distance(x.bg, B.bg) < APART_BG;
  let x = A.main;
  if (near(x)) {
    const l = [...(A.alt ? [A.alt] : []), ...(a?.kit ? [] : [{ ...x, bg: NO_COLOR.bg, alt: true }, { ...x, bg: '#74747f', alt: true }])];
    x = l.find(y => !near(y)) ?? A.alt ?? x;
  }
  // Las barras de los gráficos van aparte: dos rojos distintos de fondo pueden dar casi la misma barra
  const far = (bar: string) => distance(bar, B.bar) >= APART_BAR;
  if (!far(x.bar)) x = { ...x, bar: A.bars.find(far) ?? '#ececf0' };
  return { a: x, b: B };
}

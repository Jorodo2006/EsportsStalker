// Colores de los dos equipos de un partido de baloncesto: el fondo de su mitad (oscuro, con letras blancas encima), el de sus barras (claro, con
// letras negras) y las luces y la franja del marcador. Son los mismos en la lista, la cabecera, los gráficos y los duelos. Si los dos se parecen
// cambia el visitante. Puro: pruebas en basket-colors.test.ts. Los rótulos de las fichas de equipo son otra cosa (team-colors.ts) y las barras
// de fútbol también (match-colors.ts)
import type { BasketTeamColor } from './types';

type Rgb = [number, number, number];
// lights: las dos luces de la cabecera, ya con su transparencia; strip: la franja del borde; alt: lleva su color
// alternativo; neutral: el fondo es negro o gris
export interface GameColor { bg: string; bar: string; lights: [string, string]; strip: [string, string, string]; alt: boolean; neutral: boolean }
// Las barras de un equipo de fondo negro o gris van en casi blanco: en gris medio se confundían con «el que pierde». Si lo son los dos, la del
// visitante va en un gris claro azulado
export const PALE = '#e4e4ea', PALE_BLUE = '#9ab8e6';

// El tinte de lo que es de un equipo (filas de jugadores, bajas, plantillas, su cifra): su barra, suave, de la izquierda hacia el centro
export const teamTint = (bar: string, to = '45%') => ({ backgroundImage: `linear-gradient(90deg, ${bar}1f, transparent ${to})` });
export const NO_COLOR: GameColor = { bg: '#3a3a42', bar: PALE, lights: ['#a6a6b000', '#a6a6b000'], strip: ['#a6a6b0', '#ffffff', '#a6a6b0'], alt: false, neutral: true };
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

const isGrey = (c: Rgb) => Math.max(...c) - Math.min(...c) < 24;
// El mismo tono, más claro: mezclar con blanco un azul marino da un gris
function lighter(c: Rgb): Rgb {
  const max = Math.max(...c);
  if (isGrey(c)) { let x = c; for (let i = 0; i < 40 && lum(x) < BAR_LUM; i++) x = mix(x, WHITE, 0.06); return x; }
  let x = c.map(v => (v * 235) / max) as Rgb; // el tono, a tope de brillo
  for (let i = 0; i < 40 && lum(x) < BAR_LUM; i++) x = mix(x, WHITE, 0.05);
  for (let i = 0; i < 40 && lum(x) > BAR_TOP; i++) x = mix(x, BLACK, 0.03);
  return lum(c) >= BAR_LUM ? c : x;
}
function paint(c: Rgb): string {
  let bg = c;
  for (let i = 0; i < 60 && lum(bg) > BG_LUM; i++) bg = mix(bg, BLACK, 0.05);
  // Un equipo negro no se separaría del fondo de la página
  for (let i = 0; i < 10 && lum(bg) < 0.014; i++) bg = mix(bg, WHITE, 0.03);
  return hex(bg);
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

// Los colores de un equipo: el suyo y el alternativo si tiene. Los de la NBA vienen elegidos (nba-colors.ts); los demás salen de los dos de su
// liga. La barra es siempre su fondo aclarado (casi blanca si es negro o gris): la cabecera, los gráficos y la probabilidad de un partido van del mismo color
interface Own { main: GameColor; alt: GameColor | null }
const barOf = (bg: string) => (isGrey(parse(bg)!) ? PALE : hex(lighter(parse(bg)!)));
function own(t?: BasketTeamColor | null): Own {
  const build = (bg: string, lights: Rgb[], strip: GameColor['strip'], alt: boolean): GameColor => {
    // Sobre negro o gris, una luz era una mancha en el borde: no lleva. Su color queda para el destello de una canasta
    const neutral = isGrey(parse(bg)!);
    return { bg, bar: barOf(bg), lights: lights.map(l => (neutral ? `${hex(l)}00` : light(l, parse(bg)!))) as [string, string], strip, alt, neutral };
  };
  const k = t?.kit;
  if (k) {
    const ls = k.lights.map(x => parse(x)!);
    return { main: build(k.base, ls, k.strip, false), alt: build(k.alt, ls, k.strip, true) };
  }
  const l = [t?.color, t?.alt].map(parse).filter((c): c is Rgb => !!c);
  // Amarillo de fondo se queda en marrón: si el otro color es oscuro y no es negro, va él
  if (l.length === 2 && lum(l[0]) > 0.35 && lum(l[1]) < lum(l[0]) * 0.6 && lum(l[1]) > 0.008) l.reverse();
  if (!l.length) return { main: NO_COLOR, alt: null };
  const [c, d] = l, ls = [lighter(c), d && lum(d) > 0.02 ? d : lighter(c)], strip: GameColor['strip'] = [hex(c), '#ffffff', hex(d && lum(d) < 0.8 ? d : c)];
  const of = (x: Rgb, alt: boolean) => build(paint(x), ls, strip, alt);
  // Un blanco oscurecido es un gris que no dice nada del equipo
  return { main: of(c, false), alt: d && lum(d) < 0.8 ? of(d, true) : null };
}

// a, el visitante; b, el local. Si se parecen cambia siempre el visitante, a su alternativo, y el local conserva el suyo. Si ninguno se separa
// del todo, el que más: los Celtics en San Antonio siguen de verde, que se distingue más que su negro. Quedan las luces y la franja; sólo
// sin alternativo se va a un gris
export function gameColors(a?: BasketTeamColor | null, b?: BasketTeamColor | null): { a: GameColor; b: GameColor } {
  const A = own(a), B = own(b).main, gap = (x: GameColor) => distance(x.bg, B.bg), grey = (bg: string): GameColor => ({ ...A.main, bg, bar: barOf(bg), lights: NO_COLOR.lights, alt: true, neutral: true });
  let x = A.main;
  if (gap(x) < APART_BG) {
    const l = [x, ...(A.alt ? [A.alt] : []), ...(a?.kit ? [] : [grey(NO_COLOR.bg), grey('#74747f')])];
    x = l.find(y => gap(y) >= APART_BG) ?? l.reduce((m, y) => (gap(y) > gap(m) ? y : m));
  }
  if (x.neutral && B.neutral) return { a: { ...x, bar: PALE_BLUE }, b: B };
  // Dos fondos del mismo tono, uno más oscuro, dan la misma barra: la del visitante, más clara, sin salirse de su color
  const c = parse(x.bar)!, tints = [0, 0.35, 0.5, 0.65, 0.8].map(t => hex(mix(c, WHITE, t))), far = (bar: string) => distance(bar, B.bar);
  return { a: { ...x, bar: tints.find(t => far(t) >= APART_BAR) ?? tints[tints.length - 1] }, b: B };
}

// Los de un equipo solo, sin rival con el que no confundirse: su ficha, el análisis de uno de sus jugadores y su fila en una tabla
export const teamColor = (t?: BasketTeamColor | null): GameColor => own(t).main;

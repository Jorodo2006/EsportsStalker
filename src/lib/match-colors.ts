// El color de cada equipo en la pestaña Estadísticas de fútbol: el del club si se lee sobre el fondo oscuro; si no, su alternativo; y si
// tampoco, claro para el local y azul para el visitante. Los dos se tienen que distinguir. Puro: pruebas en match-colors.test.ts
type Rgb = [number, number, number];
export interface TeamColors {
  main: string; // barras y casillas
  dim: string; // lo segundo de una barra partida y los empates
  text: string; // la cifra, sobre el fondo
  onMain: string; onDim: string; // letra encima de cada uno
}

const SURFACE: Rgb = [24, 24, 28], LIGHT = 'f4f4f1', BLUE = '3f8cff', INK = '#0b1220', WHITE = '#ffffff';
const parse = (s?: string | null): Rgb | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(s ?? '').trim());
  return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) as Rgb : null;
};
const hex = (c: Rgb) => `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = (c: Rgb) => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Distancia a ojo entre dos colores (OKLab): la del RGB no sirve, dos azules oscuros salen lejos y parecen el mismo
const lab = (c: Rgb) => {
  const [r, g, b] = c.map(linear);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const distance = (a: Rgb, b: Rgb) => { const [x, y] = [lab(a), lab(b)]; return Math.hypot(...x.map((v, i) => v - y[i])); };

const READABLE = 3, APART = 0.16;
const ink = (c: Rgb) => (contrast(c, parse(INK)!) >= contrast(c, parse(WHITE)!) ? INK : WHITE);
function colorsOf(c: Rgb): TeamColors {
  const dim = mix(c, SURFACE, 0.5);
  let text = c;
  for (let i = 0; i < 12 && contrast(text, SURFACE) < 5; i++) text = mix(text, [255, 255, 255], 0.12);
  return { main: hex(c), dim: hex(dim), text: hex(text), onMain: ink(c), onDim: ink(dim) };
}

interface Club { color?: string | null; alt?: string | null }
export function matchColors(home: Club, away: Club): { a: TeamColors; b: TeamColors } {
  const usable = (t: Club, last: string[]) => [t.color, t.alt, ...last].map(parse).filter((c): c is Rgb => !!c && contrast(c, SURFACE) >= READABLE);
  const A = usable(home, [LIGHT, BLUE]), B = usable(away, [BLUE, LIGHT]);
  const a = A[0], b = B.find(c => distance(a, c) >= APART) ?? parse(BLUE)!;
  return { a: colorsOf(a), b: colorsOf(b) };
}

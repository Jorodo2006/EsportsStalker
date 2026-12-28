// Los colores de los dos luchadores de un combate: rojo el primero y azul el segundo, como las esquinas. ESPN no dice en qué esquina va
// cada uno: sólo sirven para distinguirlos siempre, aunque sean del mismo país. Con la forma de los de baloncesto (GameColor) para usar
// sus piezas (la barra de probabilidad, el tinte de las filas): bg, el fondo de su mitad; bar, su cifra y su barra, más clara
import type { GameColor } from './basket-colors';

export type MmaSide = 'a' | 'b';

export const MMA_COLORS: Record<MmaSide, GameColor> = {
  a: { bg: '#8a1b25', bar: '#ff8d93', lights: ['#ff5a6455', '#ff7b7b2b'], strip: ['#8a1b25', '#ffffff', '#8a1b25'], alt: false, neutral: false },
  b: { bg: '#173d86', bar: '#8db2ff', lights: ['#4d8bff55', '#6fa3ff2b'], strip: ['#173d86', '#ffffff', '#173d86'], alt: false, neutral: false }
};

// De un luchador solo (su ficha, sin combate): el rojo, que es el color de la app de MMA
export const mmaColor = (side?: MmaSide | null): GameColor => MMA_COLORS[side ?? 'a'];

// El fondo de algo de un luchador (cabeceras, tarjetas): su color, que se apaga hacia la derecha
export const mmaFade = (side: MmaSide, to = '92%') => `linear-gradient(90deg, ${MMA_COLORS[side].bg}, color-mix(in srgb, ${MMA_COLORS[side].bg} 30%, #1a1a1f) ${to})`;
// Lo que es de los dos (el método, la duración): mitad y mitad
export const mmaSplit = `linear-gradient(90deg, ${MMA_COLORS.a.bg} 0 50%, ${MMA_COLORS.b.bg} 50% 100%)`;

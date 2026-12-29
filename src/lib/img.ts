// Imágenes de ESPN (escudos, banderas, fotos de jugadores) a su tamaño. El original es de 500 px y pesa 30–60 KB; el
// redimensionador de ESPN (combiner, que mantiene la transparencia y, con sólo el ancho, la proporción) lo da a 64 px en
// 2–5 KB. Los escudos de la Euroliga y la EuroCup (incrowdsports y cortextech) pesan hasta 130 KB y sus CDN también los
// redimensionan con ?width= (unos 8 KB). Se pide al doble de lo que se pinta (pantallas de alta densidad) y redondeado a pocos
// anchos, para que el navegador y la CDN reaprovechen las mismas. Las de lolesports no tienen redimensionador y van tal cual.
// Los escudos de fútbol y baloncesto los guarda y los da nuestro servidor, en WebP (server/shared/escudos.js): ownCrest.
import type { SyntheticEvent } from 'react';

const WIDTHS = [40, 64, 96, 160, 320];
const ESPN = /^https?:\/\/a\.espncdn\.com(\/i\/[^?#]+\.(?:png|jpe?g))$/i;
const WIDTH_CDN = /^https:\/\/media-cdn\.(?:incrowdsports\.com|cortextech\.io)\/[^?#]+\.(?:png|jpe?g)$/i;

// Las direcciones que guarda cada servicio: las mismas que OK en server/shared/escudos.js
const OWN: [RegExp, string][] = [
  [/^https:\/\/a\.espncdn\.com\/i\/(?:teamlogos|leaguelogos)\/soccer\/500(?:-dark)?\/[\w-]+\.png$/, 'football'],
  [/^https:\/\/a\.espncdn\.com\/i\/teamlogos\/(?:nba|wnba|nbl|leagues)\/500(?:-dark)?\/(?:scoreboard(?:_dark)?\/)?[\w-]+\.png$/, 'basket'],
  [/^https:\/\/media-cdn\.(?:incrowdsports\.com|cortextech\.io)\/[\w/-]+\.(?:png|jpe?g)$/, 'basket']
];
// Las banderas son también de tenis y MMA, que las siguen pidiendo a ESPN: sólo pasan por aquí las de las selecciones de fútbol (flag)
const FLAG = /^https:\/\/a\.espncdn\.com\/i\/teamlogos\/countries\/500(?:-dark)?\/[\w-]+\.png$/;
export function ownCrest(src: string, w: number, flag = false): string | null {
  const service = OWN.find(([re]) => re.test(src))?.[1] ?? (flag && FLAG.test(src) ? 'football' : null);
  return service && `/api/${service}/escudo/${btoa(src).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.${w}.webp`;
}

export function sized(src: string | null | undefined, px: number): string | undefined {
  if (!src) return undefined;
  const w = WIDTHS.find(x => x >= px * 2);
  if (!w) return src;
  const own = ownCrest(src, w);
  if (own) return own;
  const m = ESPN.exec(src);
  if (m) return `https://a.espncdn.com/combiner/i?img=${m[1]}&w=${w}`;
  return WIDTH_CDN.test(src) ? `${src}?width=${w}` : src;
}

// Una foto elegida en el ordenador, recortada en cuadrado (centrada y algo hacia arriba, donde suele estar la cara) y pasada a
// JPEG de 400 px (unos 40 KB): sobra para las listas y para la tarjeta del canal. Vale cualquier formato que sepa abrir el navegador
// (JPEG, PNG, WebP, GIF, AVIF…). La usan Tenis → Jugadores y la bandeja del canal de Telegram
const PHOTO_SIZE = 400;
export async function squareJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('No se puede leer esa imagen'));
      i.src = url;
    });
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(PHOTO_SIZE, s);
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) * 0.25, s, s, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

// Si el redimensionador falla, se prueba con la original (una sola vez)
export const fallbackTo = (src: string | null | undefined) => (e: SyntheticEvent<HTMLImageElement>) => {
  const t = e.currentTarget;
  if (src && t.src !== src) t.src = src;
};

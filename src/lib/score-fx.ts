// Qué ha cambiado en un marcador entre una actualización y la siguiente, para animar sólo eso: «+3», la línea del centro… Al abrir no hay
// cambio; si baja (una corrección) o se salta de sitio, cambia sin efecto
import { useState } from 'react';

export const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };
// n sube con cada cambio que se anima; smooth: el último cambio se anima
export interface ScoreFx { n: number; da: number; db: number; smooth: boolean }
interface Seen extends ScoreFx { a: number | null; b: number | null; at: number; mode: string }
const GAP = 60e3; // la pestaña ha estado detrás: lo que ha pasado mientras no es una canasta

// at: la hora de los datos; mode: de dónde salen (directo, repetición…): al cambiar de uno a otro, sin efecto
export function useScoreFx(a: number | null, b: number | null, at: number, mode = ''): ScoreFx {
  const [s, set] = useState<Seen>({ a, b, at, mode, n: 0, da: 0, db: 0, smooth: false });
  if (s.a === a && s.b === b && s.at === at && s.mode === mode) return s;
  const next: Seen = { ...s, a, b, at, mode };
  if (s.a !== a || s.b !== b) {
    const da = (a ?? 0) - (s.a ?? 0), db = (b ?? 0) - (s.b ?? 0);
    const ok = s.mode === mode && s.a != null && s.b != null && a != null && b != null && da >= 0 && db >= 0 && at - s.at < GAP && !document.hidden && !reducedMotion();
    Object.assign(next, { da, db, smooth: ok, n: ok ? s.n + 1 : s.n });
  } else if (s.mode !== mode) next.smooth = false;
  set(next);
  return next;
}

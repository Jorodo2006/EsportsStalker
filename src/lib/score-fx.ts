// Qué ha cambiado en un marcador entre una actualización y la siguiente, para animar sólo eso: «+3», la línea del centro… Al abrir no hay
// cambio; si baja (una corrección) o se salta de sitio, cambia sin efecto
import { useState } from 'react';

export const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };
// n sube con cada cambio que se anima; smooth: el último cambio se anima
export interface ScoreFx { n: number; da: number; db: number; smooth: boolean }
interface Seen extends ScoreFx { fell: number; a: number | null; b: number | null; at: number; mode: string }
const GAP = 60e3; // la pestaña ha estado detrás: lo que ha pasado mientras no es una canasta

// La última vez que se volvió a la pestaña o a tener red: lo que haya cambiado mientras no se ha visto en directo
let back = 0;
if (typeof window !== 'undefined') {
  const mark = () => { if (!document.hidden) back = Date.now(); };
  document.addEventListener('visibilitychange', mark); window.addEventListener('online', mark); window.addEventListener('pageshow', mark);
}
// La regla de strict, aparte para probarla: la lectura de antes tiene que ser de después de volver, y tras bajar el marcador (el VAR, o la fuente que se
// corrige) no se celebra durante un minuto que vuelva a subir
export const seenLive = (before: number, now: number, fell: number, cameBack: number) => before > cameBack && now - fell >= GAP;

// strict: sólo lo que ha pasado con la página delante (el fútbol: un gol celebrado de más canta mucho). at: la hora de los datos; mode: de dónde salen (directo, repetición…): al cambiar de uno a otro, sin efecto
export function useScoreFx(a: number | null, b: number | null, at: number, mode = '', strict = false): ScoreFx {
  const [s, set] = useState<Seen>({ a, b, at, mode, n: 0, da: 0, db: 0, smooth: false, fell: 0 });
  if (s.a === a && s.b === b && s.at === at && s.mode === mode) return s;
  const next: Seen = { ...s, a, b, at, mode };
  if (s.a !== a || s.b !== b) {
    const da = (a ?? 0) - (s.a ?? 0), db = (b ?? 0) - (s.b ?? 0);
    const ok = s.mode === mode && s.a != null && s.b != null && a != null && b != null && da >= 0 && db >= 0 && at - s.at < GAP && !document.hidden && !reducedMotion() && (!strict || seenLive(s.at, at, s.fell, back));
    if (da < 0 || db < 0) next.fell = at;
    Object.assign(next, { da, db, smooth: ok, n: ok ? s.n + 1 : s.n });
  } else if (s.mode !== mode) next.smooth = false;
  set(next);
  return next;
}

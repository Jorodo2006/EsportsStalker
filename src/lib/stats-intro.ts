// La entrada animada de la pestaña Estadísticas de fútbol: completa sólo la primera vez que se abre cada partido en la sesión, cada
// bloque al llegar a él con el scroll, y nunca con «reducir movimiento». Las animaciones son CSS (`.st-*` en index.css); aquí, cuándo
import { createContext, useContext, useEffect, useRef, useState } from 'react';

const KEY = 'football-stats-intro';
const seen = (): string[] => { try { const l = JSON.parse(sessionStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };

// ¿Toca la entrada de este partido? Se decide una vez, al montar, y se apunta: al volver a la pestaña sale ya el resultado
export function useIntro(match: string): boolean {
  const [play] = useState(() => !reduced() && !document.hidden && !seen().includes(match));
  useEffect(() => { try { const l = seen(); if (!l.includes(match)) sessionStorage.setItem(KEY, JSON.stringify([...l, match].slice(-200))); } catch { /* sin almacenamiento */ } }, [match]);
  return play;
}

// play: hay entrada; on: el bloque ya está a la vista
export const IntroCtx = createContext({ play: false, on: true });

export function useReveal(play: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [on, setOn] = useState(!play || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (on || !ref.current) return;
    const io = new IntersectionObserver(l => { if (l.some(e => e.isIntersecting)) setOn(true); }, { rootMargin: '0px 0px -12% 0px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [on]);
  return { ref, on };
}

// Una cifra que sube de cero a su valor al entrar su bloque. Después, si cambia (en directo), se cambia sin más
const DUR = 900;
export function useRise(value: number, delay: number): number {
  const { play, on } = useContext(IntroCtx);
  const [k, setK] = useState(play ? 0 : 1);
  useEffect(() => {
    if (!play || !on) return;
    const t0 = performance.now() + delay * 1000;
    let id = 0;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / DUR));
      setK(1 - (1 - p) ** 3);
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    // Con la pestaña del navegador detrás no hay fotogramas: que la cifra acabe siendo la buena
    const end = setTimeout(() => { cancelAnimationFrame(id); setK(1); }, delay * 1000 + DUR + 300);
    return () => { cancelAnimationFrame(id); clearTimeout(end); };
  }, [play, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return k >= 1 ? value : value * k;
}

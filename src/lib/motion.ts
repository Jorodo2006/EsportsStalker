// Animaciones de la interfaz: cortas, una vez y sólo cuando algo cambia. Con «reducir movimiento» en el sistema, ninguna.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };

// El partido que se ha pulsado en la lista (data-partido en su tarjeta o fila): al abrirse, esa tarjeta se convierte en la cabecera
// de la ficha (`view-transition-name: partido`, src/index.css). Se guarda en el mismo clic, antes de que cambie la pantalla
let pressed: { el: HTMLElement; t: number } | null = null;
if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-partido]');
  pressed = el ? { el, t: Date.now() } : null;
  const b = (e.target as Element | null)?.closest?.('button, a, [role="button"]');
  tapped = b ? { r: b.getBoundingClientRect(), t: Date.now() } : null;
}, true);

// La cuota pulsada va del botón al cupón (addToSlip de app-context): se ve dónde ha ido a parar. Una ficha con la cuota, 0,4 s. El cupón
// se busca un instante después, que con la primera selección aún no está en la pantalla
let tapped: { r: DOMRect; t: number } | null = null;
export function flyToSlip(text: string) {
  const from = tapped && Date.now() - tapped.t < 1000 ? tapped.r : null;
  if (!from || reduced() || document.hidden) return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const to = [...document.querySelectorAll('[data-cupon]')].map(e => e.getBoundingClientRect()).find(r => r.width > 0);
    if (!to) return;
    const chip = document.createElement('div');
    chip.className = 'vuela';
    chip.textContent = text;
    chip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(chip);
    const w = chip.offsetWidth, h = chip.offsetHeight;
    const x = from.left + (from.width - w) / 2, y = from.top + (from.height - h) / 2;
    const dx = to.left + Math.min(to.width / 2, 60) - w / 2 - x, dy = Math.min(to.top, innerHeight - 20) + 8 - y;
    chip.style.left = `${x}px`; chip.style.top = `${y}px`;
    const a = chip.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: `translate(${dx}px, ${dy}px) scale(.7)`, opacity: 0 }], { duration: 400, easing: 'cubic-bezier(.3, 0, .2, 1)' });
    a.onfinish = a.oncancel = () => chip.remove();
  }));
}

// Al cambiar de pestaña o de día, lo de debajo entra deslizándose un poco desde el lado hacia el que se va. Sólo si lo ha pedido quien usa
// la app (askSlide en el clic): al cargar o al volver atrás, no. ref: el selector; se mueve lo que va detrás de él en la pantalla
let slide: { dir: number; t: number } | null = null;
export const askSlide = (dir: number) => { slide = dir ? { dir: Math.sign(dir), t: Date.now() } : null; };
export function useSlide(ref: RefObject<HTMLElement | null>, value: unknown) {
  useLayoutEffect(() => {
    const s = slide;
    if (!s || !ref.current) return;
    slide = null;
    if (Date.now() - s.t > 1000 || reduced()) return;
    let el: Element | null = ref.current.closest('[data-barra]') ?? ref.current;
    while (el && !el.nextElementSibling && el.parentElement && el.parentElement.tagName !== 'MAIN') el = el.parentElement;
    for (let n = el?.nextElementSibling; n; n = n.nextElementSibling) {
      n.animate([{ transform: `translateX(${s.dir * 14}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2, 0, 0, 1)' });
    }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Una cifra que cambia cuenta hasta la nueva (el beneficio al resolverse una apuesta). of: de qué es la cifra; si cambia (otro deporte),
// salta sin contar, que no es que haya subido
export function useCount(value: number, of: string): number {
  const [shown, setShown] = useState(value);
  const last = useRef({ value, of });
  useEffect(() => {
    const from = last.current;
    last.current = { value, of };
    if (from.value === value && from.of === of) return;
    if (from.of !== of || !Number.isFinite(from.value) || !Number.isFinite(value) || reduced() || document.hidden) { setShown(value); return; }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 700));
      setShown(k === 1 ? value : from.value + (value - from.value) * (1 - (1 - k) ** 3));
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); setShown(value); };
  }, [value, of]);
  return last.current.of === of ? shown : value;
}

// Pinta un cambio de pantalla con la transición del navegador (View Transitions). Donde no la hay, cambia sin más
export function withTransition(apply: () => void) {
  if (typeof document === 'undefined' || !document.startViewTransition || document.hidden || reduced()) { apply(); return; }
  const el = pressed && Date.now() - pressed.t < 1000 && pressed.el.isConnected ? pressed.el : null;
  pressed = null;
  if (el) el.style.viewTransitionName = 'partido';
  const t = document.startViewTransition(() => {
    if (el) el.style.viewTransitionName = '';
    flushSync(apply);
  });
  // Si el navegador la salta (dos seguidas, la pestaña se esconde), el cambio ya está hecho: no es un error
  t.ready.catch(() => {});
  t.finished.catch(() => {});
}

// Las gráficas se dibujan al aparecer y nunca más: con la animación siempre puesta, se redibujaban al pulsar cualquier cosa
export const DRAW_MS = 600;
export function useDraw() {
  const [on, setOn] = useState(() => !reduced());
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), DRAW_MS + 300);
    return () => clearTimeout(t);
  }, [on]);
  return { isAnimationActive: on, animationDuration: DRAW_MS, animationEasing: 'ease-out' as const };
}

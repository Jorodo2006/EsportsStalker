// El aviso obligatorio sobre el riesgo del juego (Resolución de la DGOJ de 18-9-2026, BOE-A-2026-20745, en vigor desde el 5-12-2026;
// los textos y el turno en lib/avisos-juego.ts). Desde el 31-12-2026 (decisión de Hugo): en el ordenador, desde 1400 px, en la columna
// derecha, en lugar de los partidos en directo, siempre a la vista (pegado arriba o abajo si la columna se desplaza) y cambiando cada
// 5 min; por debajo de 1400 px, en una ventana al abrir la app, cada vez el siguiente de los tres. Pulsarlo lleva a juegoseguro.es,
// como pide la resolución. No lo tapes, no lo recortes y no le cambies el aspecto: es el modelo del BOE (aviso-juego.css).
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AVISOS, CADA, JUEGO_SEGURO, MENORES, avisoAhora, avisoTexto, turnoDe } from '@/lib/avisos-juego';
import { useBackLayer } from '@/lib/history';
import { cn } from '@/lib/format';
import { Button, SAFE_PLAY_URL } from './ui';
import './aviso-juego.css';

export function AvisoJuego({ i, className }: { i: number; className?: string }) {
  return (
    <div className={cn('aviso-juego-caja', className)}>
      <a href={SAFE_PLAY_URL} target="_blank" rel="noopener noreferrer" className="aviso-juego"
        aria-label={`${avisoTexto(i)}. ${MENORES}. ${JUEGO_SEGURO}`}>
        <span className="aviso-juego-msg" aria-hidden="true">{AVISOS[i].map(l => <span key={l}>{l}</span>)}</span>
        <span className="aviso-juego-sec" aria-hidden="true">{MENORES}</span>
        <span className="aviso-juego-sec" aria-hidden="true">{JUEGO_SEGURO}</span>
      </a>
    </div>
  );
}

// El que toca ahora, y se cambia solo al llegar el siguiente turno
function useAvisoRotando() {
  const [i, setI] = useState(() => avisoAhora());
  useEffect(() => {
    let t = 0;
    const tick = () => { setI(avisoAhora()); t = window.setTimeout(tick, CADA - (Date.now() % CADA) + 50); };
    t = window.setTimeout(tick, CADA - (Date.now() % CADA) + 50);
    return () => window.clearTimeout(t);
  }, []);
  return i;
}

// En la columna derecha: pegado arriba y abajo, para que se vea entero aunque la columna se desplace (sin desplazarse, dice la
// resolución), por encima de lo que pase por debajo
export function AvisoLateral() {
  const i = useAvisoRotando();
  return <AvisoJuego i={i} className="sticky top-0 bottom-0 z-10 shrink-0" />;
}

const VISTO = 'aviso-juego-visto', TURNO = 'aviso-juego-turno';

// Al abrir la app sin la columna derecha: centrada y grande (la resolución pide al menos el 15 % de lo que se ve), hasta que se
// cierra. Una vez por sesión del navegador; se apunta al enseñarla, no al cerrarla, para que recargar no la repita y el siguiente
// arranque traiga el siguiente mensaje
export function AvisoInicio() {
  const [i, setI] = useState<number | null>(() => {
    try { return sessionStorage.getItem(VISTO) ? null : turnoDe(localStorage.getItem(TURNO)); } catch { return 0; }
  });
  const abierta = i != null;
  const cerrar = () => setI(null);
  useEffect(() => {
    if (i == null) return;
    try { sessionStorage.setItem(VISTO, '1'); localStorage.setItem(TURNO, String(i + 1)); } catch { /* sin almacenamiento sale en cada carga */ }
  }, [i]);
  useBackLayer(abierta, cerrar);
  useEffect(() => {
    if (!abierta) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && setI(null);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [abierta]);
  if (i == null) return null;
  return createPortal(
    <div data-app="">
      <div role="dialog" aria-modal="true" aria-label="Aviso sobre el riesgo del juego"
        className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-[#05070b]/85 p-5 backdrop-blur-sm">
        <AvisoJuego i={i} className="w-[min(100%,560px)]" />
        <Button onClick={cerrar} autoFocus>Entendido</Button>
      </div>
    </div>,
    document.body
  );
}

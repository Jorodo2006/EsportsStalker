// Componentes base de la interfaz: superficies oscuras planas, bordes finos y esquinas pequeñas, sin brillos ni sombras de
// color. Cada tipo de control con su forma, para que se distinga a simple vista:
//   - acción principal: botón relleno del acento (Button primary); secundaria: gris (Button secondary)
//   - pestañas: selector segmentado, la elegida en gris claro sobre el fondo (segWrap + seg)
//   - filtros: botón con contorno, el elegido teñido del acento (chip)
//   - cuotas: ficha rellena con la cifra tabular, la mejor teñida del acento (oddBtn)
// Esquinas: paneles a 10 px, cajas internas a 8 px y controles a 6 px (radios en index.css).
// Las etiquetas van en minúsculas normales y gris; nada de letra de máquina ni mayúsculas espaciadas.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type RefObject, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Loader2, SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/lib/format';
import { sized, fallbackTo } from '@/lib/img';
import { useBackLayer } from '@/lib/history';
import { avisoAhora, avisoTexto } from '@/lib/avisos-juego';

// ---------- estilos compartidos ----------
// Un solo panel en toda la app (Card, Panel y TvFrame de viz.tsx): de cristal (vidrio, en src/aspecto.css: translúcido, con un filo claro), 14 px de radio
export const panelCls = 'ui-panel vidrio rounded-[14px]';
export const chip = (on: boolean) => cn('ui-chip inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition disabled:cursor-default disabled:opacity-35 sm:h-8',
  on ? 'is-on border-amber-400/45 bg-amber-500/15 text-zinc-50' : 'border-white/[.08] bg-white/[.03] text-zinc-300 hover:bg-white/[.06] hover:text-zinc-50');
export const segWrap = 'ui-seg-wrap inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl bg-white/[.04] p-1 ring-1 ring-inset ring-white/[.08] no-scrollbar';
export const seg = (on: boolean) => cn('ui-seg shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-fila sm:py-1.5 font-medium transition disabled:cursor-default disabled:opacity-35',
  on ? 'is-on bg-amber-500/15 text-zinc-50 ring-1 ring-inset ring-amber-400/45' : 'text-zinc-400 hover:bg-white/[.05] hover:text-zinc-100');
// inSlip: ya está en el cupón, rellena del acento (lleva además aria-pressed donde se usa)
export const oddBtn = (best?: boolean, inSlip?: boolean) => cn('ui-odd cursor-pointer rounded-md font-mono font-semibold tnum transition disabled:cursor-default',
  inSlip ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400' : best ? 'bg-amber-500/10 text-amber-300 ring-1 ring-inset ring-amber-500/35 hover:bg-amber-500/20' : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700');

// success, danger e info son los de ganada, perdida y nula (el color de su etiqueta en Mis apuestas)
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'info';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-amber-500 font-semibold text-zinc-950 shadow-[0_6px_20px_-8px_var(--acc-500)] hover:bg-amber-400',
  secondary: 'bg-white/[.07] text-zinc-100 ring-1 ring-inset ring-white/[.08] hover:bg-white/[.11]',
  ghost: 'text-zinc-300 hover:bg-white/[.07] hover:text-zinc-100',
  danger: 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25',
  success: 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25',
  info: 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
};

export function Button({ variant = 'primary', size = 'md', className, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'icon' }) {
  return (
    <button
      {...p}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2 rounded-md font-medium transition disabled:pointer-events-none disabled:opacity-40',
        size === 'sm' ? 'h-8 px-3 text-xs' : size === 'icon' ? 'h-9 w-9' : 'h-9 px-4 text-sm',
        VARIANTS[variant], className
      )}
    />
  );
}


export function Card({ className, children, title, action }: { className?: string; children: ReactNode; title?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cn(panelCls, className)}>
      {(title || action) && (
        <div className="ui-card-h flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-5 py-3">
          <h3 className="ui-card-t flex items-center gap-2 text-sm font-semibold text-zinc-50">{title}</h3>
          {action}
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}

const BADGE: Record<string, string> = {
  neutral: 'bg-white/[.07] text-zinc-300',
  live: 'bg-directo/15 text-directo',
  success: 'bg-emerald-500/15 text-emerald-300',
  danger: 'bg-rose-500/15 text-rose-300',
  warning: 'bg-amber-500/15 text-amber-300',
  info: 'bg-sky-500/15 text-sky-300'
};
export function Badge({ tone = 'neutral', children, className }: { tone?: keyof typeof BADGE; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-nota font-medium', BADGE[tone], className)}>{children}</span>;
}

// 16 px en el móvil: con menos, el iPhone amplía la página al tocar el campo
export const inputCls = 'ui-input h-10 w-full rounded-lg border border-white/[.1] bg-white/[.04] px-3 text-base text-zinc-100 lg:h-9 lg:text-sm placeholder:text-zinc-500 outline-none transition focus:border-amber-400/60';

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn(inputCls, className)} />;
}
export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cn(inputCls, 'cursor-pointer pr-8', className)} />;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-zinc-400">{label}</span>
      {children}
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

// Cifra clave: etiqueta arriba, el número grande y una línea de contexto
export function Stat({ label, value, sub, valueClass, icon }: { label: string; value: ReactNode; sub?: ReactNode; valueClass?: string; icon?: ReactNode }) {
  return (
    <div className={cn(panelCls, 'px-4 py-3.5')}>
      <div className="label-data flex items-center justify-between gap-2 text-zinc-400">{label}<span className="text-zinc-500 empty:hidden">{icon}</span></div>
      <div className={cn('mt-1.5 font-score text-titulo font-semibold leading-7 tracking-tight tnum', valueClass)}>{value}</div>
      {sub && <div className="mt-1 text-xs text-zinc-500">{sub}</div>}
    </div>
  );
}

// portal: se pinta en el body. Hace falta si la ventana está dentro de algo con backdrop-filter o transform (el menú lateral, la cabecera del
// móvil), que encierran lo fixed en su caja: salía metida en el menú. Va con data-app para que el acento (las clases amber) siga siendo el turquesa
export function Dialog({ open, onClose, title, children, wide, portal }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean; portal?: boolean }) {
  // Atrás del navegador la cierra, como Escape (en Android es lo que se espera de una ventana)
  useBackLayer(open, onClose);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const box = (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#05070b]/70 p-2 pt-4 backdrop-blur-sm sm:p-6 sm:pt-14" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={cn('relative w-full rounded-2xl border border-white/[.1] bg-[#121722] shadow-2xl shadow-black/60', wide ? 'max-w-5xl' : 'max-w-2xl')}>
        <div className="flex items-center justify-between gap-4 border-b border-white/[.07] px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold">{title}</div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Cerrar"><X size={18} /></Button>
        </div>
        <div className="p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
  return portal ? createPortal(<div data-app="">{box}</div>, document.body) : box;
}

export function Empty({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-6 sm:py-10 text-center text-sm text-zinc-400">
      {icon && <div className="text-zinc-600">{icon}</div>}
      <div className="flex flex-col items-center">{children}</div>
    </div>
  );
}

export function ErrorBox({ error, children }: { error: unknown; children?: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-rose-500/40 bg-rose-500/5 p-4 text-sm text-rose-200">
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-400" />
      <div>
        <div>{error instanceof Error ? error.message : String(error)}</div>
        {children && <div className="mt-1 text-rose-300/70">{children}</div>}
      </div>
    </div>
  );
}

// Mientras carga, unas filas grises con la forma de una lista (laten despacio, sin movimiento si se pide reducido) y debajo lo
// que se está cargando: la pantalla no salta tanto al llegar los datos como con la rueda sola
export function Loading({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col gap-2.5 py-6">
      {[88, 64, 76].map((w, i) => (
        <span key={i} aria-hidden className="flex items-center gap-3">
          <span className="h-7 w-7 shrink-0 rounded-full bg-zinc-800/80 motion-safe:animate-pulse" />
          <span className="h-2.5 rounded bg-zinc-800/80 motion-safe:animate-pulse" style={{ width: `${w}%` }} />
        </span>
      ))}
      <span className="flex items-center gap-2 pt-1 text-xs text-zinc-500"><Loader2 size={13} className="motion-safe:animate-spin" />{label}</span>
    </div>
  );
}

// Escudo del equipo o, si no hay imagen, su código en una placa
// Si el escudo no carga (ni redimensionado ni el original: Liquipedia responde 403 a las imágenes enlazadas desde otra web),
// salen las iniciales en vez de un hueco o una imagen rota
export function TeamLogo({ src, name, size = 32 }: { src?: string; name: string; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (src && broken !== src) {
    const small = sized(src, size);
    return <img src={small} onError={e => { if (small !== src && e.currentTarget.src !== src) fallbackTo(src)(e); else setBroken(src); }} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <div className="grid shrink-0 place-items-center rounded-md bg-zinc-800 font-semibold text-zinc-300"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.32)) }}>
      {name.slice(0, 3).toUpperCase()}
    </div>
  );
}

// Sin children no va la fila de botones: vacía y a todo el ancho, en el móvil bajaba a su propia línea y añadía un hueco
export function PageHeader({ title, subtitle, children, className }: { title: string; subtitle?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="ui-h1 text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="ui-h1-sub mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {children && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{children}</div>}
    </div>
  );
}

// Filtros plegables: una barra con lo elegido que se despliega al pulsarla, para que el contenido no quede enterrado bajo
// filas de filtros. Sin always, sólo en el móvil (desde `lg` se ven siempre); con always, también en el ordenador: así se
// pliegan los de las recomendaciones («Más filtros»), que eran tres filas de botones iguales. remember: clave de
// localStorage para recordar si se dejó abierta
export function FoldOnPhone({ summary, children, always, label = 'Filtros', remember }: { summary: ReactNode; children: ReactNode; always?: boolean; label?: string; remember?: string }) {
  const [open, setOpenState] = useState(() => { try { return !!remember && localStorage.getItem(remember) === '1'; } catch { return false; } });
  const setOpen = (v: boolean) => { setOpenState(v); if (remember) try { localStorage.setItem(remember, v ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className={cn('vidrio flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-[14px] px-3.5 text-left text-fila transition hover:bg-white/[.06]', !always && 'lg:hidden')}>
        <SlidersHorizontal size={15} className="shrink-0 text-zinc-400" />
        <span className="shrink-0 font-medium text-zinc-100">{label}</span>
        <span className="min-w-0 flex-1 truncate text-zinc-500">{summary}</span>
        <ChevronDown size={16} className={cn('shrink-0 text-zinc-500 transition', open && 'rotate-180')} />
      </button>
      <div className={cn(open ? 'block' : 'hidden', !always && 'lg:block')}>{children}</div>
    </>
  );
}

// Selector segmentado: la opción elegida en gris claro, para que se distinga de los botones de acción (del acento)
// role=tablist/tab: los lectores de pantalla las anuncian como pestañas («pestaña 2 de 3, seleccionada»), no como botones
export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className={segWrap} role="tablist">
      {items.map(it => (
        <button key={it.value} type="button" role="tab" onClick={() => onChange(it.value)} aria-selected={value === it.value} className={cn(seg(value === it.value), 'px-3 text-xs')}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

// Fila de botones que se desliza de lado sin barra de scroll: la barra del navegador tapaba los botones y costaba pulsarlos.
// Con ratón salen flechas a los lados mientras quede algo por ver y la rueda la mueve de lado; en el móvil se desliza con el
// dedo, como siempre. stripRef: la fila de dentro, para centrar la opción elegida
export function ScrollRow({ children, className, stripRef, ...rest }: { children: ReactNode; className?: string; stripRef?: RefObject<HTMLDivElement | null> } & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  const own = useRef<HTMLDivElement>(null);
  const ref = stripRef ?? own;
  const [edge, setEdge] = useState({ l: false, r: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = () => setEdge({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    // La rueda vertical mueve la fila mientras pueda; en los extremos sigue la página
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0 || (e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    look();
    const ro = new ResizeObserver(look);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    el.addEventListener('scroll', look, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('scroll', look); el.removeEventListener('wheel', wheel); };
  }, [ref, children]);
  const go = (dir: number) => { const el = ref.current; if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' }); };
  const arrow = 'h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 ring-1 ring-inset ring-zinc-800 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:invisible';
  const some = edge.l || edge.r;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <button type="button" className={cn(arrow, some ? 'hidden pointer-fine:grid' : 'hidden')} disabled={!edge.l} onClick={() => go(-1)} aria-label="Ver los anteriores" tabIndex={-1}><ChevronLeft size={15} /></button>
      <div ref={ref} className={cn('flex min-w-0 flex-1 overflow-x-auto no-scrollbar', edge.l && edge.r ? 'fade-x' : edge.r ? 'fade-r' : edge.l && 'fade-l', className)} {...rest}>{children}</div>
      <button type="button" className={cn(arrow, some ? 'hidden pointer-fine:grid' : 'hidden')} disabled={!edge.r} onClick={() => go(1)} aria-label="Ver los siguientes" tabIndex={-1}><ChevronRight size={15} /></button>
    </div>
  );
}

// Aviso de juego donde se ven cuotas de las casas (Real Decreto 958/2020: «+18», art. 11.3, y el mensaje del art. 10.3, que desde el
// 5-12-2026 ya no es «Juega con responsabilidad» sino uno de los tres sobre el riesgo del juego de la Resolución de la DGOJ de
// 18-9-2026, por turnos: lib/avisos-juego.ts). juegoseguro.es lleva a la página de juego seguro de la Dirección General de Ordenación
// del Juego (jugarbien.es, la de antes, ya no existe).
export const SAFE_PLAY_URL = 'https://www.juegoseguro.es';
// «+18» en un círculo rojo, como la señal de prohibido a menores. Dibujado y no con el emoji 🔞, que cada sistema pinta a su
// manera (o no pinta)
export function AgeBadge({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Sólo para mayores de 18 años" title="Sólo para mayores de 18 años"
      className={cn('inline-grid h-6 w-6 shrink-0 place-items-center rounded-full border-[1.5px] border-rose-500 align-middle text-insignia font-bold leading-none tracking-tight text-rose-400 tnum', className)}>
      +18
    </span>
  );
}
export function PlayNotice({ className }: { className?: string }) {
  return (
    <p className={cn('text-xs text-zinc-500', className)}>
      <AgeBadge className="mr-1.5" />{avisoTexto(avisoAhora())}<span className="text-zinc-600"> · </span>
      <a href={SAFE_PLAY_URL} target="_blank" rel="noopener noreferrer" className="underline decoration-zinc-700 underline-offset-2 transition hover:text-zinc-200">juegoseguro.es</a>
    </p>
  );
}

export const th = 'px-3 py-2 text-left text-xs font-medium text-zinc-500';
export const td = 'px-3 py-2.5 text-fila';

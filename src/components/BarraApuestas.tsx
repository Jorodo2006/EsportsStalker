// Barra de arriba de Partidos con «Tus apuestas» y las apuestas favoritas plegadas (desde el 31-12-2026, decisión de Hugo: abiertas
// ocupaban media pantalla en el móvil y tapaban los partidos). Plegadas dicen cuántas hay y cómo van (las que se juegan y las que van
// bien, o cuándo empieza la próxima); al pulsar una se abre su lista debajo, una sola a la vez, y se recuerda cuál. Desde 1400 px las
// favoritas van en la columna derecha (SavedPicksPanel) y aquí sólo sale «Tus apuestas».
import { useState, type ReactNode } from 'react';
import { ChevronDown, Star, Wallet } from 'lucide-react';
import { cn } from '@/lib/format';
import { madridDay } from '@/lib/route';
import { useMedia } from '@/lib/use-media';
import { useMember } from './AuthGate';
import { MyBetsList, useMyBets } from './MyBetsLive';
import { SavedList, useSavedShown } from './SavedPicks';
import { panelCls } from './ui';

type Lista = 'bets' | 'saved';
const KEY = 'barra-apuestas';
function load(): Lista | null {
  try { const v = localStorage.getItem(KEY); return v === 'bets' || v === 'saved' ? v : null; } catch { return null; }
}

function cuando(iso: string) {
  const d = new Date(iso), time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
  return madridDay(new Date().toISOString()) === madridDay(iso) ? `hoy ${time}` : `${d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' })} ${time}`;
}

// Lo que se lee sin abrirla: las que se juegan ahora (y cuántas van bien) o, si no hay ninguna, cuándo empieza la próxima
function resumen(live: number, good: number, next: string | null): ReactNode {
  if (live) return <><span className="text-directo">{live} en juego</span>{good > 0 && <span className="text-emerald-400"> · {good} {good === 1 ? 'va' : 'van'} bien</span>}</>;
  if (next) return <span className="text-zinc-400">La próxima, {cuando(next)}</span>;
  return <span className="text-zinc-500">Esperando el resultado</span>;
}

// favoritas: falso en LoL, que no tiene recomendaciones
export function BarraApuestas({ favoritas = true }: { favoritas?: boolean }) {
  const member = useMember();
  const wide = useMedia('(min-width: 1400px)');
  const bets = useMyBets();
  const saved = useSavedShown();
  const [open, setOpen] = useState<Lista | null>(load);
  if (!member) return null;
  const conBets = bets.list.length > 0;
  const conFav = favoritas && !wide && saved.shown.length > 0;
  if (!conBets && !conFav) return null;
  const abierta = open === 'bets' && conBets ? 'bets' : open === 'saved' && conFav ? 'saved' : null;
  const toggle = (k: Lista) => {
    const n = abierta === k ? null : k;
    setOpen(n);
    try { localStorage.setItem(KEY, n ?? ''); } catch { /* sin almacenamiento se pliega al volver */ }
  };
  return (
    <div className={cn(panelCls, 'overflow-hidden')}>
      <div className="flex divide-x divide-white/[.06]">
        {conBets && <Lado icon={<Wallet size={16} />} label="Tus apuestas" short="Apuestas" n={bets.list.length} note={resumen(bets.live, bets.good, bets.next)}
          on={abierta === 'bets'} controls="barra-tus-apuestas" onClick={() => toggle('bets')} />}
        {conFav && <Lado icon={<Star size={16} fill="currentColor" className="text-amber-400" />} label="Favoritas" n={saved.shown.length}
          note={resumen(saved.live, 0, saved.next)} on={abierta === 'saved'} controls="barra-favoritas" onClick={() => toggle('saved')} />}
      </div>
      {abierta === 'bets' && <div id="barra-tus-apuestas" className="border-t border-white/[.06]"><MyBetsList data={bets} /></div>}
      {abierta === 'saved' && <div id="barra-favoritas" className="border-t border-white/[.06]"><SavedList data={saved} /></div>}
    </div>
  );
}

// short: el nombre en el teléfono, donde «Tus apuestas» no cabe con su número al lado de las favoritas
function Lado({ icon, label, short, n, note, on, controls, onClick }: { icon: ReactNode; label: string; short?: string; n: number; note: ReactNode; on: boolean; controls: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={on} aria-controls={controls}
      className={cn('group flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2.5 text-left transition hover:bg-white/[.04] sm:gap-3 sm:px-4', on && 'bg-white/[.03]')}>
      <span className="shrink-0 text-zinc-400" aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-zinc-50">{short ? <><span className="sm:hidden">{short}</span><span className="max-sm:hidden">{label}</span></> : label} <span className="font-normal text-zinc-500 tnum">{n}</span></span>
        <span className="block truncate text-xs tnum">{note}</span>
      </span>
      <ChevronDown size={15} aria-hidden="true" className={cn('shrink-0 text-zinc-500 transition group-hover:text-zinc-200', on && 'rotate-180')} />
    </button>
  );
}

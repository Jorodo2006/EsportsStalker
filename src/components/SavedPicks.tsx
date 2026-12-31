// Apuestas favoritas: la estrella de las recomendaciones de los cuatro deportes y de cada selección del plan las guarda en el ajuste
// de usuario `savedPicks` (cleanSavedPicks de server/services/bets/store.js), así que son las mismas en el móvil y en el ordenador.
// Salen en «Apuestas favoritas» (columna derecha desde 1400 px; por debajo, plegadas en la barra de arriba de Partidos, BarraApuestas.tsx) con su partido en directo, como
// «Tus apuestas» (useRefSnaps), y se quitan solas al acabar su partido. Guardan lo que se vio (cuota y casa): para apostar se abre
// el partido y se coge la cuota de ahora, que puede haber cambiado
import { useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { playerOf, trackOf } from '@/lib/bet-track';
import { focusPlayer } from '@/lib/focus-player';
import { cn, odd } from '@/lib/format';
import type { PlanPick } from '@/lib/plan';
import { madridDay } from '@/lib/route';
import type { SavedPick, Settings } from '@/lib/types';
import { askLogin, useMember } from './AuthGate';
import { TrackBar, useRefSnaps, type Snap } from './MyBetsLive';
import { PickAvatar } from './PickParts';
import { Card } from './ui';
import { BookTag } from './BookIcon';

const KEY = ['settings', true];

export function useSavedPicks() {
  const { settings } = useApp();
  const qc = useQueryClient();
  const list = settings?.savedPicks ?? [];
  // Como los favoritos: se pinta al momento y, si el servidor falla, se vuelve a lo que había. Sin cuenta, primero entrar
  const save = async (next: SavedPick[]) => {
    if (!qc.getQueryData(['me'])) { askLogin({ mode: 'register', why: 'Para guardar tus apuestas favoritas hace falta una cuenta.' }); return; }
    const before = qc.getQueryData<Settings>(KEY);
    if (before) qc.setQueryData<Settings>(KEY, { ...before, savedPicks: next });
    try { qc.setQueryData(KEY, await window.api.settings.set({ savedPicks: next })); }
    catch { if (before) qc.setQueryData(KEY, before); }
  };
  const isSaved = (id: string) => list.some(x => x.id === id);
  return {
    list, isSaved,
    toggle: (p: PlanPick) => save(isSaved(p.id) ? list.filter(x => x.id !== p.id) : [...list, { ...p, savedAt: new Date().toISOString() }]),
    remove: (id: string) => save(list.filter(x => x.id !== id))
  };
}

// La estrella de una apuesta: guardarla en las favoritas o quitarla. pick: la línea en la forma del plan (plan-sources.ts), con su
// partido (ref) para seguirla en directo y su cara. Del alto de la cuota (PickOdd), para ir a su lado
export function SaveStar({ pick, className }: { pick: PlanPick; className?: string }) {
  const { isSaved, toggle } = useSavedPicks();
  const on = isSaved(pick.id);
  const label = on ? 'Quitar de tus apuestas favoritas' : 'Guardar en tus apuestas favoritas';
  return (
    <button type="button" onClick={e => { e.stopPropagation(); toggle(pick); }} aria-pressed={on} title={label} aria-label={`${label}: ${pick.title}`}
      className={cn('grid h-10 w-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-zinc-800', on ? 'text-amber-400' : 'text-zinc-500 hover:text-zinc-200', className)}>
      <Star size={16} fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

// Hasta que acaba su partido y, si no se llega a saber (su deporte no lo da o no tiene partido), 12 h después de empezar
const AFTER = 12 * 3600e3;
const idOf = (x: SavedPick) => x.ref?.match ?? x.match.slice(x.sport.length + 1);
function whenOf(iso: string) {
  const d = new Date(iso), time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
  return madridDay(new Date().toISOString()) === madridDay(iso) ? `Hoy ${time}` : `${d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' })} ${time}`;
}

export type SavedShown = ReturnType<typeof useSavedShown>;

// Las que se siguen enseñando (hasta que acaba su partido), primero las que se juegan, con lo que necesita la barra plegada:
// cuántas se juegan ahora y cuándo empieza la próxima
export function useSavedShown() {
  const { list, remove } = useSavedPicks();
  const snapOf = useRefSnaps(list.map(x => x.ref));
  const now = Date.now();
  const live = (x: SavedPick) => snapOf(x.ref)?.live.state === 'in';
  const shown = list.filter(x => +new Date(x.start) > now - AFTER && snapOf(x.ref)?.live.state !== 'post')
    .sort((a, b) => Number(live(b)) - Number(live(a)) || +new Date(a.start) - +new Date(b.start));
  const next = shown.filter(x => +new Date(x.start) > now).map(x => x.start).sort()[0] ?? null;
  return { shown, snapOf, remove, live: shown.filter(live).length, next };
}

// En la columna derecha (desde 1400 px), con una línea que explica cómo se guardan si aún no hay ninguna. Por debajo de 1400 px
// van en la barra de arriba de Partidos (BarraApuestas.tsx)
export function SavedPicksPanel() {
  const member = useMember();
  const data = useSavedShown();
  if (!member) return null;
  if (!data.shown.length) {
    return (
      <Card title="Apuestas favoritas">
        <p className="text-xs leading-5 text-zinc-500">Pulsa la estrella de una recomendación o de una selección del plan y te sale aquí hasta que acabe su partido.</p>
      </Card>
    );
  }
  return (
    <Card title={<>Apuestas favoritas <span className="text-sm font-normal text-zinc-500 tnum">{data.shown.length}</span></>}>
      <div className="-mx-5 -my-3"><SavedList data={data} /></div>
    </Card>
  );
}

export function SavedList({ data }: { data: SavedShown }) {
  const { openGame } = useApp();
  const { shown, snapOf, remove } = data;
  // Como «Tus apuestas»: una línea de jugador de baloncesto abre sus estadísticas en el partido
  const open = (x: SavedPick) => {
    const who = x.ref && playerOf(x.ref);
    if (who && x.sport === 'basket') focusPlayer(idOf(x), who);
    openGame(idOf(x), madridDay(x.start), x.sport);
  };
  return (
    <div className="divide-y divide-zinc-800/60">
      {shown.map(x => <SavedRow key={x.id} x={x} snap={snapOf(x.ref)} onOpen={() => open(x)} onRemove={() => remove(x.id)} />)}
    </div>
  );
}

const MOOD = { good: 'text-emerald-400', bad: 'text-rose-300', even: 'text-zinc-300' } as const;

function SavedRow({ x, snap, onOpen, onRemove }: { x: SavedPick; snap: Snap | null; onOpen: () => void; onRemove: () => void }) {
  const t = x.ref ? trackOf(x.ref, snap?.live, x.selection ?? x.title) : null;
  const state = snap?.live.state;
  return (
    <div className="px-5 py-2.5 transition hover:bg-zinc-800/30">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onOpen} title="Abrir el partido" className="group flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left">
          <PickAvatar {...x.face} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[13px] font-semibold leading-[17px] text-zinc-50 transition group-hover:text-amber-300">{x.title}</span>
            <span className="mt-0.5 block truncate text-[11px] text-zinc-500">{snap?.label ?? x.event}</span>
            <span className="block truncate text-[11px] tnum">
              {state === 'in' ? <span className="text-rose-300">{snap?.status || 'En juego'}</span> : <span className="text-zinc-400">{whenOf(x.start)}</span>}
              <span className="text-zinc-500" title="La cuota y la casa de cuando la guardaste: al abrir el partido sale la de ahora"> · {odd(x.price)}{x.book ? <> <BookTag name={x.book} size={11} className="align-middle" /></> : ''}</span>
            </span>
          </span>
        </button>
        <button type="button" onClick={onRemove} title="Quitar de tus apuestas favoritas" aria-label={`Quitar de tus apuestas favoritas: ${x.title}`}
          className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-amber-400 transition hover:bg-zinc-800">
          <Star size={15} fill="currentColor" />
        </button>
      </div>
      {t?.kind === 'bar' && <div className="mt-1.5 pl-[50px]"><TrackBar t={t} /></div>}
      {t?.kind === 'lead' && <p className={cn('mt-1 pl-[50px] text-xs font-medium', MOOD[t.mood])}>{t.text}</p>}
    </div>
  );
}

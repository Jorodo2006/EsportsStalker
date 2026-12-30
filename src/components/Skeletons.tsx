// Los huecos mientras se baja una pantalla o sus datos: la misma forma y las mismas medidas que lo que va a salir, para que nada salte al
// llegar. Las medidas salen de las pantallas de verdad; si cambia la cabecera o los filtros de una, cámbialas aquí
import type { ReactNode } from 'react';
import { cn } from '@/lib/format';
import type { View } from '@/lib/route';
import type { Sport } from '@/lib/types';

const Bar = ({ className }: { className?: string }) => <span aria-hidden className={cn('block shrink-0 rounded-md bg-zinc-900', className)} />;
const Box = ({ className, children }: { className?: string; children?: ReactNode }) => <div aria-hidden className={cn('rounded-xl border border-zinc-800 bg-surface', className)}>{children}</div>;
const times = (n: number) => Array.from({ length: n }, (_, i) => i);
// role=status: los lectores de pantalla dicen que está cargando, que a la vista lo dice la forma
const Wait = ({ children, className }: { children: ReactNode; className?: string }) => <div role="status" className={className}><span className="sr-only">Cargando…</span>{children}</div>;

// Filas de una tabla o una clasificación
export function RowsSkeleton({ rows = 12, height = 'h-[53px]' }: { rows?: number; height?: string }) {
  return (
    <Wait><Box className="overflow-hidden">
      <div className="h-9 border-b border-zinc-800" />
      {times(rows).map(i => (
        <div key={i} className={cn('flex items-center gap-3 border-b border-zinc-800/60 px-4 last:border-0', height)}>
          <Bar className="h-3 w-4 bg-zinc-800" /><Bar className="h-7 w-7 rounded-full bg-zinc-800" />
          <span className="min-w-0 flex-1"><Bar className={cn('h-3 bg-zinc-800', i % 3 ? 'w-32' : 'w-40')} /></span><Bar className="h-3 w-12 bg-zinc-800" />
        </div>
      ))}
    </Box></Wait>
  );
}

// Los partidos de un día, sin la cabecera: baloncesto con el destacado a lo ancho; tenis, un panel de filas por torneo; esports, la cabecera
// de la liga y sus tarjetas de dos en dos; los demás, tarjetas
export function GamesSkeleton({ app }: { app: Sport }) {
  const head = <div className="flex h-8 items-center gap-2.5"><Bar className="h-5 w-5 rounded" /><Bar className="h-3.5 w-28" /></div>;
  if (app === 'basket') return (
    <Wait className="flex flex-col gap-3">
      {head}
      <Bar className="h-[220px] rounded-[14px] sm:h-[244px]" /><Bar className="h-[52px] rounded-[10px]" />
      <div className="mt-3 grid gap-5 md:grid-cols-2">{times(2).map(i => <Bar key={i} className="h-[180px] rounded-[14px]" />)}</div>
    </Wait>
  );
  if (app === 'tennis') return (
    <Wait className="flex flex-col gap-3">{times(2).map(k => (
      <Box key={k} className="overflow-hidden rounded-[14px]">
        <Bar className="h-[60px] rounded-none border-b-[3px] border-zinc-800" /><div className="flex h-9 items-center px-4"><Bar className="h-3 w-24 bg-zinc-800" /></div>
        {times(k ? 2 : 3).map(i => <div key={i} className="flex h-[89px] flex-col justify-center gap-4 px-4"><Bar className="h-3.5 w-40 bg-zinc-800" /><Bar className="h-3.5 w-32 bg-zinc-800" /></div>)}
      </Box>
    ))}</Wait>
  );
  if (app === 'lol') return (
    <Wait className="@container overflow-hidden rounded-[14px]">
      <Bar className="h-[58px] rounded-none @[760px]:h-16" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(320px,50%_-_7px)),1fr))] gap-3.5 pt-3.5">{times(4).map(i => <Bar key={i} className="h-[182px] rounded-xl lg:h-[194px]" />)}</div>
    </Wait>
  );
  if (app === 'football') return (
    <Wait className="flex flex-col gap-3.5"><Bar className="h-[60px] rounded-[14px]" /><div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(320px,50%_-_8px)),1fr))] gap-3.5">{times(6).map(i => <Bar key={i} className="h-[176px] rounded-[10px] lg:h-[196px]" />)}</div></Wait>
  );
  return (
    <Wait className="flex flex-col gap-3">
      {head}
      <div className="grid gap-3 sm:grid-cols-2">
        {times(6).map(i => (
          <Box key={i} className="flex h-[172px] flex-col gap-4 p-4">
            <Bar className="h-3 w-24 bg-zinc-800" />
            {['w-36', 'w-28'].map(w => <span key={w} className="flex items-center gap-3"><Bar className="h-6 w-6 rounded-full bg-zinc-800" /><Bar className={cn('h-3 bg-zinc-800', w)} /></span>)}
            <Bar className="mt-auto h-9 w-full bg-zinc-800/70" />
          </Box>
        ))}
      </div>
    </Wait>
  );
}

const SPORT: Record<Sport, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'Partidos' };
// noPhone: la explicación no sale en el teléfono (el Plan)
const Title = ({ text, lines = 1, noPhone }: { text: string; lines?: number; noPhone?: boolean }) => (
  <div className="min-w-0">
    <p className="text-2xl font-semibold tracking-tight">{text}</p>
    <span className={cn('mt-1 block', noPhone && 'max-sm:hidden')}>{times(lines).map(i => <span key={i} className={cn('flex h-5 items-center', i > 0 && 'sm:hidden')}><Bar className={i && i === lines - 1 ? 'h-3 w-32' : 'h-3 w-52 max-w-full'} /></span>)}</span>
  </div>
);

// La lista de partidos entera: título, Partidos / Recomendaciones / Noticias, la tira de días y los filtros
export function ListSkeleton({ app }: { app: Sport }) {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {app === 'lol' ? <><Title text={SPORT.lol} /><Bar className="h-[38px] w-[343px] max-w-full rounded-lg sm:h-[34px]" /></> : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
          <Title text={SPORT[app]} /><Bar className={cn('w-full rounded-lg sm:h-10', app === 'tennis' ? 'h-11 sm:w-[300px]' : 'h-[52px] sm:w-[409px]')} />
        </div>
      )}
      <div className="flex flex-col gap-3 py-2 lg:gap-5 lg:py-0">
        <div className="flex h-9 items-center gap-2"><Bar className="h-9 w-9" /><span className="flex min-w-0 flex-1 gap-1 overflow-hidden">{times(7).map(i => <Bar key={i} className={cn('h-9 w-[74px]', i !== 3 && 'opacity-40')} />)}</span><Bar className="h-9 w-9" /></div>
        <div className="flex h-9 gap-1.5 overflow-hidden lg:h-8">{[64, 88, 92, 100].map(w => <span key={w} style={{ width: w }} className="block h-full shrink-0 rounded-md bg-zinc-900" />)}</div>
      </div>
      <Bar className={cn('w-24 lg:hidden', app === 'basket' ? 'h-[38px]' : 'h-8')} />
      {app === 'basket' && <div className="-mt-2 flex h-[60px] flex-col justify-around py-1 sm:h-5"><Bar className="h-3 w-full max-w-[640px]" /><Bar className="h-3 w-full sm:hidden" /><Bar className="h-3 w-40 sm:hidden" /></div>}
      <GamesSkeleton app={app} />
    </div>
  );
}

// La ficha de un partido: volver, la cabecera con los dos equipos, las pestañas y lo de debajo. children: SheetScroll, donde haga falta
// Baloncesto, tenis y esports: el marcador, el cartel o la tarjeta grande, cuyo alto depende del ancho de su caja, y las pestañas segmentadas
const HEAD: Partial<Record<Sport, string>> = { basket: 'h-[220px] @[760px]:h-[244px]', tennis: 'h-[235px] @[560px]:h-[287px]', lol: 'h-[196px] @[600px]:h-[236px]' };
export function MatchSkeleton({ app, children }: { app: Sport; children?: ReactNode }) {
  const head = HEAD[app];
  return (
    <Wait className={cn('flex min-w-0 flex-col', head ? 'gap-4' : 'gap-3')}>
      {children}
      {head ? <div className="flex h-10 items-center justify-between"><Bar className="h-4 w-24" /><Bar className="h-8 w-10 sm:w-[94px]" /></div> : <div className="flex h-5 items-center"><Bar className="h-3.5 w-32" /></div>}
      {head ? <div className="@container"><Bar className={cn('vt-partido rounded-[14px]', head)} /></div> : <Bar className={cn('vt-partido', app === 'football' ? 'h-[379px] rounded-[14px] sm:h-[387px]' : 'h-[290px] rounded-xl')} />}
      {head && <Bar className="h-[54px] rounded-xl" />}
      {app === 'basket' && <Bar className="h-9 w-52 rounded-lg sm:h-8" />}
      <Bar className="h-[130px] rounded-xl" /><Bar className="h-[420px] rounded-xl" />
    </Wait>
  );
}

const Panels = ({ heights }: { heights: number[] }) => <Wait className="flex flex-col gap-4">{heights.map((h, i) => <div key={i} aria-hidden className="rounded-xl border border-zinc-800 bg-surface" style={{ height: h }}><div className="p-5"><Bar className="h-3.5 w-32 bg-zinc-800" /></div></div>)}</Wait>;

// El título de cada pantalla y cuántas líneas ocupa su explicación en el móvil
const TITLES: Partial<Record<View, [string, number]>> = {
  bets: ['Mis apuestas', 1], plan: ['Plan', 2], surebets: ['Surebets', 2], ranking: ['Ranking', 2], friends: ['Amigos', 2], account: ['Tu cuenta', 2],
  settings: ['Ajustes', 2], admin: ['Administración', 4], telegram: ['Telegram', 2]
};
const SECOND: Record<Sport, [string, number]> = { lol: ['Jugadores y equipos', 1], basket: ['Jugadores', 2], tennis: ['Rankings', 3], football: ['Clasificaciones', 2], mma: ['Luchadores', 3] };
const LEGAL: Record<string, string> = { privacidad: 'Privacidad', cookies: 'Cookies' };

// El hueco de cada pantalla
export function PageSkeleton({ view, app, match, param }: { view: View; app: Sport; match?: boolean; param?: string }) {
  if (view === 'matches') return match ? <MatchSkeleton app={app} /> : <ListSkeleton app={app} />;
  const [text, lines] = view === 'players' ? SECOND[app] : view === 'legal' ? [LEGAL[param ?? ''] ?? 'Aviso legal', 1]
    : view === 'surebets' && param === 'bet365' ? ['Bet365 paga más', 2] : view === 'surebets' && param === 'lineas' ? ['Líneas raras', 2] : TITLES[view] ?? ['', 1];
  const table = view === 'players' && app !== 'lol', narrow = view === 'players' && (app === 'tennis' || app === 'mma');
  return (
    <div className={cn(narrow && 'mx-auto max-w-4xl')}>
      <div className={cn('mb-6 flex flex-col gap-4', view === 'plan' && 'max-xl:mb-4')}>
        <Title text={text as string} lines={lines as number} noPhone={view === 'plan'} />
        {view === 'players' && app !== 'football' && <div className="flex flex-wrap gap-2"><Bar className="h-10 w-36 rounded-lg sm:h-9" /><Bar className="h-10 w-64 max-w-full sm:h-9" /></div>}
        {view === 'bets' && <Bar className="h-[124px] w-full sm:h-9 sm:w-[749px] sm:max-w-full" />}
      </div>
      {view === 'players' && app === 'football' && <div className="mb-4 flex flex-col gap-4 pt-4"><Bar className="h-9 rounded-lg sm:h-8" /><Bar className="h-[204px] opacity-60 sm:h-[70px]" /></div>}
      {!table && view !== 'account' && view !== 'settings' && view !== 'friends' && view !== 'plan' && view !== 'players' && <Bar className="-mt-2 mb-5 h-9 w-60 max-w-full rounded-lg sm:h-8" />}
      {table ? <RowsSkeleton height={app === 'football' ? 'h-[36.5px]' : undefined} /> : view === 'players' ? null
        : view === 'plan' ? (
          <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)] xl:gap-5">
            <Wait className="flex flex-col"><div aria-hidden className="h-[325px] rounded-xl border border-zinc-800 bg-surface xl:h-[420px]"><div className="p-5"><Bar className="h-3.5 w-32 bg-zinc-800" /></div></div></Wait>
            <Panels heights={[260]} />
          </div>
        )
        : view === 'friends' ? <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]"><Panels heights={[420]} /><Panels heights={[260]} /></div>
          : <Panels heights={view === 'legal' ? [900] : view === 'bets' ? [260, 300] : [190, 230, 260]} />}
    </div>
  );
}

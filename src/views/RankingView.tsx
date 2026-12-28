// Ranking de apostadores (/ranking) y el perfil público de cada uno (/ranking/<usuario>), de server/services/bets/ranking.js. Se ve
// sin cuenta. Sólo perfiles públicos (PublicProfile.tsx) y sólo apuestas comprobadas: apuntadas antes de la hora del partido,
// resueltas solas por la app y sin cambios después de empezar. Cada apuesta cuenta 1 unidad (stake plano): no sale dinero de nadie
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { STATUS_LABEL, STATUS_TONE, cn, odd, pct, units } from '@/lib/format';
import type { PublicBet, RankingList, RankingPeriod, RankingRow, RankingSort, RankingStats } from '@/lib/types';
import { askLogin, useUser } from '@/components/AuthGate';
import { usePublicProfile } from '@/components/PublicProfile';
import { Badge, Button, Empty, ErrorBox, Loading, PageHeader, panelCls, Stat, Tabs } from '@/components/ui';
import '@/views/basket/moderno.css';
import '@/views/paginas.css';

const PERIODS: { value: RankingPeriod; label: string }[] = [{ value: '30', label: '30 días' }, { value: '90', label: '3 meses' }, { value: 'all', label: 'Siempre' }];
const PERIOD_TEXT: Record<RankingPeriod, string> = { '30': 'en los últimos 30 días', '90': 'en los últimos 3 meses', all: 'desde siempre' };
const SPORT: Record<string, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'Esports', mix: 'Combinadas de varios' };
const PERIOD_KEY = 'ranking-period';

const tone = (v: number) => (v > 0 ? 'text-emerald-400' : v < 0 ? 'text-rose-300' : 'text-zinc-300');
const signedPct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${pct(Math.abs(v))}`;

export default function RankingView() {
  const { viewParam } = useApp();
  return <div className="bk-moderno pg">{viewParam ? <Profile name={viewParam} /> : <Board />}</div>;
}

// La inicial del nombre en un círculo; los tres primeros, con el borde del acento
function Avatar({ name, size = 32, top }: { name: string; size?: number; top?: boolean }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      className={cn('grid shrink-0 place-items-center rounded-full bg-zinc-800 font-semibold uppercase text-zinc-200', top && 'ring-2 ring-amber-400/70')}>
      {name.slice(0, 1)}
    </span>
  );
}

function Board() {
  const [period, setPeriodState] = useState<RankingPeriod>(() => {
    try { const v = localStorage.getItem(PERIOD_KEY); return v === '90' || v === 'all' ? v : '30'; } catch { return '30'; }
  });
  const setPeriod = (v: RankingPeriod) => { setPeriodState(v); try { localStorage.setItem(PERIOD_KEY, v); } catch { /* sin almacenamiento */ } };
  const [sort, setSort] = useState<RankingSort>('units');
  const q = useQuery({ queryKey: ['ranking', period, sort], queryFn: () => window.api.ranking.list(period, sort), staleTime: 60e3, placeholderData: p => p });
  const rows = q.data?.rows ?? [];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Ranking" subtitle="Quién gana más apostando en Sharpex. Sin dinero: cada apuesta cuenta como una unidad." />
      <div className="-mt-3 flex flex-wrap items-center gap-2">
        <Tabs value={period} onChange={setPeriod} items={PERIODS} />
        <Tabs value={sort} onChange={setSort} items={[{ value: 'units', label: 'Por unidades' }, { value: 'yield', label: 'Por yield' }]} />
      </div>
      {q.data && <You data={q.data} />}
      {q.isLoading ? <Loading label="Calculando el ranking…" /> : q.error ? <ErrorBox error={q.error} /> : !rows.length ? (
        <Empty>
          <span>Nadie llega todavía a {q.data?.min ?? 10} apuestas comprobadas {PERIOD_TEXT[period]}.</span>
          <span className="mt-1 block text-xs text-zinc-500">Apunta tus apuestas en Sharpex antes de que empiece el partido y haz público tu perfil para salir.</span>
        </Empty>
      ) : <Table rows={rows} sort={sort} />}
      <HowItCounts min={q.data?.min ?? 10} />
    </div>
  );
}

// Cómo va quien mira: sin cuenta, que entre; con el perfil privado, que lo haga público; si no llega al mínimo, cuánto le falta
function You({ data }: { data: RankingList }) {
  const { go } = useApp();
  const user = useUser().data;
  const { set, busy } = usePublicProfile();
  const box = cn(panelCls, 'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm');
  const me = data.me;
  if (!user || !me) return (
    <div className={box}>
      <span className="text-zinc-300">¿Quieres salir aquí? Apunta tus apuestas en Sharpex y haz público tu perfil.</span>
      <Button size="sm" onClick={() => askLogin({ mode: 'register', why: 'Para salir en el ranking hace falta una cuenta.' })}>Crear una cuenta</Button>
    </div>
  );
  const left = Math.max(0, data.min - me.n);
  return (
    <div className={box}>
      <span className="min-w-0 text-zinc-300">
        {!me.public ? <>Tu perfil es <b className="text-zinc-100">privado</b>: no sales en el ranking.{me.n ? <> Llevas <span className="tnum">{me.n}</span> apuestas comprobadas {PERIOD_TEXT[data.period]}, con <b className={cn('tnum', tone(me.units))}>{units(me.units)}</b>.</> : ''}</>
          : me.pos ? <>Vas <b className="text-zinc-100 tnum">{me.pos}.º</b> con <b className={cn('tnum', tone(me.units))}>{units(me.units)}</b> y un yield de <b className={cn('tnum', tone(me.yield))}>{signedPct(me.yield)}</b> {PERIOD_TEXT[data.period]}.</>
            : <>Llevas <span className="tnum">{me.n}</span> {me.n === 1 ? 'apuesta comprobada' : 'apuestas comprobadas'} {PERIOD_TEXT[data.period]}: te {left === 1 ? 'falta 1' : `faltan ${left}`} para salir.</>}
      </span>
      <span className="flex shrink-0 gap-2">
        {!me.public && <Button size="sm" disabled={busy} onClick={() => set(true)}>Hacer público mi perfil</Button>}
        <Button size="sm" variant="secondary" onClick={() => go('ranking', user.username)}>{me.public ? 'Ver mi perfil' : 'Ver cómo quedaría'}</Button>
      </span>
    </div>
  );
}

const COLS = 'grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[36px_minmax(0,1fr)_96px_80px_76px_76px_76px]';

function Table({ rows, sort }: { rows: RankingRow[]; sort: RankingSort }) {
  const { go } = useApp();
  const head = (on: boolean) => cn('text-right text-xs font-medium', on ? 'text-amber-300' : 'text-zinc-500');
  return (
    <section className={cn(panelCls, 'overflow-hidden')}>
      <div className={cn(COLS, 'hidden border-b border-zinc-800/70 px-4 py-2.5 sm:grid')}>
        <span className="text-xs font-medium text-zinc-500">#</span>
        <span className="text-xs font-medium text-zinc-500">Apostador</span>
        <span className={head(sort === 'units')}>Unidades</span>
        <span className={head(sort === 'yield')}>Yield</span>
        <span className={head(false)}>Apuestas</span>
        <span className={head(false)}>Acierto</span>
        <span className={head(false)}>Cuota media</span>
      </div>
      <ol className="divide-y divide-zinc-800/60">
        {rows.map(r => (
          <li key={r.username}>
            <button type="button" onClick={() => go('ranking', r.username)} title={`Ver el perfil de ${r.username}`}
              className={cn(COLS, 'w-full cursor-pointer px-4 py-3 text-left transition hover:bg-zinc-800/40', r.me && 'bg-amber-400/[0.06]')}>
              <span className={cn('font-score text-[15px] font-semibold tnum', r.pos <= 3 ? 'text-amber-300' : 'text-zinc-500')}>{r.pos}</span>
              <span className="flex min-w-0 items-center gap-2.5">
                <Avatar name={r.username} top={r.pos <= 3} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-zinc-50">{r.username}{r.me && <span className="ml-1.5 text-xs font-normal text-amber-300">tú</span>}</span>
                  <span className="block truncate text-xs text-zinc-500 tnum sm:hidden">{r.n} apuestas · acierto {pct(r.hit)}</span>
                </span>
              </span>
              <span className="text-right sm:contents">
                <span className={cn('block font-score text-[15px] font-semibold tnum sm:text-right', tone(r.units), sort === 'yield' && 'max-sm:hidden')}>{units(r.units)}</span>
                <span className={cn('block text-xs tnum sm:text-right sm:text-[13px]', tone(r.yield), sort === 'yield' ? 'max-sm:font-score max-sm:text-[15px] max-sm:font-semibold' : '')}>
                  <span className="sm:hidden">{sort === 'yield' ? '' : 'yield '}</span>{signedPct(r.yield)}
                </span>
                <span className="hidden text-right text-[13px] text-zinc-300 tnum sm:block">{r.n}</span>
                <span className="hidden text-right text-[13px] text-zinc-300 tnum sm:block">{pct(r.hit)}</span>
                <span className="hidden text-right text-[13px] text-zinc-300 tnum sm:block">{odd(r.odds)}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HowItCounts({ min }: { min: number }) {
  return (
    <section className="flex flex-col gap-1.5 text-xs leading-5 text-zinc-500">
      <h2 className="text-[13px] font-medium text-zinc-300">Cómo se cuenta</h2>
      <p>
        Sólo cuentan las <b className="font-medium text-zinc-400">apuestas comprobadas</b>: apuntadas en Sharpex antes de la hora del partido, resueltas
        solas por la app y sin cambios después de empezar. Las que se marcan a mano, las importadas y las que se cambian cuando ya se juega no cuentan.
      </p>
      <p>
        Cada apuesta cuenta como 1 unidad apostada, sea cual sea su importe: las unidades son lo que se habría ganado apostando 1 u a cada una, y el
        yield, esas unidades entre las apuestas. Así nadie sube por apostar más y no se ve el dinero de nadie.
      </p>
      <p>Para salir hacen falta {min} apuestas comprobadas en el periodo, que va por la fecha del partido. Sale quien ha hecho público su perfil en Tu cuenta.</p>
    </section>
  );
}

// ---------- Perfil público ----------

const monthYear = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' }).replace('.', '');

function Profile({ name }: { name: string }) {
  const { go } = useApp();
  const q = useQuery({ queryKey: ['ranking', 'u', name], queryFn: () => window.api.ranking.profile(name), staleTime: 60e3, retry: false });
  const { on, busy, set } = usePublicProfile();
  const p = q.data;
  const back = (
    <button type="button" onClick={() => go('ranking')} className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-sm text-zinc-400 transition hover:text-zinc-100">
      <ArrowLeft size={15} />Ranking
    </button>
  );
  if (q.isLoading) return <div className="flex flex-col gap-4">{back}<Loading label="Cargando el perfil…" /></div>;
  if (q.error || !p) return <div className="flex flex-col gap-4">{back}<ErrorBox error={q.error ?? new Error('Este perfil no existe o es privado')} /></div>;
  return (
    <div className="flex flex-col gap-5">
      {back}
      <header className="flex flex-wrap items-center gap-4">
        <Avatar name={p.username} size={56} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{p.username}</h1>
          <p className="text-sm text-zinc-400">En Sharpex desde {monthYear(p.since)}</p>
        </div>
        {p.own && (
          <div className="flex items-center gap-2">
            <Badge tone={p.public ? 'success' : 'neutral'}>{p.public ? 'Público' : 'Privado: sólo lo ves tú'}</Badge>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => set(!on)}>{on ? 'Hacerlo privado' : 'Hacerlo público'}</Button>
          </div>
        )}
      </header>

      <Numbers all={p.all} last30={p.last30} min={p.min} />

      {p.sports.length > 1 && (
        <section className={cn(panelCls, 'overflow-hidden')}>
          <h2 className="border-b border-zinc-800/70 px-4 py-2.5 text-sm font-semibold text-zinc-100">Por deporte</h2>
          <ul className="divide-y divide-zinc-800/60">
            {p.sports.map(s => (
              <li key={s.sport} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-4 px-4 py-2.5 text-[13px] sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]">
                <span className="truncate text-zinc-100">{SPORT[s.sport] ?? s.sport}</span>
                <span className="hidden text-right text-zinc-400 tnum sm:block">{s.n} apuestas</span>
                <span className={cn('text-right font-semibold tnum', tone(s.units))}>{units(s.units)}</span>
                <span className={cn('text-right tnum', tone(s.yield))}>{signedPct(s.yield)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={cn(panelCls, 'overflow-hidden')}>
        <h2 className="border-b border-zinc-800/70 px-4 py-2.5 text-sm font-semibold text-zinc-100">Últimas apuestas comprobadas</h2>
        {!p.bets.length ? <p className="px-4 py-4 text-sm text-zinc-500">Todavía no tiene ninguna.</p> : (
          <ul className="divide-y divide-zinc-800/60">{p.bets.map((b, i) => <BetRow key={i} b={b} />)}</ul>
        )}
      </section>
      <p className="text-xs text-zinc-500">Sin importes: el resultado de cada apuesta va en unidades, como si se hubiera apostado 1 u.</p>
    </div>
  );
}

function Numbers({ all, last30, min }: { all: RankingStats; last30: RankingStats; min: number }) {
  const thin = all.n < min;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Unidades" value={units(all.units)} valueClass={tone(all.units)} sub={<>30 días: <span className={cn('tnum', tone(last30.units))}>{units(last30.units)}</span></>} />
      <Stat label="Yield" value={signedPct(all.yield)} valueClass={tone(all.yield)} sub={<>30 días: <span className={cn('tnum', tone(last30.yield))}>{signedPct(last30.yield)}</span></>} />
      <Stat label="Acierto" value={pct(all.hit)} sub={<>cuota media {odd(all.odds)}</>} />
      <Stat label="Apuestas" value={all.n} sub={thin ? `le faltan ${min - all.n} para el ranking` : `${last30.n} en 30 días`} />
    </div>
  );
}

function BetRow({ b }: { b: PublicBet }) {
  const combo = b.legs.length > 1;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-2.5">
      <div className="min-w-0">
        <div className="text-xs text-zinc-500">{[shortDay(b.at), SPORT[b.sport] ?? b.sport, b.league].filter(Boolean).join(' · ')}</div>
        {combo ? (
          <>
            <div className="text-[13px] font-semibold text-zinc-100">Combinada de {b.legs.length}</div>
            <ul className="mt-0.5 flex flex-col gap-0.5">
              {b.legs.map((l, i) => (
                <li key={i} className="truncate text-xs text-zinc-400">
                  <span className={cn('mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle', l.status === 'won' ? 'bg-emerald-400' : l.status === 'lost' ? 'bg-rose-400' : 'bg-zinc-500')} />
                  {l.event}: {l.selection} <span className="tnum text-zinc-500">{odd(l.odds)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="truncate text-[13px] font-semibold text-zinc-100" title={b.event}>{b.event}</div>
            <div className="truncate text-xs text-zinc-400">{b.market}: {b.selection}</div>
          </>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="text-[13px] font-semibold text-zinc-100 tnum">{odd(b.odds)}</span>
        <span className={cn('text-xs font-semibold tnum', tone(b.units))}>{units(b.units)}</span>
        <Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
      </div>
    </li>
  );
}

// El porqué de cada selección de «Valorar una combinada»: sus últimos partidos, la racha, el rival, los minutos y las bajas (la lógica, pura,
// en lib/pick-reasons.ts). Con las mismas claves de consulta que las fichas: comparte lo que ya esté cargado. No lee cuotas
import { useMemo, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronDown, Minus } from 'lucide-react';
import { cn, pct } from '@/lib/format';
import { basketWhy, footballPlayerWhy, footballTeamWhy, mmaWhy, type LastGame, type Reason, type Tone, type Why } from '@/lib/pick-reasons';
import type { PlanPick } from '@/lib/plan';
import type { BetRef } from '@/lib/types';

const TONE: Record<Tone, { icon: typeof ArrowUp; cls: string; say: string }> = {
  up: { icon: ArrowUp, cls: 'text-emerald-400', say: 'A favor' }, down: { icon: ArrowDown, cls: 'text-rose-400', say: 'En contra' }, flat: { icon: Minus, cls: 'text-zinc-500', say: 'Ni a favor ni en contra' }
};
const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
type Props = { refTo: BetRef; selection: string; pick: PlanPick | null };

export function ComboWhy({ start, ...p }: Props & { start: boolean }) {
  const [open, setOpen] = useState(start);
  const Body = p.refTo.sport === 'basket' ? BasketWhy : p.refTo.sport === 'football' ? FootballWhy : p.refTo.sport === 'mma' ? MmaWhy : TextWhy;
  return (
    <div className="px-3.5 pb-3 sm:pl-[54px]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex cursor-pointer items-center gap-1 py-1 text-xs font-medium text-zinc-300 transition hover:text-zinc-50">
        Por qué<ChevronDown size={13} aria-hidden className={cn('transition', open && 'rotate-180')} />
      </button>
      {open && <Body {...p} />}
    </div>
  );
}

function BasketWhy(p: Props) {
  const { refTo: r } = p, date = madridDay(r.start ?? new Date().toISOString());
  const gamesQ = useQuery({ queryKey: ['basket', 'games', date], queryFn: () => window.api.basket.games(date), staleTime: 60_000 });
  const game = gamesQ.data?.find(g => String(g.id) === String(r.match));
  const logs = useQueries({ queries: (['away', 'home'] as const).map(s => ({ queryKey: ['basket', 'teamLogs', game?.league, game?.[s].id], queryFn: () => window.api.basket.teamLogs(game!.league, game![s].id), staleTime: 15 * 60e3, retry: 1, enabled: !!game })) });
  const league = useQuery({ queryKey: ['basket', 'leagueGames', game?.league], queryFn: () => window.api.basket.leagueGames(game!.league), staleTime: 5 * 60e3, retry: false, enabled: !!game });
  const injuries = useQuery({ queryKey: ['basket', 'injuries'], queryFn: () => window.api.basket.injuries(), staleTime: 10 * 60e3 });
  const loading = gamesQ.isLoading || logs.some(q => q.isLoading) || league.isLoading || injuries.isLoading;
  const [away, home] = logs.map(q => q.data);
  const why = useMemo(() => (loading || !game ? null : basketWhy(game, r.key, String(r.out), { away, home, league: league.data, injuries: injuries.data ?? [] })), [loading, game, r, away, home, league.data, injuries.data]);
  return <Body why={why} loading={loading} pick={p.pick} />;
}

function FootballWhy(p: Props) {
  const { refTo: r } = p, id = String(r.match), date = madridDay(r.start ?? new Date().toISOString()), player = r.key.startsWith('wmx|');
  const props = useQuery({ queryKey: ['football', 'players', id], queryFn: () => window.api.football.players(date, id), staleTime: 5 * 60e3, retry: 1, enabled: player });
  const detail = useQuery({ queryKey: ['football', 'match', id], queryFn: () => window.api.football.match(id), staleTime: 60_000, retry: 1, enabled: !player });
  const why = useMemo(() => (player ? footballPlayerWhy(props.data, r.key, p.selection) : footballTeamWhy(detail.data, r.key, String(r.out))), [player, props.data, detail.data, r, p.selection]);
  return <Body why={why} loading={player ? props.isLoading : detail.isLoading} pick={p.pick} />;
}

function MmaWhy(p: Props) {
  const { refTo: r } = p, date = madridDay(r.start ?? new Date().toISOString());
  const gamesQ = useQuery({ queryKey: ['mma', 'games', date], queryFn: () => window.api.mma.games(date), staleTime: 60_000 });
  const f = gamesQ.data?.find(g => String(g.id) === String(r.match));
  const cards = useQueries({ queries: (['a', 'b'] as const).map(s => ({ queryKey: ['mma', 'fighter', f?.[s].id], queryFn: () => window.api.mma.fighter(f![s].id), staleTime: 10 * 60e3, retry: 1, enabled: !!f })) });
  const why = mmaWhy({ a: cards[0].data, b: cards[1].data }, r.key, String(r.out));
  return <Body why={why} loading={gamesQ.isLoading || cards.some(q => q.isLoading)} pick={p.pick} />;
}
const TextWhy = (p: Props) => <Body why={null} loading={false} pick={p.pick} />;

function Chip({ g, won }: { g: LastGame; won?: boolean }) {
  const say = g.ok == null ? (won ? 'empate' : 'nula') : won ? (g.ok ? 'ganó' : 'perdió') : g.ok ? 'habría salido' : 'no habría salido';
  return <li title={`${g.title} (${say})`} className={cn('min-w-8 rounded-md px-1.5 py-1 text-center text-xs font-semibold tnum', g.ok == null ? 'bg-zinc-800 text-zinc-300' : g.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300')}>{g.v}<span className="sr-only"> {say}</span></li>;
}
function Line({ r }: { r: Reason }) {
  const t = TONE[r.tone];
  return (
    <li className="flex items-start gap-2 text-[13px] leading-snug">
      <t.icon size={13} aria-hidden className={cn('mt-0.5 shrink-0', t.cls)} />
      <span className="min-w-0 text-zinc-300"><span className="sr-only">{t.say}. </span><b className="font-medium text-zinc-100">{r.label}:</b> {r.text}{!r.counts && <span className="text-zinc-500"> · no cambia la probabilidad</span>}</span>
    </li>
  );
}

function Body({ why, loading, pick }: { why: Why | null; loading: boolean; pick: PlanPick | null }) {
  if (loading) return <p className="text-xs text-zinc-500">Buscando sus últimos partidos…</p>;
  // La probabilidad que se enseña mezcla el modelo con la casa: se dice cuánto da cada uno
  const mixed = pick?.pm != null && !pick.house && pick.book !== 'Tu casa' && Math.abs(pick.pm - pick.p) >= 0.005;
  if (!why && !pick?.why && !mixed) return <p className="text-xs text-zinc-500">No hay datos de partidos anteriores para explicar esta selección.</p>;
  return (
    <div className="flex flex-col gap-2">
      {why?.forms.map(f => (
        <div key={f.name} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-xs text-zinc-400">{f.name ? `${f.name}, ` : ''}{f.name ? 'últimos' : 'Últimos'} {f.games.length}</span>
          <ul className="flex gap-1">{f.games.map((g, i) => <Chip key={i} g={g} won={f.won} />)}</ul>
        </div>
      ))}
      {why && <p className="text-nota text-zinc-500">El primero es el más reciente. En verde, {why.forms[0]?.won ? 'los que ganó' : 'cuando habría salido esta apuesta'}.</p>}
      <ul className="flex flex-col gap-1.5">
        {why?.reasons.map((r, i) => <Line key={i} r={r} />)}
        {pick?.why && <Line r={{ tone: 'flat', label: 'Modelo', text: pick.why, counts: true }} />}
        {mixed && <Line r={{ tone: 'flat', label: 'Probabilidad', text: `el modelo solo da ${pct(pick!.pm!)}; contando también con lo que dice la casa, queda en ${pct(pick!.p)}`, counts: true }} />}
      </ul>
    </div>
  );
}

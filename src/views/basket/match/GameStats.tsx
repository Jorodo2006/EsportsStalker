// Estadísticas del partido en juego o terminado: puntos por cuarto, evolución, los dos equipos y la tabla de cada uno. Pulsar un jugador abre su partido
import { teamName } from '@/lib/basket-list';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/format';
import { sized, fallbackTo } from '@/lib/img';
import { findPlayer } from '@/lib/bet-track';
import { useIntro } from '@/lib/stats-intro';
import { duel } from '@/lib/basket-match';
import type { GameColor } from '@/lib/basket-colors';
import type { BasketGame, BoxTeam } from '@/lib/types';
import { BasketFlow } from '@/components/BasketFlow';
import { BasketPlayerGameDialog } from '@/components/BasketPlayerGame';
import { useBasketPhotos } from '@/components/Faces';
import { PickAvatar } from '@/components/PickParts';
import { Empty, ErrorBox, Loading, td, th } from '@/components/ui';
import { Card, Duels, Versus } from './parts';

export const useBox = (game: BasketGame) => useQuery({
  queryKey: ['basket', 'box', game.id], queryFn: () => window.api.basket.boxscore(game.id),
  refetchInterval: game.state === 'in' ? 20_000 : false, staleTime: game.state === 'post' ? 3600e3 : 15_000
});

const STAT_COLS: [keyof BoxTeam['totals'], string][] = [['min', 'MIN'], ['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'ROB'], ['blk', 'TAP'], ['tov', 'PÉR'], ['fg', 'TC'], ['fg3', 'T3'], ['ft', 'TL'], ['pm', '+/-']];
const pctOf = (s: string) => { const [m, a] = s.split('-').map(Number); return a ? Math.round((m / a) * 100) : null; };

export function GameStats({ game, colors, onPick, focus }: { game: BasketGame; colors: { a: GameColor; b: GameColor }; onPick: (p: { id: string; name: string }, teamId: string) => void; focus?: string | null }) {
  const box = useBox(game), play = useIntro(`bk:${game.id}:box`);
  if (box.isLoading) return <Loading label="Cargando estadísticas…" />;
  if (box.error) return <ErrorBox error={box.error} />;
  const teams = ['away', 'home'].map(s => box.data!.teams.find(t => t.side === s)).filter(Boolean) as BoxTeam[];
  const played = teams.some(t => t.players.length);
  return (
    <div className="flex flex-col gap-5">
      {played && <Periods teams={teams} />}
      {played && <BasketFlow game={game} colorA={colors.a.bar} colorB={colors.b.bar} />}
      {teams.length === 2 && played && <Compare game={game} teams={teams} colors={colors} play={play} />}
      {!played && <Empty>El partido aún no ha empezado: las estadísticas salen en cuanto arranque. Mientras, mira las cuotas o el valor de los jugadores.</Empty>}
      {teams.filter(t => t.players.length).map(t => <BoxTable key={t.side} team={t} game={game} onPick={p => onPick(p, t.id)} focus={focus} />)}
      {!!box.data!.series.length && <Series series={box.data!.series} />}
    </div>
  );
}

// Puntos por cuarto (y prórrogas)
function Periods({ teams }: { teams: BoxTeam[] }) {
  const n = Math.max(...teams.map(t => t.periods.length));
  const label = (i: number) => (i < 4 ? `${i + 1}.º` : `P${i - 3}`);
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-surface">
      <table className="w-full">
        <thead className="bg-zinc-900/60"><tr><th className={th}>Equipo</th>{Array.from({ length: n }, (_, i) => <th key={i} className={th + ' text-center'}>{label(i)}</th>)}<th className={th + ' text-center'}>Total</th></tr></thead>
        <tbody className="divide-y divide-zinc-800/60">
          {teams.map(t => (
            <tr key={t.side}>
              <td className={td}><span className="flex items-center gap-2">{t.logo && <img loading="lazy" decoding="async" src={sized(t.logo, 20)} onError={fallbackTo(t.logo)} alt="" className="h-5 w-5 object-contain" />}<span className="sm:hidden">{t.abbr || t.name}</span><span className="hidden sm:inline">{t.name}</span></span></td>
              {Array.from({ length: n }, (_, i) => {
                const other = teams.find(x => x !== t)?.periods[i] ?? 0, v = t.periods[i];
                return <td key={i} className={cn(td, 'text-center font-score text-base tnum', v != null && v > other ? 'text-zinc-50' : 'text-zinc-500')}>{v ?? ''}</td>;
              })}
              <td className={td + ' text-center font-score text-lg font-semibold tnum'}>{t.periods.reduce((s, v) => s + v, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Comparación de los dos equipos en el partido
function Compare({ game, teams: [a, b], colors, play }: { game: BasketGame; teams: BoxTeam[]; colors: { a: GameColor; b: GameColor }; play: boolean }) {
  const rows = [
    duel('Tiros de campo %', pctOf(a.totals.fg), pctOf(b.totals.fg), { max: 100, digits: 0 }), duel('Triples %', pctOf(a.totals.fg3), pctOf(b.totals.fg3), { max: 100, digits: 0 }),
    duel('Tiros libres %', pctOf(a.totals.ft), pctOf(b.totals.ft), { max: 100, digits: 0 }), duel('Rebotes', a.totals.reb, b.totals.reb, { digits: 0 }), duel('Asistencias', a.totals.ast, b.totals.ast, { digits: 0 }),
    duel('Robos', a.totals.stl, b.totals.stl, { digits: 0 }), duel('Tapones', a.totals.blk, b.totals.blk, { digits: 0 }), duel('Pérdidas', a.totals.tov, b.totals.tov, { digits: 0, better: 'low' })
  ];
  return <Card play={play} title="Los dos equipos"><Versus game={game} /><Duels rows={rows} colors={colors} /></Card>;
}

type StatKey = keyof BoxTeam['totals'];
// Valor para ordenar una columna: los tiros ("7-15") por los metidos y, a igualdad, por los intentados; el +/- por su número
const sortValue = (p: BoxTeam['players'][number], k: StatKey) => {
  const v = p[k];
  if (typeof v === 'number') return v;
  const s = String(v ?? '');
  if (/^\d+-\d+$/.test(s)) { const [m, a] = s.split('-').map(Number); return m + a / 1000; }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : -Infinity;
};

// Tabla de anotadores de un equipo: titulares primero; pulsar un jugador abre su partido (tiros y estadísticas, como en
// fútbol), y desde ahí el valor de sus líneas. Pulsar una columna ordena por ella de más a menos; otra vez, de menos a más;
// y otra, vuelta al orden de titulares
function BoxTable({ team, game, onPick, focus }: { team: BoxTeam; game: BasketGame; onPick: (p: { id: string; name: string }) => void; focus?: string | null }) {
  const [sort, setSort] = useState<{ k: StatKey; dir: 'desc' | 'asc' } | null>(null);
  // El jugador de la apuesta con la que se abrió el partido, si es de este equipo: su partido abierto
  const [sel, setSel] = useState<BoxTeam['players'][number] | null>(() => (focus ? findPlayer(team.players, focus) : null));
  const byDefault = team.players.slice().sort((x, y) => Number(y.starter) - Number(x.starter) || y.min - x.min);
  // Los que no jugaron van siempre al final, ordenes como ordenes
  const list = sort
    ? byDefault.slice().sort((x, y) => Number(!y.min) - Number(!x.min) || (sort.dir === 'desc' ? 1 : -1) * (sortValue(y, sort.k) - sortValue(x, sort.k)))
    : byDefault;
  const click = (k: StatKey) => setSort(s => (!s || s.k !== k ? { k, dir: 'desc' } : s.dir === 'desc' ? { k, dir: 'asc' } : null));
  const top = Math.max(...list.map(p => p.pts));
  // Las fotos, de la plantilla del equipo (la misma consulta que su ficha)
  const photoOf = useBasketPhotos([{ league: game.league, id: team.id }]);
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-surface">
      <div className="flex items-center gap-2.5 border-b border-zinc-800/60 px-4 py-2.5">
        {team.logo && <img loading="lazy" decoding="async" src={sized(team.logo, 24)} onError={fallbackTo(team.logo)} alt="" className="h-6 w-6 object-contain" />}
        <span className="font-semibold">{teamName(game.league, team)}</span>
        <span className="ml-auto hidden text-xs text-zinc-500 sm:inline">Pulsa un jugador para ver su partido</span>
      </div>
      {/* En el móvil, una fila por jugador con minutos, puntos, rebotes y asistencias (lo que más se mira); al pulsarla, su partido
          entero con el resto. La tabla de 720 px obligaba a moverse de lado */}
      <ul className="divide-y divide-zinc-800/60 sm:hidden">
        {byDefault.map(p => (
          <li key={p.id || p.name}>
            <button type="button" onClick={() => setSel(p)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition active:bg-zinc-800/40">
              <PickAvatar sm photo={photoOf(game.league, p)?.photo} name={p.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-fila font-medium text-zinc-100">{p.name}{p.starter && <span className="ml-1.5 text-nota text-zinc-500" title="Titular">T</span>}</span>
                <span className="block text-nota text-zinc-500 tnum">{p.min ? `${Math.round(p.min)} min` : 'No jugó'}</span>
              </span>
              {(['pts', 'reb', 'ast'] as const).map(k => (
                <span key={k} className="w-9 shrink-0 text-right">
                  <span className={cn('block text-nombre font-semibold leading-5 tnum', k === 'pts' && p.pts === top && top > 0 ? 'text-amber-300' : 'text-zinc-100')}>{p[k]}</span>
                  <span className="block text-nota text-zinc-500">{k === 'pts' ? 'PTS' : k === 'reb' ? 'REB' : 'AST'}</span>
                </span>
              ))}
              <ChevronRight size={14} className="shrink-0 text-zinc-600" aria-hidden />
            </button>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 bg-zinc-900/60 px-4 py-2.5 text-fila font-semibold">
          <span>Total</span>
          <span className="text-zinc-300 tnum">{team.totals.pts} pts · {team.totals.reb} reb · {team.totals.ast} ast</span>
        </li>
      </ul>
      <div className="sticky-first hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[720px]">
          <thead className="bg-zinc-900/60"><tr>
            <th className={th}>Jugador</th>
            {STAT_COLS.map(([k, l]) => {
              const on = sort?.k === k;
              return (
                <th key={k} className={cn(th, 'text-right')} aria-sort={on ? (sort!.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                  <button type="button" onClick={() => click(k)} title={on && sort!.dir === 'desc' ? 'Ordenar de menos a más' : on ? 'Quitar el orden' : 'Ordenar de más a menos'}
                    className={cn('inline-flex cursor-pointer items-center gap-0.5 transition hover:text-zinc-100', on && 'text-amber-300')}>
                    {l}{on ? (sort!.dir === 'desc' ? <ArrowDown size={11} /> : <ArrowUp size={11} />) : <ArrowUpDown size={11} className="opacity-30" />}
                  </button>
                </th>
              );
            })}
          </tr></thead>
          <tbody className="divide-y divide-zinc-800/60">
            {list.map(p => (
              <tr key={p.id || p.name} onClick={() => setSel(p)} className="cursor-pointer hover:bg-zinc-800/30" title="Su partido: tiros y estadísticas">
                <td className={td}><span className="flex items-center gap-2"><PickAvatar sm photo={photoOf(game.league, p)?.photo} name={p.name} />{p.name}{p.starter && <span className="text-nota text-zinc-500" title="Titular">T</span>}</span></td>
                {STAT_COLS.map(([k]) => (
                  <td key={k} className={cn(td, 'text-right tnum', k === 'pts' ? cn('font-semibold', p.pts === top && top > 0 ? 'text-amber-300' : 'text-zinc-100') : 'text-zinc-300')}>
                    {k === 'min' ? Math.round(p.min) : p[k]}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-zinc-900/60 font-semibold">
              <td className={td}>Total</td>
              {STAT_COLS.map(([k]) => <td key={k} className={td + ' text-right tnum'}>{k === 'min' || k === 'pm' ? '' : team.totals[k]}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      {!!team.out?.length && (
        <div className="border-t border-zinc-800/60 px-4 py-2.5 text-xs leading-relaxed">
          <span className="text-zinc-500">No jugaron: </span>
          {team.out.map((o, i) => (
            <span key={o.id || o.name}>{i > 0 && <span className="text-zinc-600"> · </span>}<span className="text-zinc-300">{o.name}</span> <span className="text-zinc-500">({o.reason.toLowerCase()})</span></span>
          ))}
        </div>
      )}
      {sel && <BasketPlayerGameDialog key={sel.id || sel.name} game={game} team={team} player={sel} onClose={() => setSel(null)}
        onLines={() => { const p = sel; setSel(null); onPick(p); }} />}
    </div>
  );
}

// Enfrentamientos de la temporada entre los dos equipos
export function Series({ series }: { series: { date: string; status: string; score: { abbr: string; score: string; winner: boolean }[] }[] }) {
  return (
    <div className="rounded-[14px] bg-surface px-4 py-5 sm:px-6">
      <h2 className="mb-3 text-xl font-bold text-zinc-50 sm:text-[22px]">Enfrentamientos esta temporada</h2>
      <div className="flex flex-wrap gap-2">
        {series.map(s => {
          const played = s.score.some(x => x.winner);
          return (
            <div key={s.date} className="rounded-lg bg-zinc-900 px-3 py-2 text-sm">
              <div className="text-xs text-zinc-500">{new Date(s.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</div>
              {played
                ? <div className="font-score text-base tnum">{s.score.map((x, i) => <span key={i} className={x.winner ? 'font-semibold text-zinc-50' : 'text-zinc-500'}>{i ? ' – ' : ''}{x.abbr} {x.score}</span>)}</div>
                : <div className="text-zinc-400">{s.score.map(x => x.abbr).join(' – ')}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

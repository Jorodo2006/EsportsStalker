// Estadísticas del partido en juego o terminado: cómo va (LiveFlow), los bloques del boxscore (LiveBlocks) y la tabla de cada equipo. Pulsar un
// jugador abre su partido
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/format';
import { findPlayer } from '@/lib/bet-track';
import type { LiveGame } from '@/lib/use-live-game';
import { teamTint, type GameColor } from '@/lib/basket-colors';
import type { BasketGame, BoxTeam } from '@/lib/types';
import { BasketPlayerGameDialog } from '@/components/BasketPlayerGame';
import { useBasketPhotos } from '@/components/Faces';
import { PickAvatar } from '@/components/PickParts';
import { Empty, ErrorBox, Loading, td, th } from '@/components/ui';
import { benchOf } from '@/lib/basket-live';
import { LiveBlocks } from './LiveBlocks';
import { LiveFlow } from './LiveFlow';
import { Late } from './parts';
import { TeamHead } from '../NewsHead';

// enabled: sin él se lee lo que ya haya, sin pedirlo. En juego, cada 10 s: ESPN guarda su respuesta 6 s, así que más seguido casi siempre
// traería lo mismo. Al volver a la pestaña del navegador se pide al momento, que en segundo plano se para
export const useBox = (game: BasketGame, enabled = true) => useQuery({
  enabled,
  queryKey: ['basket', 'box', game.id], queryFn: () => window.api.basket.boxscore(game.id),
  refetchInterval: game.state === 'in' ? 10_000 : false, refetchOnWindowFocus: game.state === 'in', staleTime: game.state === 'post' ? 3600e3 : game.state === 'in' ? 5_000 : 15_000
});

const STAT_COLS: [keyof BoxTeam['totals'], string][] = [['min', 'MIN'], ['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'ROB'], ['blk', 'TAP'], ['tov', 'PÉR'], ['fg', 'TC'], ['fg3', 'T3'], ['ft', 'TL'], ['pm', '+/-']];

export function GameStats({ game, colors, live, onPick, focus }: { game: BasketGame; colors: { a: GameColor; b: GameColor }; live: LiveGame; onPick: (p: { id: string; name: string }, teamId: string) => void; focus?: string | null }) {
  const box = useBox(game), [sel, setSel] = useState<{ team: BoxTeam; player: BoxTeam['players'][number] } | null>(null);
  if (box.isLoading) return <Loading label="Cargando estadísticas…" />;
  if (box.error && !box.data) return <ErrorBox error={box.error} />;
  const teams = ['away', 'home'].map(s => box.data!.teams.find(t => t.side === s)).filter(Boolean) as BoxTeam[];
  const played = teams.some(t => t.players.length), late = live.late('box');
  return (
    <div className="flex flex-col gap-5">
      {(played || live.quarters.length > 0) && <LiveFlow game={game} colors={colors} live={live} />}
      {!played && <Empty>Todavía no hay estadísticas de los jugadores: salen en cuanto la liga las publica.</Empty>}
      {teams.length === 2 && played && <LiveBlocks game={game} teams={teams as [BoxTeam, BoxTeam]} colors={colors} late={late} onPlayer={(team, player) => setSel({ team, player })} />}
      {late != null && <div className="-mb-3 px-1"><Late at={late} /></div>}
      {teams.filter(t => t.players.length).map(t => <BoxTable key={t.side} team={t} game={game} color={colors[t.side === 'away' ? 'a' : 'b']} onPick={p => onPick(p, t.id)} focus={focus} />)}
      {!!box.data!.series.length && <Series series={box.data!.series} />}
      {sel && <BasketPlayerGameDialog game={game} team={sel.team} player={sel.player} onClose={() => setSel(null)} onLines={() => { const s = sel; setSel(null); onPick(s.player, s.team.id); }} />}
    </div>
  );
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
// y otra, vuelta al orden de titulares. Arriba, la cabecera con el color del equipo (TeamHead), y cada fila con su tinte
function BoxTable({ team, game, color, onPick, focus }: { team: BoxTeam; game: BasketGame; color: GameColor; onPick: (p: { id: string; name: string }) => void; focus?: string | null }) {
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
  const bench = benchOf(team.out ?? [], game.state === 'in');
  // Las fotos, de la plantilla del equipo (la misma consulta que su ficha)
  const photoOf = useBasketPhotos([{ league: game.league, id: team.id }]);
  return (
    <div className="ui-panel vidrio overflow-hidden rounded-[14px]">
      <TeamHead game={game} team={game[team.side]} color={color} aside={<span className="hidden sm:inline">Pulsa un jugador para ver su partido</span>} />
      {/* En el móvil, una fila por jugador con minutos, puntos, rebotes y asistencias (lo que más se mira); al pulsarla, su partido
          entero con el resto. La tabla de 720 px obligaba a moverse de lado */}
      <ul className="divide-y divide-zinc-800/60 sm:hidden">
        {byDefault.map(p => (
          <li key={p.id || p.name}>
            <button type="button" onClick={() => setSel(p)} style={teamTint(color.bar)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition active:bg-zinc-800/40">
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
              <tr key={p.id || p.name} onClick={() => setSel(p)} style={teamTint(color.bar, '30%')} className="cursor-pointer hover:bg-zinc-800/30" title="Su partido: tiros y estadísticas">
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
      {!!bench.waiting.length && (
        <div className="border-t border-zinc-800/60 px-4 py-2.5 text-xs leading-relaxed">
          <span className="text-zinc-500">Aún no han jugado: </span><span className="text-zinc-300">{bench.waiting.map(o => o.name).join(' · ')}</span>
        </div>
      )}
      {!!bench.out.length && (
        <div className="border-t border-zinc-800/60 px-4 py-2.5 text-xs leading-relaxed">
          <span className="text-zinc-500">{game.state === 'in' ? 'No juegan' : 'No jugaron'}: </span>
          {bench.out.map((o, i) => (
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

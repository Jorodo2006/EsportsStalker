// Las dos plantillas por puestos. Pulsar un jugador abre su valor en este partido
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/format';
import { injuryEs, posEs } from '@/lib/basket-labels';
import { teamLabel, teamName } from '@/lib/basket-list';
import type { BasketGame, BasketInjury, BasketRosterPlayer } from '@/lib/types';
import { badInjury } from '@/components/BasketAnalyzer';
import { PickAvatar } from '@/components/PickParts';
import { Badge, ErrorBox, Loading } from '@/components/ui';
import { LogoTile, twoCols, type Colors } from './parts';
import { Nothing } from './Summary';

export type OnPlayer = (p: { id: string; name: string; headshot?: string }, teamId: string) => void;
const GROUPS: [string, (pos: string) => boolean][] = [
  ['Exteriores', p => /^(G|PG|SG)/i.test(p)], ['Aleros', p => /^(F|SF|PF)/i.test(p)], ['Pívots', p => /^C/i.test(p)], ['Otros', p => !/^(G|PG|SG|F|SF|PF|C)/i.test(p)]
];

export function Rosters({ game, colors, injuries, current, onPick }: { game: BasketGame; colors: Colors; injuries: BasketInjury[]; current?: string; onPick: OnPlayer }) {
  return (
    <div className={cn(twoCols, 'items-start')}>
      <Side game={game} side="away" color={colors.a.bar} injuries={injuries} current={current} onPick={onPick} />
      <Side game={game} side="home" color={colors.b.bar} injuries={injuries} current={current} onPick={onPick} />
    </div>
  );
}

function Side({ game, side, color, injuries, current, onPick }: { game: BasketGame; side: 'away' | 'home'; color: string; injuries: BasketInjury[]; current?: string; onPick: OnPlayer }) {
  const team = game[side];
  const r = useQuery({ queryKey: ['basket', 'roster', game.league, team.id], queryFn: () => window.api.basket.roster(game.league, team.id), staleTime: 30 * 60e3 });
  const injuryOf = (p: BasketRosterPlayer) => (game.league === 'nba' ? injuries.find(i => i.playerId === p.id)?.status : null) || p.injury;
  const groups = GROUPS.map(([label, is]) => ({ label, list: (r.data ?? []).filter(p => is(p.pos || '')) })).filter(g => g.list.length);
  return (
    <section className="min-w-0 rounded-[14px] bg-surface px-3 py-5 sm:px-5">
      <div className="flex items-center gap-3 px-1"><LogoTile team={team} className="h-11 w-11" /><h2 className="min-w-0 flex-1 truncate text-xl font-bold text-zinc-50" title={teamName(game.league, team)}>{teamLabel(game, team)}</h2><span className="text-sm text-zinc-400">{side === 'home' ? 'Local' : 'Visitante'}</span></div>
      {r.isLoading ? <Loading /> : r.error ? <div className="pt-3"><ErrorBox error={r.error} /></div> : !groups.length ? <Nothing>No tenemos la plantilla de este equipo.</Nothing> : groups.map(g => (
        <div key={g.label}>
          {(groups.length > 1 || g.label !== 'Otros') && <h3 className="mb-1 mt-4 px-1 text-sm text-zinc-400">{g.label}</h3>}
          {g.list.map(p => {
            const inj = injuryOf(p);
            return (
              <button key={p.id} type="button" onClick={() => onPick(p, team.id)} className={cn('flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-lg px-1 text-left transition hover:bg-zinc-800/60', current === p.id && 'bg-zinc-800')}>
                <span className="w-8 shrink-0 text-xl font-bold tnum" style={{ color }}>{p.jersey || '–'}</span>
                <PickAvatar photo={p.headshot} name={p.name} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium text-zinc-100">{p.name}</span><span className="block text-[13px] text-zinc-400">{posEs(p.pos)}</span></span>
                {inj && <Badge tone={badInjury(inj) ? 'danger' : 'warning'}>{injuryEs(inj)}</Badge>}
                <ChevronRight size={16} className="shrink-0 text-zinc-600" aria-hidden />
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}

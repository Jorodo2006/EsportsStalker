// Los dos equipos frente a frente con todas sus medias, y la puerta a la ficha de cada uno
import { ChevronRight } from 'lucide-react';
import { cn, pct } from '@/lib/format';
import { teamLabel, teamName } from '@/lib/basket-list';
import { styleOf, teamGroups } from '@/lib/basket-match';
import { useIntro } from '@/lib/stats-intro';
import { teamTint } from '@/lib/basket-colors';
import type { BasketGame, BasketStanding } from '@/lib/types';
import { restart } from '@/components/BasketPoints';
import { Loading } from '@/components/ui';
import { Card, Duels, LogoTile, Versus, twoCols, type Colors } from './parts';
import type { Teams } from './Summary';

const STYLE = 'Ritmo, ataque y defensa';

export function TeamsTab({ game, colors, teams, error, onTeam }: { game: BasketGame; colors: Colors; teams: Teams; error: unknown; onTeam: (id: string) => void }) {
  const play = useIntro(`bk:${game.id}:teams`), { away, home } = teams;
  if (teams.loading) return <Loading label="Cargando los equipos…" />;
  if (!away || !home) return restart(error ?? 'Sin datos de estos equipos');
  const a = away.standing, b = home.standing;
  const style = styleOf(away, home, [teamLabel(game, game.away), teamLabel(game, game.home)]);
  const text: [string, (s: BasketStanding) => string][] = [
    ['Puesto', s => (s.pos ? `${s.pos}.º` : '')], ['Balance', s => `${s.w}-${s.l}`], ['Victorias', s => pct(s.pct)], ['En casa', s => s.home], ['Fuera', s => s.road], ['Últimos 10', s => s.last], ['Racha', s => s.streak]
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className={twoCols}>
        {(['away', 'home'] as const).map((s, i) => (
          <button key={s} type="button" onClick={() => onTeam(game[s].id)} style={teamTint(i ? colors.b.bar : colors.a.bar, '70%')} className="bk-lift flex min-w-0 cursor-pointer items-center gap-3.5 rounded-[14px] bg-surface px-4 py-3.5 text-left">
            <LogoTile team={game[s]} className="h-11 w-11" />
            <span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-bold text-zinc-50" title={teamName(game.league, game[s])}>{teamLabel(game, game[s])}</span><span className="text-sm text-zinc-400">Ver la ficha del equipo</span></span>
            <span aria-hidden className="h-8 w-1.5 rounded-full" style={{ background: i ? colors.b.bar : colors.a.bar }} /><ChevronRight size={18} className="text-zinc-500" aria-hidden />
          </button>
        ))}
      </div>
      <div className={twoCols}>
        {teamGroups(away, home).map(g => <Card key={g.title} play={play} title={g.title} sub={g.title === STYLE ? 'Un ataque es cada vez que un equipo tiene el balón. Contar cada 100 permite comparar a uno que juega rápido con uno que juega lento.' : undefined}>
          {g.title === STYLE && !!style.length && <ul className="mb-4 flex flex-col gap-1 text-[15px] leading-snug text-zinc-100">{style.map(t => <li key={t}>{t}</li>)}</ul>}
          <Versus game={game} /><Duels rows={g.rows} colors={colors} />
        </Card>)}
        {(a || b) && (
          <Card play={play} title="Temporada">
            <Versus game={game} />
            <div className="divide-y divide-zinc-800">
              {text.map(([label, of]) => (
                <div key={label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2.5 text-lg font-semibold text-zinc-100 tnum">
                  <span>{(a && of(a)) || '–'}</span><span className="text-sm font-normal text-zinc-300">{label}</span><span className={cn('text-right')}>{(b && of(b)) || '–'}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

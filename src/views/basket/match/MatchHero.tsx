// La cabecera del partido: media tarjeta de cada equipo con su escudo, su puesto y su balance, y en el centro la hora o, desde que empieza, el marcador
import { cn } from '@/lib/format';
import { pointsOf, teamLabel, teamName } from '@/lib/basket-list';
import { useIntro } from '@/lib/stats-intro';
import type { TwoWay } from '@/lib/basket-match';
import type { BasketGame, BasketStanding } from '@/lib/types';
import { esTime } from '@/components/BasketAnalyzer';
import { FavStar } from '@/components/Favorites';
import { LiveDot, Score } from '@/components/sport';
import { Rise } from '@/views/football/stats/shared';
import { Logo, ProbBar, Reveal, needsPlate } from '../shared';
import type { Colors } from './parts';

function Side({ game, side, color, stand }: { game: BasketGame; side: 'away' | 'home'; color: string; stand?: BasketStanding | null }) {
  const t = game[side], left = side === 'away', pre = game.state === 'pre', plate = needsPlate(game, t), record = t.record || (stand ? `${stand.w}-${stand.l}` : '');
  return (
    <div className={cn('relative min-w-0 flex-1 overflow-hidden text-white', left ? 'bk-door-l' : 'bk-door-r')} style={{ background: color }}>
      {t.logo && !plate && <span aria-hidden className={cn('absolute top-1/2 h-[520px] w-[520px] -translate-y-1/2 opacity-20', left ? '-left-[150px]' : '-right-[150px]')}><Logo team={t} px={260} ghost className="h-full w-full" /></span>}
      <div className={cn('relative flex h-full flex-col items-center justify-center gap-2 text-center @[720px]:justify-start @[720px]:gap-4',
        // En el móvil, con el marcador en el centro (más ancho que la hora), el nombre va debajo de él y a todo lo ancho
        !pre ? 'px-1.5' : left ? 'pl-1.5 pr-14' : 'pl-14 pr-1.5', left
        ? '@[720px]:flex-row @[720px]:pl-5 @[720px]:pr-24 @[720px]:text-left @[960px]:pl-8 @[960px]:pr-32' : '@[720px]:flex-row-reverse @[720px]:pl-24 @[720px]:pr-5 @[720px]:text-right @[960px]:pl-32 @[960px]:pr-8')}>
        <span className={cn('bk-bote grid h-[76px] w-[76px] shrink-0 place-items-center @[720px]:h-[104px] @[720px]:w-[104px] @[960px]:h-[150px] @[960px]:w-[150px]', !pre && (left ? 'h-[72px] w-[72px] mr-[86px] @[720px]:mr-0' : 'h-[72px] w-[72px] ml-[86px] @[720px]:ml-0'), plate && 'rounded-2xl bg-[#e8eef6] text-[#121215]')} style={{ animationDelay: left ? '.35s' : '.5s' }}>
          <Logo team={t} px={150} className={plate ? 'h-[80%] w-[80%]' : 'h-full w-full'} />
        </span>
        <div className="min-w-0 max-w-full">
          {!!stand?.pos && <div className="hidden font-extrabold leading-[.9] tracking-tight tnum @[720px]:block @[720px]:text-[44px] @[960px]:text-[64px]"><Rise value={stand.pos} suffix=".º" delay={0.5} /></div>}
          <div title={teamName(game.league, t)} className="line-clamp-2 text-base font-bold leading-[1.1] [overflow-wrap:anywhere] @[720px]:mt-2 @[720px]:text-lg @[960px]:text-[22px]">{teamLabel(game, t)}</div>
          {record && <div className="mt-0.5 text-[13px] text-white/85 tnum @[720px]:text-sm">{record}{stand?.pos ? <span className="@[720px]:hidden">, {stand.pos}.º</span> : null}</div>}
        </div>
      </div>
      <FavStar name={t.name} logo={t.logo} className={cn('absolute top-1.5', left ? 'left-1.5' : 'right-1.5')} />
    </div>
  );
}

export function MatchHero({ game: g, colors, winner, stands }: { game: BasketGame; colors: Colors; winner: TwoWay | null; stands: { away?: BasketStanding | null; home?: BasketStanding | null } }) {
  const play = useIntro(`bk:${g.id}`), pre = g.state === 'pre', sa = pointsOf(g.away), sb = pointsOf(g.home);
  const tone = (x: number | null, y: number | null) => (x != null && y != null && x < y ? 'text-zinc-400' : 'text-zinc-50');
  return (
    <Reveal play={play} aria-label={`${teamName(g.league, g.away)} contra ${teamName(g.league, g.home)}`} className="flex flex-col gap-2.5">
      <h1 className="sr-only">{teamName(g.league, g.away)} contra {teamName(g.league, g.home)}</h1>
      <div className="vt-partido @container relative overflow-hidden rounded-[14px]">
        <div className="flex h-[176px] @[720px]:h-[220px] @[960px]:h-[270px]">
          <Side game={g} side="away" color={colors.a.bg} stand={stands.away} />
          <Side game={g} side="home" color={colors.b.bg} stand={stands.home} />
        </div>
        <div className={cn('absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 whitespace-nowrap rounded-[14px] bg-zinc-950 px-3 py-2.5 font-bold leading-none text-zinc-50 tnum @[720px]:px-5 @[720px]:py-4', pre ? 'top-1/2' : 'top-[62px] @[720px]:top-1/2')}>
          {pre ? <span className="text-[28px] @[720px]:text-[40px] @[960px]:text-[56px]">{esTime(g.date)}</span>
            : <span className="flex items-center gap-1 text-2xl @[720px]:gap-2.5 @[720px]:text-[34px] @[960px]:text-[46px]"><Score value={sa ?? '–'} className={tone(sa, sb)} /><span className="font-normal text-zinc-500">-</span><Score value={sb ?? '–'} className={tone(sb, sa)} /></span>}
          {!pre && <span className={cn('flex max-w-[112px] items-center gap-1.5 text-xs font-medium @[720px]:max-w-[200px] @[720px]:text-sm', g.state === 'in' ? 'text-directo' : 'text-zinc-300')}>{g.state === 'in' && <LiveDot />}<span className="truncate">{g.state === 'in' ? g.status || 'En juego' : 'Final'}</span></span>}
        </div>
      </div>
      {/* En juego las cuotas pueden ser de antes de empezar: la probabilidad ya no valdría */}
      {pre && winner && <ProbBar odds={{ a: winner.sides[0].prices[0].price, b: winner.sides[1].prices[0].price }} colors={colors} labels={[teamLabel(g, g.away), teamLabel(g, g.home)]} />}
    </Reveal>
  );
}

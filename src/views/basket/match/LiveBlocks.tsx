// Lo que cuenta el boxscore de un partido en juego o terminado: quién tira del partido, cómo tiran, los cinco duelos y de dónde salen los
// puntos. Si la liga no da un dato, su bloque no sale
import { useRef } from 'react';
import { cn } from '@/lib/format';
import { teamLabel } from '@/lib/basket-list';
import { alsoOf, duelsOf, leadersOf, shotsOf, madeOf, sourcesOf } from '@/lib/basket-live';
import { useBasketPhotos } from '@/components/Faces';
import { PickAvatar } from '@/components/PickParts';
import type { BasketGame, BoxTeam } from '@/lib/types';
import { Card, Late, LogoTile, type Colors } from './parts';

const K = ['a', 'b'] as const;
const grow = 'width .7s cubic-bezier(.22,.61,.36,1)';

export function LiveBlocks({ game, teams, colors, late }: { game: BasketGame; teams: [BoxTeam, BoxTeam]; colors: Colors; late: number | null }) {
  const note = <Late at={late} />;
  return <><Leaders game={game} teams={teams} colors={colors} note={note} /><Shooting game={game} teams={teams} colors={colors} note={note} /><FiveDuels game={game} teams={teams} colors={colors} note={note} /><Points game={game} teams={teams} colors={colors} note={note} /></>;
}
type Props = { game: BasketGame; teams: [BoxTeam, BoxTeam]; colors: Colors; note: React.ReactNode };

function Leaders({ game, teams, colors, note }: Props) {
  const photoOf = useBasketPhotos(teams.map(t => ({ league: game.league, id: t.id }))), lists = teams.map(t => leadersOf(t)), top = Math.max(0, ...lists.flat().map(p => p.pts));
  if (!top) return null;
  return (
    <Card play={false} title={game.state === 'post' ? 'Los que tiraron del partido' : 'Los que tiran del partido'} aside={note}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-x-12 gap-y-[22px] pt-1">
        {lists.map((l, i) => (
          <div key={K[i]} className="flex flex-col gap-5">{l.map(p => (
            <div key={p.id || p.name} className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3.5 md:grid-cols-[64px_minmax(0,1fr)_auto]">
              <PickAvatar big photo={photoOf(game.league, p)?.photo} name={p.name} badge={teams[i].logo || undefined} />
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold text-zinc-50" title={p.name}>{p.name}</div>
                <div aria-hidden className="mt-[7px] h-3 rounded bg-zinc-800"><div className="h-full rounded" style={{ width: `${(p.pts / top) * 100}%`, background: colors[K[i]].bar, transition: grow }} /></div>
              </div>
              <div className="text-right"><div className="text-[34px] font-extrabold leading-none tracking-tight text-zinc-50 tnum">{p.pts}<span className="sr-only"> puntos</span></div><div className="mt-0.5 whitespace-nowrap text-sm text-zinc-400 tnum">{alsoOf(p)}</div></div>
            </div>
          ))}</div>
        ))}
      </div>
    </Card>
  );
}

function Shooting({ game, teams, colors, note }: Props) {
  const groups = ([['Tiros de campo', 'fg'], ['Triples', 'fg3'], ['Tiros libres', 'ft']] as const).map(([label, k]) => ({ label, rows: teams.map(t => shotsOf(t.totals[k])) })).filter(g => g.rows.every(r => r) && g.rows.some(r => r!.att > 0));
  if (!groups.length) return null;
  return (
    <Card play={false} title={game.state === 'post' ? 'Cómo tiraron' : 'Cómo están tirando'} aside={note}>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,270px),1fr))] gap-x-10 gap-y-[30px] pt-1">
        {groups.map(g => {
          const small = Math.max(...g.rows.map(r => r!.att)) > 60;
          return (
            <div key={g.label} className="min-w-0">
              <h3 className="mb-3.5 text-[15px] font-semibold text-zinc-100">{g.label}</h3>
              <div className="flex flex-col gap-[18px]">{g.rows.map((r, i) => (
                <div key={K[i]} className="grid grid-cols-[86px_minmax(0,1fr)] items-center gap-3.5">
                  <div><div className="whitespace-nowrap text-[32px] font-extrabold leading-none tracking-tight text-zinc-50 tnum">{r!.att ? `${Math.round((r!.made / r!.att) * 100)} %` : '–'}</div><div className="mt-0.5 text-sm text-zinc-400 tnum">{r!.made} de {r!.att}</div></div>
                  <Dots made={r!.made} att={r!.att} small={small} color={colors[K[i]].bar} label={`${teamLabel(game, i ? game.home : game.away)}: ${r!.made} de ${r!.att}`} />
                </div>
              ))}</div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
// Un círculo por tiro: llenos los que entran. Los que llegan con el partido abierto aparecen creciendo; los de al abrir, ya puestos
function Dots({ made, att, small, color, label }: { made: number; att: number; small: boolean; color: string; label: string }) {
  const first = useRef(att);
  return (
    <div role="img" aria-label={label} className={cn('flex flex-wrap', small ? 'gap-1' : 'gap-[5px]')}>
      {Array.from({ length: att }, (_, i) => <span key={i} className={cn('box-border rounded-full transition-colors duration-500', small ? 'h-[9px] w-[9px]' : 'h-[15px] w-[15px]', i >= first.current && 'bk-nace', i >= made && (small ? 'border-[1.5px] border-zinc-600' : 'border-2 border-zinc-600'))} style={i < made ? { background: color } : undefined} />)}
    </div>
  );
}

function FiveDuels({ game, teams, colors, note }: Props) {
  const rows = duelsOf(teams[0], teams[1]);
  return (
    <section aria-label="Los cinco duelos" className="flex min-w-0 flex-col gap-2 empty:hidden">
      {note}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
        {rows.map(r => {
          const num = (k: 'a' | 'b') => <span className={cn('absolute bottom-3 text-[44px] font-extrabold leading-[.86] tracking-[-.05em] tnum sm:text-[52px]', k === 'a' ? 'left-3.5' : 'right-3.5', r.win && r.win !== k && 'text-[#d4d4dc]')}>{r[k]}</span>;
          return (
            <div key={r.label} role="img" aria-label={`${r.label}: ${teamLabel(game, game.away)} ${r.a}, ${teamLabel(game, game.home)} ${r.b}`} className="relative h-[118px] overflow-hidden rounded-xl text-white last:col-span-2 sm:h-[138px] sm:last:col-span-1" style={{ background: colors.b.bg }}>
              <span className="absolute inset-y-0 left-0" style={{ width: `${r.share}%`, background: colors.a.bg, transition: grow }} />
              {num('a')}{num('b')}
              <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-[7px] bg-zinc-950 px-[11px] py-1 text-sm font-semibold text-zinc-50 sm:text-[15px]">{r.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const TONE = [100, 72, 46];
function Points({ game, teams, colors, note }: Props) {
  const rows = teams.map(sourcesOf);
  // Si no cuadran con el marcador del boxscore, el bloque no sale
  if (rows.some(r => !r)) return null;
  return (
    <Card play={false} title="De dónde salen los puntos" aside={note}>
      <div className="flex flex-col gap-3.5 pt-1">
        {rows.map((r, i) => {
          const parts = (['two', 'three', 'free'] as const).map(k => ({ k, v: r![k], ...madeOf(k, r![k]) })), all = r!.two + r!.three + r!.free, t = i ? game.home : game.away;
          return (
            <div key={K[i]} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-3.5">
              <LogoTile team={t} className="h-11 w-11" />
              <div role="img" aria-label={`${teamLabel(game, t)}: ${parts.filter(p => p.v > 0).map(p => p.say).join(', ')}`} className="flex h-[58px] gap-[3px] text-[#101014] tnum">
                {parts.map(({ k, v, pts, made, say }, j) => v > 0 && (
                  <span key={k} title={say} className="@container grid min-w-[62px] place-items-center whitespace-nowrap rounded-[5px]" style={{ flex: `${v} 1 0`, background: `color-mix(in srgb, ${colors[K[i]].bar} ${TONE[j]}%, #ffffff)`, transition: 'flex-grow .7s cubic-bezier(.22,.61,.36,1)' }} data-share={Math.round((v / all) * 100)}>
                    <span className="flex flex-col items-center gap-1 leading-none @[150px]:flex-row @[150px]:items-baseline @[150px]:gap-2">
                      <span className="text-[17px] font-extrabold leading-none @[150px]:text-2xl">{pts}</span>
                      <span className="text-xs font-semibold leading-none @[150px]:text-[15px]">{made}</span>
                    </span>
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

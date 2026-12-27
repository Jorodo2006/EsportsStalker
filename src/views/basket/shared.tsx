// Piezas comunes de los partidos de baloncesto: el escudo, la mitad de cada equipo, la barra de probabilidad y las cuotas. La entrada animada es la
// de Estadísticas de fútbol (lib/stats-intro.ts) con sus propias animaciones (.bk-* de index.css)
import { teamName } from '@/lib/basket-list';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { cn, decimal, odd } from '@/lib/format';
import { sized } from '@/lib/img';
import { devig } from '@/lib/value';
import { IntroCtx, useReveal } from '@/lib/stats-intro';
import type { GameColor } from '@/lib/basket-colors';
import './board.css';
import type { BasketGame, BasketSide } from '@/lib/types';

export type CardOdds = { a: number; b: number } | null;
export interface GameCardProps {
  game: BasketGame; colors: { a: GameColor; b: GameColor }; id?: string; odds?: CardOdds; note?: string | null; inSlip: string[];
  onOpen: () => void; onOdd: (side: 'a' | 'b') => void;
}

// Un bloque que se anima al llegar a él con el scroll
export function Reveal({ play, children, className, ...rest }: { play: boolean; children: ReactNode; className?: string; id?: string; 'aria-label'?: string }) {
  const { ref, on } = useReveal(play);
  const ctx = useMemo(() => ({ play, on }), [play, on]);
  return <section ref={ref} data-play={play ? '' : undefined} data-wait={on ? undefined : ''} className={className} {...rest}><IntroCtx.Provider value={ctx}>{children}</IntroCtx.Provider></section>;
}

// El escudo llena su caja; si falta o no carga, las siglas
export function Logo({ team, px, className, ghost, style }: { team: BasketSide; px: number; className?: string; ghost?: boolean; style?: CSSProperties }) {
  const small = sized(team.logo, px);
  const [failed, setFailed] = useState<string[]>([]);
  const src = [small, team.logo].find(u => u && !failed.includes(u));
  if (!src && ghost) return null; // el de fondo, sin siglas
  if (!src) return <span className={cn('grid place-items-center font-bold tracking-tight text-current [container-type:inline-size]', className)}><span className="text-[34cqw] leading-none">{(team.abbr || team.name).slice(0, 4)}</span></span>;
  return <img src={src} alt="" decoding="async" onError={() => setFailed(l => [...l, src])} className={cn('object-contain', className)} style={style} />;
}
// En las filas pequeñas, sobre una placa clara: hay escudos negros y blancos, y ahí se leen todos
export const LogoTile = ({ team, className }: { team: BasketSide; className?: string }) => (
  <span className={cn('grid shrink-0 place-items-center overflow-hidden rounded-[10px] bg-[#e8eef6] text-[#121215]', className)}><Logo team={team} px={44} className="h-[82%] w-[82%]" /></span>
);

// Escudos de un solo color, el mismo que el de su equipo: sobre su mitad no se verían (medido con todos los de la NBA, la WNBA y la NBL:
// Utah, New Zealand, Sydney y Toronto Tempo). El de los 76ers es azul y rojo, como sus dos fondos: el 6 no se lee en ninguno
const SAME_TONE = ['nba:20', 'nba:26', 'nbl:6', 'nbl:9', 'wnba:131935'];
// Escudos que van en placa clara: ésos y los europeos
export const needsPlate = (game: Pick<BasketGame, 'league'>, team: BasketSide) => !!team.logo && (game.league === 'euroleague' || game.league === 'eurocup' || SAME_TONE.includes(`${game.league}:${team.id}`));
// El escudo sobre el color de su equipo, con su placa redonda si hace falta. El mismo en la lista y en la cabecera
export function Crest({ game, team, px, zoom }: { game: Pick<BasketGame, 'league'>; team: BasketSide; px: number; zoom?: number }) {
  return needsPlate(game, team) ? <span className="mk-placa"><Logo team={team} px={px} className="h-[74%] w-[74%]" /></span> : <Logo team={team} px={px} className="h-full w-full" style={zoom ? { transform: `scale(${zoom.toFixed(3)})` } : undefined} />;
}
// La mitad de un equipo. Esos y los europeos, que llevan letras negras, van en una placa clara
export function Half({ game, side, color, label, big, delay }: { game: BasketGame; side: 'away' | 'home'; color: GameColor; label: string; big?: boolean; delay: number }) {
  const team = game[side], left = side === 'away', plate = needsPlate(game, team);
  return (
    <span className={cn('relative flex min-w-0 flex-1 items-center justify-center overflow-hidden text-white', left ? 'bk-door-l' : 'bk-door-r')} style={{ background: color.bg }}>
      {team.logo && !plate && <span aria-hidden className={cn('absolute top-1/2 -translate-y-1/2 opacity-20', big ? 'h-[560px] w-[560px]' : 'h-80 w-80', left ? (big ? '-left-[140px]' : '-left-20') : (big ? '-right-[140px]' : '-right-20'))}><Logo team={team} px={big ? 280 : 160} ghost className="h-full w-full" /></span>}
      <span className={cn('relative flex w-full min-w-0 flex-col items-center gap-2 text-center', left ? (big ? 'pl-1 pr-14 sm:px-24' : 'pl-2 pr-14') : (big ? 'pl-14 pr-1 sm:px-24' : 'pl-14 pr-2'))}>
        <span className={cn('bk-bote grid shrink-0 place-items-center', big ? 'h-[92px] w-[92px] sm:h-44 sm:w-44' : 'h-[88px] w-[88px]')} style={{ animationDelay: `${delay}s` }}>
          <Crest game={game} team={team} px={big ? 176 : 96} />
        </span>
        <span title={teamName(game.league, team)} className={cn('line-clamp-2 max-w-full font-bold leading-[1.1] [overflow-wrap:anywhere]', big ? 'text-[17px] sm:text-[28px]' : 'text-[17px]')}>{label}</span>
      </span>
    </span>
  );
}

// Lo que dicen las cuotas sin el margen de las casas. Sin las dos cuotas no se enseña nada
export function ProbBar({ odds, colors, labels, delay = 0.7 }: { odds: { a: number; b: number }; colors: { a: GameColor; b: GameColor }; labels: [string, string]; delay?: number }) {
  if (!(odds.a > 1 && odds.b > 1)) return null;
  const pa = devig(odds.a, odds.b).over! * 100, txt = (p: number) => `${decimal(p, 1)} %`;
  const cell = 'bk-sx flex min-w-[78px] items-center whitespace-nowrap text-[17px] font-bold tnum text-[#101014]', at: CSSProperties = { animationDelay: `${delay}s` };
  return (
    <div role="img" aria-label={`Probabilidad según las cuotas: ${labels[0]} ${txt(pa)}, ${labels[1]} ${txt(100 - pa)}`} title="Probabilidad según las cuotas, sin el margen de las casas" className="flex h-[34px] gap-[3px]">
      <div className={cn(cell, 'origin-left rounded-l-md pl-3')} style={{ ...at, width: `${pa}%`, background: colors.a.bar }}>{txt(pa)}</div>
      <div className={cn(cell, 'flex-1 origin-right justify-end rounded-r-md pr-3')} style={{ ...at, background: colors.b.bar }}>{txt(100 - pa)}</div>
    </div>
  );
}

export function OddButton({ value, label, on, onClick, small }: { value: number; label: string; on: boolean; onClick: () => void; small?: boolean }) {
  const cls = cn('flex min-w-0 flex-1 items-center rounded-[10px] font-semibold transition', small ? 'h-11 w-[68px] flex-none justify-center' : 'min-h-[52px] justify-between gap-2 px-3 sm:px-4');
  const num = <span className={cn('shrink-0 font-bold tnum', small ? 'text-[17px]' : 'text-[22px]')}>{value > 1 ? odd(value) : '–'}</span>;
  const name = !small && <span className="line-clamp-2 min-w-0 text-left text-[15px] leading-tight [overflow-wrap:anywhere]">{label}</span>;
  if (!(value > 1)) return <span className={cn(cls, 'bg-zinc-900 text-zinc-500')}>{name}{num}</span>;
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={`${on ? 'Quitar del' : 'Añadir al'} cupón: gana ${label} a ${odd(value)}`} title={on ? 'Está en tu cupón: pulsa para quitarla' : 'Añadir al cupón'}
      className={cn(cls, 'cursor-pointer active:scale-[.98]', on ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400' : 'bg-zinc-800 text-zinc-50 hover:bg-zinc-700')}>{name}{num}</button>
  );
}

// El marcador de un partido en juego o terminado: los puntos en grande, el reloj con lo que va de cuarto y la línea del centro, que se abre
// hacia quien gana sin llegar nunca a las cifras (--hueco es lo que queda entre el centro y el número). Es la cabecera de la ficha y la tarjeta de la lista: se adapta a su caja (container queries, de ancho y de alto, así que
// className le tiene que dar altura). Al anotar, «+3»
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { teamLabel, teamName } from '@/lib/basket-list';
import { shareOf, type Clock, type Run } from '@/lib/basket-live';
import { reducedMotion, useScoreFx } from '@/lib/score-fx';
import type { BasketGame } from '@/lib/types';
import type { Colors } from './match/parts';
import { Logo, needsPlate } from './shared';

// Las medidas y los movimientos son los de docs/referencias (cada uno una vez, sólo al anotar)
const FX: Record<string, [Keyframe[], number]> = {
  num: [[{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.3 }, { transform: 'scale(1)' }], 450],
  plus: [[{ transform: 'translateY(24px)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { transform: 'translateY(-46px)', opacity: 0 }], 1000],
  logo: [[{ transform: 'none' }, { transform: 'translateY(-22px)', offset: 0.35 }, { transform: 'none', offset: 0.7 }, { transform: 'translateY(-6px)', offset: 0.84 }, { transform: 'none' }], 600],
  light: [[{ opacity: 0 }, { opacity: 0.34, offset: 0.25 }, { opacity: 0 }], 700]
};

export function LiveBoard({ game: g, colors, a, b, clock, at, mode, run, info, corner, className }: {
  game: BasketGame; colors: Colors; a: number | null; b: number | null; clock: Clock; at: number; mode?: string; run?: Run | null;
  info?: { a: string; b: string }; corner?: (side: 'a' | 'b') => ReactNode; className?: string;
}) {
  const fx = useScoreFx(a, b, at, mode), root = useRef<HTMLSpanElement>(null), lean = (shareOf(a, b) - 50) / 14;
  useLayoutEffect(() => {
    if (!fx.n || !root.current || reducedMotion()) return;
    for (const [side, d] of [['a', fx.da], ['b', fx.db]] as const) {
      if (d <= 0) continue;
      for (const [k, [frames, duration]] of Object.entries(FX)) root.current.querySelector(`[data-fx="${side}-${k}"]`)?.animate(frames, { duration, easing: 'ease-out' });
    }
  }, [fx.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const smooth = fx.smooth ? 'width .7s cubic-bezier(.22,.61,.36,1)' : 'none';

  const field = (k: 'a' | 'b') => {
    const t = k === 'a' ? g.away : g.home;
    return (
      <span aria-hidden className={cn('absolute inset-y-0 overflow-hidden [--hueco:calc(5.75cqw+20px)] @[900px]:[--hueco:84px]', k === 'a' ? 'left-0' : 'right-0')} style={{ width: `calc(50% + ${k === 'a' ? lean : -lean} * var(--hueco))`, background: colors[k].bg, transition: smooth }}>
        {t.logo && !needsPlate(g, t) && <span className={cn('absolute top-1/2 h-80 w-80 -translate-y-1/2 opacity-[.17] @[900px]:h-[620px] @[900px]:w-[620px]', k === 'a' ? '-left-24 @[900px]:-left-[190px]' : '-right-24 @[900px]:-right-[190px]')}><Logo team={t} px={310} ghost className="h-full w-full" /></span>}
        <span data-fx={`${k}-light`} className="absolute inset-0 bg-white opacity-0" />
      </span>
    );
  };
  const side = (k: 'a' | 'b') => {
    const t = k === 'a' ? g.away : g.home, mine = k === 'a' ? a : b, other = k === 'a' ? b : a, left = k === 'a', plate = needsPlate(g, t);
    return (
      <span className={cn('relative flex min-w-0 flex-1 flex-col items-center justify-center gap-2 @[900px]:justify-between @[900px]:gap-3',
        left ? 'pl-1 pr-[calc(5.75cqw+20px)] @[900px]:flex-row @[900px]:pl-6 @[900px]:pr-[92px]' : 'pl-[calc(5.75cqw+20px)] pr-1 @[900px]:flex-row-reverse @[900px]:pl-[92px] @[900px]:pr-6')}>
        <span className="flex w-full min-w-0 flex-col items-center text-center @[900px]:w-[124px] @[900px]:shrink-0">
          <span data-fx={`${k}-logo`} className={cn('grid h-[clamp(44px,min(20cqw,32cqh),96px)] w-[clamp(44px,min(20cqw,32cqh),96px)] place-items-center @[900px]:h-[104px] @[900px]:w-[104px]', plate && 'rounded-2xl bg-[#e8eef6] text-[#121215]')}>
            <Logo team={t} px={104} className={plate ? 'h-[80%] w-[80%]' : 'h-full w-full'} />
          </span>
          <span className="mt-1 line-clamp-1 max-w-full text-[13px] font-bold leading-[1.2] [overflow-wrap:anywhere] @[480px]:text-[15px] @[900px]:mt-2 @[900px]:line-clamp-2 @[900px]:text-base">{teamLabel(g, t)}</span>
          {info?.[k] && <span className="hidden text-[13px] leading-5 text-white/85 tnum @[900px]:block">{info[k]}</span>}
        </span>
        <span className="relative">
          <span data-fx={`${k}-num`} className={cn('block text-[clamp(34px,min(25cqw-26px,36cqh),104px)] font-extrabold leading-[.84] tracking-[-.05em] tnum @[900px]:text-[clamp(110px,calc(27cqw-128px),168px)]', mine != null && other != null && mine < other && 'text-[#d4d4dc]')}>{mine ?? '–'}</span>
          <span aria-hidden data-fx={`${k}-plus`} className={cn('absolute -top-6 whitespace-nowrap text-2xl font-extrabold leading-none tnum opacity-0 @[900px]:-top-8 @[900px]:text-[38px]', left ? '-left-1' : '-right-1')}>+{k === 'a' ? fx.da : fx.db}</span>
        </span>
      </span>
    );
  };
  const word = !/^\d/.test(clock.big);
  return (
    <span ref={root} className={cn('@container relative block w-full [container-type:size] overflow-hidden rounded-[14px] bg-surface text-white', className)}>
      <span className="sr-only">{`${teamName(g.league, g.away)} ${a ?? 'sin marcador'}, ${teamName(g.league, g.home)} ${b ?? 'sin marcador'}. ${clock.big} ${clock.sub}`}</span>
      {field('a')}{field('b')}
      <span aria-hidden className="absolute inset-0 flex">{side('a')}{side('b')}</span>
      <span aria-hidden className="absolute left-1/2 top-1/2 flex w-[clamp(72px,11.5cqw+36px,146px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-[14px] bg-zinc-950 px-1.5 py-2.5 text-center text-zinc-50 @[900px]:py-4">
        <span className={cn('font-bold leading-none tracking-[-.02em] tnum', word ? 'text-[13px] @[480px]:text-base @[900px]:text-2xl' : 'text-[22px] @[480px]:text-[32px] @[900px]:text-[46px]')}>{clock.big}</span>
        {clock.sub && <span className="mt-1 text-xs leading-tight text-zinc-300 @[480px]:text-[15px]">{clock.sub}</span>}
        {clock.progress != null && <span className="mt-2 block h-1.5 w-[calc(100%-16px)] overflow-hidden rounded-[3px] bg-zinc-700"><span className="block h-full bg-directo" style={{ width: `${clock.progress * 100}%`, transition: fx.n && mode !== 'parado' ? 'width .5s linear' : 'none' }} /></span>}
      </span>
      {run && <span className="absolute left-1/2 top-2.5 -translate-x-1/2 whitespace-nowrap rounded-[9px] px-2.5 py-1 text-[13px] font-extrabold leading-tight text-[#101014] tnum @[900px]:bottom-3.5 @[900px]:top-auto @[900px]:px-3.5 @[900px]:text-xl" style={{ background: colors[run.side].bar }}>Parcial {run.pts}-0</span>}
      {corner && <>{corner('a')}{corner('b')}</>}
    </span>
  );
}

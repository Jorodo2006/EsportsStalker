// Lo principal de las cuotas: quién gana, el total con su línea para moverla y los hándicaps más igualados. Debajo van todos los mercados
import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn, decimal, odd } from '@/lib/format';
import { teamLabel } from '@/lib/basket-list';
import { mainIndex, spreadsOf, totalsOf, winnerOf, type Price, type TwoSide, type TwoWay } from '@/lib/basket-match';
import { useIntro } from '@/lib/stats-intro';
import type { BasketGame, MatchOdds } from '@/lib/types';
import { BasketOdds, InPlayNote, targetOfGame, useOddsSlip, useUsable } from '@/components/BasketOdds';
import { BookIcon } from '@/components/BookIcon';
import { Rise } from '@/views/football/stats/shared';
import { needsPlate } from '../shared';
import { Card, Logo, twoCols, type Colors } from './parts';

type Slip = ReturnType<typeof useOddsSlip> & { usable: (book: string) => boolean };
const pc = (p: number) => `${decimal(p * 100, 1)} %`;

function OddChip({ slip, way, side, price: p, best, dark }: { slip: Slip; way: TwoWay; side: TwoSide; price: Price; best?: boolean; dark?: boolean }) {
  const args = [way.market.group, side.label, p.book, p.price, way.market.key, side.id] as const, on = slip.picked(...args);
  // En juego, las de antes del partido se ven pero no se añaden
  if (!slip.usable(p.book)) return <span title={`${p.book}: no se puede añadir, el partido ha empezado`} className={cn('inline-flex min-h-9 items-center justify-between gap-2 rounded-lg px-2.5 text-[15px] font-semibold tnum', dark ? 'text-white/80' : 'text-zinc-400')}><BookIcon name={p.book} size={18} />{odd(p.price)}</span>;
  return (
    <button type="button" onClick={() => slip.pick(...args)} aria-pressed={on} aria-label={`${on ? 'Quitar del' : 'Añadir al'} cupón: ${side.label} a ${odd(p.price)} en ${p.book}`}
      title={p.stale ? `${p.book}: leída hace más de 3 h, puede haber cambiado` : p.book}
      className={cn('inline-flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-[15px] font-bold transition tnum active:scale-[.98]',
        on ? 'bg-amber-500 text-zinc-950' : best ? 'bg-zinc-50 text-zinc-950 hover:bg-white' : dark ? 'bg-black/40 text-white hover:bg-black/55' : 'bg-zinc-800 text-zinc-50 hover:bg-zinc-700', p.stale && !on && 'opacity-60')}>
      <BookIcon name={p.book} size={18} />{odd(p.price)}
    </button>
  );
}

// Las cuotas de un lado: primero la casa de la que sale la probabilidad (Winamax si la tiene) y luego las demás. En blanco, la que más paga
const Prices = ({ slip, way, side, end }: { slip: Slip; way: TwoWay; side: TwoSide; end?: boolean }) => (
  <span className={cn('flex flex-wrap gap-1.5', end && 'justify-end')}>{side.prices.map(p => <OddChip key={p.book} slip={slip} way={way} side={side} price={p} best={side.prices.length > 1 && side.bests.includes(p)} />)}</span>
);

// Si la línea no la tiene Winamax, de quién es
const From = ({ way }: { way: TwoWay }) => (way.book === 'Winamax' ? null : <p className="mt-1.5 text-[13px] text-zinc-400">Probabilidad con las cuotas de {way.book}: Winamax no tiene esta línea.</p>);

function Split({ way, colors, live, h, labels }: { way: TwoWay; colors: [string, string]; live: boolean; h: string; labels?: [string, string] }) {
  if (live) return null;
  const cell = 'flex min-w-[84px] items-center whitespace-nowrap font-bold text-[#101014] tnum transition-[width] duration-300';
  return (
    <div className={cn('flex gap-1 text-[15px]', h)}>
      <div className={cn(cell, 'bk-sx origin-left rounded-l-lg pl-3')} style={{ width: `${way.prob * 100}%`, background: colors[0] }}>{labels?.[0]} {pc(way.prob)}</div>
      <div className={cn(cell, 'bk-sx flex-1 origin-right justify-end rounded-r-lg pr-3')} style={{ background: colors[1] }}>{labels?.[1]} {pc(1 - way.prob)}</div>
    </div>
  );
}

export function OddsMain({ game, colors, odds }: { game: BasketGame; colors: Colors; odds?: MatchOdds }) {
  const target = targetOfGame(game), play = useIntro(`bk:${game.id}:odds`), slip = { ...useOddsSlip(target, odds), usable: useUsable(target, odds) }, live = game.state === 'in';
  const winner = winnerOf(odds), totals = totalsOf(odds), spreads = spreadsOf(odds);
  return (
    <div className="flex flex-col gap-4">
      <InPlayNote target={target} data={odds} />
      {winner && (
        <Card play={play} title="Quién gana" sub={live ? undefined : `Probabilidad según las cuotas de ${winner.book}, sin su margen. En blanco, la que más paga`}>
          <div className={twoCols}>
            {(['away', 'home'] as const).map((s, i) => {
              const t = game[s], side = winner.sides[i], c = i ? colors.b : colors.a, plate = needsPlate(game, t);
              return (
                <div key={s} className="flex min-w-0 items-center gap-3 rounded-xl px-3.5 py-4 text-white sm:gap-[18px] sm:px-5" style={{ background: c.bg }}>
                  <span className={cn('grid h-14 w-14 shrink-0 place-items-center sm:h-[72px] sm:w-[72px]', plate && 'rounded-xl bg-[#e8eef6] text-[#121215]')}><Logo team={t} px={72} className={plate ? 'h-[82%] w-[82%]' : 'h-full w-full'} /></span>
                  <div className="min-w-0 flex-1">
                    <div title={t.name} className="line-clamp-2 text-[15px] font-semibold leading-tight [overflow-wrap:anywhere]">{teamLabel(game, t)}</div>
                    {!live && <div className="mt-1 whitespace-nowrap text-[26px] font-extrabold leading-none tnum sm:text-4xl"><Rise value={(i ? 1 - winner.prob : winner.prob) * 100} digits={1} suffix=" %" delay={0.2} /></div>}
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5">{side.prices.map(p => <OddChip key={p.book} slip={slip} way={winner} side={side} price={p} best={side.bests.includes(p)} dark />)}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {!!(totals.length || spreads.length) && (
        <div className={twoCols}>
          {!!totals.length && <Total lines={totals} slip={slip} play={play} live={live} />}
          {!!spreads.length && (
            <Card play={play} title="Hándicap">
              <div className="flex flex-col gap-4">
                {spreads.map(w => {
                  const at = (l: number) => `${l > 0 ? '+' : l < 0 ? '−' : ''}${decimal(Math.abs(l), 1)}`;
                  return (
                    <div key={w.market.key}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 font-bold text-zinc-50 tnum"><span className="text-[15px] sm:text-lg">{game.away.abbr} {at(w.line!)}</span><Prices slip={slip} way={w} side={w.sides[0]} /></span>
                        <span className="flex min-w-0 flex-wrap-reverse items-center justify-end gap-x-2.5 gap-y-1 font-bold text-zinc-50 tnum"><Prices slip={slip} way={w} side={w.sides[1]} end /><span className="text-[15px] sm:text-lg">{game.home.abbr} {at(-w.line!)}</span></span>
                      </div>
                      <Split way={w} colors={[colors.a.bar, colors.b.bar]} live={live} h="h-[30px]" />
                      {!live && <From way={w} />}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}
      <div className="flex flex-col gap-3">
        {!!odds?.markets.length && <h2 className="px-1 text-xl font-bold text-zinc-50">Todas las cuotas</h2>}
        <BasketOdds game={game} noNote />
      </div>
    </div>
  );
}

// La línea se mueve entre las que dan las casas. Se guarda la línea y no su puesto: con una lectura nueva la lista cambia
function Total({ lines, slip, play, live }: { lines: TwoWay[]; slip: Slip; play: boolean; live: boolean }) {
  const [line, setLine] = useState<number | null>(null);
  const found = lines.findIndex(l => l.line === line), i = found >= 0 ? found : mainIndex(lines), w = lines[i];
  const step = (d: number, label: string, icon: React.ReactNode) => (
    <button type="button" aria-label={label} disabled={!lines[i + d]} onClick={() => setLine(lines[i + d].line)} className="grid h-[52px] w-[52px] shrink-0 cursor-pointer place-items-center rounded-xl bg-zinc-800 text-zinc-50 transition hover:bg-zinc-700 disabled:cursor-default disabled:opacity-35">{icon}</button>
  );
  return (
    <Card play={play} title="Total de puntos">
      <div className="my-4 flex items-center justify-center gap-3 sm:gap-6">
        {step(-1, 'Bajar la línea', <Minus size={22} />)}
        <div aria-live="polite" className="min-w-[150px] text-center text-5xl font-extrabold leading-none tracking-tight text-zinc-50 tnum sm:min-w-[180px] sm:text-[60px]">{decimal(w.line!, 1)}</div>
        {step(1, 'Subir la línea', <Plus size={22} />)}
      </div>
      <Split way={w} colors={['var(--acc-500)', '#d5d5db']} live={live} h="h-14" labels={['Más', 'Menos']} />
      {!live && <From way={w} />}
      <div className="mt-3 flex items-start justify-between gap-3">
        {w.sides.map((s, k) => <span key={s.id} className={cn('flex items-center gap-2 text-sm text-zinc-300', k && 'flex-row-reverse')}>{k ? 'Menos' : 'Más'}<Prices slip={slip} way={w} side={s} end={!!k} /></span>)}
      </div>
    </Card>
  );
}

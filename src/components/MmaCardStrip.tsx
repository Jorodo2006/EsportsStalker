// Tira de carteleras de MMA, en vez de la de días de los demás deportes: cada cartelera con su nombre, cuántos combates tiene y
// los días que coge en hora de España (las de la UFC en América, el sábado y el domingo). La elegida, en gris claro como el día.
// La organización va con su logo (mma-logos.tsx) en vez de escrita: «[UFC] Fight Night», «[PFL] Lyon»
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/format';
import type { MmaCard } from '@/lib/types';
import { cardDaysText, cardTitle } from '@/lib/mma-cards';
import { ScrollRow } from './ui';
import { LiveDot } from './sport';
import { OrgLogo, withoutOrg } from './mma-logos';

export function MmaCardStrip({ cards, value, onChange, loading }: {
  cards: MmaCard[]; value: string | null; onChange: (c: MmaCard) => void; loading?: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const sel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const row = strip.current, b = sel.current;
    if (!row || !b) return;
    const x = b.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollTo({ left: row.scrollLeft + x - (row.clientWidth - b.offsetWidth) / 2 });
  }, [value, cards.length]);
  if (!cards.length) return <p className="py-2 text-sm text-zinc-500">{loading ? 'Cargando carteleras…' : 'No hay carteleras en estas semanas.'}</p>;
  return (
    <ScrollRow stripRef={strip} className="gap-1" aria-label="Carteleras">
      {cards.map(c => {
        const on = c.key === value;
        const { title, main } = cardTitle(c.event);
        return (
          <button key={c.key} ref={on ? sel : undefined} onClick={() => onChange(c)} aria-pressed={on} title={c.event}
            className={cn('ui-cartelera relative flex shrink-0 cursor-pointer flex-col items-start rounded-md px-3.5 py-1.5 text-left transition',
              on ? 'is-on bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100')}>
            <span className="flex max-w-60 items-center gap-1.5 text-sm font-medium">
              <OrgLogo org={c.org} className="h-3" />
              {withoutOrg(title, c.orgName) !== c.orgName && <span className="shrink-0">{withoutOrg(title, c.orgName)}</span>}
              {main && <span className={cn('ui-cartelera-x truncate font-normal', on ? 'text-zinc-300' : 'text-zinc-500')}>{main}</span>}
            </span>
            <span className={cn('ui-cartelera-x text-xs tnum', on ? 'text-zinc-400' : 'text-zinc-600')}>
              {cardDaysText(c)} · {c.count} {c.count === 1 ? 'combate' : 'combates'}
            </span>
            {c.live > 0 && <LiveDot className="absolute right-1.5 top-1.5" />}
          </button>
        );
      })}
    </ScrollRow>
  );
}

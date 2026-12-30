// Líneas raras (server/services/odds/odd-lines.js): una casa tiene una línea o una cuota muy distinta de las otras en lo mismo. Puede ser
// un error de la casa, una noticia que las otras no tienen todavía o una lectura mal hecha nuestra: se enseña para comprobarla, nunca
// como recomendación. Con las cuotas ya leídas: no lanza lecturas
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ageMinutes } from '@/lib/surebets';
import { useStarted } from '@/lib/use-started';
import { cn, decEs, decimal, fmtTime, odd, pct, shortDay } from '@/lib/format';
import type { OddLine, OddLineMatch } from '@/lib/types';
import { Badge, chip, Empty, ErrorBox, Loading, panelCls, PlayNotice, ScrollRow } from '@/components/ui';
import { BookIcon } from '@/components/BookIcon';
import { CheckButtons } from '@/components/plan/CheckButtons';
import { useMedia } from '@/lib/use-media';

const SPORT: Record<string, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol' };
const LEAGUE: Record<string, string> = { nba: 'NBA', wnba: 'WNBA', nbl: 'NBL', euroleague: 'Euroliga', eurocup: 'EuroCup' };
const SPORTS = ['all', 'basket', 'football', 'tennis'] as const;
type SportF = (typeof SPORTS)[number];
const dayTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toDateString() === new Date().toDateString() ? 'Hoy' : shortDay(d)} ${fmtTime(iso)}`;
};

export function OddLines() {
  const [sport, setSport] = useState<SportF>('all');
  const { data, isLoading, error } = useQuery({ queryKey: ['odd-lines'], queryFn: () => window.api.odds.oddLines(), staleTime: 2 * 60e3, refetchInterval: 5 * 60e3 });
  const started = useStarted();
  const all = (data?.list ?? []).filter(m => !started.match(m.match));
  const list = sport === 'all' ? all : all.filter(m => m.match.sport === sport);
  const count = (s: SportF) => all.filter(m => s === 'all' || m.match.sport === s).reduce((n, m) => n + m.lines.length, 0);
  // En el teléfono, arriba sólo los filtros y la explicación debajo de la lista: así lo primero que se ve es la lista
  const phone = !useMedia('(min-width: 640px)');
  const about = (
    <p className="text-[13px] leading-5 text-zinc-300">
      Sitios en los que una casa tiene una línea o una cuota <b>muy distinta</b> de las otras en lo mismo. Puede ser un error de la casa, una
      noticia que las otras todavía no tienen o una lectura nuestra mal hecha. <b>No son recomendaciones:</b> ábrela en las casas antes de nada.
    </p>
  );
  return (
    <div className="flex flex-col gap-4">
      <section className={cn('flex flex-col gap-3', !phone && cn(panelCls, 'p-4'))}>
        {!phone && about}
        <ScrollRow className="gap-2" role="group" aria-label="Deporte">
          {SPORTS.map(k => (
            <button key={k} type="button" className={chip(sport === k)} aria-pressed={sport === k} onClick={() => setSport(k)}>
              {k === 'all' ? 'Todos' : SPORT[k]}<span className="tnum text-zinc-500">{count(k)}</span>
            </button>
          ))}
        </ScrollRow>
        {data && <span className="text-xs text-zinc-500">Revisados {data.matches} partidos con cuotas de al menos dos casas · {fmtTime(data.at)}</span>}
      </section>
      {isLoading ? <Loading label="Comparando las líneas de las casas…" /> : error ? <ErrorBox error={error} /> : !list.length ? (
        <Empty>Ahora mismo las casas coinciden{sport !== 'all' ? ` en ${SPORT[sport].toLowerCase()}` : ''}. Sólo se comparan lecturas de menos de 3 h y hechas con menos de hora y media entre ellas.</Empty>
      ) : list.flatMap(m => m.lines.map(x => <LineCard key={`${m.match.a.name}|${m.match.start}|${x.id}`} m={m} x={x} />))}
      {phone && <section className={cn(panelCls, 'p-4')}>{about}</section>}
      <p className="text-xs leading-5 text-zinc-500">Las casas pueden anular una apuesta hecha en una cuota claramente equivocada. <PlayNotice /></p>
    </div>
  );
}

function LineCard({ m, x }: { m: OddLineMatch; x: OddLine }) {
  const books = (x.lines ?? x.prices ?? []).map(l => l.book);
  const age = ageMinutes(m.read, books);
  return (
    <section className={cn(panelCls, 'overflow-hidden')}>
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800/70 px-4 py-3">
        <div className="min-w-0">
          <div className="text-xs text-zinc-500">{[SPORT[m.match.sport], LEAGUE[m.match.league.toLowerCase()] ?? m.match.league, dayTime(m.match.start)].filter(Boolean).join(' · ')} · {m.match.a.name} - {m.match.b.name}</div>
          <div className="line-clamp-2 text-sm font-semibold text-zinc-100">{decEs(x.kind === 'price' ? `${x.market} · ${(x.label ?? '').split(' · ').pop()}` : x.market)}</div>
        </div>
        <div className="shrink-0 text-right text-xs text-zinc-500">
          <div className="text-sm font-semibold text-zinc-100 tnum">{x.kind === 'line' ? `${decimal(x.gap, 1)} de diferencia` : `${pct(x.gap)} de diferencia`}</div>
          {x.kind === 'price' ? 'en probabilidad' : 'entre líneas'}
        </div>
      </div>
      <ul className="divide-y divide-zinc-800/60">
        {x.lines?.map(l => (
          <li key={l.book} className="flex items-center gap-3 px-4 py-2.5 text-[13px] tnum">
            <BookIcon name={l.book} size={16} /><span className="text-zinc-300">{l.book}</span>{x.odd === l.book && <Badge>Se sale</Badge>}
            <span className="ml-auto font-semibold text-zinc-50">{decimal(l.line, 1)}</span>
            <span className="text-xs text-zinc-500">{x.type === 'spread' ? `${odd(l.over)} / ${odd(l.under)}` : `más ${odd(l.over)} · menos ${odd(l.under)}`}</span>
          </li>
        ))}
        {x.prices?.map(p => (
          <li key={p.book} className="flex items-center gap-3 px-4 py-2.5 text-[13px] tnum">
            <BookIcon name={p.book} size={16} /><span className="text-zinc-300">{p.book}</span><span className="ml-auto font-semibold text-zinc-50">{odd(p.price)}</span>
          </li>
        ))}
      </ul>
      {age !== null && <div className="px-4 pb-2 text-xs text-zinc-500 tnum">la lectura más vieja, de hace {age} min</div>}
      <CheckButtons c={{ kind: 'odd', match: m.match, key: x.key, books, edge: x.gap, age }} />
    </section>
  );
}

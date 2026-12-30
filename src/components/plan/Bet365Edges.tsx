// «Bet365 paga más» (server/services/odds/bet365-edges.js): las selecciones en las que Bet365 paga claramente más que la mejor de
// Winamax y Betway. Bet365 se lee pocas veces al día y a veces va tarde: ahí puede haber valor. El valor sale de la probabilidad sin
// margen de las otras casas, no del modelo. Con las cuotas ya leídas: no gasta cupo de OddsPapi ni lanza lecturas
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '@/lib/app-context';
import { useStarted } from '@/lib/use-started';
import { ageText } from '@/lib/book-age';
import { cn, decEs, fmtTime, odd, pct, shortDay } from '@/lib/format';
import type { Bet365EdgeMatch } from '@/lib/types';
import { Button, chip, Empty, ErrorBox, Loading, panelCls, PlayNotice, ScrollRow } from '@/components/ui';
import { BookIcon, BookTag } from '@/components/BookIcon';
import { MatchDuo, useMatchFaces } from '@/components/MatchFaces';
import { PickAvatar } from '@/components/PickParts';
import { useMedia } from '@/lib/use-media';

const SPORT: Record<string, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'Esports' };
const SPORTS = ['all', 'football', 'basket', 'tennis'] as const;
type SportF = (typeof SPORTS)[number];
const dayTime = (iso: string) => {
  const d = new Date(iso), today = new Date();
  return `${d.toDateString() === today.toDateString() ? 'Hoy' : shortDay(d)} ${fmtTime(iso)}`;
};
const signedPct = (v: number) => `${v > 0 ? '+' : '−'}${pct(Math.abs(v))}`;

export function Bet365Edges() {
  const [sport, setSport] = useState<SportF>('all');
  const { data, isLoading, error } = useQuery({ queryKey: ['bet365-edges'], queryFn: () => window.api.odds.bet365(), staleTime: 2 * 60e3, refetchInterval: 5 * 60e3 });
  const started = useStarted();
  const all = (data?.list ?? []).filter(m => !started.match(m.match));
  const list = sport === 'all' ? all : all.filter(m => m.match.sport === sport);
  const count = (s: SportF) => (s === 'all' ? all.length : all.filter(m => m.match.sport === s).length);
  const faces = useMatchFaces(list.map(m => ({ match: m.match, keys: m.edges.map(e => e.key) })));
  // En el teléfono, arriba sólo los filtros y la explicación debajo de la lista: así lo primero que se ve es la lista
  const phone = !useMedia('(min-width: 640px)');
  const about = (
    <p className="text-[13px] leading-5 text-zinc-300">
      Selecciones en las que <b>Bet365 paga un 8 % o más</b> que la mejor de Winamax y Betway. Bet365 se lee unas pocas veces al día y a
      veces va tarde frente a las otras, que se leen cada pocos minutos: ahí puede haber valor. El <b>valor</b> se calcula con la
      probabilidad de las otras casas sin su margen, no con el modelo de Sharpex.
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
      </section>
      {isLoading ? <Loading label="Comparando Bet365 con las otras casas…" /> : error ? <ErrorBox error={error} /> : !list.length ? (
        <Empty>
          Ahora mismo Bet365 no paga claramente más que las otras en nada{sport !== 'all' ? ` de ${SPORT[sport].toLowerCase()}` : ''}.
          Sólo cuentan sus cuotas de menos de 3 h: se leen por la mañana y antes de cada partido.
        </Empty>
      ) : list.map(m => <MatchEdges key={`${m.match.a.name}|${m.match.b.name}|${m.match.start}`} m={m} faces={faces} />)}
      {phone && <section className={cn(panelCls, 'p-4')}>{about}</section>}
      <p className="text-xs leading-5 text-zinc-500">
        Comprueba la cuota en Bet365 antes de apostar: puede haber cambiado desde la lectura. Una diferencia muy grande suele ser una línea mal
        emparejada, por eso no salen las de más de un 50 %. <PlayNotice />
      </p>
    </div>
  );
}

// Cada selección con su cara (el jugador de una línea de jugador; el equipo o jugador de un ganador, hándicap o puntos de un equipo);
// las del partido entero (totales) dejan el hueco, para que las filas sigan alineadas
function MatchEdges({ m, faces }: { m: Bet365EdgeMatch; faces: ReturnType<typeof useMatchFaces> }) {
  const { openBet } = useApp();
  const event = `${m.match.a.name} - ${m.match.b.name}`;
  const faceOf = (e: Bet365EdgeMatch['edges'][number]) => faces.faceOf(m.match, e.key, e.out);
  const withFaces = m.edges.some(e => faceOf(e));
  return (
    <section className={cn(panelCls, 'overflow-hidden')}>
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <MatchDuo sides={faces.sides(m.match)} />
          <div className="min-w-0">
            <div className="text-xs text-zinc-500">
              {[SPORT[m.match.sport] ?? m.match.sport, m.match.league, dayTime(m.match.start)].filter(Boolean).join(' · ')}
              {m.read && <span className="sm:hidden"> · Bet365 {ageText(Date.now() - m.read)}</span>}
            </div>
            <div className="line-clamp-2 text-sm font-semibold text-zinc-100" title={event}>{event}</div>
          </div>
        </div>
        {m.read && <span className="hidden shrink-0 text-xs text-zinc-500 sm:block">Bet365 {ageText(Date.now() - m.read)}</span>}
      </div>
      <ul className="divide-y divide-zinc-800/60">
        {m.edges.map(e => (
          <li key={`${e.key}|${e.out}`} className="flex flex-col gap-2 px-4 py-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_150px_110px_auto] sm:items-center sm:gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {withFaces && (faceOf(e) ? <PickAvatar {...faceOf(e)!} /> : <span className="w-10 shrink-0" />)}
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-zinc-100" title={decEs(e.label)}>{decEs(e.label)}</div>
                <div className="truncate text-xs text-zinc-500">{decEs(e.market)}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[13px] tnum sm:justify-end">
              <BookIcon name="Bet365" size={16} /><span className="font-semibold text-zinc-50">{odd(e.price)}</span>
              <span className="text-xs text-zinc-500">frente a {odd(e.other.price)} en <BookTag name={e.other.book} size={12} className="align-middle" /></span>
            </div>
            <div className="flex items-baseline gap-3 sm:block sm:text-right" title="Probabilidad sin el margen de las otras casas y el valor de la cuota de Bet365 con ella">
              <span className={cn('text-[13px] font-semibold tnum', e.ev > 0 ? 'text-emerald-400' : 'text-zinc-300')}>{signedPct(e.ev)} valor</span>
              <span className="block text-xs text-zinc-500 tnum">paga {signedPct(e.diff)} · prob. {pct(e.p)}</span>
            </div>
            <Button size="sm" variant="secondary" className="self-start sm:self-auto" title="Apuntar esta apuesta en Mis apuestas"
              onClick={() => openBet({ sport: m.match.sport, league: m.match.league, event, market: e.market, selection: e.label, odds: e.price, bookmaker: 'Bet365', quote: { sport: m.match.sport, start: m.match.start, book: 'Bet365' } })}>
              Apuntar
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

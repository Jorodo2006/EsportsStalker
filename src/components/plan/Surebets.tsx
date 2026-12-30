import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useApp, useCurrency } from '@/lib/app-context';
import { useStarted } from '@/lib/use-started';
import { ageMinutes, bestStakes } from '@/lib/surebets';
import { jobFailed, jobStage, waitJob } from '@/lib/odds-read';
import { cn, decEs, fmtTime, money, odd, pct, shortDay } from '@/lib/format';
import { Badge, Button, chip, Empty, ErrorBox, Field, Input, Loading, panelCls, PlayNotice, ScrollRow } from '@/components/ui';
import type { SurebetMatch, Surebet } from '@/lib/types';
import { CheckButtons } from '@/components/plan/CheckButtons';
import { filterSurebets, SUREBET_SPORTS, type SurebetSport } from '@/lib/surebets';
import { MatchDuo, useMatchFaces } from '@/components/MatchFaces';
import { PickAvatar } from '@/components/PickParts';
import { BookTag } from '../BookIcon';
import { useMedia } from '@/lib/use-media';

// Surebets entre Winamax, Betway y Bet365 (server/services/odds/surebets.js): apostar a cada selección en la casa que mejor la paga y
// ganar salga lo que salga. Con las cuotas ya leídas: no lanza lecturas solas (las casas pueden bloquear), sólo la del partido que
// se pida con «Volver a leer». El servidor las busca solo tras cada lectura y cada 15 minutos y avisa de las nuevas (campana y
// notificación); la pantalla se recarga con ese aviso. Va en su pantalla (views/SurebetsView.tsx).

const SPORT: Record<string, string> = { lol: 'Esports', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };
const KEY = 'surebets-total';
const SPORT_KEY = 'surebets-sport';
// Las ligas de baloncesto se guardan con su código
const LEAGUE: Record<string, string> = { EUROLEAGUE: 'Euroliga', EUROCUP: 'EuroCup' };
const OLD_MIN = 30; // una lectura de más de media hora puede haber cambiado
const dayTime = (iso: string) => {
  const d = new Date(iso), today = new Date();
  const same = d.toDateString() === today.toDateString();
  return `${same ? 'Hoy' : shortDay(d)} ${fmtTime(iso)}`;
};

export function Surebets() {
  const cur = useCurrency();
  const [total, setTotal] = useState(() => { try { return localStorage.getItem(KEY) || '100'; } catch { return '100'; } });
  const amount = Number(total.replace(',', '.')) || 0;
  const [sport, setSportState] = useState<SurebetSport>(() => {
    try { const v = localStorage.getItem(SPORT_KEY); return (SUREBET_SPORTS as readonly string[]).includes(v ?? '') ? v as SurebetSport : 'all'; } catch { return 'all'; }
  });
  const setSport = (v: SurebetSport) => { setSportState(v); try { localStorage.setItem(SPORT_KEY, v); } catch { /* sin almacenamiento */ } };
  const qc = useQueryClient();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['surebets'], queryFn: () => window.api.odds.surebets(), staleTime: 2 * 60e3, refetchInterval: 5 * 60e3
  });
  // Un aviso nuevo puede ser una surebet: se vuelve a mirar
  useEffect(() => window.api.onAlert(() => qc.invalidateQueries({ queryKey: ['surebets'] })), [qc]);
  // Con el partido empezado, fuera: las cuotas son de antes
  const started = useStarted();
  // Las del deporte elegido, de más a menos beneficio, y cuántas hay de cada uno para los filtros
  const { items, counts } = filterSurebets((data?.list ?? []).filter(m => !started.match(m.match)), sport);
  const faces = useMatchFaces(items.map(({ m, a }) => ({ match: m.match, keys: [a.key] })));
  // En el teléfono la explicación y los avisos van debajo de la lista, y arriba sólo los filtros, el dinero y buscar, en una fila: así la
  // primera surebet sale en la primera pantalla
  const phone = !useMedia('(min-width: 640px)');
  const about = (
    <p className="text-[13px] leading-5 text-zinc-300">
      Una surebet es un mercado en el que Winamax, Betway y Bet365 no están de acuerdo: apostando a cada opción en la casa que mejor la paga,
      con el reparto de abajo, se cobra más de lo apostado salga lo que salga. Salen pocas y duran poco.
      Se buscan solas tras cada lectura de cuotas y cada 15 minutos, y si sale una nueva te llega el aviso al momento
      (actívalo o quítalo en <b>Tu cuenta</b>).
    </p>
  );
  const warnings = (
    <ul className="list-disc space-y-0.5 pl-4 text-xs text-zinc-500">
      <li>Antes de apostar, comprueba las cuotas en cada casa: pueden haber cambiado desde la lectura. Si una ya no está, no apuestes las otras. Las de Bet365 sólo cuentan si se leyeron hace menos de una hora.</li>
      <li>Las casas limitan las cuentas que hacen surebets a menudo.</li>
      <li>Cada casa tiene sus reglas si el partido se suspende o un tenista se retira: en ese caso una apuesta puede anularse y la otra no.</li>
    </ul>
  );
  const setAmount = (v: string) => { setTotal(v); try { localStorage.setItem(KEY, v); } catch { /* sin almacenamiento */ } };

  return (
    <div className="flex flex-col gap-4">
      <section className={cn('flex flex-col gap-3', !phone && cn(panelCls, 'p-4'))}>
        {!phone && about}
        <ScrollRow className="gap-2" role="group" aria-label="Deporte">
          {SUREBET_SPORTS.filter(k => k === 'all' || ['basket', 'tennis', 'football'].includes(k) || counts[k]).map(k => (
            <button key={k} type="button" className={chip(sport === k)} aria-pressed={sport === k} onClick={() => setSport(k)}>
              {k === 'all' ? 'Todos' : SPORT[k]}
              <span className="tnum text-zinc-500">{counts[k] ?? 0}</span>
            </button>
          ))}
        </ScrollRow>
        {phone ? (
          <div className="flex items-center gap-2">
            <label htmlFor="surebets-total" className="shrink-0 text-[13px] text-zinc-400">Dinero total</label>
            <div className="relative w-28">
              <Input id="surebets-total" inputMode="decimal" value={total} onChange={e => setAmount(e.target.value)} className="pr-8 tnum" />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-500">{cur}</span>
            </div>
            <Button variant="secondary" className="ml-auto shrink-0" disabled={isFetching} onClick={() => refetch()}>
              <RefreshCw size={15} className={cn(isFetching && 'animate-spin')} />Buscar
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <Field label="Dinero total">
                <Input inputMode="decimal" value={total} onChange={e => setAmount(e.target.value)} />
              </Field>
            </div>
            <Button variant="secondary" disabled={isFetching} onClick={() => refetch()}>
              <RefreshCw size={15} className={cn(isFetching && 'animate-spin')} />Buscar otra vez
            </Button>
            {data && <span className="pb-2 text-xs text-zinc-500">Revisados {data.matches}{data.total != null ? ` de ${data.total}` : ''} partidos: los que tienen cuotas de al menos dos casas{data.total != null ? ` (${data.one ?? 0} tienen de una sola y ${Math.max(0, data.total - data.matches - (data.one ?? 0))} de ninguna todavía)` : ''} · {fmtTime(data.at)}</span>}
          </div>
        )}
        {!phone && warnings}
      </section>

      {isLoading ? <Loading label="Buscando surebets…" />
        : error ? <ErrorBox error={error} />
        : !items.length ? (
          <Empty>
            <span>Ahora mismo no hay surebets{sport === 'all' ? '' : ` de ${SPORT[sport].toLowerCase()}`} entre Winamax, Betway y Bet365.</span>
            <span className="mt-1 block text-xs text-zinc-500">Se buscan en los partidos de las próximas 48 h con cuotas de al menos dos casas. Te avisamos en cuanto salga una.</span>
          </Empty>
        ) : items.map(({ m, a }) => <SurebetCard key={`${m.match.a.name}|${m.match.b.name}|${a.key}`} m={m} a={a} amount={amount} cur={cur} faces={faces} />)}
      {phone && (
        <section className={cn(panelCls, 'flex flex-col gap-3 p-4')}>
          {about}
          {warnings}
          {data && <span className="text-xs text-zinc-500">Revisados {data.matches}{data.total != null ? ` de ${data.total}` : ''} partidos con cuotas de al menos dos casas · {fmtTime(data.at)}</span>}
        </section>
      )}
      <PlayNotice />
    </div>
  );
}

function SurebetCard({ m, a, amount, cur, faces }: { m: SurebetMatch; a: Surebet; amount: number; cur: string; faces: ReturnType<typeof useMatchFaces> }) {
  const { openBet, toast } = useApp();
  const qc = useQueryClient();
  const [reading, setReading] = useState<string | null>(null);
  const r = bestStakes(a.legs, amount);
  // La línea de un jugador lleva su foto en el mercado; un ganador o un hándicap, la cara de cada lado en su selección
  const player = a.key.startsWith('player|') ? faces.faceOf(m.match, a.key) : null;
  const legFace = (id: string) => (player ? null : faces.faceOf(m.match, a.key, id));
  const withFaces = a.legs.some(l => legFace(l.id));
  const age = ageMinutes(m.read, [...new Set(a.legs.map(l => l.book))]);
  const event = `${m.match.a.name} - ${m.match.b.name}`;
  const note = (l: { label: string; price: number; book: string; stake: number }) => openBet({
    sport: m.match.sport, league: m.match.league, event, market: a.market, selection: l.label, odds: l.price, bookmaker: l.book, quote: { sport: m.match.sport, start: m.match.start, book: l.book }, ...(r ? { stake: l.stake } : {})
  });

  async function reread() {
    setReading('Pidiendo la lectura…');
    try {
      const job = await window.api.odds.auto(m.match, a.key);
      const done = await waitJob(job, j => setReading(jobStage(j)));
      if (done && jobFailed(done)) toast('No se pudo leer el partido en las casas');
      await qc.fetchQuery({ queryKey: ['surebets'], queryFn: () => window.api.odds.surebets(true) });
    } catch (e) { toast((e as Error).message); } finally { setReading(null); }
  }

  return (
    <section className={cn(panelCls, 'overflow-hidden')}>
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <MatchDuo sides={faces.sides(m.match)} />
          <div className="min-w-0">
            <div className="text-xs text-zinc-500">{[SPORT[m.match.sport] ?? m.match.sport, LEAGUE[m.match.league] ?? m.match.league, dayTime(m.match.start)].filter(Boolean).join(' · ')}</div>
            <div className="line-clamp-2 text-sm font-semibold text-zinc-100" title={event}>{event}</div>
            <div className="text-xs text-zinc-400">{decEs(a.market)}</div>
            {a.check && <Badge className="mt-1 sm:hidden">Comprueba las cuotas</Badge>}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-lg font-semibold text-emerald-400 tnum">+{pct(a.edge)}</div>
          {a.check && <Badge className="hidden sm:inline-flex">Comprueba las cuotas</Badge>}
        </div>
      </div>
      {player && (
        <div className="flex items-center gap-3 border-b border-zinc-800/70 px-4 py-2.5">
          <PickAvatar {...player} />
          <span className="min-w-0 truncate text-[13px] font-semibold text-zinc-100">{player.name}</span>
        </div>
      )}
      <ul className="divide-y divide-zinc-800/60">
        {(r?.stakes ?? a.legs.map(l => ({ ...l, stake: 0, returns: 0 }))).map(l => (
          <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_90px_120px_auto]">
            <div className="flex min-w-0 items-center gap-3">
              {withFaces && (legFace(l.id) ? <PickAvatar {...legFace(l.id)!} /> : <span className="w-10 shrink-0" />)}
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-zinc-100">{decEs(l.label)}</div>
                <div className="flex items-center gap-1 text-xs text-zinc-500">en <BookTag name={l.book} size={12} /></div>
              </div>
            </div>
            <div className="text-right text-[13px] font-semibold tnum">{odd(l.price)}</div>
            <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:block sm:text-right">
              {r ? <>
                <div className="text-[13px] text-zinc-100 tnum">apuesta {money(l.stake, cur)}</div>
                <div className="text-xs text-zinc-500 tnum">cobras {money(l.returns, cur)}</div>
              </> : <span className="text-xs text-zinc-500">Pon el dinero total</span>}
              <Button size="sm" variant="ghost" className="sm:hidden" onClick={() => note(l)}>Apuntar</Button>
            </div>
            <Button size="sm" variant="ghost" className="hidden sm:inline-flex" title="Apuntar esta apuesta en Mis apuestas" onClick={() => note(l)}>Apuntar</Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 px-4 py-2.5 text-xs">
        <span className="text-zinc-400 tnum">
          {r ? <>Apuestas {money(r.spent, cur)} y ganas <span className={r.worst > 0 ? 'text-emerald-400' : 'text-rose-400'}>{money(r.worst, cur)}</span>{r.best - r.worst > 0.01 ? ` a ${money(r.best, cur)}` : ''}</> : null}
        </span>
        <span className="flex items-center gap-2">
          <span className={cn('tnum', age !== null && age > OLD_MIN ? 'text-zinc-200' : 'text-zinc-500')}>
            {reading ?? (age === null ? '' : `leída hace ${age} min${age > OLD_MIN ? ': puede haber cambiado' : ''}`)}
          </span>
          <Button size="sm" variant="secondary" className="shrink-0 whitespace-nowrap" disabled={!!reading} onClick={reread}>
            <RefreshCw size={14} className={cn(reading && 'animate-spin')} />Volver a leer
          </Button>
        </span>
      </div>
      <CheckButtons c={{ kind: 'sure', match: m.match, key: a.key, books: a.legs.map(l => l.book), edge: a.edge, age }} />
    </section>
  );
}

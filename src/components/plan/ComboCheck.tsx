// «Valorar una combinada» (sólo administradores, en el plan): se sube la captura de una combinada, se lee como en «Subir ticket»
// (OCR en el servidor, la imagen no se guarda) y cada selección se busca entre las líneas que ya ha calculado el modelo
// (checkCombo de src/lib/combo-check.ts). Las que no están (no hemos leído esa línea o ese partido) se calculan con la cuota del propio
// ticket: las de tenis, fútbol y MMA en el servidor (/picks/price), las de baloncesto aquí (useTicketBasket). El modelo saca su
// probabilidad de su estadística (goles, Elo, los partidos de cada jugador), sin cuotas. No apunta nada ni lee cuotas:
// sólo dice si, según el modelo, la cuota compensa.
import { useEffect, useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ImageUp } from 'lucide-react';
import { cn, decEs, odd, pct } from '@/lib/format';
import type { TicketLeg, TicketScan } from '@/lib/types';
import type { PlanPick, PlanSport } from '@/lib/plan';
import { fromFootballLines, fromMmaLines, fromTennisBoard } from '@/lib/plan-sources';
import { checkCombo, type ComboLevel } from '@/lib/combo-check';
import { Badge, Button, panelCls } from '@/components/ui';
import { PickAvatar } from '@/components/PickParts';
import { prepareTicketImage } from '@/components/TicketScan';
import { usePlanPool } from './usePlanPool';
import { useTicketBasket } from './useTicketBasket';

const TONE: Record<ComboLevel, 'success' | 'info' | 'danger' | 'neutral'> = { good: 'success', fair: 'info', bad: 'danger', unknown: 'neutral' };
const PLAN: PlanSport[] = ['basket', 'football', 'tennis', 'mma'];
const evCls = (v: number | null) => (v == null ? 'text-zinc-600' : v >= 0.02 ? 'text-emerald-400' : v < -0.05 ? 'text-rose-400' : 'text-zinc-300');
const evText = (v: number | null) => (v == null ? '–' : `${v > 0 ? '+' : ''}${pct(v)}`);
// Los deportes que calcula el servidor con la cuota del ticket (el baloncesto, en el navegador: useTicketBasket)
const PRICED = ['football', 'tennis', 'mma'] as const;
type Priced = typeof PRICED[number];
const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
async function priceOf(sport: Priced, legs: TicketLeg[]): Promise<PlanPick[]> {
  if (sport === 'football') return fromFootballLines(await window.api.football.picksPrice(legs));
  if (sport === 'tennis') return fromTennisBoard(await window.api.tennis.picksPrice(legs));
  return fromMmaLines(await window.api.mma.picksPrice(legs));
}

export function ComboCheck() {
  const [state, setState] = useState<{ step: 'pick' } | { step: 'reading' } | { step: 'done'; r: TicketScan } | { step: 'error'; msg: string }>({ step: 'pick' });

  async function read(file: File | null | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setState({ step: 'error', msg: 'Eso no es una imagen: sube una captura (PNG o JPG).' }); return; }
    setState({ step: 'reading' });
    try { setState({ step: 'done', r: await window.api.bets.scan(await prepareTicketImage(file)) }); }
    catch (e) { setState({ step: 'error', msg: (e as Error).message }); }
  }
  // Pegar con Ctrl+V sólo mientras se espera una captura
  useEffect(() => {
    if (state.step !== 'pick' && state.step !== 'error') return;
    const h = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/')); if (f) read(f); };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, [state.step]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className={cn(panelCls, 'flex flex-col gap-3 p-4')} aria-label="Valorar una combinada">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-zinc-100">Valorar una combinada</h2>
        <Badge>Sólo administradores</Badge>
      </div>
      {state.step === 'done' ? <Result r={state.r} onAgain={() => setState({ step: 'pick' })} /> : (
        <>
          <p className="text-[13px] text-zinc-400">Sube la captura de una combinada de Winamax o bet365 y el modelo dice, selección a selección, si la cuota compensa. Sólo se valoran partidos por jugar; si no hemos leído una línea, se calcula con la cuota del ticket. No se apunta nada y la imagen no se guarda.</p>
          {state.step === 'reading' ? <p className="py-6 text-center text-sm text-zinc-400">Leyendo la captura…</p> : (
            <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); read(e.dataTransfer.files[0]); }}
              className="flex cursor-pointer flex-col items-center gap-2 rounded-[10px] border border-zinc-700 bg-zinc-900/50 px-4 py-6 text-center transition hover:border-zinc-500">
              <ImageUp size={20} className="text-zinc-400" />
              <span className="text-sm font-medium text-zinc-100">Elegir captura</span>
              <span className="text-xs text-zinc-500">o arrástrala aquí<span className="max-lg:hidden">, o pégala con Ctrl+V</span></span>
              <input type="file" accept="image/*" className="sr-only" onChange={e => read(e.target.files?.[0])} />
            </label>
          )}
          {state.step === 'error' && <p className="text-sm text-rose-300">{state.msg}</p>}
        </>
      )}
    </section>
  );
}

function Result({ r, onAgain }: { r: TicketScan; onAgain: () => void }) {
  // Sólo se calculan los deportes de la combinada
  const sports = useMemo(() => PLAN.filter(s => (r.draft.legs ?? [r.draft]).some(l => l.ref?.sport === s)), [r]);
  const { pool, sports: st } = usePlanPool(sports, 'all', true);
  const loading = sports.some(s => st[s].loading);
  const first = useMemo(() => checkCombo(r, pool), [r, pool]);
  // Las que no están entre las líneas, por jugar y con cuota: al servidor con la cuota del ticket
  const missing = useMemo(() => (loading ? [] : first.legs.filter(l => !l.pick && l.ref && !l.started && l.odds > 1)), [first, loading]);
  const priced = useQueries({
    queries: PRICED.map(sport => {
      const legs: TicketLeg[] = missing.filter(l => l.ref!.sport === sport).map(l => ({ match: String(l.ref!.match), date: madridDay(l.ref!.start ?? new Date().toISOString()), key: l.ref!.key, out: String(l.ref!.out), odds: l.odds, selection: l.selection || l.text }));
      return { queryKey: ['combo-price', sport, legs], queryFn: () => priceOf(sport, legs), enabled: legs.length > 0, staleTime: 5 * 60_000, retry: false };
    })
  });
  const basketLegs = useMemo(() => missing.length ? first.legs.filter(l => !l.pick && l.ref?.sport === 'basket' && !l.started && l.odds > 1).map(l => ({ ref: l.ref!, odds: l.odds, selection: l.selection })) : [],
    [first, missing]);
  const basket = useTicketBasket(basketLegs);
  const pricing = priced.some(q => q.isFetching) || (basketLegs.length > 0 && basket.loading);
  const extra = [...priced.flatMap(q => q.data ?? []), ...basket.picks];
  const extraKey = priced.map(q => q.dataUpdatedAt).join() + `|${basket.picks.length}|${basket.loading}`;
  const c = useMemo(() => (extra.length ? checkCombo(r, [...pool, ...extra]) : first), [first, extraKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = loading || pricing;
  // Por qué no se ha podido valorar una selección, una vez probada también con la cuota del ticket
  const whyOf = (l: typeof c.legs[number]) => (!l.ref || l.started ? l.why
    : !(l.odds > 1) ? 'Sin la cuota de esta selección en el ticket no se puede calcular'
    : /^wmx\|/.test(l.ref.key) || /^player\|/.test(l.ref.key) ? 'El modelo no calcula este mercado de jugador, o no encuentra al jugador en su equipo (o tiene muy pocos partidos)'
    : 'El modelo no calcula este mercado');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-zinc-200">{[r.book || 'Casa sin reconocer', r.kind === 'builder' ? 'Crear apuesta' : c.legs.length > 1 ? `combinada de ${c.legs.length}` : 'sencilla'].join(' · ')}</span>
        {c.odds > 0 && <span className="text-zinc-400 tnum">cuota {odd(c.odds)}</span>}
      </div>
      {busy ? <p className="text-sm text-zinc-400">Calculando con el modelo…</p> : (
        <div className="flex flex-col gap-1.5 rounded-[10px] border border-zinc-800 bg-zinc-900/40 px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TONE[c.level]}>{c.title}</Badge>
            {c.p != null && <span className="text-sm text-zinc-300">probabilidad <b className="text-zinc-50 tnum">{pct(c.p)}</b> · justa <b className="text-zinc-50 tnum">{odd(c.fair!)}</b>{c.ev != null && <> · valor <b className={cn('tnum', evCls(c.ev))}>{evText(c.ev)}</b></>}</span>}
          </div>
          <p className="text-[13px] text-zinc-300">{c.detail}</p>
          {c.notes.map(n => <p key={n} className="text-xs text-amber-300">{n}</p>)}
        </div>
      )}
      <ul className="divide-y divide-zinc-800/70 rounded-[10px] border border-zinc-800">
        {c.legs.map((l, i) => (
          <li key={i} className="flex items-start gap-3 px-3.5 py-2.5">
            <PickAvatar sm {...(l.pick?.face ?? {})} name={l.pick?.face?.name ?? l.text} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-50">
                <span className="line-clamp-2">{decEs(l.pick?.title ?? l.text)}</span>
                {c.weakest === i && <Badge tone="warning">La que más resta</Badge>}
              </span>
              <span className="block text-xs text-zinc-500">{l.game ?? 'Partido sin reconocer'}</span>
              {l.pick ? (
                <span className="block text-xs text-zinc-400 tnum">
                  modelo {pct(l.pick.p)} · justa {odd(1 / l.pick.p)} · fiabilidad {l.pick.rel}{l.pick.book === 'Ticket' ? ' · sin cuotas leídas de esta línea: con la del ticket' : l.pick.book && l.pick.price > 1 ? ` · mejor cuota leída ${odd(l.pick.price)} en ${l.pick.book}` : ''}
                </span>
              ) : !busy && <span className="block text-xs text-zinc-500">{whyOf(l)}</span>}
            </span>
            <span className="shrink-0 text-right">
              {l.odds > 1 && <span className="block text-sm text-zinc-200 tnum">{odd(l.odds)}</span>}
              {l.pick && <span className={cn('block text-xs font-medium tnum', evCls(l.ev))}>{evText(l.ev)}</span>}
            </span>
          </li>
        ))}
      </ul>
      {r.warnings.map(w => <p key={w} className="text-xs text-zinc-500">{w}</p>)}
      <p className="text-xs text-zinc-500">El lector de imágenes a veces confunde una cifra: comprueba que las cuotas son las del ticket. Valor esperado: lo que se ganaría de media por cada euro apostado si el modelo acierta con la probabilidad.</p>
      <Button variant="secondary" className="self-start" onClick={onAgain}>Otra captura</Button>
    </div>
  );
}

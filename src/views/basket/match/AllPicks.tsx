// Todas las recomendaciones de un partido: el resultado en el título, los filtros, las tarjetas de cada lista y las bajas. Las tarjetas son las
// mismas de «Las mejores» (PickCard.tsx); lo que se cuenta y se ordena, en lib/basket-all.ts. La pantalla general de Recomendaciones es otra
// (components/BasketPicks.tsx), con los mismos filtros guardados
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { TIER_ORDER, allLists, bestTier, filterText, headline, type Tier } from '@/lib/basket-all';
import { PICK_BOOKS, PICK_GROUPS, hasValue, isGood, playerKeyOf, type BasketPick, type PickBook } from '@/lib/basket-picks';
import { cn, odd } from '@/lib/format';
import { basketPlanPick } from '@/lib/plan-sources';
import { madridDay } from '@/lib/route';
import { inSlip } from '@/lib/slip-has';
import { useIntro } from '@/lib/stats-intro';
import type { BasketGame } from '@/lib/types';
import { FAR_LABEL } from '@/lib/value';
import { useBasketPicks } from '@/lib/use-basket-picks';
import { useModelFocus } from '@/lib/use-model-focus';
import { BasketAskOdds } from '@/components/BasketAskOdds';
import { BasketCupRotation } from '@/components/BasketCupRotation';
import { matchOfGame } from '@/components/BasketOdds';
import { FAR_TEXT, MIN_ODDS, PickFace, Returning, ago, legOf, tintOf, useNewsPicks, usePickAdd, usePickFilters } from '@/components/BasketPicks';
import { restart } from '@/components/BasketPoints';
import { NewsHint } from '@/components/MatchNews';
import { RefreshOdds } from '@/components/RefreshOdds';
import { SaveStar } from '@/components/SavedPicks';
import { Button, Input, Loading, PlayNotice, Select } from '@/components/ui';
import { TvFrame } from '@/components/viz';
import { Absences } from './Absences';
import { PickCard, type ItemProps } from './PickCard';
import type { Colors } from './parts';

const PAGE = 6, FAR_PAGE = 3;
const TIER_KEY = 'basket-picks-tier'; // la misma lista que en la pantalla general
const TIERS: Record<Tier, [string, string, string]> = { easy: ['Más fáciles', 'Fáciles', '58 % o más'], mid: ['Equilibradas', 'Equilibradas', '42 a 58 %'], hard: ['Más complicadas', 'Complicadas', 'menos del 42 %'] };
const loadTier = (): Tier => { try { const v = localStorage.getItem(TIER_KEY) as Tier; return TIER_ORDER.includes(v) ? v : 'easy'; } catch { return 'easy'; } };
const Field = ({ label, children, title }: { label: string; children: ReactNode; title?: string }) => <label title={title} className="flex min-w-0 flex-col gap-1.5 text-sm text-zinc-300">{label}{children}</label>;
const Box = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[14px] bg-surface px-5 py-6 text-zinc-200">{children}</div>;

export function AllPicks({ game, colors, onOpen, onOdds }: { game: BasketGame; colors: Colors; onOpen: (p: BasketPick) => void; onOdds: () => void }) {
  const games = useMemo(() => [game], [game]), F = usePickFilters(), { filters, book } = F;
  const q = useBasketPicks(games, book), { picks, newsOf } = useNewsPicks(q.picks, games), focus = useModelFocus(), add = usePickAdd(), { slip } = useApp();
  const [moreFar, setMoreFar] = useState(false), [picked, setPicked] = useState<Tier | null>(null), [open, setOpen] = useState(false), [more, setMore] = useState(false);
  // La entrada, sólo al llegar: al cambiar de filtro o de lista, las tarjetas salen puestas
  const intro = useIntro(`bk:${game.id}:todas`), [touched, setTouched] = useState(false), play = intro && !touched;
  const act = <T,>(f: (v: T) => void) => (v: T) => { setTouched(true); setMore(false); f(v); };
  // El título habla de todo lo que hay en la casa elegida, no del tipo que se esté mirando
  const all = useMemo(() => allLists(picks, { ...filters, group: 'all', side: 'all', line: null, onlyValue: false }, focus), [picks, filters, focus]);
  const now = useMemo(() => allLists(picks, filters, focus), [picks, filters, focus]);
  // Se abre la lista con la de más valor de las que salen a cuenta; si no sale ninguna, la última elegida. Una vez abierta no cambia sola
  const ready = now.cards.length > 0;
  useEffect(() => { if (ready) setPicked(t => t ?? bestTier(now.lists) ?? loadTier()); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const tier = picked ?? bestTier(now.lists) ?? loadTier();
  const logs = useQueries({ queries: (game.cup ? ['away', 'home'] as const : []).map(side => ({ queryKey: ['basket', 'teamLogs', game.league, game[side].id], queryFn: () => window.api.basket.teamLogs(game.league, game[side].id), staleTime: 15 * 60e3, retry: 1 })) });

  if (q.loading && !q.considered) return <Loading label="Calculando las recomendaciones…" />;
  if (q.failed && !q.considered) return restart(q.failed);
  if (q.waiting.length) return (
    <div className="flex flex-col items-start gap-3 rounded-[14px] bg-surface px-5 py-6">
      <h2 className="text-xl font-bold text-zinc-50">{q.waiting[0].why}: volviendo a leer las cuotas</h2>
      <p className="text-[15px] text-zinc-400">Las de antes de la noticia ya no valen para recomendar. Las recomendaciones salen solas en cuanto lleguen las nuevas.</p>
      <Button variant="secondary" onClick={onOdds}>Ir a Cuotas</Button>
    </div>
  );
  if (q.noOdds.length) return (
    <div className="flex flex-col items-start gap-3 rounded-[14px] bg-surface px-5 py-6">
      <h2 className="text-xl font-bold text-zinc-50">Todavía no hay cuotas de este partido</h2>
      <p className="text-[15px] text-zinc-400">Sin ellas no se puede saber qué sale a cuenta. Se leen solas antes del partido. Mientras, en Jugadores, Líneas, tienes la probabilidad y la cuota justa de cualquier línea.</p>
      <Button variant="secondary" onClick={onOdds}>Ir a Cuotas</Button>
    </div>
  );
  const noBook = q.noBook.length > 0, head = noBook ? { title: `${book} no tiene cuotas de este partido`, sub: 'Elige otra casa para ver sus recomendaciones.' } : headline(all, book, madridDay(game.date) === madridDay(new Date().toISOString()), filters.minOdds);
  const list = now.lists[tier], shown = more ? list : list.slice(0, PAGE);
  const item = (p: BasketPick): ItemProps => {
    const news = newsOf(p);
    return {
      p, colors, play, on: inSlip(slip, legOf(p)), onAdd: () => add(p), onOpen: () => onOpen(p), note: news?.player ? <NewsHint k={news} /> : undefined,
      tools: <span className="flex shrink-0 items-center"><RefreshOdds match={matchOfGame(game)} focus={playerKeyOf(p)} className="h-12 w-8" /><SaveStar pick={basketPlanPick(p)} className="h-12 w-8" /></span>
    };
  };
  const pickTier = act((t: Tier) => { setPicked(t); try { localStorage.setItem(TIER_KEY, t); } catch { /* sin almacenamiento */ } }), sel = 'h-11 w-full lg:h-11';
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div className="min-w-0"><h2 className="text-[26px] font-bold leading-[1.1] tracking-tight text-zinc-50 sm:text-[34px]">{head.title}</h2><p className="mt-1.5 text-base text-zinc-300 tnum">{head.sub}</p>{!noBook && all.good > 0 && <p className="mt-1 max-w-2xl text-sm text-zinc-400">Puede no coincidir con «Las mejores»: allí sólo sale una por jugador y una de puntos hacia el mismo lado, y sin tus filtros.</p>}</div>
        {q.age != null && <span className="text-sm text-zinc-400">Cuotas de {ago(q.age)}</span>}
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <div role="group" aria-label="Tipo" className="no-scrollbar fade-r -mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
            {PICK_GROUPS.map(g => <button key={g.value} type="button" title={g.title} aria-pressed={filters.group === g.value} onClick={() => act(F.setGroup)(g.value)}
              className={cn('min-h-11 shrink-0 cursor-pointer rounded-[9px] px-3.5 font-semibold transition', filters.group === g.value ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-50')}>{g.label}</button>)}
          </div>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-[9px] bg-zinc-800 px-4 text-left font-semibold text-zinc-50 transition hover:bg-zinc-700"><span>Filtros: {filterText(filters, book)}</span><ChevronDown size={16} className={cn('shrink-0 transition', open && 'rotate-180')} /></button>
        </div>
        {open && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] items-end gap-3.5 rounded-xl bg-surface p-4">
            <Field label="Sentido"><Select className={sel} value={filters.side} onChange={e => act(F.setSide)(e.target.value as typeof filters.side)}><option value="all">Los dos</option><option value="over">Más</option><option value="under">Menos</option></Select></Field>
            <Field label="Línea" title="Sólo esta línea exacta. +2,5 es Más de 2,5 y -2,5, Menos de 2,5"><Input inputMode="decimal" placeholder="Todas" className={sel} value={F.lineText} onChange={e => act(F.onLine)(e.target.value)} /></Field>
            <Field label="Casa" title="Calcula sólo con las cuotas de esa casa: la cuota, la probabilidad y el valor salen de ella"><Select className={sel} value={book} onChange={e => act(F.setBook)(e.target.value as PickBook)}>{PICK_BOOKS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}</Select></Field>
            <Field label="Cuota mínima" title="Fuera lo que paga menos"><Select className={sel} value={filters.minOdds} onChange={e => act(F.setMinOdds)(Number(e.target.value))}>{MIN_ODDS.map(m => <option key={m} value={m}>{odd(m)}</option>)}</Select></Field>
            <button type="button" role="switch" aria-checked={filters.onlyValue} title="Valor de 2 % o más y fiabilidad de 45 o más" onClick={() => act(F.setOnlyValue)(!filters.onlyValue)} className={cn('min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold transition', filters.onlyValue ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700')}>Sólo con valor</button>
          </div>
        )}
      </div>
      <div role="tablist" aria-label="Según su probabilidad" className="flex gap-[5px] rounded-xl bg-surface p-[5px]">
        {TIER_ORDER.map(t => {
          const n = now.lists[t].filter(isGood).length;
          return (
          <button key={t} type="button" role="tab" aria-selected={tier === t} onClick={() => pickTier(t)} className={cn('min-h-[60px] min-w-0 flex-1 cursor-pointer rounded-[9px] px-1.5 py-1.5 transition', tier === t ? 'bg-zinc-700 text-zinc-50' : 'text-zinc-400 hover:text-zinc-50')}>
            <span className="block text-sm font-bold leading-tight sm:text-base"><span className="sm:hidden">{TIERS[t][1]}</span><span className="hidden sm:inline">{TIERS[t][0]}, </span><span className={cn('max-sm:block max-sm:text-xs tnum', n ? 'text-emerald-400' : 'font-medium')}>{n ? `${n} ${n === 1 ? 'sale' : 'salen'} a cuenta` : 'ninguna a cuenta'}</span></span>
            <span className="mt-1 block text-xs leading-tight tnum sm:text-[13px]">{now.lists[t].length} {now.lists[t].length === 1 ? 'opción' : 'opciones'}<span className="block">{TIERS[t][2]}</span></span>
          </button>
          );
        })}
      </div>
      {shown.length ? <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,310px),1fr))] gap-x-4 gap-y-7">{shown.map(p => <PickCard key={p.id} {...item(p)} />)}</div>
        : <Box><span>{noBook ? `${book} no tiene cuotas de este partido.` : now.cards.length ? 'Ninguna en esta lista con estos filtros. En las otras sí hay.' : 'Ninguna con estos filtros.'}</span><Button variant="secondary" className="min-h-11" onClick={() => act(F.clear)(undefined as never)}>Quitar filtros</Button></Box>}
      {list.length > PAGE && <button type="button" onClick={() => setMore(!more)} className="min-h-12 cursor-pointer rounded-[10px] bg-surface font-semibold text-zinc-200 transition hover:bg-zinc-800 hover:text-zinc-50">{more ? `Ver sólo ${PAGE}` : `Ver las ${list.length}`}</button>}
      {!!now.far.length && (
        <section aria-label={FAR_LABEL} className="flex flex-col gap-4">
          <div><h3 className="text-xl font-bold text-zinc-50 sm:text-2xl">{FAR_LABEL}</h3><p className="mt-0.5 max-w-3xl text-sm text-zinc-400">{FAR_TEXT}</p></div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,310px),1fr))] gap-x-4 gap-y-7">{(moreFar ? now.far : now.far.slice(0, FAR_PAGE)).map(p => <PickCard key={p.id} {...item(p)} />)}</div>
          {now.far.length > FAR_PAGE && <button type="button" onClick={() => { setTouched(true); setMoreFar(!moreFar); }} className="min-h-12 cursor-pointer rounded-[10px] bg-surface font-semibold text-zinc-200 transition hover:bg-zinc-800 hover:text-zinc-50">{moreFar ? `Ver sólo ${FAR_PAGE}` : `Ver las ${now.far.length}`}</button>}
        </section>
      )}
      <Absences absents={q.absents} picks={picks} colorsOf={() => colors} play={play} item={item} />
      {!!q.returning.length && <TvFrame><Returning list={q.returning} oneGame onOpen={onOpen} onAdd={add} tint={p => tintOf(p, colors)} /></TvFrame>}
      {!!game.cup && <TvFrame><BasketCupRotation game={game} logsOf={(_, side) => logs[side === 'away' ? 0 : 1]?.data} /></TvFrame>}
      <BasketAskOdds valuePicks={picks.filter(hasValue)} Face={PickFace} oneGame onOpen={onOpen} onAdd={add} tint={p => tintOf(p, colors)}
        card={(p, s) => { const it = item(p); return <PickCard {...it} small nums={s.nums} odd={s.odd} note={<>{it.note}{s.note}</>} />; }} />
      {!!q.stale.length && <p className="text-sm text-amber-300">Las cuotas tienen más de 6 h: actualízalas antes de apostar.</p>}
      <p className="text-[13px] leading-[19px] text-zinc-400">
        La probabilidad es la del modelo mezclada con la de las casas sin su margen, y con ella se calcula el valor. Es una estimación: puede fallar, y más en robos y tapones. Las cuotas de Winamax y Betway se leen de sus webs y las de Bet365
        llegan unas pocas veces al día: comprueba la cuota {book === 'all' ? 'en la casa de cada tarjeta' : `en ${book}`} antes de apostar. Si las casas se separan más de 15 puntos, esa línea no sale. Ganador y hándicap tampoco: el modelo no los calcula.
      </p>
      <PlayNotice />
    </div>
  );
}

// Recomendaciones de MMA: la apuesta más fiable de un combate, las más fáciles y las más complicadas, y las mejores del día.
// Todo se calcula en el servicio (server/services/mma/picks.js: Elo de los luchadores + cuotas); aquí sólo se enseña y se manda
// al cupón. Las piezas de cada fila son las de tenis y fútbol.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight, Plus } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { useStarted } from '@/lib/use-started';
import { cn, odd } from '@/lib/format';
import { verdictOf } from '@/lib/value';
import { logPredictions, mmaPredictions } from '@/lib/predictions';
import type { MmaDayPick, MmaFight, MmaLineRow, MmaPick, MmaPred } from '@/lib/types';
import { esTime, madridDay, surname } from './mma';
import { RefreshOdds } from './RefreshOdds';
import { PickRow, ValueChip } from './TennisPicks';
import { ReliabilityMeter } from './ValuePanel';
import { Empty, ErrorBox, Loading, Select, chip } from './ui';
import { SaveStar } from './SavedPicks';
import { mmaPlanPick, modeloOf } from '@/lib/plan-sources';
import { TvBand, TvFrame, TvHeader, TvStat } from './viz';
import { PickWhy } from './PickWhy';
import { memberOnly } from './MemberOnly';
import { useMember } from './AuthGate';
import { NoValueToday, BookSelect, FromAlert, PickNums, PickOdd, PickOddText, PicksTitle, PickLine, TierTabs, p0, PickAvatar, type TierDef } from './PickParts';
import { BookTag } from './BookIcon';
import { bookQuery, usePickBook } from '@/lib/pick-book';
import type { PickBook } from '@/lib/basket-picks';
import { useAlertFocus } from '@/lib/alert-focus';


// El combate como lo pide el comparador (targetOfFight), para que el cupón y las recomendaciones puedan volver a leer la cuota
type FightLike = { date: string; org?: string; event?: string; a: { name: string; alt?: string[] }; b: { name: string; alt?: string[] } };
const mmaMatchOf = (m: FightLike) => ({ a: { name: m.a.name, code: '', alt: m.a.alt }, b: { name: m.b.name, code: '', alt: m.b.alt }, start: m.date, sport: 'mma' as const, league: m.org, ...(m.event ? { event: m.event } : {}) });

// Al cupón con su ref (combate, clave del mercado y selección): el servidor la resolverá sola cuando acabe el combate
export function useMmaAdd() {
  const { addToSlip } = useApp();
  return (m: { id: string; date: string; org?: string; orgName: string; event?: string; a: { name: string; alt?: string[] }; b: { name: string; alt?: string[] } }, p: MmaPick) => {
    const [key, out] = p.id.split('#');
    const match = mmaMatchOf(m);
    addToSlip({
      sport: 'mma', league: m.orgName, event: `${m.a.name} vs ${m.b.name}`, market: p.market, selection: p.selection, bookmaker: p.book, odds: p.price, status: 'pending',
      ref: { sport: 'mma', match: m.id, key, out, start: m.date, modelo: modeloOf(p, `${m.a.name} vs ${m.b.name}`) }, live: { match, key, out }
    });
  };
}

export const usePicks = (m: MmaFight) => {
  const member = useMember();
  return useQuery({
    queryKey: ['mma', 'picks', m.id], queryFn: () => window.api.mma.picks(madridDay(m.date), m.id),
    enabled: member && m.state === 'pre' && !m.cancelled, refetchInterval: 60_000, retry: false
  });
};

// Lo que dice el modelo sin mirar las cuotas: quién gana, cómo y cuánto dura
export function PredBlock({ m, pred }: { m: MmaFight; pred: MmaPred }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-4 sm:gap-y-1">
      <TvStat label={surname(m.a.name)} value={p0(pred.pA)} sub="gana · modelo" />
      <TvStat label={surname(m.b.name)} value={p0(pred.pB)} sub="gana · modelo" />
      <TvStat label="KO/TKO" value={p0(pred.method.ko)} sub="del combate" />
      <TvStat label="Sumisión" value={p0(pred.method.sub)} sub="del combate" />
      <TvStat label="Decisión" value={p0(pred.method.dec)} sub="llega al final" />
    </div>
  );
}

// Las de un combate, por perfil de riesgo (TierTabs, como en el baloncesto)
const TIERS: TierDef<'easy' | 'mid' | 'hard'>[] = [
  { value: 'easy', label: 'Más fáciles', short: 'Fáciles', hint: 'Probabilidad de 60 % o más: salen a menudo y pagan poco' },
  { value: 'mid', label: 'Equilibradas', short: 'Equilibradas', hint: 'Probabilidad de 45 a 60 %, con cuotas de 1,60 a 2,20 más o menos' },
  { value: 'hard', label: 'Más complicadas', short: 'Complicadas', hint: 'Probabilidad de menos de 45 %, cuota de 2,20 o más' }
];
// Las de la pantalla Recomendaciones: una de cada combate
const DAY_TIERS: TierDef<'top' | 'mid' | 'hard'>[] = [
  { value: 'top', label: 'La más fiable de cada combate', short: 'Más fiables', hint: 'Una por combate' },
  { value: 'mid', label: 'Equilibradas', short: 'Equilibradas', hint: 'La mejor de cada combate con probabilidad de 45 a 60 % (cuotas de 1,60 a 2,20 más o menos), de más a menos valor' },
  { value: 'hard', label: 'Más complicadas', short: 'Complicadas', hint: 'La más complicada de cada combate, de más a menos valor' }
];

function MmaPicksPanelInner({ m, onOdds }: { m: MmaFight; onOdds: () => void }) {
  const addPick = useMmaAdd();
  const af = useAlertFocus(m.id);
  const pre = m.state === 'pre' && !m.cancelled;
  const q = usePicks(m);
  // Se registran para medir después si el modelo acierta
  useEffect(() => {
    const r = q.data;
    if (r?.ready) logPredictions(mmaPredictions(m, r.all ?? [r.top, ...(r.easy ?? []), ...(r.mid ?? []), ...(r.hard ?? [])]));
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (p: MmaPick) => addPick(m, p);
  if (!pre) return <Empty>Las recomendaciones son para antes de empezar: el modelo no sigue el combate en directo.</Empty>;
  if (q.isLoading) return <Loading label="Calculando las recomendaciones…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const r = q.data;
  if (!r?.ready || !r.match) {
    return (
      <div className="flex flex-col items-center gap-3">
        {r?.pred && <TvFrame><TvHeader title="Lo que dice el modelo" sub="sin cuotas todavía"><PredBlock m={m} pred={r.pred} /></TvHeader></TvFrame>}
        {r?.reason === 'noodds'
          ? <><Empty>Todavía no hay cuotas de este combate, y sin ellas no se puede recomendar nada.</Empty><button onClick={onOdds} className="cursor-pointer text-[13px] text-amber-400 hover:underline">Ir a Cuotas y actualizarlas</button></>
          : <Empty>Las recomendaciones son para antes de empezar: el modelo no sigue el combate en directo.</Empty>}
      </div>
    );
  }
  const top = r.top, f = r.match;
  return (
    <TvFrame>
      <TvHeader title={<PicksTitle />} sub={[`fiabilidad del modelo: ${r.pred?.reliability ?? '–'}`, r.considered ? `${r.considered} selecciones` : ''].filter(Boolean).join(' · ')}>
        {r.pred && <PredBlock m={m} pred={r.pred} />}
        {f.pMarket != null && <div className="mt-1 text-[11px] text-zinc-400">Las casas dan {p0(f.pMarket)} a {surname(m.a.name)} (sin margen); el modelo pesa un {p0(f.weight)} en la mezcla.</div>}
      </TvHeader>

      {(() => { const p = af ? r.all?.find(x => x.id === `${af.key}#${af.out}`) : null; return p ? <FromAlert><PickRow pick={p} onAdd={add} match={mmaMatchOf(m)} save={mmaPlanPick(m, p)} /></FromAlert> : null; })()}
      <TvBand>La más fiable</TvBand>
      {top ? (
        <div className="grid grid-cols-1 items-center gap-x-6 gap-y-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <div className="min-w-0">
            <div className="text-[24px] font-bold leading-tight tracking-tight text-zinc-50">{top.title}</div>
            <div className="mt-1.5 text-[13px] text-zinc-300">{top.why}</div>
          </div>
          <div className="text-center" title={`Modelo ${p0(top.pModel)}, casa ${p0(top.pMarket)}`}>
            <div className="font-mono text-[44px] font-bold leading-[46px] text-[var(--tv-mark)] tnum">{p0(top.p)}</div>
            <div className="font-mono text-xs font-medium text-zinc-400">Probabilidad</div>
          </div>
          <div className="min-w-32">
            <div className="mb-1 flex justify-between font-mono text-xs font-medium text-zinc-400"><span>Fiabilidad del cálculo</span><span>{top.rel.label}</span></div>
            <ReliabilityMeter rel={top.rel} />
            <div className="mt-1 flex justify-between gap-3 text-[11px] text-zinc-400"><span>Justa <span className="tnum text-zinc-200">{odd(top.fair)}</span></span><ValueChip pick={top} /></div>
          </div>
          <div className="flex items-center gap-1">
            <RefreshOdds match={mmaMatchOf(m)} focus={top.id.split('#')[0]} />
            <button onClick={() => add(top)} title="Añadir al cupón" className="flex h-[58px] w-[96px] cursor-pointer flex-col items-center justify-center rounded-lg bg-[var(--tv-mark)] text-zinc-950 transition hover:opacity-90">
              <span className="flex items-center gap-1 font-score text-[24px] font-bold leading-none tnum"><Plus size={15} />{odd(top.price)}</span>
              <BookTag name={top.book} size={12} className="text-nota font-medium" />
            </button>
            <SaveStar pick={mmaPlanPick(m, top)} className="h-[58px]" />
          </div>
          <PickWhy p={top.p} ev={top.ev} rel={top.rel.score} by="reliability" className="md:col-span-4" />
        </div>
      ) : (
        <p className="px-4 py-3 text-[13px] text-zinc-300">
          Ninguna llega al nivel en este combate{f.pMarket != null && Math.abs(f.pModel - f.pMarket) >= 0.1 ? `: el modelo da a ${surname(m.a.name)} un ${p0(f.pModel)} y las casas, un ${p0(f.pMarket)}, y con esa diferencia no hay en qué fiarse.` : '.'}
        </p>
      )}

      <TierTabs tiers={TIERS} lists={{ easy: r.easy ?? [], mid: r.mid ?? [], hard: r.hard ?? [] }} remember="mma-picks-tier" empty="Ninguna que merezca la pena."
        keyOf={p => p.id} row={p => <PickRow pick={p} onAdd={add} match={mmaMatchOf(m)} save={mmaPlanPick(m, p)} />} />

      {!!r.warnings?.length && <div className="flex flex-col gap-1 border-t border-white/10 px-3 py-1.5">{r.warnings.map(w => <div key={w} className="flex items-center gap-2 text-xs text-amber-300"><AlertTriangle size={12} />{w}</div>)}</div>}
      <p className="border-t border-white/10 px-3 py-1.5 text-[11px] text-zinc-400">
        Es una estimación, no una garantía: el modelo es un Elo calculado con los combates de UFC, PFL y WOW. En la prueba con unos 1.800 combates acertó un 57 % de los ganadores (las casas, bastante más) y salió bien calibrado, así que
        pesa poco frente a las casas. Con poco historial de un luchador pesa casi todo la casa. Sin cuotas históricas no se ha podido comprobar si a la larga da dinero.
      </p>
    </TvFrame>
  );
}

// Escáner de líneas: todas las que calcula el modelo de los combates del día con cuotas, de más a menos valor, con filtro por tipo de
// mercado (la familia: Ganador, Método, Duración…), cuota mínima y "sólo con valor"
function MmaLineScanner({ date, onOpen, book }: { date: string; onOpen: (id: string) => void; book: PickBook }) {
  const add = useMmaAdd();
  const [kind, setKind] = useState('');
  const [minPrice, setMinPrice] = useState(1.5);
  const [onlyValue, setOnlyValue] = useState(true);
  const q = useQuery({ queryKey: ['mma', 'picks-lines', date, book], queryFn: () => window.api.mma.picksLines(date, bookQuery(book)), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false });
  const started = useStarted();
  const rows = (q.data ?? []).filter(r => !started.has(r.id));
  const kinds = [...new Set(rows.map(r => r.pick.family))].sort();
  const shown = rows.filter((r: MmaLineRow) => (!kind || r.pick.family === kind) && r.pick.price >= minPrice && (!onlyValue || verdictOf(r.pick.ev, r.pick.rel.score) === 'BET'));
  return (
    <div className="border-t border-zinc-800">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <Select value={kind} onChange={e => setKind(e.target.value)} aria-label="Tipo de mercado" className="h-8 w-auto">
          <option value="">Todos los mercados</option>
          {kinds.map(k => <option key={k} value={k}>{k}</option>)}
        </Select>
        <label className="flex items-center gap-1.5 text-xs text-zinc-400">Cuota mínima
          <input type="number" step="0.05" min="1" value={minPrice} onChange={e => setMinPrice(Number(e.target.value) || 1)} className="h-8 w-16 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-100" />
        </label>
        <button role="switch" aria-checked={onlyValue} onClick={() => setOnlyValue(v => !v)} className={chip(onlyValue)}>Sólo con valor</button>
      </div>
      {q.isLoading ? <Loading label="Calculando las líneas…" /> : q.error ? <ErrorBox error={q.error} /> : !rows.length
        ? <p className="px-3 pb-3 text-[13px] text-zinc-400">{book === 'all' ? 'Ese día no hay combates con cuotas leídas todavía.' : `Ese día no hay combates con cuotas de ${book} todavía.`}</p>
        : !shown.length ? <p className="px-3 pb-3 text-[13px] text-zinc-400">Ninguna con esos filtros.</p>
        : shown.map(r => (
          <div key={`${r.id}|${r.pick.id}`} className="flex items-center gap-3 border-t border-zinc-800 px-3 py-2 transition hover:bg-zinc-800/30">
            <button onClick={() => onOpen(r.id)} title={`${r.pick.market}: ${r.pick.selection}. ${r.pick.why}. Pulsa para abrir el combate`} className="min-w-0 flex-1 cursor-pointer text-left">
              <span className="line-clamp-2 text-[13px] font-semibold leading-[17px] text-zinc-50">{r.pick.title}</span>
              <span className="block truncate text-[11px] text-zinc-400"><span className="tnum">{esTime(r.date)}</span> · {surname(r.a.name)} - {surname(r.b.name)} · {r.orgName}</span>
            </button>
            <PickNums p={r.pick.p} ev={r.pick.ev} good={verdictOf(r.pick.ev, r.pick.rel.score) === 'BET'} />
            <RefreshOdds match={mmaMatchOf(r)} focus={r.pick.id.split('#')[0]} />
            <PickOdd price={r.pick.price} book={r.pick.book} fair={r.pick.fair} onAdd={() => add(r, r.pick)} />
            <SaveStar pick={mmaPlanPick(r, r.pick)} />
          </div>
        ))}
    </div>
  );
}

// Las mejores del día al lado de la lista de combates: cinco, y el resto al pulsar. page: la pantalla Recomendaciones, con todas y
// las líneas abiertas
function MmaDayPicksInner({ date, onOpen, page }: { date: string; onOpen: (id: string) => void; page?: boolean }) {
  const [all, setAll] = useState(false);
  const [lines, setLines] = useState(!!page);
  const add = useMmaAdd();
  // El filtro «Casa» sólo está en la pantalla Recomendaciones; al lado de la lista de combates, siempre con todas
  const [saved, setBook] = usePickBook('mma');
  const book: PickBook = page ? saved : 'all';
  const q = useQuery({ queryKey: book === 'all' ? ['mma', 'picks-day', date] : ['mma', 'picks-day', date, book], queryFn: () => window.api.mma.picksDay(date, bookQuery(book)), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false });
  const started = useStarted();
  const data = (q.data ?? []).filter(d => !started.has(d.id));
  const bookBar = page && <div className="flex justify-end"><BookSelect value={book} onChange={setBook} /></div>;
  if (!data.length) {
    if (!page) return null;
    return <div className="flex flex-col gap-2.5">{bookBar}{q.isLoading ? <Loading label="Calculando las recomendaciones…" /> : q.error ? <ErrorBox error={q.error} />
      : <Empty>{book === 'all' ? 'Ese día no hay combates con recomendaciones todavía. Salen cuando las casas dan sus cuotas, desde 48 h antes del combate.' : `Ese día no hay combates con cuotas de ${book} todavía. Elige «Todas» en Casa para ver las de las demás casas.`}</Empty>}</div>;
  }
  // Al lado de la lista, sólo lo que tiene valor; en la pantalla Recomendaciones, la más fiable de cada combate, que puede pagar poco
  const only = (k: 'top' | 'value' | 'mid' | 'hard') => data.flatMap(d => { const p = d[k]; return p ? [{ ...d, top: p }] : []; });
  const byEv = (k: 'mid' | 'hard') => only(k).sort((x, y) => y.top.ev - x.top.ev);
  const good = page ? [] : only('value');
  const list = all ? good : good.slice(0, 5);
  const face = (d: MmaDayPick & { top: MmaPick }) => { const s = d.top.side ?? d.top.who ?? null; return s ? <PickAvatar photo={d[s].photo} name={d[s].name} badge={d[s].flag} /> : <PickAvatar pair={[d.a.flag, d.b.flag]} />; };
  // La de la pantalla: como la de fútbol, con las cifras debajo en el móvil (en una línea, el nombre de la apuesta no cabía)
  const pageRow = (d: MmaDayPick & { top: MmaPick }) => (
    <PickLine face={face(d)} title={d.top.title} tip={`${d.top.market}: ${d.top.selection}. ${d.top.why}`} onOpen={() => onOpen(d.id)}
      context={<><span className="tnum text-zinc-300">{esTime(d.date)}</span><span className="text-zinc-300"> · {surname(d.a.name)} - {surname(d.b.name)}</span> · {d.orgName}</>}
      nums={<PickNums p={d.top.p} ev={d.top.ev} good={verdictOf(d.top.ev, d.top.rel.score) === 'BET'} />}
      odds={<><RefreshOdds match={mmaMatchOf(d)} focus={d.top.id.split('#')[0]} /><PickOdd price={d.top.price} book={d.top.book} fair={d.top.fair} onAdd={() => add(d, d.top)} /><SaveStar pick={mmaPlanPick(d, d.top)} /></>} />
  );
  const row = (d: MmaDayPick & { top: MmaPick }) => (
    <button key={d.id} onClick={() => onOpen(d.id)} title={`${d.top.market}: ${d.top.selection}. ${d.top.why}`} className="group flex w-full cursor-pointer items-center gap-3 border-b border-zinc-800 px-4 py-2.5 text-left transition last:border-0 hover:bg-white/[.04]">
      {face(d)}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-score text-[15px] font-semibold leading-[18px] text-white transition group-hover:text-amber-300">{d.top.title}</span>
        <span className="block truncate text-xs text-zinc-500"><span className="tnum">{esTime(d.date)}</span> · {surname(d.a.name)} - {surname(d.b.name)} · {d.orgName}</span>
      </span>
      <PickNums p={d.top.p} ev={d.top.ev} good={verdictOf(d.top.ev, d.top.rel.score) === 'BET'} />
      <PickOddText price={d.top.price} book={d.top.book} />
      <ChevronRight size={14} className="shrink-0 text-zinc-600" />
    </button>
  );
  const frame = (
    <TvFrame>
      <TvBand aside={book !== 'all' ? `sólo ${book}` : undefined}>{page ? 'Una de cada combate' : 'Recomendaciones del día'}</TvBand>
      {page && <TierTabs tiers={DAY_TIERS} lists={{ top: only('top'), mid: byEv('mid'), hard: byEv('hard') }} remember="mma-picks-day-tier" page={16} empty="Ninguna que merezca la pena." keyOf={d => d.id} row={pageRow} />}
      {!page && !good.length && <NoValueToday what="combates" />}
      {list.map(row)}
      {good.length > 5 && (
        <button onClick={() => setAll(v => !v)} className="w-full cursor-pointer border-t border-zinc-800 px-4 py-2 text-left text-[13px] text-amber-400 hover:underline">
          {all ? 'Ver menos' : `Ver las ${good.length}`}
        </button>
      )}
      <button onClick={() => setLines(v => !v)} aria-expanded={lines} className={cn('w-full cursor-pointer border-t border-zinc-800 px-4 py-2 text-left text-xs transition hover:text-zinc-100', lines ? 'text-zinc-100' : 'text-zinc-400')}>
        {lines ? 'Ocultar las líneas' : 'Ver todas las líneas'}
      </button>
      {lines && <MmaLineScanner date={date} onOpen={onOpen} book={book} />}
    </TvFrame>
  );
  return page ? <div className="flex flex-col gap-2.5">{bookBar}{frame}</div> : frame;
}

// Sin cuenta, en su lugar sale cómo conseguirlas (las recomendaciones piden cuenta: gateway/public.js)
export const MmaPicksPanel = memberOnly(MmaPicksPanelInner, 'las recomendaciones del modelo');
export const MmaDayPicks = memberOnly(MmaDayPicksInner, 'las recomendaciones del modelo', true);
const MmaPicksPageInner = (p: { date: string; onOpen: (id: string) => void }) => <MmaDayPicksInner {...p} page />;
export const MmaPicksPage = memberOnly(MmaPicksPageInner, 'las recomendaciones del modelo');

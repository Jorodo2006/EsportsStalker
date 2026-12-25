// «Valorar una combinada» (sólo administradores, en el plan): se sube la captura de una combinada, se lee como en «Subir ticket»
// (OCR en el servidor, la imagen no se guarda) y cada selección se busca entre las líneas que ya ha calculado el modelo
// (checkCombo de src/lib/combo-check.ts). Las que no están (no hemos leído esa línea o ese partido) se calculan con la cuota del propio
// ticket: las de tenis, fútbol y MMA en el servidor (/picks/price), las de baloncesto aquí (useTicketBasket). El modelo saca su
// probabilidad de su estadística (goles, Elo, los partidos de cada jugador), sin cuotas. No apunta nada ni lee cuotas:
// sólo dice si, según el modelo, la cuota compensa. Lo mal leído se corrige en su sitio (ComboEdit), y cada valoración se guarda sin quién
// la hizo para saber después si acertaba (ComboTrack, server/services/bets/combos.js).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { ImageUp, Pencil, Plus } from 'lucide-react';
import { cn, decEs, odd, pct } from '@/lib/format';
import type { TicketLeg, TicketScan } from '@/lib/types';
import type { PlanPick, PlanSport } from '@/lib/plan';
import { fromFootballLines, fromMmaLines, fromTennisBoard } from '@/lib/plan-sources';
import { checkCombo, dropLeg, legsOf, NO_ODDS, withLegs, type ComboLegDraft, type ComboLevel } from '@/lib/combo-check';
import { Badge, Button, Input, panelCls } from '@/components/ui';
import { PickAvatar } from '@/components/PickParts';
import { prepareTicketImage } from '@/components/TicketScan';
import { ComboAsk, ComboLearned, type Question } from './ComboAsk';
import { ComboEdit, oddOf } from './ComboEdit';
import { ComboTrack, OtherBooks } from './ComboExtras';
import { ComboWhy } from './ComboWhy';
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
          <p className="text-[13px] text-zinc-400">Sube la captura de una combinada de Winamax o bet365 y el modelo dice, selección a selección, si la cuota compensa. Sólo se valoran partidos por jugar; si no hemos leído una línea, se calcula con la cuota del ticket. Si algo no se entiende, te lo pregunta y se lo aprende. No se apunta ninguna apuesta y la imagen no se guarda; la valoración sí, sin tu nombre, para saber si el modelo acierta.</p>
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
      <ComboTrack />
      <ComboLearned />
    </section>
  );
}

const EMPTY: ComboLegDraft = { event: '', league: '', market: '', selection: '', odds: 0, status: 'pending' };

function Result({ r: read, onAgain }: { r: TicketScan; onAgain: () => void }) {
  const qc = useQueryClient();
  // El ticket con lo que se vaya corrigiendo. edit: la selección abierta (la de después de la última, una nueva)
  const [r, setR] = useState(read);
  const [edit, setEdit] = useState<number | null>(null);
  const [extra1, setExtra1] = useState<PlanSport | null>(null);
  const [total, setTotal] = useState<string | null>(null);
  const [taught, setTaught] = useState<string[]>([]);
  const rows = legsOf(r);
  const put = (legs: ComboLegDraft[]) => { setR(withLegs(r, legs)); setEdit(null); };
  // Lo que se corrige con el lápiz también enseña: si lo leído y lo corregido son de lo mismo, lo decide el servidor (teach)
  const fix = (i: number, l: ComboLegDraft) => {
    const info = r.legs[i];
    if (info && !info.linked && info.text && l.ref && l.ref !== rows[i].ref) {
      window.api.admin.comboTeach({ text: info.text, sub: info.sub, near: info.near, match: String(l.ref.match), written: /^wmx\|/.test(l.ref.key) ? `${l.selection}: ${l.market}` : `${l.market} ${l.selection}` })
        .then(x => { if (x.learned.length) { setTaught(t => [...t, ...x.learned]); qc.invalidateQueries({ queryKey: ['admin', 'combos', 'learned'] }); } }).catch(() => { /* no se ha podido aprender: la corrección vale igual */ });
    }
    put(rows.map((x, j) => (j === i ? l : x)));
  };
  // Sólo se calculan los deportes de la combinada
  const sports = useMemo(() => PLAN.filter(s => s === extra1 || legsOf(r).some(l => l.ref?.sport === s)), [r, extra1]);
  const { pool, sports: st } = usePlanPool(sports, 'all', true);
  const loading = sports.some(s => st[s].loading);
  const first = useMemo(() => checkCombo(r, pool), [r, pool]);
  // Las que no están entre las líneas y por jugar: al servidor con la cuota del ticket. Sin ella («Crear apuesta»), con una de relleno: sólo
  // cuenta lo que dice el modelo solo (alone de combo-check.ts)
  const missing = useMemo(() => (loading ? [] : first.legs.filter(l => !l.pick && l.ref && !l.started)), [first, loading]);
  const priced = useQueries({
    queries: PRICED.map(sport => {
      const legs: TicketLeg[] = missing.filter(l => l.ref!.sport === sport).map(l => ({ match: String(l.ref!.match), date: madridDay(l.ref!.start ?? new Date().toISOString()), key: l.ref!.key, out: String(l.ref!.out), odds: l.odds || NO_ODDS, selection: l.selection || l.text }));
      return { queryKey: ['combo-price', sport, legs], queryFn: () => priceOf(sport, legs), enabled: legs.length > 0, staleTime: 5 * 60_000, retry: false };
    })
  });
  const basketLegs = useMemo(() => missing.length ? first.legs.filter(l => !l.pick && l.ref?.sport === 'basket' && !l.started).map(l => ({ ref: l.ref!, odds: l.odds || NO_ODDS, selection: l.selection })) : [],
    [first, missing]);
  const basket = useTicketBasket(basketLegs);
  const pricing = priced.some(q => q.isFetching) || (basketLegs.length > 0 && basket.loading);
  const extra = [...priced.flatMap(q => q.data ?? []), ...basket.picks];
  const extraKey = priced.map(q => q.dataUpdatedAt).join() + `|${basket.picks.length}|${basket.loading}`;
  const c = useMemo(() => (extra.length ? checkCombo(r, [...pool, ...extra]) : first), [first, extraKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = loading || pricing;
  const linked = c.legs.length > 1 && new Set(c.legs.map(l => l.ref?.match)).size < c.legs.length;
  // Se guarda para medirla cuando está entera y ya no se está corrigiendo; una corrección sustituye a la de antes
  const saved = useRef<{ sig: string; id: number | null }>({ sig: '', id: null });
  const sig = !busy && edit == null && total == null && !c.legs.some(l => l.pick?.book === 'Tu casa') && c.p != null && c.p > 0 && c.range && c.legs.length > 1 && !c.legs.some(l => l.started || !l.ref?.start)
    ? JSON.stringify([c.odds, c.legs.map(l => [l.ref!.match, l.ref!.key, l.ref!.out, l.selection])]) : '';
  useEffect(() => {
    if (!sig || saved.current.sig === sig) return;
    const t = setTimeout(() => {
      saved.current.sig = sig;
      window.api.admin.comboSave({
        replace: saved.current.id, book: r.book, kind: r.kind, level: c.level, p: c.p!, low: c.range![0], high: c.range![1], product: c.product!, odds: c.odds,
        legs: c.legs.map(l => ({ sport: l.ref!.sport, match: String(l.ref!.match), key: l.ref!.key, out: String(l.ref!.out), selection: l.selection, start: l.ref!.start!, event: l.game ?? '', title: l.pick!.title, p: l.pick!.p, rel: l.pick!.rel, odds: l.odds }))
      }).then(x => { saved.current.id = x.id; qc.invalidateQueries({ queryKey: ['admin', 'combos'] }); }).catch(() => { /* sólo es para medir: si falla, la valoración sigue valiendo */ });
    }, 2500);
    return () => clearTimeout(t);
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lo que falta, en el orden en que hace falta: los partidos, los mercados, la cuota total y lo que el modelo no calcula
  const asks: Question[] = busy ? [] : [
    ...c.legs.flatMap((l, i): Question[] => {
      const info = r.legs[i];
      if (l.ref || l.pick || l.started) return [];
      if (info?.none) return [];
      return [{ kind: info?.match ? 'market' : 'match', i, text: info?.text || l.text, sub: info?.sub, near: info?.near, match: info?.match, sport: rows[i].sport }];
    }),
    ...(c.odds > 0 ? [] : [{ kind: 'total' } as Question]),
    ...c.legs.flatMap((l, i): Question[] => ((l.ref || r.legs[i]?.none) && !l.pick && !l.started ? [{ kind: 'price', i, text: l.text }] : []))
  ];
  // Por qué no se ha podido valorar una selección, una vez probada también con la cuota del ticket
  const whyOf = (l: typeof c.legs[number], none?: boolean) => (none ? 'El modelo no calcula este mercado' : !l.ref || l.started ? l.why
    : /^wmx\|/.test(l.ref.key) || /^player\|/.test(l.ref.key) ? 'El modelo no calcula este mercado de jugador, o no encuentra al jugador en su equipo (o tiene muy pocos partidos)'
    : 'El modelo no calcula este mercado');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-zinc-200">{[r.book || 'Casa sin reconocer', r.kind === 'builder' ? 'Crear apuesta' : c.legs.length > 1 ? `combinada de ${c.legs.length}` : 'sencilla'].join(' · ')}</span>
        {total == null ? (
          <button type="button" onClick={() => setTotal(c.odds ? String(Math.round(c.odds * 100) / 100).replace('.', ',') : '')} className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-400 transition hover:text-zinc-100 tnum">
            {c.odds > 0 ? `cuota ${odd(c.odds)}` : 'poner la cuota total'}<Pencil size={12} aria-hidden />
          </button>
        ) : (
          <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); const v = oddOf(total); if (v) setR(withLegs(r, rows, v)); setTotal(null); }}>
            <Input className="h-8 w-24" inputMode="decimal" autoFocus aria-label="Cuota total" value={total} onChange={e => setTotal(e.target.value)} />
            <Button type="submit" size="sm">Guardar</Button>
          </form>
        )}
      </div>
      {busy ? <p className="text-sm text-zinc-400">Calculando con el modelo…</p> : (
        <div className="flex flex-col gap-1.5 rounded-[10px] border border-zinc-800 bg-zinc-900/40 px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TONE[c.level]}>{c.title}</Badge>
            {c.p != null && <span className="text-sm text-zinc-300">probabilidad <b className="text-zinc-50 tnum">{pct(c.p)}</b> {c.range && c.p > 0 && <span className="tnum"> (entre {pct(c.range[0])} y {pct(c.range[1])})</span>}{c.fair != null && <> · justa <b className="text-zinc-50 tnum">{odd(c.fair)}</b></>}{c.ev != null && <> · valor <b className={cn('tnum', evCls(c.ev))}>{evText(c.ev)}</b></>}</span>}
          </div>
          <p className="text-[13px] text-zinc-300">{c.detail}</p>
          {c.p != null && c.p > 0 && c.odds > 1 && <p className="text-[13px] text-zinc-300">Para no perder a la larga a cuota {odd(c.odds)}, tendría que salir el <b className="font-medium text-zinc-100 tnum">{pct(1 / c.odds)}</b> de las veces, y el modelo dice <b className="font-medium text-zinc-100 tnum">{pct(c.p)}</b>.</p>}
          {c.notes.map(n => <p key={n} className="text-xs text-amber-300">{n}</p>)}
          {c.without && (
            <p className="text-[13px] text-zinc-300">Sin <b className="font-medium text-zinc-100">{decEs(c.legs[c.without.i].pick?.title ?? c.legs[c.without.i].text)}</b>, la que más resta: probabilidad <span className="tnum">{pct(c.without.p)}</span>{c.without.odds > 1 && c.without.ev != null && <span className="tnum"> a cuota {odd(c.without.odds)} · valor <b className={evCls(c.without.ev)}>{evText(c.without.ev)}</b></span>}. Compensaría desde cuota <b className="font-medium text-zinc-100 tnum">{odd(c.without.need)}</b>.</p>
          )}
        </div>
      )}
      {edit == null && total == null && asks.length > 0 && (
        <ComboAsk key={JSON.stringify(asks[0])} q={asks[0]} left={asks.length}
          onTotal={v => setR(withLegs(r, rows, v))}
          onPrice={(i, v) => put(rows.map((x, j) => (j === i ? { ...x, own: v, ...(r.legs[i]?.match && x.sport ? { at: `${x.sport}:${r.legs[i].match}` } : {}) } : x)))}
          onLeg={(i, l, x) => {
            setTaught(t => [...t, ...x.learned]);
            // Con el partido puesto pero sin saber aún qué es, la siguiente pregunta es el mercado. El mismo partido vale para las demás que no lo tengan
            const legs = rows.map((y, j) => (j === i ? { ...y, ...l } : y));
            const next = withLegs(r, legs);
            setR({ ...next, legs: next.legs.map((y, j) => (j === i ? { ...r.legs[i], linked: !!x.ref, match: x.match, game: x.event, none: x.none } : y)) });
          }}
          onRemove={rows.length > 1 ? i => put(rows.filter((_, j) => j !== i)) : undefined} />
      )}
      {taught.length > 0 && <p className="text-xs text-emerald-400">Aprendido: {taught.map(t => t.replace(/\{j\}/g, '[jugador]').replace(/\{e\}/g, '[equipo]').replace(/\{n\}/g, '[número]').replace(/\{más\/menos\}/g, 'más/menos de')).join(' · ')}.</p>}
      <ul className="divide-y divide-zinc-800/70 rounded-[10px] border border-zinc-800">
        {c.legs.map((l, i) => (
          <li key={i}>
          {edit === i ? (
            <ComboEdit leg={rows[i]} pool={pool} loading={loading} onSport={setExtra1} onCancel={() => setEdit(null)}
              onSave={l => fix(i, l)} onRemove={rows.length > 1 ? () => { setR(dropLeg(r, i)); setEdit(null); } : undefined} />
          ) : (
          <div className="flex items-start gap-3 px-3.5 py-2.5">
            <PickAvatar sm {...(l.pick?.face ?? {})} name={l.pick?.face?.name ?? l.text} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-50">
                <span className="line-clamp-2">{decEs(l.pick?.title ?? l.text)}</span>
                {c.weakest === i && <Badge tone="warning">La que más resta</Badge>}
              </span>
              <span className="block text-xs text-zinc-500">{l.game ?? 'Partido sin reconocer'}</span>
              {l.pick ? (
                <span className="block text-xs text-zinc-400 tnum">
                  {l.pick.book === 'Tu casa' || l.pick.house ? 'casa' : 'modelo'} {pct(l.pick.p)} · justa {odd(1 / l.pick.p)} · fiabilidad {l.pick.rel}{l.pick.book === 'Tu casa' ? ' · con la cuota suelta de tu casa, el modelo no la calcula' : l.pick.house ? ` · el modelo no la calcula: es lo que dicen las casas, sin su margen · mejor cuota leída ${odd(l.pick.price)} en ${l.pick.book}` : l.pick.book === 'Ticket' && !l.pick.price ? ' · sólo con la estadística, sin cuota de ninguna casa' : l.pick.book === 'Ticket' ? ' · sin cuotas leídas de esta línea: con la del ticket' : l.pick.book && l.pick.price > 1 ? ` · mejor cuota leída ${odd(l.pick.price)} en ${l.pick.book}` : ''}
                </span>
              ) : !busy && <span className="block text-xs text-zinc-500">{whyOf(l, r.legs[i]?.none)}</span>}
            </span>
            <span className="shrink-0 text-right">
              {l.odds > 1 && <span className="block text-sm text-zinc-200 tnum">{odd(l.odds)}</span>}
              {l.pick && l.ev != null && <span className={cn('block text-xs font-medium tnum', evCls(l.ev))}>{evText(l.ev)}</span>}
            </span>
            <button type="button" onClick={() => setEdit(i)} aria-label={`Corregir ${decEs(l.pick?.title ?? l.text)}`} title="Corregir" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100"><Pencil size={14} /></button>
          </div>
          )}
          {edit !== i && !busy && l.ref && !l.started && <ComboWhy refTo={l.ref} selection={l.selection} pick={l.pick} start={c.legs.length <= 3} />}
          </li>
        ))}
        {edit === rows.length && <li><ComboEdit leg={EMPTY} pool={pool} loading={loading} onSport={setExtra1} onCancel={() => setEdit(null)} onSave={l => put([...rows, l])} /></li>}
      </ul>
      {edit == null && (
        <div className="flex flex-wrap items-start gap-2">
          <Button variant="secondary" size="sm" onClick={() => setEdit(rows.length)}><Plus size={14} />Añadir una que falta</Button>
          {!busy && c.p != null && c.p > 0 && !linked && c.legs.length > 1 && <OtherBooks key={sig} legs={c.legs} sports={sports} book={r.book} odds={c.odds} p={c.p} />}
        </div>
      )}
      {r.warnings.filter(w => !w.startsWith('No se ha podido leer el importe')).map(w => <p key={w} className="text-xs text-zinc-500">{w}</p>)}
      <p className="text-xs text-zinc-500">El lector de imágenes a veces confunde una cifra: comprueba que las cuotas son las del ticket y corrígelas con el lápiz. Valor esperado: lo que se ganaría de media por cada euro apostado si el modelo acierta con la probabilidad.</p>
      <Button variant="secondary" className="self-start" onClick={onAgain}>Otra captura</Button>
    </div>
  );
}

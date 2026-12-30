// Cupón de apuestas (el "carrito"): las cuotas que se pulsan en cualquier app se van juntando aquí. Desde el cupón
// se elige si van como apuestas simples (un stake para cada una) o como combinada (un stake para todas),
// se ve lo que se puede ganar y se registran en Mis apuestas. El saldo es el de la cartera común.
// docked: fijo en la columna derecha de las pantallas anchas (siempre visible, con aviso si está vacío);
// sin docked: flotante abajo a la derecha (móvil y pantallas medianas), sólo cuando hay algo.
// Los administradores tienen además «Subir a Telegram»: lo que registren con él encendido deja su pronóstico en la bandeja del
// canal (pantalla Telegram del menú), donde se publica o se descarta. Con cuenta oficial (Telegram → Ajustes) la apuesta se apunta
// allí con el stake de Telegram y no en la suya, salvo con «Contar en mis estadísticas» (entonces, también en la suya con
// su importe; sin él no hace falta importe). Los dos se apagan después de cada registro
import { localDay } from '@/lib/route';
import { useId, useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronDown, Pencil, RefreshCw, Send, Ticket, Trash2, User, X } from 'lucide-react';
import { useApp, useCurrency, useWallet } from '@/lib/app-context';
import { cn, decEs, money, odd, stakeCanalDe, stakeOf } from '@/lib/format';
import type { AutoJob, BetDraft, BetLeg, MatchOdds, SlipLeg, SlipLive } from '@/lib/types';
import { selectionText } from '@/lib/period-text';
import { ageOf, applyOdds, isStale, matchKeyOf } from '@/lib/slip-live';
import { blocked, quoteOf, realLive } from '@/lib/in-play';
import { useNow, useStarted } from '@/lib/use-started';
import { jobStage, waitJob } from '@/lib/odds-read';
import { comboOdds } from './BetForm';
import { Button, chip, PlayNotice, seg } from './ui';
import { askLogin, useMember, useUser } from './AuthGate';
import { useBackLayer } from '@/lib/history';
import { BookTag } from './BookIcon';

const QUICK = [5, 10, 25, 50];
const SPORT_TAG: Record<string, string> = { lol: 'Esports', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };
const num = (v: string) => stakeOf(v).n;
// El día de la apuesta en la hora del navegador (España), no en UTC: con toISOString, una apuesta apuntada entre las 0 y la 1 (las 2 en
// verano) quedaba con la fecha del día anterior, y el resumen del día del canal de Telegram, que iba por la fecha, no la contaba
const today = () => localDay();
const keyOf = (l: SlipLeg) => `${l.event}|${l.market}|${l.selection}`;

// Una selección para guardarla en una combinada: sin lo del cupón y con de dónde sale su cuota (lo comprueba el servidor)
function withQuote({ bookmaker, live, ...l }: SlipLeg): BetLeg {
  const quote = quoteOf({ ...l, bookmaker, live });
  return { ...l, ...(quote ? { quote } : {}) };
}

export function Coupon({ docked }: { docked?: boolean }) {
  const { slip, removeFromSlip, keepInSlip, updateSlip, clearSlip, openBet, betDraft, toast } = useApp();
  const member = useMember();
  const user = useUser().data;
  const isAdmin = !!user?.isAdmin;
  const qc = useQueryClient();
  const cur = useCurrency();
  const w = useWallet();
  // El flotante empieza plegado: abierto taparía las tarjetas (en pantallas anchas va fijo en la columna derecha)
  const [open, setOpen] = useState(() => !!docked);
  const [mode, setMode] = useState<'single' | 'combo'>('single');
  const [stakes, setStakes] = useState<Record<string, string>>({});
  const [comboStake, setComboStake] = useState('');
  const [saving, setSaving] = useState(false);
  const [toCanal, setToCanal] = useState(false);
  const [personal, setPersonal] = useState(false);
  // La cuenta oficial del canal (la misma consulta que el número del menú Telegram)
  const canalInfo = useQuery({ queryKey: ['admin', 'canal', 'resumen'], queryFn: () => window.api.admin.canal.resumen(), enabled: isAdmin, staleTime: 60e3 });
  const oficial = canalInfo.data?.ajustes.oficial ?? null;
  const oficialNombre = canalInfo.data?.ajustes.oficialNombre ?? 'la cuenta oficial';
  // Se apunta en la cuenta oficial, no en la suya (salvo con personal)
  const aOficial = isAdmin && toCanal && !!oficial && oficial !== user?.id;
  const [stakeCanalTxt, setStakeCanalTxt] = useState('');
  const stakeCanal = stakeCanalDe(stakeCanalTxt);
  const [reading, setReading] = useState<string | null>(null);
  // Al entrar una selección, se compara con la última lectura guardada (sin lanzar el lector): así la hora es la de esa
  // lectura y no la del clic, y si la cuota ya había cambiado se ve en seguida
  const unchecked = slip.filter(l => l.live && !l.live.checked).map(l => matchKeyOf(l.live!.match)).join(',');
  useEffect(() => {
    if (!unchecked) return;
    let off = false;
    const matches = [...new Map(slip.filter(l => l.live && !l.live.checked).map(l => [matchKeyOf(l.live!.match), l.live!.match])).entries()];
    Promise.all(matches.map(async ([k, m]) => [k, await window.api.odds.match(m, { quiet: true }).catch(() => undefined)] as const)).then(res => {
      if (off) return;
      const got = new Map(res.filter((x): x is readonly [string, MatchOdds] => !!x[1]));
      updateSlip(l => (l.live && !l.live.checked && got.has(matchKeyOf(l.live.match)) ? applyOdds(l, got.get(matchKeyOf(l.live.match))) : l));
    });
    return () => { off = true; };
  }, [unchecked]);
  // Qué partidos han empezado, según el servidor (tenis y MMA empiezan antes o después de su hora). Si no contesta, lo que haya en juego
  // y la hora. Una cuota de antes de un partido empezado ya no se puede usar (lib/in-play.ts)
  const quotes = slip.map(quoteOf);
  const asked = quotes.filter(q => q?.start && +new Date(q.start) < Date.now() + 6 * 3600e3).map(q => ({ sport: q!.sport, match: q!.match, start: q!.start }));
  const uniq = [...new Map(asked.map(q => [JSON.stringify(q), q])).values()].slice(0, 30);
  const startedQ = useQuery({ queryKey: ['started', JSON.stringify(uniq)], queryFn: async () => { const r = await window.api.bets.started(uniq); return Object.fromEntries(uniq.map((q, i) => [JSON.stringify(q), r[i]])) as Record<string, boolean>; }, enabled: member && uniq.length > 0, refetchInterval: 20_000, retry: 1, placeholderData: keepPreviousData });
  const playing = useStarted();
  const began = (l: SlipLeg) => {
    const q = quoteOf(l);
    if (!q) return false;
    if (q.match && playing.has(q.match)) return true;
    return startedQ.data?.[JSON.stringify({ sport: q.sport, match: q.match, start: q.start })] ?? ((!member || startedQ.isError) && !!q.start && +new Date(q.start) <= Date.now());
  };
  const now = useNow(5000, slip.some(began));
  const off = (l: SlipLeg) => blocked(l, began(l), Math.max(now, Date.now()));
  // El flotante desplegado tapa casi toda la pantalla del móvil: atrás del navegador lo pliega
  useBackLayer(!docked && open && slip.length > 0 && !betDraft, () => setOpen(false));
  if (!slip.length) return docked ? <EmptyCoupon balance={money(w.balance, cur)} /> : null;
  if (betDraft && !docked) return null;

  // Dos selecciones del mismo mercado y partido no se pueden combinar
  const clash = slip.some((l, i) => slip.some((x, j) => j !== i && x.event === l.event && x.market === l.market));
  const canCombo = slip.length >= 2 && !clash;
  // Por qué no se puede pulsar «Combinada»: escrito debajo, porque en el móvil no hay ratón que pasar por encima
  const noCombo = canCombo ? '' : clash ? 'Para combinar, quita una: hay dos selecciones del mismo mercado y partido.' : 'Para una combinada, añade al menos dos selecciones.';
  const m = mode === 'combo' && canCombo ? 'combo' : 'single';
  const gone = slip.filter(off), ok = slip.filter(l => !off(l));
  const total = m === 'combo' ? num(comboStake) : ok.reduce((s, l) => s + num(stakes[keyOf(l)] || ''), 0);
  const win = m === 'combo' ? num(comboStake) * comboOdds(slip) : ok.reduce((s, l) => s + num(stakes[keyOf(l)] || '') * l.odds, 0);
  const setAll = (v: string) => setStakes(Object.fromEntries(slip.map(l => [keyOf(l), v])));
  const books = [...new Set(slip.map(l => l.bookmaker).filter(Boolean))];
  const live = slip.filter(l => l.live);
  const anyStale = live.some(l => isStale(l.live!.at));
  // Sólo a la cuenta oficial: va con el stake de Telegram y el importe no hace falta
  const sinImporte = aOficial && !personal;
  // Con un importe mal escrito no se registra nada, aunque los demás estén bien: se saltaba esa apuesta sin decirlo
  const badStake = !sinImporte && (m === 'combo' ? !!stakeOf(comboStake).error : ok.some(l => stakeOf(stakes[keyOf(l)] || '').error));

  // Vuelve a leer las cuotas de los partidos del cupón (con cuenta, el lector las trae al momento; sin cuenta, las de la última
  // lectura automática) y las pone en cada selección, diciendo cuáles han cambiado y cuáles ya no están
  async function refresh() {
    const matches = [...new Map(live.map(l => [matchKeyOf(l.live!.match), l.live!.match])).entries()];
    // Con una sola selección de un partido, se lee sólo su mercado (lectura ligera); con varias, el partido entero
    const focusOf = (k: string) => { const ks = [...new Set(live.filter(l => matchKeyOf(l.live!.match) === k).map(l => l.live!.key))]; return ks.length === 1 ? ks[0] : undefined; };
    if (!matches.length) return;
    try {
      if (member) {
        setReading(`Leyendo ${matches.length === 1 ? 'el partido' : `${matches.length} partidos`}: alrededor de un minuto cada uno…`);
        await readNow(matches.map(([k, m]) => [m, focusOf(k), live.some(l => matchKeyOf(l.live!.match) === k && began(l))] as const), setReading);
      }
      setReading('Comparando…');
      const got = new Map<string, MatchOdds>();
      await Promise.all(matches.map(async ([k, m]) => { try { got.set(k, await window.api.odds.match(m)); } catch { /* sin cuotas de ese partido */ } }));
      const now = Date.now();
      const apply = (l: SlipLeg) => (l.live ? applyOdds(l, got.get(matchKeyOf(l.live.match)), now) : l);
      // Las cuentas, sobre lo que hay ahora; el cambio, con la misma función (React lo aplica después)
      const after = live.map(l => [l, apply(l)] as const);
      const gone = after.filter(([, n]) => n.live?.gone).length;
      const changed = after.filter(([l, n]) => !n.live?.gone && n.odds !== l.odds).length;
      updateSlip(apply);
      toast(gone ? `${gone} ya no ${gone === 1 ? 'está' : 'están'} en la casa` : changed ? `${changed} cuota${changed === 1 ? '' : 's'} ha${changed === 1 ? '' : 'n'} cambiado` : 'Las cuotas siguen igual');
    } catch (e) { toast((e as Error).message); }
    finally { setReading(null); }
  }

  async function place() {
    if (!member) { askLogin({ mode: 'register', why: 'Para apuntar tus apuestas y llevar tu cartera hace falta una cuenta. El cupón se queda como está.' }); return; }
    if (badStake || !ok.length || (m === 'combo' && gone.length)) return;
    setSaving(true);
    const canal = isAdmin && toCanal;
    // Las que ya se han guardado salen del cupón aunque falle otra: si no, al repetir se apuntarían dos veces
    const done = new Set<string>();
    try {
      if (canal && !stakeCanal) throw new Error('Escribe el stake con el que sale en Telegram: más de 0 y hasta 5');
      const o = { canal, stake: stakeCanal ?? undefined, personal: aOficial && personal };
      if (m === 'combo') {
        if (!sinImporte && !num(comboStake)) throw new Error('Pon cuánto le metes a la combinada');
        await window.api.bets.save({
          date: today(), stake: num(comboStake), status: 'pending', bookmaker: books.length === 1 ? books[0] : '',
          legs: slip.map(withQuote).map(l => ({ ...l, status: 'pending' }))
        } as BetDraft, o);
      } else {
        const list = sinImporte ? ok : ok.filter(l => num(stakes[keyOf(l)] || ''));
        if (!list.length) throw new Error('Pon el stake de al menos una apuesta');
        for (const l of list) {
          const quote = quoteOf(l);
          await window.api.bets.save({
            date: today(), sport: l.sport, league: l.league, event: l.event, market: l.market, selection: l.selection,
            odds: l.odds, bookmaker: l.bookmaker || '', stake: num(stakes[keyOf(l)] || ''), status: 'pending', ref: l.ref, ...(quote ? { quote } : {})
          }, o);
          done.add(keyOf(l));
        }
      }
      await qc.invalidateQueries({ queryKey: ['bets'] });
      if (m === 'combo') clearSlip();
      setStakes({}); setComboStake(''); setToCanal(false); setPersonal(false); setStakeCanalTxt('');
      const donde = aOficial ? ` en ${oficialNombre}${personal ? ' y en la tuya' : ''}` : '';
      toast(`${m === 'combo' ? 'Combinada registrada' : 'Apuestas registradas'}${donde}${canal ? ' · pronóstico en la bandeja de Telegram' : ''}`);
      // El borrador lo hace el servidor después de guardar (caras y tarjeta): el número del menú Telegram se pone al día a los 4 s
      if (canal) setTimeout(() => qc.invalidateQueries({ queryKey: ['admin', 'canal'] }), 4000);
    } catch (e) { toast((e as Error).message); if (done.size) qc.invalidateQueries({ queryKey: ['bets'] }); startedQ.refetch(); }
    finally {
      // Las que no tenían importe, o no se han podido guardar, se quedan
      if (done.size) keepInSlip(l => !done.has(keyOf(l)));
      setSaving(false);
    }
  }

  const quick = (on: boolean) => cn(chip(on), 'justify-center px-0 font-mono tnum');

  return (
    <div className={cn('flex flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-surface',
      docked ? 'shrink-0' : 'fixed inset-x-2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 max-h-[75dvh] shadow-2xl shadow-black/70 sm:left-auto sm:w-[360px] lg:bottom-5 lg:right-5')}>
      <button data-cupon onClick={() => !docked && setOpen(!open)} className={cn('flex w-full items-center gap-2 bg-zinc-900 px-3 py-2.5 text-left', !docked && 'cursor-pointer')}>
        <Ticket size={16} className="text-amber-400" />
        <span className="text-[15px] font-semibold">Cupón</span>
        <span className="rounded bg-amber-500 px-1.5 text-[11px] font-semibold text-zinc-950 tnum">{slip.length}</span>
        {m === 'combo' && <span className="font-mono text-[13px] font-semibold text-amber-400 tnum">@ {odd(comboOdds(slip))}</span>}
        <span className="ml-auto text-xs text-zinc-500">Saldo <span className="text-zinc-100 tnum">{money(w.balance, cur)}</span></span>
        {!docked && <ChevronDown size={15} className={cn('text-zinc-400 transition', !open && 'rotate-180')} />}
      </button>
      {open && <>
        <div className="mx-3 my-2.5 grid grid-cols-2 gap-0.5 rounded-lg bg-zinc-900 p-0.5 ring-1 ring-inset ring-zinc-800">
          {([['single', `Simples (${slip.length})`], ['combo', 'Combinada']] as const).map(([v, label]) => (
            <button key={v} onClick={() => setMode(v)} disabled={v === 'combo' && !canCombo}
              aria-describedby={v === 'combo' && noCombo ? 'cupon-combinada' : undefined}
              className={cn(seg(m === v), 'py-1')}>{label}</button>
          ))}
        </div>
        {noCombo && <p id="cupon-combinada" className={cn('mx-3 mb-2 -mt-1 text-[11px] leading-snug', clash ? 'text-amber-300' : 'text-zinc-500')}>{noCombo}</p>}

        {!!live.length && (
          <div className="mx-3 mb-2 flex items-center gap-2">
            <span className={cn('min-w-0 flex-1 truncate text-[11px]', anyStale && !reading ? 'text-amber-300' : 'text-zinc-500')}>
              {reading ?? (anyStale ? 'Hay cuotas de hace más de una hora' : 'Mira que sigan igual antes de apostar')}
            </span>
            <Button size="sm" variant="secondary" disabled={!!reading} onClick={refresh} title="Vuelve a leer las cuotas de estos partidos en las casas">
              <RefreshCw size={13} className={cn(reading && 'animate-spin')} />Actualizar cuotas
            </Button>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3">
          {slip.map((l, i) => (
            <div key={keyOf(l)} className="rounded-xl bg-zinc-900/70 px-3 py-2.5 ring-1 ring-inset ring-zinc-800">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[11px]">
                    {l.bookmaker && <BookTag name={l.bookmaker} size={12} className="mr-1 align-middle font-semibold text-amber-400" />}
                    <span className="text-zinc-500">{l.bookmaker ? ' · ' : ''}{decEs(l.market)}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-sm font-semibold leading-[18px] text-zinc-50">{decEs(selectionText(l.market, l.selection))}</div>
                  <div className="truncate font-mono text-[11px] text-zinc-500">{[SPORT_TAG[l.sport || 'lol'], l.event].filter(Boolean).join(' · ')}</div>
                  {off(l) ? (
                    <div role="alert" className="mt-1 text-[12px] leading-snug text-rose-300">
                      <b className="font-semibold">El partido ha empezado.</b> Esta cuota ya no vale.{' '}
                      <button type="button" className="cursor-pointer text-zinc-300 underline underline-offset-2 hover:text-zinc-50" title="Abre el formulario para escribir la cuota de tu boleto"
                        onClick={() => openBet({ sport: l.sport, league: l.league, event: l.event, market: l.market, selection: l.selection, bookmaker: l.bookmaker, ref: l.ref })}>Ya la tenía apostada</button>
                    </div>
                  ) : <>
                    {l.live && <LiveNote live={l.live} odds={l.odds} />}
                    {began(l) && realLive(l.bookmaker, l.live?.at, quoteOf(l)?.start, Date.now()) && <div className="mt-1 text-[11px] text-rose-300">Cuota en directo: vale un minuto desde que se lee</div>}
                  </>}
                </div>
                <button title="Quitar" onClick={() => removeFromSlip(i)} className="grid h-6 w-6 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"><X size={14} /></button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className={cn('whitespace-nowrap font-mono text-sm font-bold tnum', l.live?.gone || off(l) ? 'text-zinc-500 line-through' : 'text-amber-400')}>@ {odd(l.odds)}</span>
                {m === 'single' && !off(l) && <>
                  <span className="ml-auto hidden font-mono text-[11px] text-zinc-500 min-[380px]:inline">gana <b className="font-semibold text-emerald-400 tnum">{money(num(stakes[keyOf(l)] || '') * (l.odds - 1), cur)}</b></span>
                  <StakeInput value={stakes[keyOf(l)] || ''} onChange={v => setStakes(s => ({ ...s, [keyOf(l)]: v }))} cur={cur} />
                </>}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-2.5 border-t border-zinc-800 bg-zinc-900/60 p-3">
          {m === 'combo' && (
            <div className="flex items-end justify-between gap-3">
              <div><div className="label-data text-zinc-500">Cuota combinada</div><div className="font-mono text-2xl font-bold text-zinc-50 tnum">@ {odd(comboOdds(slip))}</div></div>
              <StakeInput value={comboStake} onChange={setComboStake} cur={cur} />
            </div>
          )}
          <div className="grid grid-cols-4 gap-1">
            {QUICK.map(q => <button key={q} onClick={() => (m === 'combo' ? setComboStake(String(q)) : setAll(String(q)))}
              className={quick(m === 'combo' ? num(comboStake) === q : slip.every(l => num(stakes[keyOf(l)] || '') === q))}>{q} {cur}</button>)}
          </div>
          {books.length > 1 && m === 'combo' && <div className="text-xs text-amber-300/80">Las cuotas son de casas distintas ({books.join(', ')}): en una sola casa la combinada puede pagar otra cosa.</div>}
          <div className="flex items-end justify-between gap-2">
            <div><div className="label-data text-zinc-500">{m === 'combo' ? 'Importe' : 'Importe total'}</div><div className="font-mono text-sm font-semibold text-zinc-100 tnum">{money(total, cur)}</div></div>
            <div className="text-right"><div className="label-data text-zinc-500">Retorno posible</div><div className="font-mono text-2xl font-bold text-emerald-400 tnum">{money(win, cur)}</div></div>
          </div>
          {total > w.balance && w.balance > 0 && !sinImporte && <div className="text-xs text-rose-300">Es más de lo que te queda en la cartera ({money(w.balance, cur)}).</div>}
          {isAdmin && (
            <button type="button" role="switch" aria-checked={toCanal} onClick={() => setToCanal(v => !v)}
              title="Su pronóstico irá a la bandeja de Telegram, donde se publica o se descarta"
              className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-[13px] ring-1 ring-inset transition',
                toCanal ? 'bg-sky-500/10 text-sky-200 ring-sky-500/40' : 'text-zinc-400 ring-zinc-800 hover:text-zinc-200')}>
              <Send size={14} className={toCanal ? 'text-sky-400' : ''} />
              <span className="min-w-0 flex-1 truncate">{toCanal ? `Se sube a Telegram${m === 'single' && slip.length > 1 ? ' (cada una)' : ''}` : 'Subir a Telegram'}</span>
              <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition', toCanal ? 'bg-sky-500' : 'bg-zinc-700')}>
                <span className={cn('absolute top-0.5 h-4 w-4 rounded-full transition-all', toCanal ? 'left-[18px] bg-zinc-950' : 'left-0.5 bg-zinc-300')} />
              </span>
            </button>
          )}
          {isAdmin && toCanal && (
            <div className="flex flex-col gap-1.5">
              <div className="label-data text-zinc-500">Stake en Telegram{m === 'single' && slip.length > 1 ? ' (cada una)' : ''}</div>
              <label className={cn('flex h-9 items-center gap-2 rounded-md bg-zinc-900 px-2.5 ring-1 ring-inset', stakeCanalTxt && !stakeCanal ? 'ring-rose-500/60' : 'ring-zinc-700 focus-within:ring-zinc-500')}>
                <input inputMode="decimal" placeholder="De 0 a 5, por ejemplo 2,5" value={stakeCanalTxt} onChange={e => setStakeCanalTxt(e.target.value)} aria-label="Stake en Telegram"
                  className="min-w-0 flex-1 bg-transparent font-mono text-sm tnum outline-none placeholder:font-sans placeholder:text-zinc-600" />
                <span className="text-xs text-zinc-500">u</span>
              </label>
              <div className={cn('text-[11px]', stakeCanalTxt && !stakeCanal ? 'text-rose-300' : 'text-zinc-500')}>{stakeCanal
                ? `Sale «Stake ${String(stakeCanal).replace('.', ',')}», metas lo que metas. Se puede cambiar en la bandeja de Telegram.`
                : stakeCanalTxt ? 'Tiene que ser más de 0 y hasta 5.' : 'Escribe con cuántas unidades sale, sea cual sea el importe.'}</div>
            </div>
          )}
          {aOficial && (
            <div className="flex flex-col gap-1.5">
              <button type="button" role="switch" aria-checked={personal} onClick={() => setPersonal(v => !v)}
                title="Además de en la cuenta oficial, se apunta en la tuya con tu importe"
                className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-left text-[13px] ring-1 ring-inset transition',
                  personal ? 'bg-emerald-500/10 text-emerald-200 ring-emerald-500/40' : 'text-zinc-400 ring-zinc-800 hover:text-zinc-200')}>
                <User size={14} className={personal ? 'text-emerald-400' : ''} />
                <span className="min-w-0 flex-1 truncate">Contar en mis estadísticas</span>
                <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition', personal ? 'bg-emerald-500' : 'bg-zinc-700')}>
                  <span className={cn('absolute top-0.5 h-4 w-4 rounded-full transition-all', personal ? 'left-[18px] bg-zinc-950' : 'left-0.5 bg-zinc-300')} />
                </span>
              </button>
              <div className="text-[11px] text-zinc-500">{personal
                ? `Se apunta en ${oficialNombre} con el stake de Telegram y en la tuya con tu importe.`
                : `Se apunta en ${oficialNombre} con el stake de Telegram. No cuenta en tus estadísticas y el importe no hace falta.`}</div>
            </div>
          )}
          {!!gone.length && <p role="alert" className="text-xs text-rose-300">{m === 'combo' ? 'Para registrar la combinada, quita las selecciones de partidos que ya han empezado.' : ok.length ? 'Las de partidos que ya han empezado no se registran.' : 'No se puede registrar: el partido ha empezado.'}</p>}
          {badStake && <p role="alert" className="text-xs text-rose-300">{m === 'combo' ? 'Corrige el importe para poder registrar la combinada.' : 'Hay un importe mal escrito: corrígelo o bórralo para poder registrar.'}</p>}
          <div className="flex gap-1.5">
            <Button className="h-10 flex-1" disabled={saving || badStake || !ok.length || (m === 'combo' && !!gone.length) || (!total && !sinImporte)} onClick={place}>{m === 'combo' ? 'Registrar combinada' : 'Registrar apuestas'}</Button>
            {m === 'combo' && <Button variant="secondary" className="h-10 w-10" size="icon" title="Abrir en el formulario (más opciones)"
              onClick={() => openBet({ legs: slip.map(l => (off(l) ? { ...withQuote({ ...l, quote: undefined }), odds: 0, quote: undefined } : withQuote(l))), stake: num(comboStake) || undefined, bookmaker: books.length === 1 ? books[0] : '', fromSlip: true })}><Pencil size={15} /></Button>}
            <Button variant="secondary" className="h-10 w-10" size="icon" title="Vaciar el cupón" onClick={clearSlip}><Trash2 size={15} /></Button>
          </div>
          <PlayNotice className="text-center" />
        </div>
      </>}
    </div>
  );
}

// De cuándo es la cuota, la de antes si ha cambiado y si la casa ya no ofrece la línea
function LiveNote({ live, odds }: { live: SlipLive; odds: number }) {
  if (live.gone) return <div className="mt-1 text-[11px] text-rose-300">La casa ya no ofrece esta línea: búscala otra vez en el partido</div>;
  const up = live.was != null && odds > live.was;
  return (
    <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-500">
      {live.was != null && (
        <span className={cn('inline-flex items-center gap-0.5 font-mono tnum', up ? 'text-emerald-400' : 'text-rose-300')}>
          {up ? <ArrowUp size={11} /> : <ArrowDown size={11} />}antes {odd(live.was)} ·
        </span>
      )}
      {live.at != null && <span className={cn('truncate', isStale(live.at) && 'text-amber-300')}>cuota leída {ageOf(live.at)}</span>}
    </div>
  );
}

// Lanza la lectura de cada partido y espera a que acaben todas, reconociéndolas por su número (waitJob: aviso en vivo, consulta cada
// pocos segundos y 4 minutos como mucho). El lector las hace de una en una, así que con varios partidos tarda más
async function readNow(matches: (readonly [SlipLive['match'], string | undefined, boolean])[], say: (s: string) => void) {
  const jobs = await Promise.all(matches.map(([m, focus, inPlay]) => window.api.odds.auto(m, focus, inPlay).catch(() => null)));
  const state = new Map<string, AutoJob>();
  const tell = () => {
    const list = [...state.values()], left = list.filter(j => !j.done);
    if (!left.length) return;
    const n = list.length;
    say(n === 1 ? jobStage(left[0]) : `${n - left.length} de ${n} partidos leídos · ${jobStage(left.find(j => j.picked) ?? left[0])}`);
  };
  await Promise.all(jobs.map(j => {
    if (!j) return null;
    state.set(j.id, j); tell();
    return waitJob(j, x => { state.set(x.id, x); tell(); });
  }));
}

// Cupón fijo sin selecciones: explica cómo se llena
function EmptyCoupon({ balance }: { balance: string }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-surface px-4 py-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100"><Ticket size={15} className="text-zinc-500" />Cupón</div>
      <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">Pulsa una cuota en la ficha de un partido para añadirla. Aquí eliges simples o combinada y la registras.</p>
      <div className="mt-3 flex justify-between border-t border-zinc-800 pt-2.5 text-xs text-zinc-500">Saldo <span className="text-zinc-200 tnum">{balance}</span></div>
      <PlayNotice className="mt-2.5" />
    </div>
  );
}

function StakeInput({ value, onChange, cur }: { value: string; onChange: (v: string) => void; cur: string }) {
  const error = stakeOf(value).error, id = useId();
  return (
    <div className="flex flex-col items-end gap-1">
    <label className={cn('flex h-8 w-28 items-center gap-1 rounded-md border bg-zinc-950 px-2.5 transition', error ? 'border-rose-500/70' : 'border-zinc-700 focus-within:border-zinc-500')}>
      <input inputMode="decimal" placeholder="Importe" aria-label="Importe" aria-invalid={!!error} aria-describedby={error ? id : undefined} value={value} onChange={e => onChange(e.target.value)} className="w-full bg-transparent text-right font-mono text-sm tnum outline-none placeholder:text-zinc-600" />
      <span className="font-mono text-xs text-zinc-500">{cur}</span>
    </label>
    {error && <span id={id} className="text-right text-[11px] leading-tight text-rose-300">{error}</span>}
    </div>
  );
}

// Cuotas de un partido de baloncesto, tenis o fútbol (Winamax y Betway, leídas por el lector de Docker, y Bet365 por OddsPapi): estado de cada casa,
// botón para leerlas ya, y los mercados por periodo con la mejor cuota marcada. En hándicaps y totales se enseñan
// primero las líneas más igualadas, que son las que se suelen apostar.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { cn, decEs, fmtTime, odd, pct, sameOdd } from '@/lib/format';
import type { AutoJob, BasketGame, EsportGame, MarketLine, MatchOdds, PriceHistoryRow, SlipLeg, Sport, TeamRef } from '@/lib/types';
import { inSlip } from '@/lib/slip-has';
import { BookHead, BookIcon, bookKey } from './BookIcon';
import { LEAGUE_NAME } from '@/lib/basket-names';
import { Button, Empty, ErrorBox, Input, Loading, chip, oddBtn, panelCls } from './ui';
import { GROUPS_STEP, groupMarkets, rowsOf, shortRows, type OddsRow } from '@/lib/odds-list';
import { ODDS_FALLBACK, oddsMeta } from '@/lib/odds-live';
import { oddsExplanation } from '@/lib/odds-window';
import { askLogin, useMember } from './AuthGate';
import { jobFailed, jobStage, waitJob } from '@/lib/odds-read';
import { matchOfGame } from '@/lib/basket-day';
import { fairProbs } from '@/lib/fair-probs';
import { realLive } from '@/lib/in-play';
import { useNow } from '@/lib/use-started';
import { SLOW_BOOKS, ageOf, ageText, isStale } from '@/lib/book-age';

export { matchOfGame };

// Lo que necesita el comparador de cualquier deporte: el partido para el lector y cómo apuntarlo en el cupón
export interface OddsTarget {
  // started: en juego. Sus cuotas se ven, pero sólo se añaden las leídas en directo hace menos de un minuto (lib/in-play.ts)
  id: string; done: boolean; started?: boolean; sport: Sport; event: string; league: string;
  // doubles: un dobles de tenis; el lector lo busca en los torneos de dobles de las casas, y no se lee solo
  match: { a: TeamRef; b: TeamRef; start?: string; sport: Sport; league?: string; event?: string; doubles?: boolean; game?: Exclude<EsportGame, 'lol'> };
}
export const targetOfGame = (g: BasketGame): OddsTarget => ({
  id: g.id, done: g.state === 'post', started: g.state === 'in', sport: 'basket', event: `${g.away.abbr} @ ${g.home.abbr}`, league: LEAGUE_NAME[g.league], match: matchOfGame(g)
});

export function useMatchOdds(t: OddsTarget) {
  return useQuery({
    queryKey: ['odds', t.sport, t.id], queryFn: () => window.api.odds.match(t.match),
    meta: oddsMeta(t.match), refetchInterval: ODDS_FALLBACK, enabled: !t.done
  });
}
// ¿Se puede añadir la cuota de esta casa? Antes de empezar, sí; en juego, sólo la leída en directo hace menos de un minuto
export function useUsable(target: Pick<OddsTarget, 'started' | 'match'>, data: MatchOdds | undefined) {
  const now = useNow(5000, !!target.started);
  return (book: string) => !target.started || !!data?.sources[book]?.live && realLive(book, data?.sources[book]?.ts, target.match.start, Math.max(now, Date.now()));
}

// En juego: qué cuotas se ven y por qué no se pueden añadir. Es la única hora de la pestaña (la de la última lectura): con la de cada casa
// salían dos distintas. Si son de directo lo dice el servidor (sources.live); la hora prevista no, que el partido puede empezar tarde
export function InPlayNote({ target, data }: { target: Pick<OddsTarget, 'started' | 'match'>; data?: MatchOdds }) {
  const usable = useUsable(target, data);
  if (!target.started || !data?.markets.length) return null;
  const now = data.books.filter(usable), last = Math.max(0, ...data.books.map(b => data.sources[b]?.ts ?? 0)), live = data.books.some(b => data.sources[b]?.live);
  const [tag, text] = now.length ? ['En directo', `${now.join(' y ')}: leídas hace menos de un minuto. Se pueden añadir hasta que pase ese minuto.`]
    : [live ? 'Cuotas de directo que ya no valen' : 'Cuotas de antes del partido, ya no valen', `${last ? `Última lectura ${ago(last)}. ` : ''}Pulsa «Actualizar cuotas» para ver las de ahora.`];
  return (
    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-1 text-[13px] text-zinc-400">
      <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', now.length ? 'bg-rose-500/15 text-rose-300' : 'bg-zinc-800 text-zinc-100')}>{tag}</span>{text}
    </p>
  );
}

// Apuntar en el cupón una cuota de un partido, y saber si ya está. data: para saber de cuándo es cada cuota
export function useOddsSlip(target: OddsTarget, data?: MatchOdds): { pick: PickOdd; picked: IsPicked } {
  const { addToSlip, slip } = useApp();
  // Con su ref (partido, clave del mercado y selección): el servidor la resolverá sola cuando acabe el partido
  const legOf = (market: string, sel: string, bk: string, price: number, key: string, out: string): SlipLeg => ({
    sport: target.sport, league: target.league, event: target.event, market, selection: sel, bookmaker: bk, odds: price, status: 'pending',
    ref: { sport: target.sport, match: target.id, key, out, ...(target.match.start ? { start: target.match.start } : {}) },
    live: { match: target.match, key, out, ...(data?.sources[bk]?.ts ? { at: data.sources[bk].ts } : {}) }
  });
  return { pick: (...x) => addToSlip(legOf(...x)), picked: (...x) => !!slip.length && inSlip(slip, legOf(...x)) };
}
export const useBasketOdds = (g: BasketGame) => useMatchOdds(targetOfGame(g));

const SECTIONS: [string, (m: MarketLine) => boolean][] = [
  ['Partido', m => m.period === 0],
  ['Jugadores', m => m.period === 98],
  ['Mitades', m => m.period === 1 || m.period === 2],
  ['Cuartos', m => m.period >= 11 && m.period <= 14],
  ['Sets', m => m.period >= 21 && m.period <= 25],
  ['Otros', m => m.period === 50 || m.period === 99]
];
const typeOf = (m: MarketLine) => m.key.split('|')[0];

export const BasketOdds = ({ game, noNote }: { game: BasketGame; noNote?: boolean }) => <SportOdds target={targetOfGame(game)} noNote={noNote} />;

// noNote: el aviso de las cuotas en juego ya está encima
export function SportOdds({ target, noNote }: { target: OddsTarget; noNote?: boolean }) {
  const { toast, settings } = useApp();
  const qc = useQueryClient();
  const { data, isLoading, error, dataUpdatedAt, isFetching } = useMatchOdds(target);
  const member = useMember();
  const [job, setJob] = useState<AutoJob | null>(null);
  const [section, setSection] = useState('Partido');
  // Los mercados se pintan de 15 en 15 (lib/odds-list.ts): todos a la vez congelaban el móvil
  const [limit, setLimit] = useState(GROUPS_STEP), [query, setQuery] = useState(''), search = useDeferredValue(query);
  const show = (n: string) => { setSection(n); setLimit(GROUPS_STEP); setQuery(''); };
  const m = target.match;
  // Cuando acaba cualquier lectura de este partido (también las automáticas), sus cuotas se vuelven a pedir. La nuestra se sigue
  // aparte, por su número (start)
  useEffect(() => window.api.onOddsAuto(j => {
    if (j.done && j.match.a.name === m.a.name && j.match.b.name === m.b.name) qc.invalidateQueries({ queryKey: ['odds', target.sport, target.id] });
  }), [m.a.name, m.b.name, target.id, target.sport, qc]);
  const running = !!job && !job.done;
  const books = data?.books.length ? data.books : ['Winamax', 'Betway'];
  // Bet365 (OddsPapi) leída hace más de 3 h: sus cuotas salen apagadas y no cuentan como la mejor (lib/book-age.ts)
  const stale = books.filter(b => isStale(data, b));
  const { pick, picked } = useOddsSlip(target, data), usable = useUsable(target, data);

  const inSection = useMemo(() => (data?.markets ?? []).filter(SECTIONS.find(s => s[0] === section)![1]), [data, section]);
  const total = useMemo(() => new Set(inSection.map(l => l.group)).size, [inSection]);
  const groups = useMemo(() => groupMarkets(inSection, search), [inSection, search]);
  const counts = Object.fromEntries(SECTIONS.map(([n, f]) => [n, (data?.markets ?? []).filter(f).length]));
  // Cómo se han movido las cuotas: se vuelve a pedir cuando llegan cuotas nuevas (dataUpdatedAt)
  const hist = useQuery({
    queryKey: ['odds', 'history', target.sport, target.id, dataUpdatedAt], enabled: !!data?.markets.length,
    queryFn: () => window.api.odds.history(m), staleTime: 5 * 60e3, placeholderData: p => p
  });
  const moves = useMemo(() => movesOf(hist.data), [hist.data]);

  // La lectura se sigue por su número con waitJob: escucha el aviso en vivo y, por si se pierde, pregunta cada pocos segundos. Antes
  // sólo se fiaba del aviso y lo reconocía por los equipos: si el aviso se perdía (se corta la conexión de avisos) el botón se quedaba
  // en «Leyendo…» para siempre, y una lectura automática del mismo partido se confundía con la nuestra
  async function start() {
    if (!member) { askLogin({ why: 'Leer las cuotas al momento lo hace el lector de Sharpex, y es para usuarios registrados. Sin cuenta ves las de la última lectura automática.' }); return; }
    try {
      const first = await window.api.odds.auto(m, undefined, target.started);
      setJob(first);
      const end = await waitJob(first, setJob);
      qc.invalidateQueries({ queryKey: ['odds', target.sport, target.id] });
      if (!end) { setJob(null); toast('La lectura está tardando: sigue en marcha y las cuotas saldrán solas cuando acabe'); }
      else if (jobFailed(end)) toast('No se han podido leer las cuotas: pasa el ratón por cada casa para ver por qué');
    } catch (e) { toast((e as Error).message); setJob(null); }
  }

  if (target.done) return <Empty>El partido ha terminado: ya no hay cuotas.</Empty>;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {books.map(name => {
          const st = data?.sources[name], step = job?.steps[bookKey(name)];
          const busy = running && step && ['esperando', 'buscando', 'leyendo'].includes(step.estado);
          return (
            <span key={name} title={step?.msg || st?.msg || 'Sin cuotas todavía'}
              className={cn('inline-flex h-8 items-center gap-2 rounded-md border px-3 text-xs font-medium',
                step?.estado === 'error' ? 'border-rose-500/40 text-rose-300' : st?.ok ? 'border-zinc-700 bg-zinc-900 text-zinc-100' : 'border-dashed border-zinc-700 text-zinc-500')}>
              {busy ? <Loader2 size={12} className="animate-spin text-amber-400" /> : <BookIcon name={name} size={16} className={cn(!st?.ok && 'opacity-40 grayscale')} />}
              {name}{busy && step?.msg && <span className="max-w-40 truncate font-normal text-zinc-500">{step.msg}</span>}
              {!busy && !target.started && SLOW_BOOKS.includes(name) && ageOf(data, name) != null && <span className={cn('font-normal', isStale(data, name) ? 'text-amber-300' : 'text-zinc-500')}>{ageText(ageOf(data, name)!)}</span>}
            </span>
          );
        })}
        <span className="ml-auto font-mono text-[11px] text-zinc-500">{!target.started && dataUpdatedAt && data?.markets.length ? `Actualizado ${fmtTime(dataUpdatedAt)}` : ''}{isFetching && ' …'}</span>
        <Button size="sm" disabled={running} onClick={start} title={running ? jobStage(job) : 'Leer ahora las cuotas de las casas (tarda alrededor de un minuto)'}><RefreshCw size={14} className={cn(running && 'animate-spin')} />{running ? (job?.picked ? 'Leyendo…' : 'En cola…') : 'Actualizar cuotas'}</Button>
      </div>

      {isLoading ? <Loading label="Cargando cuotas…" /> : error ? <ErrorBox error={error} /> : !data?.markets.length ? (
        <Empty>
          <span className="block font-medium text-zinc-200">Todavía no hay cuotas de este partido</span>
          {oddsExplanation(target.match.start, { sport: target.sport, challenger: target.id.startsWith('ch:'), doubles: !!target.match.doubles }, settings, data?.sources).map(t => <span key={t} className="mt-1.5 block">{t}</span>)}
        </Empty>
      ) : <>
        {!noNote && <InPlayNote target={target} data={data} />}
        <div className="flex flex-wrap gap-1">
          {SECTIONS.filter(([n]) => counts[n]).map(([n]) => (
            <button key={n} onClick={() => show(n)} aria-pressed={section === n}
              className={chip(section === n)}>
              {n} <span className={cn('font-mono tnum', section === n ? 'text-amber-200' : 'text-zinc-500')}>{counts[n]}</span>
            </button>
          ))}
        </div>
        {!target.started && !!stale.length && <p className="text-xs text-amber-300/90">Las cuotas de {stale.join(' y ')} son de {ageText(ageOf(data, stale[0])!)}: salen apagadas y no cuentan como la mejor, porque pueden haber cambiado. Bet365 se lee unas pocas veces al día.</p>}
        {(total > GROUPS_STEP || inSection.some(l => l.outcomes.length > GROUPS_STEP)) && (
          <Input type="search" value={query} onChange={e => { setQuery(e.target.value); setLimit(GROUPS_STEP); }} aria-label="Buscar en estas cuotas"
            placeholder={section === 'Jugadores' ? 'Buscar jugador o mercado' : 'Buscar mercado'} className="sm:max-w-sm" />
        )}
        {!groups.length && <Empty>{search ? `No hay cuotas con «${search}» en este apartado.` : 'No hay cuotas en este apartado.'}</Empty>}
        <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
          {groups.slice(0, limit).map(({ group, lines, rows }) => <OddsCard key={`${section}|${group}`} group={group} lines={lines} found={rows} books={books} stale={stale} moves={moves} onPick={pick} picked={picked} usable={usable} />)}
        </div>
        {groups.length > limit && <Button variant="secondary" onClick={() => setLimit(limit + GROUPS_STEP)}>Ver {Math.min(GROUPS_STEP, groups.length - limit)} mercados más (quedan {groups.length - limit})</Button>}
      </>}
    </div>
  );
}

type OddArgs = [market: string, sel: string, bk: string, price: number, key: string, out: string];
type PickOdd = (...x: OddArgs) => void;
type IsPicked = (...x: OddArgs) => boolean;

// Una tarjeta de mercado: filas de selecciones y una columna por casa. Clic: al cupón; las que ya están en él salen rellenas
// found: con el buscador, sólo las filas que coinciden
// usable: si la cuota de esa casa se puede añadir; si no, se ve pero no es un botón
function OddsCard({ group, lines, found, books, stale, moves, onPick, picked, usable }: {
  group: string; lines: MarketLine[]; found: OddsRow[] | null; books: string[]; stale: string[]; moves: Map<string, Move>; onPick: PickOdd; picked: IsPicked; usable: (book: string) => boolean;
}) {
  // Las casas que cuentan para la mejor cuota y la probabilidad: sin las de lectura vieja
  const live = books.filter(b => !stale.includes(b));
  const [all, setAll] = useState(false);
  // Líneas más igualadas primero (la principal de la casa suele ser la de menos diferencia entre lados)
  const gap = (l: MarketLine) => {
    const ps = l.outcomes.map(o => Math.max(0, ...Object.values(o.prices)));
    return ps.length === 2 && ps[0] && ps[1] ? Math.abs(ps[0] - ps[1]) : 9;
  };
  const many = ['spread', 'total', 'team_total', 'corners', 'cards'].includes(typeOf(lines[0])) && lines.length > 3;
  const sorted = many ? lines.slice().sort((x, y) => gap(x) - gap(y)) : lines;
  const shown = all || !many ? (many ? sorted.slice().sort((x, y) => (x.line ?? 0) - (y.line ?? 0)) : sorted) : sorted.slice(0, 3).sort((x, y) => (x.line ?? 0) - (y.line ?? 0));
  // Una lista larga (48 jugadores) empieza por las primeras filas. La probabilidad sale siempre del mercado entero
  const full = found ?? rowsOf(shown), cut = all ? full : shortRows(full);
  const calc = new Map([...new Set(cut.map(r => r.line))].map(l => {
    const bests = l.outcomes.map(o => Math.max(0, ...live.map(b => o.prices[b] || 0)));
    return [l, { bests, probs: fairProbs(l, bests) }] as const;
  }));
  const less = !many || !!found;
  return (
    <div className={cn(panelCls, 'overflow-hidden')}>
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 border-b border-zinc-800/70 px-3 py-2.5 sm:flex-nowrap">
        <h4 className="min-w-0 basis-full text-[13px] font-semibold leading-snug text-zinc-50 sm:flex-1 sm:basis-0 lg:truncate" title={decEs(group)}>{decEs(group)}</h4>
        <span className="label-data w-11 text-right text-zinc-500" title="Probabilidad sin margen, con las mejores cuotas. Un guion: falta alguna opción del mercado y no se puede calcular">Prob.</span>
        {books.map(bk => <BookHead key={bk} name={bk} className="w-[72px]" />)}
      </div>
      <div className="divide-y divide-zinc-800">
        {cut.map(({ line: l, i }) => {
          const o = l.outcomes[i], { bests, probs } = calc.get(l)!;
          return (
            <div key={l.key + o.id} className="flex items-center gap-2 px-3 py-1 hover:bg-zinc-900/70">
              <span className="min-w-0 flex-1 text-[13px] leading-snug text-zinc-200 lg:truncate" title={decEs(o.label)}>{decEs(o.label)}</span>
              <span className="w-11 text-right font-mono text-[11px] tnum text-zinc-400">{probs ? pct(probs[i]) : '–'}</span>
              {books.map(bk => {
                const p = o.prices[bk];
                // La flecha sólo si la cuota que se ve es la última del histórico (si no, el movimiento es de otra)
                const mv = moves.get(`${bookKey(bk)}|${l.key}|${o.id}`);
                const move = p && mv && Math.abs(mv.now - p) < 0.005 ? mv : null;
                if (p && !usable(bk)) return <span key={bk} title={`${bk}: ${o.label}. No se puede añadir: el partido ha empezado`} className="grid h-8 w-[72px] place-items-center text-[13px] text-zinc-400 tnum">{odd(p)}</span>;
                const on = !!p && picked(group, o.label, bk, p, l.key, o.id);
                return (
                  <button key={bk} disabled={!p} aria-pressed={p ? on : undefined} onClick={() => p && onPick(group, o.label, bk, p, l.key, o.id)}
                    title={p ? `${bk}: ${o.label}.${move ? ` Antes ${odd(move.before)}, cambió ${ago(move.at)}.` : ''}${stale.includes(bk) ? ' Leída hace más de 3 h: puede haber cambiado.' : ''} ${on ? 'Está en tu cupón: clic para quitarla' : 'Clic para añadirla al cupón'}` : undefined}
                    className={cn(oddBtn(!!p && !stale.includes(bk) && sameOdd(p, bests[i]) && l.outcomes.some(x => Object.keys(x.prices).length > 1), on), 'relative h-8 w-[72px] text-[13px]', !p && 'bg-transparent text-zinc-700 hover:bg-transparent', !!p && !on && stale.includes(bk) && 'opacity-45')}>
                    {p ? odd(p) : '–'}
                    {move && <span aria-label={move.now > move.before ? 'ha subido' : 'ha bajado'} className={cn('absolute right-1 top-0.5 text-[8px] leading-none', on ? 'text-zinc-950' : move.now > move.before ? 'text-emerald-400' : 'text-rose-400')}>{move.now > move.before ? '▲' : '▼'}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      {less && full.length > shortRows(full).length && <button onClick={() => setAll(!all)} className="min-h-10 w-full cursor-pointer border-t border-zinc-800 py-2 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100">{all ? 'Ver menos' : `Ver las ${full.length} opciones`}</button>}
      {!less && <button onClick={() => setAll(!all)} className="w-full cursor-pointer border-t border-zinc-800 py-2 font-mono text-[11px] text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100">{all ? 'Ver sólo las líneas más igualadas' : `Ver las ${lines.length} líneas`}</button>}
    </div>
  );
}

// ---------- movimiento de las cuotas ----------
// La última cuota de cada casa, selección y línea, frente a la anterior distinta del histórico. Sólo los cambios de las
// últimas 24 h: uno de hace tres días no dice nada de hacia dónde va el mercado ahora
export type Move = { now: number; before: number; at: number };
export function movesOf(rows: PriceHistoryRow[] | undefined) {
  const out = new Map<string, Move>(), last = new Map<string, PriceHistoryRow>();
  for (const r of rows ?? []) {
    const k = `${r.book}|${r.market_key}|${r.outcome_id}`;
    const prev = last.get(k);
    if (prev && Math.abs(prev.price - r.price) >= 0.005) out.set(k, { now: r.price, before: prev.price, at: r.ts });
    else if (prev && out.has(k)) out.set(k, { ...out.get(k)!, now: r.price });
    last.set(k, r);
  }
  for (const [k, v] of out) if (Date.now() - v.at > 24 * 3600e3) out.delete(k);
  return out;
}
export function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60e3);
  return m < 60 ? `hace ${Math.max(1, m)} min` : m < 24 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
}

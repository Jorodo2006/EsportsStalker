// Pestaña «Plan» de la ficha de un partido (fútbol y baloncesto): la app propone combinadas de ese partido para la cuota elegida y dice
// desde qué cuota compensan; quien la usa las mira en «Crear apuesta» de su casa, escribe lo que le pagan y sale si compensa. La lógica
// es pura (lib/match-plan.ts). No lee cuotas ni apunta nada
import { useMemo, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ChevronDown, Pencil } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { parsePrice } from '@/lib/basket-ask';
import { PICK_BOOKS, type PickBook } from '@/lib/basket-picks';
import { onlyModel } from '@/lib/combo-check';
import { cn, decEs, odd, pct } from '@/lib/format';
import { draftOf, groupsIn, judge, matchCombos, MATCH_TARGETS, propPick, usable, type Judged, type MatchCombo } from '@/lib/match-plan';
import { bookQuery } from '@/lib/pick-book';
import type { PlanPick } from '@/lib/plan';
import { statLines } from '@/lib/basket-stat-lines';
import { basketPlanPick, fromBasket, fromFootballLines } from '@/lib/plan-sources';
import type { BasketGame, FootballMatch } from '@/lib/types';
import { useBasketPicks } from '@/lib/use-basket-picks';
import { memberOnly } from './MemberOnly';
import { PickAvatar } from './PickParts';
import { Badge, Button, Empty, ErrorBox, Input, Loading, panelCls, PlayNotice, seg, segWrap, Select } from './ui';

const STEP = 3, MAX = 9;

const SAY: Record<Judged['level'], { tone: 'success' | 'info' | 'danger'; label: string; cls: string }> = {
  good: { tone: 'success', label: 'Compensa', cls: 'text-emerald-400' }, doubt: { tone: 'info', label: 'Compensa, con dudas', cls: 'text-emerald-400' },
  fair: { tone: 'info', label: 'Justa', cls: 'text-zinc-100' }, bad: { tone: 'danger', label: 'No compensa', cls: 'text-rose-400' }
};
// Lo que dice la app con la cuota escrita
function Verdict({ c, odds }: { c: MatchCombo; odds: number }) {
  const j = judge(c, odds), say = SAY[j.level];
  return (
    <div className="flex flex-col gap-1 text-[13px]" role="status">
      <p className="flex flex-wrap items-center gap-2 text-zinc-300">
        <Badge tone={say.tone}>{say.label}</Badge>
        <span>valor <b className={cn('tnum', say.cls)}>{j.ev >= 0 ? '+' : ''}{pct(j.ev)}</b>{odds < c.need && <> · tendría que pagar {odd(c.need)} o más</>}</span>
      </p>
      {j.odd ? <p className="text-xs text-amber-300">Paga mucho más de lo que calcula el modelo. Comprueba que son las mismas selecciones y que juegan todos: lo normal es que la casa sepa algo.</p>
        : j.level === 'doubt' && <p className="text-xs text-amber-300">Alguna selección sale sólo de la estadística o tiene poca fiabilidad: el valor puede ser un error del modelo.</p>}
    </div>
  );
}

function ComboCard({ c, index }: { c: MatchCombo; index: number }) {
  const { openBet } = useApp();
  const [text, setText] = useState('');
  const price = parsePrice(text);
  return (
    <article className={cn(panelCls, 'flex min-w-0 flex-col gap-3 p-4')} aria-label={`Combinada ${index + 1}`}>
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h3 className="text-xs text-zinc-400">Combinada {index + 1} · {c.legs.length} selecciones</h3>
          <p className="text-[15px] font-semibold text-zinc-50">Compensa desde <span className="font-score text-xl tnum">{odd(c.need)}</span></p>
        </div>
        <p className="text-xs text-zinc-400 tnum">sale el <b className="text-zinc-100">{pct(c.p)}</b> de las veces (entre {pct(c.range[0])} y {pct(c.range[1])})</p>
      </header>
      <ul className="flex flex-col divide-y divide-zinc-800/70 border-y border-zinc-800/70">
        {c.legs.map(l => (
          <li key={l.id} className="flex items-center gap-3 py-2">
            <PickAvatar sm {...l.face} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-medium text-zinc-50">{decEs(l.title)}</span>
              {(l.note || l.price > 1) && <span className="block text-[11px] text-zinc-400">{[l.note, l.price > 1 ? `suelta, ${odd(l.price)} en ${l.book}` : ''].filter(Boolean).join(' · ')}</span>}
            </span>
            <span className="shrink-0 text-sm text-zinc-300 tnum">{pct(l.p)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex items-center gap-2 text-[13px] text-zinc-300">¿Qué cuota te da tu casa?
          <Input inputMode="decimal" placeholder={odd(c.need)} value={text} onChange={e => setText(e.target.value)} className="h-9 w-[84px] text-center font-score font-semibold" aria-label={`Cuota de tu casa para la combinada ${index + 1}`} />
        </label>
        {price != null && <Button size="sm" variant="secondary" onClick={() => openBet(draftOf(c, price))}><Pencil size={13} />Apuntarla</Button>}
      </div>
      {price != null ? <Verdict c={c} odds={price} /> : text.trim() !== '' && <p className="text-xs text-zinc-400">Escribe la cuota en decimal, por ejemplo {odd(c.need)}.</p>}
    </article>
  );
}

function Board({ pool, loading, error, book, onBook, none, info }: { info?: string; pool: PlanPick[]; loading: boolean; error: unknown; book: PickBook; onBook: (b: PickBook) => void; none: string }) {
  const [target, setTarget] = useState<number>(3);
  const [other, setOther] = useState('');
  const [size, setSize] = useState(0);
  const [max, setMax] = useState(STEP);
  const custom = parsePrice(other), goal = custom && custom >= 1.5 ? custom : target;
  // Se buscan todas de una vez: «Ver más» sólo enseña las siguientes
  const combos = useMemo(() => matchCombos(pool, goal, MAX, size), [pool, goal, size]);
  const empty = !pool.some(usable);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="max-w-2xl text-[13px] text-zinc-300">Combinadas de este partido para «Crear apuesta». Móntala en tu casa, mira qué cuota te da y escríbela aquí: si paga menos de la que pone, no la hagas.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <fieldset className="flex items-center gap-2">
            <legend className="sr-only">Cuota que buscas</legend>
            <span className="text-xs text-zinc-400">Cuota de</span>
            <span className={segWrap}>{MATCH_TARGETS.map(t => <button key={t} type="button" onClick={() => { setTarget(t); setOther(''); setMax(STEP); }} aria-pressed={goal === t} className={seg(goal === t)}>{odd(t)}</button>)}</span>
            <Input inputMode="decimal" placeholder="Otra" aria-label="Otra cuota" value={other} onChange={e => { setOther(e.target.value); setMax(STEP); }} className="h-8 w-16 text-center text-xs" />
          </fieldset>
          <fieldset className="flex items-center gap-2">
            <legend className="sr-only">Cuántas selecciones</legend>
            <span className="text-xs text-zinc-400">Selecciones</span>
            <span className={segWrap}>{[0, 2, 3, 4].map(n => <button key={n} type="button" onClick={() => { setSize(n); setMax(STEP); }} aria-pressed={size === n} className={seg(size === n)}>{n || 'Las que sean'}</button>)}</span>
          </fieldset>
          <label className="flex items-center gap-2 text-xs text-zinc-400">Líneas de
            <Select className="h-8 w-28 text-xs" value={book} onChange={e => onBook(e.target.value as PickBook)}>{PICK_BOOKS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}</Select>
          </label>
        </div>
      </div>
      {info && !loading && !empty && <p className="text-xs text-amber-300">{info}</p>}
      {loading ? <Loading label="Calculando las líneas de este partido…" />
        : error && !pool.length ? <ErrorBox error={error} />
        : empty ? <Empty>{none}</Empty>
        : !combos.length ? <Empty>No sale ninguna combinada para {odd(goal)} con las líneas de este partido. Prueba con otra cuota{size ? ' o con otro número de selecciones' : ''}.</Empty>
        : <>
          <div className="grid gap-3 2xl:grid-cols-2">{combos.slice(0, max).map((c, i) => <ComboCard key={`${goal}|${c.legs.map(l => l.id).join()}`} c={c} index={i} />)}</div>
          {combos.length > max && <Button variant="secondary" className="self-start" onClick={() => setMax(max + STEP)}><ChevronDown size={14} />Ver más combinadas</Button>}
        </>}
      <p className="text-xs text-zinc-500">Es una estimación del modelo, no una garantía. Cuenta con que las selecciones del mismo partido van ligadas. Casi siempre la casa pagará menos de lo que hace falta: entonces, lo mejor es no apostar.</p>
      <PlayNotice />
    </div>
  );
}

const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

function FootballInner({ m }: { m: FootballMatch }) {
  const [book, setBook] = useState<PickBook>('all');
  const q = useQuery({ queryKey: ['football', 'picks-match', m.id, book], queryFn: () => window.api.football.picksMatch(m.id, madridDay(m.date), bookQuery(book)), staleTime: 3 * 60e3, retry: 1 });
  const pool = useMemo(() => (q.data ? [...fromFootballLines(q.data.rows).map(onlyModel), ...q.data.players.map(propPick)] : []), [q.data]);
  return <Board pool={pool} loading={q.isLoading} error={q.error} book={book} onBook={setBook} none="El modelo no tiene datos suficientes de estos equipos para montar una combinada." />;
}

const FEW = 6;
// Las líneas del modelo solo de un partido: los registros de los dos equipos, los resultados de la liga y las bajas, con las mismas claves de
// consulta que las otras pestañas de la ficha
function useStatLines(game: BasketGame, on: boolean): { picks: PlanPick[]; loading: boolean; error: unknown } {
  const logs = useQueries({ queries: (['away', 'home'] as const).map(s => ({ queryKey: ['basket', 'teamLogs', game.league, game[s].id], queryFn: () => window.api.basket.teamLogs(game.league, game[s].id), staleTime: 15 * 60e3, retry: 1, enabled: on })) });
  const league = useQuery({ queryKey: ['basket', 'leagueGames', game.league], queryFn: () => window.api.basket.leagueGames(game.league), staleTime: 5 * 60e3, retry: false, enabled: on });
  const injuries = useQuery({ queryKey: ['basket', 'injuries'], queryFn: () => window.api.basket.injuries(), staleTime: 10 * 60e3, enabled: on });
  const [away, home] = logs, loading = on && [away, home, league, injuries].some(q => q.isLoading);
  const picks = useMemo(() => (!on || loading ? [] : statLines(game, { away: away.data, home: home.data, league: league.data, injuries: injuries.data ?? [] }).map(x => onlyModel({ ...basketPlanPick(x), note: x.note }))),
    [on, loading, game, away.data, home.data, league.data, injuries.data]);
  return { picks, loading, error: away.error ?? home.error };
}

function BasketInner({ game }: { game: BasketGame }) {
  const [book, setBook] = useState<PickBook>('all');
  const games = useMemo(() => [game], [game]);
  const b = useBasketPicks(games, book);
  const read = useMemo(() => fromBasket(b.picks), [b.picks]);
  // Con pocas líneas leídas, o ninguna, se completan con las del modelo solo (basket-stat-lines.ts). Las leídas mandan: del mismo jugador y
  // estadística no se añade otra
  const alone = !b.loading && groupsIn(read) < FEW;
  const stat = useStatLines(game, alone);
  const pool = useMemo(() => {
    if (!alone) return read;
    const of = (l: PlanPick) => l.ref?.key.split('|').slice(0, 3).join('|'), have = new Set(read.map(of));
    return [...read, ...stat.picks.filter(l => !have.has(of(l)))];
  }, [read, alone, stat.picks]);
  return <Board pool={pool} loading={b.loading || (alone && stat.loading)} error={b.failed ?? stat.error} book={book} onBook={setBook} none="El modelo no tiene partidos suficientes de estos equipos y sus jugadores para montar una combinada."
    info={!alone ? undefined : `${read.length ? 'Hay pocas líneas leídas' : `Todavía no hay líneas leídas${book === 'all' ? '' : ` de ${book}`}`} de este partido: ${read.length ? 'las demás' : 'estas'} salen sólo de la estadística (últimos partidos, minutos, rival, descanso y bajas). Alguna puede no estar en tu casa.`} />;
}

export const FootballMatchPlan = memberOnly(FootballInner, 'el plan de este partido');
export const BasketMatchPlan = memberOnly(BasketInner, 'el plan de este partido');

// «Pon tú la cuota» (baloncesto): la app pregunta la cuota que ve el usuario y dice si hay valor. Arriba, las recomendaciones con valor en
// la última lectura (las cuotas se mueven: ¿sigue teniéndolo, más o menos?); debajo, escaleras que no tenemos leídas, con desde qué
// cuota le interesan a la app. El cálculo está en lib/basket-ask.ts; aquí se piden los partidos de los jugadores y se enseña
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useQueries } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight, Plus } from 'lucide-react';
import { cn, odd } from '@/lib/format';
import { askLines, arrangeAsk, askPrice, changeOf, minPrice, parsePrice, repricePick, withPrice, type AskLine, type PriceCheck } from '@/lib/basket-ask';
import { farNote, type BasketPick } from '@/lib/basket-picks';
import { injuryEs } from '@/lib/basket-labels';
import type { BasketGame, BasketInjury, MatchOdds } from '@/lib/types';
import { esTime } from './BasketAnalyzer';
import { Input } from './ui';
import { TvBand, TvFrame } from './viz';
import { BookTag } from './BookIcon';

const OPEN = 'basket-ask-open';
const MAX_VALUE = 8, PAGE = 10;
const pct = (v: number) => `${Math.round(v * 100)} %`;
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))} %`;
const eventOf = (g: BasketGame) => `${g.away.abbr} @ ${g.home.abbr}`;

type Face = ComponentType<{ pick: BasketPick }>;
interface RowProps { Face: Face; oneGame: boolean; onOpen: (p: BasketPick) => void; onAdd: (p: BasketPick) => void }

// Lo que dice la app con la cuota escrita. before: lo que decía con la última lectura (las que ya tenían valor)
function Result({ pick, c, before, need }: { pick: BasketPick; c: PriceCheck; before?: { ev: number }; need: number | null }) {
  const change = before ? changeOf(before, c) : null;
  const tone = c.verdict === 'BET' ? 'text-emerald-400' : c.verdict === 'LEAN' ? 'text-amber-300' : 'text-rose-400';
  const head = c.verdict === 'BET' ? `Tiene valor: ${signed(c.ev)}` : c.verdict === 'LEAN' ? `Valor ligero (${signed(c.ev)}): no llega para recomendarla` : `Sin valor (${signed(c.ev)})`;
  const vs = change === 'more' ? `, más que con la última lectura (${signed(before!.ev)})` : change === 'less' ? `, menos que con la última lectura (${signed(before!.ev)})` : change === 'same' ? ', igual que con la última lectura' : '';
  return (
    <div className="flex flex-col gap-1">
      <p className={cn('text-fila font-medium', tone)}>
        {head}{vs}
        {c.verdict !== 'BET' && need != null && <span className="text-zinc-400"> · para que lo tenga, {odd(need)} o más</span>}
        {c.verdict !== 'BET' && need == null && <span className="text-zinc-400"> · con esta fiabilidad no se recomienda a ninguna cuota</span>}
      </p>
      <p className="text-nota text-zinc-400">Probabilidad {pct(c.p)} (modelo {pct(pick.pModel)}, tu cuota sin margen {pct(c.pMarket)})</p>
      {c.far && <p className="flex items-start gap-1.5 text-nota text-amber-300"><AlertTriangle size={12} className="mt-px shrink-0" />{farNote({ ...pick, pMarket: c.pMarket })}</p>}
    </div>
  );
}

// Una fila: quién y qué, lo que dice la app sin tu cuota y la casilla para escribirla
function AskRow({ pick, check, before, need, Face, oneGame, onOpen, onAdd, extra, aside }: RowProps & {
  pick: BasketPick; check: (price: number) => PriceCheck; before?: { ev: number }; need: number | null; extra?: string; aside: ReactNode
}) {
  const [text, setText] = useState('');
  const price = parsePrice(text);
  const c = useMemo(() => (price ? check(price) : null), [price, check]);
  return (
    <div className="border-t border-white/10 px-3 py-2.5 first:border-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <button onClick={() => onOpen(pick)} aria-label={`${pick.title}: ver su análisis`} className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
          <Face pick={pick} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-score text-nombre font-semibold leading-[18px] text-white transition group-hover:text-amber-300">{pick.title}</span>
            <span className="mt-0.5 block text-nota leading-[14px] text-zinc-400">
              {!oneGame && <span className="text-zinc-300">{eventOf(pick.game)}, {esTime(pick.game.date)} · </span>}
              {pick.injury && <span className="text-amber-300">{injuryEs(pick.injury)} · </span>}
              {pick.why}{extra ? ` · ${extra}` : ''}
            </span>
          </span>
          <ChevronRight size={16} className="hidden shrink-0 text-zinc-600 transition group-hover:text-amber-400 sm:block" />
        </button>
        <div className="flex items-center justify-end gap-2.5 pl-[50px] sm:pl-0">
          {aside}
          <Input aria-label={`Tu cuota para ${pick.title}`} inputMode="decimal" placeholder="Cuota" value={text} onChange={e => setText(e.target.value)}
            className="h-10 w-[76px] shrink-0 text-center font-score font-semibold lg:h-10" />
        </div>
      </div>
      {c && (
        <div className="mt-2 flex items-start gap-3 sm:pl-[50px]">
          <div className="min-w-0 flex-1"><Result pick={pick} c={c} before={before} need={need} /></div>
          {c.verdict === 'BET' && (
            <button onClick={() => onAdd(withPrice(pick, c))} className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md bg-zinc-800 px-2.5 text-fila text-zinc-100 hover:bg-zinc-700">
              <Plus size={14} />Al cupón
            </button>
          )}
        </div>
      )}
      {text.trim() && !price && <p className="mt-1.5 text-nota text-zinc-400 sm:pl-[50px]">Escribe la cuota en decimal, por ejemplo 1,85.</p>}
    </div>
  );
}

const Stat = ({ value, label }: { value: string; label: string }) => (
  <span className="w-[68px] shrink-0 text-right">
    <span className="block font-score text-cifra font-bold leading-5 text-zinc-50 tnum">{value}</span>
    <span className="block text-nota leading-tight text-zinc-400">{label}</span>
  </span>
);

// Las que tenían valor con la última lectura: con la cuota de ahora, ¿sigue?
function ValueRows({ picks, ...props }: RowProps & { picks: BasketPick[] }) {
  if (!picks.length) return null;
  return (
    <>
      <TvBand aside="cuotas leídas">Tenían valor: ¿qué cuota ves ahora?</TvBand>
      {picks.map(p => (
        <AskRow key={p.id} pick={p} check={c => repricePick(p, c)} before={{ ev: p.ev }} need={minPrice(c => repricePick(p, c))} {...props}
          aside={(
            <span className="shrink-0 text-right">
              <span className="block whitespace-nowrap font-score text-cifra font-bold leading-5 text-zinc-50 tnum">{odd(p.price)} <span className="text-fila font-semibold text-emerald-400">{signed(p.ev)}</span></span>
              <span className="flex justify-end text-nota leading-tight text-zinc-300">{p.book ? <BookTag name={p.book} size={11} /> : 'leída'}</span>
            </span>
          )} />
      ))}
    </>
  );
}

// Lo que pasó en los últimos 10 y la cuota que daría una casa que pensara como la app (lo que se explica arriba de la lista)
const streakText = (x: AskLine) => `${x.last10.won}/${x.last10.n} últimos · cuota normal ${odd(x.usual)}`;

// Escaleras que no tenemos leídas: se calculan sólo al abrirlas, porque hay que pedir los partidos de todos los jugadores del día
function NoOddsRows({ games, injuries, oddsOf, ...props }: RowProps & { games: BasketGame[]; injuries: BasketInjury[]; oddsOf: (g: BasketGame) => MatchOdds | undefined }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(OPEN) === '1'; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem(OPEN, open ? '1' : '0'); } catch { /* sin almacenamiento */ } }, [open]);
  const [shown, setShown] = useState(PAGE);
  const teams = useMemo(() => (open ? games.filter(g => g.state === 'pre').flatMap(game => [{ game, side: 'away' as const }, { game, side: 'home' as const }]) : []), [open, games]);
  // La misma clave que las recomendaciones y la ficha del partido: si ya se han leído, no se vuelven a pedir
  const logs = useQueries({
    queries: teams.map(t => ({ queryKey: ['basket', 'teamLogs', t.game.league, t.game[t.side].id], queryFn: () => window.api.basket.teamLogs(t.game.league, t.game[t.side].id), staleTime: 15 * 60e3, retry: 1 }))
  });
  const loaded = logs.filter(q => q.data).length;
  const key = logs.map(q => q.dataUpdatedAt).join();
  // Los equipos llegan de uno en uno: cada uno se calcula una vez (son cientos de líneas por partido y corre en el móvil)
  const done = useRef(new Map<string, { deps: unknown[]; lines: AskLine[] }>());
  const list = useMemo(() => arrangeAsk(teams.flatMap((t, i) => {
    const data = logs[i]?.data;
    if (!data) return [];
    const k = `${t.game.id}:${t.side}`, odds = oddsOf(t.game), deps = [data, odds?.markets, injuries.length], c = done.current.get(k);
    if (c && c.deps.every((d, j) => d === deps[j])) return c.lines;
    const lines = askLines(t.game, t.side, data, odds, injuries);
    done.current.set(k, { deps, lines });
    return lines;
  }), 60), [teams, key, injuries.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <TvBand aside="sin cuota leída">Más que su racha: ¿cuánto te pagan?</TvBand>
      {!open ? (
        <div className="flex flex-col gap-2 px-3.5 py-3 text-fila text-zinc-300">
          <p>Escaleras («20+», «8+ rebotes»…) que no tenemos leídas de ninguna casa, de jugadores que vienen de una mala racha mientras la app los ve mejor. En partidos pasados, esas líneas salían algo más de lo que decía la app, y una casa que siga la forma reciente puede pagarlas largas. La app te dice desde qué cuota le interesan; escribe la que ves en tu casa.</p>
          <button onClick={() => setOpen(true)} className="flex w-fit cursor-pointer items-center gap-1 text-amber-400 hover:underline">Calcularlas<ChevronRight size={14} /></button>
        </div>
      ) : (
        <>
          {loaded < teams.length && <p className="px-3.5 py-2 text-fila text-zinc-400" role="status">Leyendo los partidos de los jugadores: {loaded} de {teams.length}…</p>}
          {!teams.length && <p className="px-3.5 py-2 text-fila text-zinc-400">No quedan partidos por empezar.</p>}
          {loaded === teams.length && teams.length > 0 && !list.length && <p className="px-3.5 py-2 text-fila text-zinc-400">Ninguna escalera sin cuota con la fiabilidad suficiente para recomendarla.</p>}
          {!!list.length && <p className="px-3.5 py-2 text-nota text-zinc-400">Ojo: el modelo pesa menos que la casa, así que sólo hay valor si tu casa paga bastante más de lo normal (un 25 % o más). «Cuota normal» es la que daría una casa que pensara como la app. Lo normal es que salga «Sin valor»: entonces la casa ve lo mismo que la app.</p>}
          {list.slice(0, shown).map(x => (
            <AskRow key={x.id} pick={x} check={c => askPrice(x, c)} need={x.minPrice} extra={streakText(x)} {...props}
              aside={<><Stat value={pct(x.pModel)} label="probabilidad" /><Stat value={odd(x.minPrice!)} label="interesa desde" /></>} />
          ))}
          {list.length > shown && <button onClick={() => setShown(s => s + PAGE)} className="w-full cursor-pointer border-t border-white/10 py-1.5 text-xs text-zinc-400 hover:text-zinc-100">Ver más ({list.length - shown})</button>}
          <button onClick={() => setOpen(false)} className="w-full cursor-pointer border-t border-white/10 py-1.5 text-xs text-zinc-500 hover:text-zinc-200">Plegar</button>
        </>
      )}
    </>
  );
}

// valuePicks: las recomendaciones con valor de la lista (ya con las noticias); sin cuotas leídas, vacío
export function BasketAskOdds({ games, injuries, valuePicks, oddsOf, ...props }: RowProps & {
  games: BasketGame[]; injuries: BasketInjury[]; valuePicks: BasketPick[]; oddsOf: (g: BasketGame) => MatchOdds | undefined
}) {
  const top = useMemo(() => valuePicks.slice().sort((a, b) => b.ev - a.ev).slice(0, MAX_VALUE), [valuePicks]);
  return (
    <TvFrame>
      <TvBand>Pon tú la cuota</TvBand>
      <p className="border-b border-white/10 px-3.5 py-2 text-nota text-zinc-400">
        La app no tiene todas las cuotas, y las que tiene cambian. Escribe la que ves en tu casa y te dice si hay valor, con el mismo cálculo que las recomendaciones: tu cuota hace de casa y el modelo pesa menos que ella.
      </p>
      <ValueRows picks={top} {...props} />
      <NoOddsRows games={games} injuries={injuries} oddsOf={oddsOf} {...props} />
      <p className="border-t border-white/10 px-3 py-1.5 text-nota text-zinc-400">
        Es una estimación, no una garantía. Sin casa, el modelo acierta de media lo que dice (medido con 180.000 escaleras de la NBA de dos temporadas), pero cuando no está de acuerdo con la casa suele tener razón ella. La racha no sube la probabilidad: en partidos pasados, los que venían muy por encima de lo que decía la app salían algo menos, y los que venían por debajo, algo más.
      </p>
    </TvFrame>
  );
}

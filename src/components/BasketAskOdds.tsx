// «Pon tú la cuota» (baloncesto): las recomendaciones con valor en la última lectura, con la cuota que ve el usuario ahora (las cuotas se
// mueven: ¿sigue teniéndolo, más o menos?). El cálculo está en lib/basket-ask.ts
import { useMemo, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, ChevronRight, Plus } from 'lucide-react';
import { cn, odd } from '@/lib/format';
import { changeOf, minPrice, parsePrice, repricePick, withPrice, type PriceCheck } from '@/lib/basket-ask';
import { farNote, type BasketPick } from '@/lib/basket-picks';
import { injuryEs } from '@/lib/basket-labels';
import type { BasketGame } from '@/lib/types';
import { esTime, tipOf } from '@/lib/basket-names';
import { Input } from './ui';
import { TvBand, TvFrame } from './viz';
import { BookTag } from './BookIcon';
import { SMALL_LIST } from '@/views/basket/match/PickCard';

const MAX_VALUE = 8;
const pct = (v: number) => `${Math.round(v * 100)} %`;
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))} %`;
const eventOf = (g: BasketGame) => `${g.away.abbr} @ ${g.home.abbr}`;

type Face = ComponentType<{ pick: BasketPick }>;
// card: cada una en la tarjeta pequeña de las otras listas de recomendaciones (PickCard de BasketPicks.tsx y AllPicks.tsx), con la casilla en vez
// del botón de la cuota y lo que dice la app debajo; sin ella, en filas. tint: el fondo de la fila con el color de su equipo
export type AskSlots = { nums: ReactNode; odd: ReactNode; note: ReactNode };
export type AskCard = (p: BasketPick, s: AskSlots) => ReactNode;
interface RowProps { Face: Face; oneGame: boolean; onOpen: (p: BasketPick) => void; onAdd: (p: BasketPick) => void; tint?: (p: BasketPick) => CSSProperties; card?: AskCard }

// La cuota que escribe el usuario y lo que dice la app con ella
function useAsk(check: (price: number) => PriceCheck) {
  const [text, setText] = useState('');
  const price = parsePrice(text);
  const c = useMemo(() => (price ? check(price) : null), [price, check]);
  return { text, setText, price, c };
}

// Lo que dice la app con la cuota escrita. before: lo que decía con la última lectura (las que ya tenían valor)
function Result({ pick, c, before, need }: { pick: BasketPick; c: PriceCheck; before?: { ev: number }; need: number | null }) {
  const change = before && !c.far ? changeOf(before, c) : null;
  const tone = c.verdict === 'BET' ? 'text-emerald-400' : c.verdict === 'LEAN' || c.far ? 'text-amber-300' : 'text-rose-400';
  const head = c.far ? `El modelo y la casa no coinciden (${signed(c.ev)}): no la recomendamos` : c.verdict === 'BET' ? `Tiene valor: ${signed(c.ev)}` : c.verdict === 'LEAN' ? `Valor ligero (${signed(c.ev)}): no llega para recomendarla` : `Sin valor (${signed(c.ev)})`;
  const vs = change === 'more' ? `, más que con la última lectura (${signed(before!.ev)})` : change === 'less' ? `, menos que con la última lectura (${signed(before!.ev)})` : change === 'same' ? ', igual que con la última lectura' : '';
  return (
    <div className="flex flex-col gap-1">
      <p className={cn('text-fila font-medium', tone)}>
        {head}{vs}
        {c.verdict !== 'BET' && !c.far && need != null && <span className="text-zinc-400"> · para que lo tenga, {odd(need)} o más</span>}
        {c.verdict !== 'BET' && !c.far && need == null && <span className="text-zinc-400"> · con esta fiabilidad no se recomienda a ninguna cuota</span>}
      </p>
      <p className="text-nota text-zinc-400">Modelo + casas {pct(c.p)} (modelo {pct(pick.pModel)}, tu cuota sin margen {pct(c.pMarket)})</p>
      {c.far && <p className="flex items-start gap-1.5 text-nota text-amber-300"><AlertTriangle size={12} className="mt-px shrink-0" />{farNote({ ...pick, pMarket: c.pMarket })}</p>}
    </div>
  );
}

// Una fila: quién y qué, lo que dice la app sin tu cuota y la casilla para escribirla
function AskRow({ pick, check, before, need, Face, oneGame, onOpen, onAdd, tint, extra, aside }: RowProps & {
  pick: BasketPick; check: (price: number) => PriceCheck; before?: { ev: number }; need: number | null; extra?: string; aside: ReactNode
}) {
  const { text, setText, price, c } = useAsk(check);
  return (
    <div className="border-t border-white/10 px-3 py-2.5 first:border-0" style={tint?.(pick)}>
      <div className="flex items-center gap-2 sm:gap-3">
        <button onClick={() => onOpen(pick)} aria-label={`${pick.title}: ver su análisis`} className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
          <Face pick={pick} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-3 font-score text-nombre font-semibold leading-[18px] text-white transition group-hover:text-amber-300 sm:line-clamp-2">{pick.title}</span>
            <span className="mt-0.5 line-clamp-1 text-nota leading-[14px] text-zinc-400 sm:line-clamp-none">
              {!oneGame && <span className="text-zinc-300">{eventOf(pick.game)}, {esTime(tipOf(pick.game))} · </span>}
              {pick.injury && <span className="text-amber-300">{injuryEs(pick.injury)} · </span>}
              {pick.why}{extra ? ` · ${extra}` : ''}
            </span>
          </span>
          <ChevronRight size={16} className="hidden shrink-0 text-zinc-600 transition group-hover:text-amber-400 sm:block" />
        </button>
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {aside}
          <Input aria-label={`Tu cuota para ${pick.title}`} inputMode="decimal" placeholder="Cuota" value={text} onChange={e => setText(e.target.value)}
            className="h-10 w-[60px] shrink-0 px-1 text-center font-score font-semibold sm:w-[76px] lg:h-10" />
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

// La tarjeta: la cuota leída y su valor, la casilla y, al escribir, lo que dice la app y «Al cupón»
function AskTile({ pick, check, before, need, onAdd, card }: { pick: BasketPick; check: (price: number) => PriceCheck; before: { ev: number }; need: number | null; onAdd: (p: BasketPick) => void; card: AskCard }) {
  const { text, setText, price, c } = useAsk(check);
  return card(pick, {
    nums: <>
      <span title="La cuota que leímos de la casa"><span className="block text-[15px] font-bold leading-5 text-zinc-50">{odd(pick.price)}</span><span className="block max-w-[84px] truncate text-[11px] leading-3 text-zinc-500">{pick.book || 'leída'}</span></span>
      <span title="El valor con la cuota que leímos"><span className="block text-[15px] font-semibold leading-5 text-emerald-400">{signed(pick.ev)}</span><span className="block text-[11px] leading-3 text-zinc-500">valor leído</span></span>
    </>,
    odd: <Input aria-label={`Tu cuota para ${pick.title}`} inputMode="decimal" placeholder="Tu cuota" value={text} onChange={e => setText(e.target.value)}
      className="h-10 w-[92px] shrink-0 px-1 text-center font-score font-semibold lg:h-10" />,
    note: c ? (
      <div className="mt-1 flex items-start gap-2 border-t border-white/10 pt-2">
        <div className="min-w-0 flex-1"><Result pick={pick} c={c} before={before} need={need} /></div>
        {c.verdict === 'BET' && (
          <button onClick={() => onAdd(withPrice(pick, c))} className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md bg-zinc-800 px-2.5 text-fila text-zinc-100 hover:bg-zinc-700">
            <Plus size={14} />Al cupón
          </button>
        )}
      </div>
    ) : text.trim() && !price ? <p className="text-zinc-400">Escribe la cuota en decimal, por ejemplo 1,85.</p> : null
  });
}

// Las que tenían valor con la última lectura: con la cuota de ahora, ¿sigue?
function ValueRows({ picks, ...props }: RowProps & { picks: BasketPick[] }) {
  if (!picks.length) return null;
  const { card } = props;
  return (
    <>
      <TvBand aside="cuotas leídas">Tenían valor: ¿qué cuota ves ahora?</TvBand>
      {card ? (
        <div className={SMALL_LIST.list}>
          {picks.map(p => <div key={p.id} className={SMALL_LIST.item}><AskTile pick={p} check={c => repricePick(p, c)} before={{ ev: p.ev }} need={minPrice(c => repricePick(p, c))} onAdd={props.onAdd} card={card} /></div>)}
        </div>
      ) : picks.map(p => (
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
// valuePicks: las recomendaciones con valor de la lista (ya con las noticias). Sin ninguna no sale
export function BasketAskOdds({ valuePicks, ...props }: RowProps & { valuePicks: BasketPick[] }) {
  const top = useMemo(() => valuePicks.slice().sort((a, b) => b.ev - a.ev).slice(0, MAX_VALUE), [valuePicks]);
  if (!top.length) return null;
  return (
    <TvFrame>
      <TvBand>Pon tú la cuota</TvBand>
      <p className="border-b border-white/10 px-3.5 py-2 text-nota text-zinc-400">
        Las cuotas cambian desde que las leímos. Escribe la que ves ahora en tu casa y la app te dice si sigue teniendo valor, con el mismo cálculo que las recomendaciones.
      </p>
      <ValueRows picks={top} {...props} />
      <p className="border-t border-white/10 px-3 py-1.5 text-nota text-zinc-400">
        Es una estimación, no una garantía: el modelo pesa menos que la casa. Las escaleras que no tenemos leídas no se preguntan: medidas con casi 19.000 escaleras resueltas, en las que pagan 1,40 o más la casa acertaba lo mismo que con el modelo, y ninguna cuota razonable salía con valor.
      </p>
    </TvFrame>
  );
}

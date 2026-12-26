// «Sin X»: cuando un habitual no juega (parte de ESPN o una noticia), qué han hecho sus compañeros esta temporada sin él, al lado
// de la línea de las casas y de lo que dice Sharpex de esa línea (src/lib/basket-without.ts). Desde el 28-11-2026 la proyección de
// Sharpex ya lo cuenta, con los minutos que gana cada uno sin él (src/lib/basket-mate-shift.ts, medido con partidos pasados)
import { useState } from 'react';
import { ChevronDown, Newspaper, Plus } from 'lucide-react';
import { cn, odd } from '@/lib/format';
import { BASKET_MARKETS } from '@/lib/basket-model';
import { farAbove, hasValue, isApart, pickVerdict, type BasketPick } from '@/lib/basket-picks';
import { APART_LABEL, FAR_LABEL, VERDICT_LABEL } from '@/lib/value';
import type { Absent } from '@/lib/basket-day';
import { ageOf } from '@/lib/slip-live';
import { Badge } from './ui';
import { OpenHint, PickAvatar, p0, signed } from './PickParts';
import { BookTag } from './BookIcon';

const OPEN_KEY = 'basket-without-open';
const dec1 = (v: number) => v.toFixed(1).replace('.', ',');
const decLine = (v: number) => String(v).replace('.', ',');

const SHOWN = 4;

// absents los calcula el servidor (absentsOf de lib/basket-day.ts); picks: las de la pantalla, que ya llevan la noticia en la fiabilidad
export function BasketWithout({ absents, picks, onAdd, onOpen, oneGame }: {
  absents: Absent[]; picks: BasketPick[];
  onAdd: (p: BasketPick) => void; onOpen: (p: BasketPick) => void; oneGame: boolean;
}) {
  // En la pantalla de recomendaciones va plegado (con varios partidos ocupaba más que las recomendaciones); en la ficha de un partido,
  // abierto. Lo que se elija en la pantalla se recuerda
  const [open, setOpen] = useState(() => { if (oneGame) return true; try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } });
  if (!absents.length) return null;
  const toggle = () => { const v = !open; setOpen(v); if (!oneGame) { try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch { /* sin almacenamiento */ } } };
  const mates = absents.reduce((n, a) => n + Math.min(SHOWN, a.rows.length), 0);
  return (
    <div className="border-t border-white/10">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition hover:bg-white/[.04]">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-zinc-100">Bajas: quién gana minutos <span className="font-normal tnum text-zinc-500">{absents.length}</span></span>
          <span className="block truncate text-xs text-zinc-400">{absents.map(a => a.name.split(' ').at(-1)).join(', ')} no {absents.length === 1 ? 'juega' : 'juegan'} · {mates} {mates === 1 ? 'compañero' : 'compañeros'} con sus medias sin {absents.length === 1 ? 'él' : 'ellos'}</span>
        </span>
        <ChevronDown size={16} className={cn('shrink-0 text-zinc-500 transition', open && 'rotate-180')} />
      </button>
      {open && <>
      {absents.map(a => {
        const news = a.injury?.news;
        return (
          <div key={`${a.game.id}|${a.name}`} className="border-b border-white/10 px-3 py-3 last:border-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Badge tone="danger">{a.name}: no juega</Badge>
              <span className="text-[13px] font-semibold text-zinc-100">Sin {a.name.split(' ').at(-1)}{oneGame ? '' : ` · ${a.game.away.abbr} @ ${a.game.home.abbr}`}</span>
              <span className="flex items-center gap-1 text-xs text-zinc-500">
                {news ? <><Newspaper size={12} />{news.source}, {ageOf(+new Date(news.published))}</> : 'parte de ESPN'}
              </span>
            </div>
            <div className="mt-2 flex flex-col">
              {[...a.rows].sort((x, y) => +!!y.line - +!!x.line).slice(0, SHOWN).map(r => {
                const label = BASKET_MARKETS[r.market].label;
                const line = r.line;
                const up = r.withoutAvg > r.withAvg;
                const pick = r.pick ? picks.find(x => x.id === r.pick!.id) ?? r.pick : null;
                const verdict = pick ? pickVerdict(pick) : null;
                const face = <PickAvatar photo={r.headshot} name={r.name} badge={a.game[a.side].logo} />;
                const who = (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-score text-[15px] font-semibold leading-[18px] text-zinc-50 transition group-hover:text-amber-300">{r.name}</span>
                    <span className="block text-[11px] text-zinc-500">{label} · <span className="text-zinc-300">{r.nWithout} partidos sin él</span></span>
                    {pick && <OpenHint text="Pulsa para ver su análisis" />}
                  </span>
                );
                return (
                  <div key={`${r.playerId}|${r.market}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-zinc-800/60 py-2.5 first:border-0 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,1.5fr)_auto]">
                    {pick ? <button type="button" onClick={() => onOpen(pick)} title="Ver su análisis" className="group flex min-w-0 cursor-pointer items-center gap-2.5 text-left">{face}{who}</button>
                      : <div className="flex min-w-0 items-center gap-2.5">{face}{who}</div>}
                    <div className="col-span-2 pl-[50px] text-[13px] tabular-nums text-zinc-400 sm:col-span-1 sm:pl-0" title={`${r.nWith} partidos con él y ${r.nWithout} sin él`}>
                      <span className="block">{dec1(r.withAvg)} con él → <span className={cn('text-[15px] font-bold', up ? 'text-emerald-400' : 'text-rose-300')}>{dec1(r.withoutAvg)}</span> sin él</span>
                      <span className="block text-[11px] text-zinc-500">minutos {dec1(r.minWith)} → <span className={cn('font-semibold', r.minWithout - r.minWith >= 1 ? 'text-emerald-400' : r.minWithout - r.minWith <= -1 ? 'text-rose-300' : 'text-zinc-300')}>{dec1(r.minWithout)}</span></span>
                    </div>
                    <div className="col-span-2 min-w-0 pl-[50px] text-xs text-zinc-400 sm:col-span-1 sm:pl-0">
                      {pick ? <>
                        <span className="block">Sharpex: <span className="text-zinc-200">{pick.side === 'over' ? 'más' : 'menos'} de {decLine(pick.line)}</span> · <span className="font-semibold text-zinc-100">{p0(pick.p)}</span> · <span className={cn('font-semibold', hasValue(pick) ? 'text-emerald-400' : pick.ev > 0 ? 'text-zinc-200' : 'text-rose-300')}>{signed(pick.ev)}</span>{verdict && <> · <span className={verdict === 'BET' ? 'text-emerald-400' : 'text-zinc-300'}>{VERDICT_LABEL[verdict]}</span></>}{isApart(pick) && <span className="block text-amber-300">{APART_LABEL}</span>}{farAbove(pick) && <span className="block text-amber-300">{FAR_LABEL}</span>}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-zinc-500" title={pick.why}>{pick.why}</span>
                      </> : line ? <>Línea de la casa: más de <span className="text-zinc-200">{decLine(line.line)}</span></> : 'Las casas aún no tienen su línea'}
                    </div>
                    {pick ? (
                      <button type="button" onClick={() => onAdd(pick)} title="Añadir al cupón" aria-label={`Añadir ${pick.title} al cupón`}
                        className={cn('row-start-1 col-start-2 flex h-11 min-w-[72px] cursor-pointer flex-col items-center justify-center rounded-md px-2 sm:row-auto sm:col-auto', hasValue(pick) ? 'bg-[var(--tv-mark)] text-zinc-950' : 'bg-zinc-800 text-zinc-50 hover:bg-zinc-700')}>
                        <span className="flex items-center gap-0.5 text-[15px] font-bold tabular-nums"><Plus size={12} />{odd(pick.price)}</span>
                        <BookTag name={pick.book} size={11} className="text-[10px] font-medium" />
                      </button>
                    ) : line ? (
                      <span className="row-start-1 col-start-2 text-right text-xs text-zinc-400 sm:row-auto sm:col-auto"><span className="text-[15px] font-bold text-zinc-100">{odd(line.price)}</span><br /><BookTag name={line.book} size={11} className="justify-end" /></span>
                    ) : <span className="hidden sm:block" />}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="px-3 pb-2.5 text-[11px] text-zinc-500">
        Medias de esta temporada en los partidos que jugó sin él. Sharpex ya lo tiene en cuenta: corrige su proyección con una parte de los
        minutos que gana (o pierde) cada uno sin él, más cuantos más partidos sin él haya, porque con partidos pasados eso acertaba más.
        La media de la estadística, con pocos partidos, puede ser en parte suerte: por eso no se usa tal cual.
      </p>
      </>}
    </div>
  );
}

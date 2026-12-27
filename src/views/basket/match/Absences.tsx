// Las bajas del partido: un botón por cada habitual que falta y, debajo, sus compañeros. En cada uno, su media con él y sin él y lo que espera
// Sharpex, en la misma escala y con la línea de la casa cruzándolas. Lo calcula el servidor (absentsOf de lib/basket-day.ts)
import { useState } from 'react';
import { Newspaper } from 'lucide-react';
import { scaleOf } from '@/lib/basket-all';
import type { Absent, AbsentRow } from '@/lib/basket-day';
import { teamLabel } from '@/lib/basket-list';
import { BASKET_MARKETS, fmtLine } from '@/lib/basket-model';
import { hasValue, type BasketPick } from '@/lib/basket-picks';
import { signed } from '@/components/PickParts';
import { cn, decimal, odd } from '@/lib/format';
import { sized } from '@/lib/img';
import { ageOf } from '@/lib/slip-live';
import { SIDE_LABEL } from '@/lib/value';
import type { BasketGame, BasketSide } from '@/lib/types';
import { Reveal } from '../shared';
import { Actions, Crest, Ghost, Last10, OddAdd, RelNote, Value, Warn, YesNo, notesOf, type ItemProps } from './PickCard';
import type { Colors } from './parts';

const SHOWN = 4;
const last = (name: string) => name.split(' ').slice(1).join(' ') || name;

// La foto del jugador, apoyada abajo; sin ella, el escudo de su equipo
function Photo({ src, game, team, px, className }: { src?: string; game: BasketGame; team: BasketSide; px: number; className: string }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) return <img src={sized(src, px)} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={cn('absolute bottom-0 w-auto max-w-none object-contain object-bottom', className)} />;
  return <span className={cn('absolute bottom-2 grid aspect-square place-items-center', className)}><Crest game={game} team={team} className="h-[72%] w-[72%]" /></span>;
}

function Bars({ row, name, mu, line, color, small }: { row: AbsentRow; name: string; mu?: number; line?: number; color: string; small?: boolean }) {
  const at = scaleOf([row.withAvg, row.withoutAvg, mu, line]), [L, V] = small ? [100, 40] : [108, 44], x = (v: number) => `calc(${L + 10}px + (100% - ${L + V + 20}px) * ${v})`;
  const bars: [string, number, string][] = [[`Con ${name}`, row.withAvg, '#5b5b67'], [`Sin ${name}`, row.withoutAvg, color], ...(mu != null ? [['Sharpex espera', mu, '#f1f1f4'] as [string, number, string]] : [])];
  return (
    <div className={cn('relative flex flex-col', small ? 'gap-[5px]' : 'gap-[7px]', line != null && (small ? 'pt-[22px]' : 'pt-[26px]'))}>
      {bars.map(([label, v, bg], i) => (
        <div key={label} className="grid items-center gap-2.5" style={{ gridTemplateColumns: `${L}px minmax(0,1fr) ${V}px` }}>
          <span className={cn('truncate text-zinc-300', small ? 'text-[13px]' : 'text-sm')} title={label}>{label}</span>
          <span className={cn('block', small ? 'h-3' : 'h-[18px]')}><span className="bk-sx block h-full origin-left rounded-r-[5px]" style={{ width: `${at(v) * 100}%`, background: bg, animationDelay: `${0.2 + i * 0.12}s` }} /></span>
          <strong className="text-right text-zinc-50 tnum">{decimal(v, 1)}</strong>
        </div>
      ))}
      {line != null && <>
        <span aria-hidden className={cn('absolute -bottom-[3px] -ml-px w-0.5 bg-amber-500', small ? 'top-[18px]' : 'top-[22px]')} style={{ left: x(at(line)) }} />
        <span className={cn('absolute top-0 -translate-x-1/2 whitespace-nowrap font-semibold text-amber-300 tnum', small ? 'text-xs' : 'text-[13px]')} style={{ left: x(at(line)) }}>Línea {fmtLine(line)}</span>
      </>}
    </div>
  );
}

function MateCard({ row, pick, absent, color, item, play }: { row: AbsentRow; pick: BasketPick | null; absent: Absent; color: { bg: string; bar: string }; item?: ItemProps; play: boolean }) {
  const { game } = absent, team = game[absent.side], out = last(absent.name), label = BASKET_MARKETS[row.market].label, line = row.line;
  const min = (v: number) => Math.round(v), price = pick ? { price: pick.price, book: pick.book } : line;
  const tile = price && <span className="shrink-0 rounded-[10px] bg-zinc-950 px-3 py-1.5 text-center"><span className="block text-xl font-bold leading-[1.1] text-zinc-50 tnum">{odd(price.price)}</span><span className="block text-[11px] text-zinc-300">{price.book}</span></span>;
  return (
    <Reveal play={play} aria-label={`${row.name}, ${label.toLowerCase()} sin ${absent.name}`} className="flex min-w-0 flex-col overflow-hidden rounded-[14px] bg-surface">
      <div className="relative h-[124px] overflow-hidden text-white" style={{ background: color.bg }}>
        <Ghost team={team} />
        <Photo src={row.headshot} game={game} team={team} px={220} className="right-[112px] h-[104px] sm:right-[132px]" />
        <div className="relative flex h-full max-w-[52%] flex-col justify-between px-4 py-3.5">
          <div><div className="line-clamp-2 font-semibold leading-tight">{row.name}</div><div className="mt-0.5 whitespace-nowrap text-[13px] text-white/85 tnum">{min(row.minWith)} → {min(row.minWithout)} minutos</div></div>
          <div className="text-2xl font-bold leading-none tracking-tight">{label}</div>
        </div>
        <div className="absolute right-4 top-3.5 text-right">
          <div className={cn('font-extrabold tracking-tight tnum', row.withoutAvg >= 10 ? 'text-[44px] sm:text-[52px]' : 'text-[52px] sm:text-[58px]', 'leading-[.95] sm:leading-[.95]')}>{decimal(row.withoutAvg, 1)}</div>
          <div className="mt-1.5 text-sm tnum">con él {decimal(row.withAvg, 1)}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3.5 px-4 pb-4 pt-3.5">
        <Bars row={row} name={out} mu={pick?.mu} line={line?.line} color={color.bar} />
        <p className="text-sm text-zinc-400 tnum">{row.nWithout < 6 ? 'Sólo ' : ''}{row.nWithout} partidos sin {out}</p>
        {pick && item ? <>
          <div><div className="mb-2 flex items-center justify-between gap-3"><p className="text-lg font-bold text-zinc-50 tnum">{SIDE_LABEL[pick.side]} de {fmtLine(pick.line)}</p>{tile}</div><YesNo p={pick} color={color.bar} /></div>
          <div className="grid grid-cols-2 gap-[22px]"><Last10 p={pick} color={color.bar} /><Value p={pick} /></div>
          <RelNote p={pick} />
          {notesOf(pick).map(t => <Warn key={t}>{t}</Warn>)}
          {item.note}
          <div className="mt-auto"><Actions p={pick} on={item.on} onAdd={item.onAdd} onOpen={item.onOpen} label={`Añadir ${SIDE_LABEL[pick.side].toLowerCase()} de ${fmtLine(pick.line)}`} tools={item.tools} /></div>
        </> : (
          <div className="mt-auto flex items-center justify-between gap-3"><p className="text-sm text-zinc-300">{line ? 'Sharpex aún no tiene cálculo para esta línea' : 'Las casas aún no tienen su línea'}</p>{tile}</div>
        )}
      </div>
    </Reveal>
  );
}

// La misma en pequeño, para la pantalla de recomendaciones (con varios partidos, las grandes ocupaban la pantalla entera): la cabecera más
// baja y, en vez del análisis de la línea, una fila con la línea, su valor y la cuota, que la añade al cupón; el resto, en «Análisis»
function SmallCard({ row, pick, absent, color, item }: { row: AbsentRow; pick: BasketPick | null; absent: Absent; color: { bg: string; bar: string }; item?: ItemProps }) {
  const { game } = absent, team = game[absent.side], out = last(absent.name), label = BASKET_MARKETS[row.market].label, line = row.line;
  const games = `${row.nWithout < 6 ? 'sólo ' : ''}${row.nWithout} partidos sin ${out}`;
  return (
    <section aria-label={`${row.name}, ${label.toLowerCase()} sin ${absent.name}`} className="flex w-[86%] shrink-0 snap-start flex-col overflow-hidden rounded-[14px] bg-surface sm:w-auto">
      <div className="relative h-[76px] overflow-hidden text-white" style={{ background: color.bg }}>
        <Ghost team={team} />
        <Photo src={row.headshot} game={game} team={team} px={160} className="right-[76px] h-[68px]" />
        <div className="relative flex h-full max-w-[56%] flex-col justify-between px-3.5 py-2">
          <div><div className="truncate text-sm font-semibold leading-tight">{row.name}</div><div className="whitespace-nowrap text-xs text-white/85 tnum">{Math.round(row.minWith)} → {Math.round(row.minWithout)} minutos</div></div>
          <div className="truncate text-base font-bold leading-none tracking-tight">{label}</div>
        </div>
        <div className="absolute right-3.5 top-2 text-right">
          <div className="text-[30px] font-extrabold leading-[.95] tracking-tight tnum">{decimal(row.withoutAvg, 1)}</div>
          <div className="mt-1 text-xs tnum">con él {decimal(row.withAvg, 1)}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 px-3.5 pb-3 pt-2.5">
        <Bars row={row} name={out} mu={pick?.mu} line={line?.line} color={color.bar} small />
        <p className="-mt-1 text-xs text-zinc-400 tnum">{games}</p>
        {pick && item ? <>
          <p className="mt-auto flex items-baseline justify-between gap-3 tnum">
            <span className="truncate text-[15px] font-bold text-zinc-50">{SIDE_LABEL[pick.side]} de {fmtLine(pick.line)}</span>
            <span className="shrink-0 text-[13px] text-zinc-400">Valor <span className={cn('font-semibold', hasValue(pick) ? 'text-emerald-400' : pick.ev > 0 ? 'text-zinc-200' : 'text-rose-300')}>{signed(pick.ev)}</span></span>
          </p>
          <div className="-mt-1 flex items-center gap-1.5">
            <OddAdd p={pick} on={item.on} onAdd={item.onAdd} className="flex-1" />
            <button type="button" onClick={item.onOpen} aria-label={`Ver el análisis de ${pick.title}`} className="h-10 shrink-0 cursor-pointer rounded-[10px] px-2 text-sm font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-50">Análisis</button>
            {item.tools}
          </div>
          <RelNote p={pick} />
          {pick.ev > 0 && notesOf(pick).map(t => <Warn key={t}>{t}</Warn>)}
          {item.note}
        </> : (
          <div className="mt-auto flex items-center justify-between gap-3">
            <p className="text-[13px] text-zinc-300">{line ? 'Sharpex aún no tiene cálculo para esta línea' : 'Las casas aún no tienen su línea'}</p>
            {line && <span className="shrink-0 rounded-[10px] bg-zinc-950 px-2.5 py-1 text-center"><span className="block text-[15px] font-bold text-zinc-50 tnum">{odd(line.price)}</span><span className="block text-[10px] text-zinc-300">{line.book}</span></span>}
          </div>
        )}
      </div>
    </section>
  );
}

// item: cómo se añade, se abre y se guarda cada una. picks: las de la pantalla, que ya llevan la noticia en la fiabilidad. colorsOf: los colores
// de los dos equipos de cada partido (en la pantalla de recomendaciones hay varios). heading: sin el título, si ya lo pone lo de fuera.
// small: todo en pequeño (SmallCard), y en el móvil las tarjetas se deslizan de lado en vez de ir una debajo de otra
export function Absences({ absents, picks, colorsOf, play, item, heading = true, small }: { absents: Absent[]; picks: BasketPick[]; colorsOf: (g: BasketGame) => Colors; play: boolean; item: (p: BasketPick) => ItemProps; heading?: boolean; small?: boolean }) {
  const [chosen, setChosen] = useState<string | null>(null), [more, setMore] = useState(false), [touched, setTouched] = useState(false);
  if (!absents.length) return null;
  const keyOf = (a: Absent) => `${a.side}|${a.name}`, a = absents.find(x => keyOf(x) === chosen) ?? absents[0];
  // Primero los que ya tienen línea en alguna casa
  const rows = [...a.rows].sort((x, y) => +!!y.line - +!!x.line), shown = more || small ? rows : rows.slice(0, SHOWN), news = a.injury?.news;
  return (
    <section aria-label="Bajas" className={cn('flex flex-col', small ? 'gap-3' : 'gap-4')}>
      {heading && <div><h3 className="text-xl font-bold text-zinc-50 sm:text-2xl">Qué cambia con las bajas</h3><p className="mt-0.5 text-sm text-zinc-400">Elige quién falta y mira cómo juegan sus compañeros sin él</p></div>}
      <div className="no-scrollbar flex gap-2.5 overflow-x-auto p-0.5">
        {absents.map(x => {
          const on = x === a, team = x.game[x.side], c = colorsOf(x.game)[x.side === 'home' ? 'b' : 'a'];
          return (
            <button key={keyOf(x)} type="button" aria-pressed={on} onClick={() => { setChosen(keyOf(x)); setMore(false); setTouched(true); }} style={{ background: c.bg }}
              className={cn('relative cursor-pointer', small ? 'h-[68px] min-w-[136px] max-w-[240px]' : 'h-[92px] min-w-[156px] max-w-[320px]', 'flex-1 overflow-hidden rounded-xl text-left text-white transition', small ? 'px-3 py-2' : 'px-3.5 py-3', on ? 'outline-[3px] -outline-offset-[3px] outline-white [outline-style:solid]' : 'opacity-60 hover:opacity-85')}>
              <Photo src={x.headshot} game={x.game} team={team} px={160} className={cn('-right-2', small ? 'h-[58px]' : 'h-[78px]')} />
              <span className="relative block max-w-[62%]"><span className={cn('font-bold leading-[1.1] [overflow-wrap:anywhere]', small ? 'line-clamp-1 text-[15px]' : 'line-clamp-2 text-[17px]')}>{last(x.name)}</span><span className={cn('mt-1 block leading-tight', small ? 'line-clamp-2 text-xs' : 'text-[13px]')}>{teamLabel(x.game, team)}, no juega</span></span>
            </button>
          );
        })}
      </div>
      <p className="flex items-center gap-1.5 text-sm text-zinc-400">{news ? <><Newspaper size={14} className="shrink-0" />{a.name} no juega, según {news.source}, {ageOf(+new Date(news.published))}</> : `${a.name} no juega, según el parte de bajas`}</p>
      <div className={small ? 'no-scrollbar -mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(270px,1fr))] sm:overflow-visible sm:px-0' : 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,390px),1fr))] gap-4'}>
        {shown.map(r => {
          const pick = r.pick ? picks.find(x => x.id === r.pick!.id) ?? r.pick : null;
          if (small) return <SmallCard key={`${keyOf(a)}|${r.playerId}|${r.market}`} row={r} pick={pick} absent={a} color={colorsOf(a.game)[a.side === 'home' ? 'b' : 'a']} item={pick ? item(pick) : undefined} />;
          return <MateCard key={`${keyOf(a)}|${r.playerId}|${r.market}`} row={r} pick={pick} absent={a} color={colorsOf(a.game)[a.side === 'home' ? 'b' : 'a']} item={pick ? item(pick) : undefined} play={play && !touched} />;
        })}
      </div>
      {!small && rows.length > SHOWN && <button type="button" onClick={() => { setMore(!more); setTouched(true); }} className={cn('cursor-pointer rounded-[10px] bg-surface font-semibold text-zinc-200 transition hover:bg-zinc-800 hover:text-zinc-50', small ? 'min-h-10 text-sm' : 'min-h-12')}>{more ? 'Ver menos' : `Ver más (${rows.length - SHOWN})`}</button>}
      <p className={cn('text-zinc-400', small ? 'text-xs' : 'text-[13px] leading-[19px]')}>Son medias de esta temporada: con pocos partidos pueden ser suerte. Sharpex ya las tiene en cuenta por los minutos que gana o pierde cada uno.</p>
    </section>
  );
}

// Lista de partidos de tenis por torneo, como en las apps de resultados: cada torneo en su panel, con el circuito, la superficie
// y la ciudad en la cabecera, y dentro sus rondas y sus partidos en filas. Los que están en juego se quedan en su torneo, arriba.
// En cada fila: la hora y el estado, los dos jugadores, los juegos de cada set, los sets ganados y la cuota de cada uno.
// Al lado, en pantallas anchas, el partido elegido (TennisSpotlight) con las cuotas, lo que dan las casas y la más fiable.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import { cn, odd } from '@/lib/format';
import { countryEs } from '@/lib/countries';
import type { TennisMatch, TennisPlayer, TennisSurface } from '@/lib/types';
import { sized, fallbackTo } from '@/lib/img';
import { LiveDot } from './sport';
import { AtpLogo, ChallengerLogo, CircuitBadge, WtaLogo, type Circuit } from './tennis-logos';
import { TennisPoster, surnameOf } from './TennisPoster';
import { oddBtn, panelCls } from './ui';
import { useApp } from '@/lib/app-context';
import { cardNote } from '@/lib/odds-window';
import { MIN_PRICE, dayBest } from '@/lib/tennis-picks';
import { useModelFocus } from '@/lib/use-model-focus';
import { useMember } from './AuthGate';
import { useChallengerTop } from './ChallengerPicks';
import { useTennisPhotos } from './Faces';
import { PickAvatar } from './PickParts';
import { BookTag } from './BookIcon';

type Odds = { a: number; b: number } | null | undefined;
type St = 'pre' | 'live' | 'post';
const stOf = (m: TennisMatch): St => (m.state === 'in' ? 'live' : m.state);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const setsWon = (p: TennisPlayer) => p.setWins.filter(Boolean).length;
const pct = (v: number) => `${Math.round(v * 100)} %`;

export const SURFACE: Record<TennisSurface, { label: string; color: string }> = {
  Hard: { label: 'Pista dura', color: '#5f84cc' }, Clay: { label: 'Tierra batida', color: '#c8743f' }, Grass: { label: 'Hierba', color: '#67ad53' }
};
// La United Cup (de LiveScore, ids uc:… y dbl:uc:…; server/services/tennis/united-cup.js) es por países: sus dobles son mixtos, y
// los individuales van en su circuito, así que sale en un panel de la ATP y otro de la WTA
export const isCup = (m: TennisMatch) => /^(dbl:)?uc:/.test(m.id);
// Circuito del torneo: su logo en una placa a la izquierda de la cabecera (CircuitBadge, en tennis-logos.tsx), y su nombre
const circuitOf = (m: TennisMatch) => (isCup(m) && m.doubles ? 'Dobles mixtos'
  : (m.level ? 'ATP Challenger' : m.major ? `Grand Slam · ${m.tour.toUpperCase()}` : m.tour.toUpperCase()) + (m.doubles ? ' · Dobles' : ''));
// Dobles: en las filas, los apellidos de la pareja ("Luz / Matos"), que es lo que cabe en 375 px; el nombre entero va en el title
export const rowName = (p: TennisPlayer) => (p.players ? p.short : p.name);
// El país (o los dos de la pareja, sin repetir) en español
export const countriesOf = (p: TennisPlayer) => (p.players ? [...new Set(p.players.map(x => countryEs(x.country)).filter(Boolean))].join(' / ') : countryEs(p.country));
// El circuito de un partido, para su logo
export const circuitKey = (m: TennisMatch): Circuit => (m.level ? 'challenger' : m.tour);
const TourBadge = ({ m, small }: { m: TennisMatch; small?: boolean }) => <CircuitBadge circuit={circuitKey(m)} size={small ? 'sm' : 'lg'} title={circuitOf(m)} />;
// El color de la cabecera (tenis.css): el de su circuito o, en los Grand Slam, el de cada uno
const SLAMS: [RegExp, string][] = [[/australian/i, 'tn-ao'], [/roland|french/i, 'tn-rg'], [/wimbledon/i, 'tn-wb'], [/us open/i, 'tn-uso']];
const themeOf = (m: TennisMatch) => (m.major && SLAMS.find(([re]) => re.test(m.tournament))?.[1]) || (m.level ? 'tn-ch' : m.tour === 'wta' ? 'tn-wta' : '');
// El logo del circuito en blanco, sin placa: va sobre su color
const TourLogo = ({ m }: { m: TennisMatch }) => {
  const c = circuitKey(m);
  return <span className="tn-logo" title={circuitOf(m)}>{c === 'challenger' ? <ChallengerLogo /> : c === 'wta' ? <WtaLogo /> : <AtpLogo />}</span>;
};

// La superficie del torneo sale de TennisMyLife (la misma consulta que la ficha del partido). Los Challenger no la tienen
export function useSurface(m: TennisMatch) {
  const q = useQuery({
    queryKey: ['tennis', 'surface', m.tour, m.tournament, m.city], queryFn: () => window.api.tennis.surface(m.tour, m.tournament, m.city),
    staleTime: 6 * 3600e3, retry: false, enabled: !m.level
  });
  return q.data ? { key: q.data, ...SURFACE[q.data] } : null;
}

// La bandera del jugador o, en los dobles, la de cada uno de la pareja. Sin bandera queda el hueco (un país que ESPN no tiene),
// para que los nombres sigan alineados
export function Flag({ p, big }: { p: TennisPlayer; big?: boolean }) {
  const cls = big ? 'h-4 w-6' : 'h-3 w-[18px]';
  const one = (src: string, key?: number) => src
    ? <img key={key} src={sized(src, 24)} onError={fallbackTo(src)} alt="" loading="lazy" decoding="async" className={cn('shrink-0 rounded-[2px] object-cover', cls)} />
    : <span key={key} aria-hidden className={cn('shrink-0', cls)} />;
  if (p.players) return <span className="flex shrink-0 gap-0.5" title={countriesOf(p)}>{p.players.map((x, i) => one(x.flag, i))}</span>;
  return one(p.flag);
}

// La cara de un jugador: su foto con la bandera en la esquina (sin foto, sus iniciales). Los dobles, las banderas de la pareja
export type TennisPhotoOf = ReturnType<typeof useTennisPhotos>;
export function TennisFace({ m, p, photoOf, big }: { m: TennisMatch; p: TennisPlayer; photoOf: TennisPhotoOf; big?: boolean }) {
  if (p.players) return <Flag p={p} big={big} />;
  return <PickAvatar sm={!big} photo={photoOf({ tour: m.tour, name: p.name, id: p.id })} name={p.name} badge={p.flag || undefined} />;
}
export const playersOf = (list: TennisMatch[]) => list.flatMap(m => [m.a, m.b].map(p => ({ tour: m.tour, name: p.name, id: p.id })));

// ---------- Torneo ----------
// Las rondas en el orden en que se juegan (la que empieza antes, arriba) y, dentro, primero las que están en juego
function roundsOf(list: TennisMatch[]) {
  const by = new Map<string, TennisMatch[]>();
  for (const m of list) by.set(m.round || '', [...(by.get(m.round || '') ?? []), m]);
  const first = (l: TennisMatch[]) => Math.min(...l.map(m => +new Date(m.date)));
  return [...by.entries()]
    .map(([round, l]) => [round, l.slice().sort((x, y) => Number(y.state === 'in') - Number(x.state === 'in') || +new Date(x.date) - +new Date(y.date))] as const)
    .sort((x, y) => first(x[1]) - first(y[1]));
}

export function TournamentGroup({ id, matches, open, onToggle, odds, selected, onPick, onOdd, slipSides }: {
  id: string; matches: TennisMatch[]; open: boolean; onToggle: () => void; odds?: Record<string, Odds>; selected?: string | null; onPick: (m: TennisMatch) => void;
  onOdd?: (m: TennisMatch, side: 'a' | 'b') => void; slipSides?: (match: string) => string[]; // los que ya están en el cupón
}) {
  const m0 = matches[0];
  const surface = useSurface(m0);
  const live = matches.filter(x => x.state === 'in').length;
  const rounds = useMemo(() => roundsOf(matches), [matches]);
  const where = m0.level ? '' : m0.city;
  // Las fotos de los jugadores, sólo con el torneo abierto (una petición por torneo)
  const photoOf = useTennisPhotos(open ? playersOf(matches) : []);
  return (
    <section id={id} className={cn(panelCls, 'tn scroll-mt-4', themeOf(m0))}>
      <button onClick={onToggle} aria-expanded={open} className="tn-hd">
        <TourLogo m={m0} />
        <span className="min-w-0 flex-1">
          <span className="tn-t">{m0.tournament}</span>
          <span className="tn-s">
            <span className="shrink-0">{circuitOf(m0)}</span>
            {surface && <><span aria-hidden>·</span><span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/40" style={{ background: surface.color }} /><span className="shrink-0">{surface.label}</span></>}
            {where && <><span aria-hidden className="max-sm:hidden">·</span><span className="truncate max-sm:hidden">{where}</span></>}
          </span>
        </span>
        {!!live && <span className="tn-vivo"><LiveDot />{live}<span className="max-sm:hidden"> en juego</span></span>}
        <span className="tn-n">{matches.length}</span>
        <span aria-hidden className="tn-fl"><ChevronDown size={16} className={cn('transition-transform', !open && '-rotate-90')} /></span>
      </button>
      {open && rounds.map(([round, list]) => (
        <div key={round}>
          {round && <div className="tn-ronda">{round}</div>}
          {list.map(m => <MatchRow key={m.id} m={m} photoOf={photoOf} odds={odds?.[m.id]} active={selected === m.id} inSlip={slipSides?.(m.id)} onClick={() => onPick(m)} onOdd={onOdd && (s => onOdd(m, s))} />)}
        </div>
      ))}
    </section>
  );
}

// ---------- Partido en la lista ----------
// onOdd: la cuota de cada jugador es un botón que la añade al cupón, en el móvil y en el ordenador (antes en el ordenador abría
// el partido, y la misma cuota hacía dos cosas según la pantalla); el resto de la fila abre el partido
function MatchRow({ m, photoOf, odds: read, active, inSlip, onClick, onOdd }: { m: TennisMatch; inSlip?: string[]; photoOf: TennisPhotoOf; odds: Odds; active: boolean; onClick: () => void; onOdd?: (side: 'a' | 'b') => void }) {
  const st = stOf(m);
  // Con el partido empezado no hay cuotas que valgan: las guardadas son de antes (lib/in-play.ts)
  const odds = st === 'pre' ? read : null;
  const n = Math.max(m.a.sets.length, m.b.sets.length);
  const pts = st === 'live' ? m.points ?? null : null;
  const fav = odds && odds.a && odds.b ? (odds.a <= odds.b ? 'a' : 'b') : null;
  const line = (p: TennisPlayer, o: TennisPlayer, side: 'a' | 'b') => {
    const lost = st === 'post' && !p.winner;
    return (
      <div className="flex h-9 min-w-0 items-center gap-2.5">
        <span className="tn-cara contents"><TennisFace m={m} p={p} photoOf={photoOf} /></span>
        <span className={cn('min-w-0 flex-1 truncate text-[14.5px]', p.winner ? 'font-semibold text-zinc-50' : lost ? 'text-zinc-500' : 'text-zinc-100')} title={p.name}>
          <span className="sm:hidden">{p.short || rowName(p)}</span><span className="max-sm:hidden">{rowName(p)}</span>{p.seed ? <span className="ml-1 text-[12px] text-zinc-500">({p.seed})</span> : null}
        </span>
        {pts?.server === side && <span title="Saca" aria-label="Saca" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />}
        {st !== 'pre' && Array.from({ length: n }, (_, i) => (
          <span key={i} className={cn('w-6 shrink-0 text-center font-score text-[15px] tnum',
            st === 'live' && i === n - 1 ? 'font-semibold text-zinc-50' : p.setWins[i] ? 'text-zinc-200' : o.setWins[i] ? 'text-zinc-500' : 'text-zinc-300')}>
            {p.sets[i] ?? ''}{p.tiebreaks[i] != null && <sup className="text-[9px] text-zinc-500">{p.tiebreaks[i]}</sup>}
          </span>
        ))}
        {pts && <span title="Puntos del juego" className="w-8 shrink-0 rounded-md bg-amber-500/10 text-center font-score text-[13px] font-semibold leading-[22px] text-amber-300 tnum">{pts[side]}</span>}
        {st !== 'pre' && <span title="Sets" className={cn('w-7 shrink-0 border-l border-white/10 text-right font-score text-[17px] font-extrabold tnum', lost ? 'text-zinc-500' : 'text-zinc-50')}>{setsWon(p)}</span>}
      </div>
    );
  };
  // Cuotas en su propia columna a la derecha, alineadas con cada jugador
  const oddCell = (side: 'a' | 'b') => {
    const o = odds?.[side];
    if (onOdd && o) {
      const on = !!inSlip?.includes(side);
      return <button type="button" onClick={() => onOdd(side)} aria-pressed={on} aria-label={`${on ? 'Quitar del' : 'Añadir al'} cupón: ${side === 'a' ? m.a.name : m.b.name} a ${odd(o)}`} title={on ? 'Está en tu cupón: pulsa para quitarla' : fav === side ? 'Añadir al cupón · la del favorito' : 'Añadir al cupón'}
        className={cn(oddBtn(fav === side, on), 'h-7 w-[52px] shrink-0 text-[13px] active:scale-[.96]')}>{odd(o)}</button>;
    }
    return <span className={cn('w-11 shrink-0 text-right font-score text-[13px] tnum', fav === side ? 'font-semibold text-amber-300' : 'text-zinc-400')}>{o ? odd(o) : ''}</span>;
  };
  const tap = !!onOdd;
  // Las cuotas van fuera del botón que abre el partido (un botón dentro de otro no vale); donde no son botones, abren el partido
  return (
    <div data-partido className={cn('tn-fila flex w-full items-center', active && 'is-on')}>
      {active && <span aria-hidden className="tn-marca" />}
      <button onClick={onClick} aria-current={active} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pl-4 pr-3 text-left">
        <span className="flex w-12 shrink-0 flex-col text-[13px] leading-[19px]">
          <span className={cn('tnum', st === 'pre' ? 'font-semibold text-zinc-100' : 'text-zinc-500')}>{hhmm(m.date)}</span>
          {st === 'live'
            ? <span className="flex min-w-0 items-center gap-1 font-medium text-directo"><LiveDot /><span className="truncate">{m.status || 'En juego'}</span></span>
            : st === 'post' ? <span className="text-zinc-500">Final</span> : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">{line(m.a, m.b, 'a')}{line(m.b, m.a, 'b')}</span>
      </button>
      {odds && (
        <div onClick={tap ? undefined : onClick} className={cn('flex shrink-0 flex-col py-2 pr-4', !tap && 'cursor-pointer')}>
          <span className="flex h-9 items-center justify-end">{oddCell('a')}</span>
          <span className="flex h-9 items-center justify-end">{oddCell('b')}</span>
        </div>
      )}
    </div>
  );
}

// ---------- Partido elegido ----------
// La ficha corta del partido elegido: quién juega, el marcador o la hora, las cuotas de ganador con lo que dan las casas sin su
// margen y, si hay, la más fiable de Sharpex. onOpen: la ficha entera, en una pestaña
export function TennisSpotlight({ m, odds: read, date, onOpen }: { m: TennisMatch; odds: Odds; date: string; onOpen: (tab?: 'odds' | 'picks') => void }) {
  const st = stOf(m), odds = st === 'pre' ? read : null;
  const surface = useSurface(m);
  const { settings } = useApp();
  const member = useMember();
  const board = useQuery({
    queryKey: ['tennis', 'board', date], queryFn: () => window.api.tennis.picksBoard(date), staleTime: 60_000, retry: false,
    enabled: member && st === 'pre' && !m.level && !m.doubles
  });
  // La misma que sale arriba en sus recomendaciones (reglas de lib/tennis-picks.ts)
  const focus = useModelFocus(), found = board.data?.matches.find(x => x.m.id === m.id);
  const top = useMemo(() => (found ? dayBest([found], MIN_PRICE, 1, focus)[0] ?? null : null), [found, focus]);
  // En los Challenger, la más probable de su motor aparte (sin ventaja sobre la casa). Los dobles no tienen recomendaciones
  const chTop = useChallengerTop(m.id, date, member && st === 'pre' && !!m.level && !m.doubles);
  const photoOf = useTennisPhotos(playersOf([m]));
  // Lo que dan las casas a cada uno, quitando su margen
  const pa = odds?.a && odds?.b ? (1 / odds.a) / (1 / odds.a + 1 / odds.b) : null;
  return (
    <section className={cn(panelCls, 'tn-foco overflow-hidden')}>
      <button type="button" data-partido onClick={() => onOpen()} aria-label={`Abrir la ficha: ${m.a.name} contra ${m.b.name}`} className="block w-full cursor-pointer">
        <TennisPoster m={m} surface={surface?.key ?? null} photoOf={photoOf}
          top={<><b>{m.tournament}</b><small>{[m.round, surface?.label, m.level ? '' : m.city].filter(Boolean).join(' · ')}</small></>}
          badge={<TourBadge m={m} small />} />
      </button>
      {m.fixed && <div className="flex items-start gap-2 border-b border-white/[.08] px-4 py-2.5 text-[12px] leading-4 text-amber-300"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{m.fixed}</div>}

      {odds && pa != null && (
        <div className="px-4 pb-4 pt-3.5">
          <div className="mb-2.5 flex items-center justify-between text-[12.5px] font-medium text-zinc-400"><span>Ganador · mejor cuota</span><span>Probabilidad de las casas</span></div>
          <div className="grid grid-cols-2 gap-2">
            {(['a', 'b'] as const).map(s => {
              const p = m[s], best = (s === 'a' ? pa : 1 - pa) >= 0.5;
              return (
                <button key={s} onClick={() => onOpen('odds')} title="Comparar las cuotas de las casas"
                  className={cn('flex h-12 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3.5 transition',
                    best ? 'bg-amber-500/10 text-amber-300 ring-1 ring-inset ring-amber-500/35 hover:bg-amber-500/20' : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700')}>
                  <span className="min-w-0 truncate text-[14px] font-semibold opacity-90">{surnameOf(p)}</span>
                  <span className="font-score text-[20px] font-bold tnum">{odd(odds[s])}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full bg-amber-500" style={{ width: `${pa * 100}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[13px] font-semibold text-zinc-300 tnum"><span>{pct(pa)}</span><span>{pct(1 - pa)}</span></div>
        </div>
      )}

      {!(odds && pa != null) && st === 'pre' && (
        <button onClick={() => onOpen('odds')} title="Ver por qué todavía no hay cuotas"
          className="flex w-full cursor-pointer items-center justify-center px-4 py-3.5 text-[13px] text-zinc-400 transition hover:bg-white/[.04]">
          {cardNote(m.date, { sport: 'tennis', challenger: m.level === 'challenger', qualifying: /^previa/i.test(m.round || ''), doubles: !!m.doubles }, settings)}
        </button>
      )}

      {top && (
        <button onClick={() => onOpen('picks')} title="Ver todas las recomendaciones del partido"
          className="flex w-full cursor-pointer items-center gap-3 border-t border-white/[.08] px-4 py-3.5 text-left transition hover:bg-white/[.04]">
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-medium text-zinc-400">La mejor opción de Sharpex</span>
            <span className="block truncate text-[15px] font-bold text-zinc-50">{top.title}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-score text-[20px] font-extrabold leading-6 text-amber-400 tnum">{pct(top.p)}</span>
            <span className="block text-[11px] text-zinc-500 tnum">{odd(top.price)} · <BookTag name={top.book} size={11} className="align-middle" /></span>
          </span>
          <ChevronRight size={15} className="shrink-0 text-zinc-600" />
        </button>
      )}
      {chTop && (
        <button onClick={() => onOpen('picks')} title="Ver las recomendaciones del partido"
          className="flex w-full cursor-pointer items-center gap-3 border-t border-white/[.08] px-4 py-3.5 text-left transition hover:bg-white/[.04]">
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-medium text-zinc-400">Más probable · sin ventaja sobre la casa</span>
            <span className="block truncate text-[15px] font-bold text-zinc-50">Gana {chTop.jugador}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-score text-[20px] font-extrabold leading-6 text-amber-400 tnum">{pct(chTop.p)}</span>
            <span className="block text-[11px] text-zinc-500 tnum">{odd(chTop.cuota)} · {chTop.casa}</span>
          </span>
          <ChevronRight size={15} className="shrink-0 text-zinc-600" />
        </button>
      )}

      <div className="border-t border-white/[.08] p-3">
        <button onClick={() => onOpen()} className="flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] bg-white/[.07] text-[14px] font-semibold text-zinc-50 ring-1 ring-inset ring-white/[.08] transition hover:bg-white/[.11]">
          Ficha del partido<ChevronRight size={15} />
        </button>
      </div>
    </section>
  );
}

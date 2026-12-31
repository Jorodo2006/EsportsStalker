// Recomendaciones de tenis, como las del baloncesto: la más fiable y las demás por perfil de riesgo, con filtros por tipo de apuesta,
// partido o set suelto, cuota mínima y valor. Salen en la ficha de cada partido, en la pantalla de recomendaciones (las próximas 24 horas
// o el día que se elija) y, la más fiable de cada partido, en la banda de la lista. El cálculo está en el servicio
// (server/services/tennis/picks.js) y en lib/tennis-picks.ts; aquí se piden los datos y se enseña. Sólo la ATP y la WTA: los
// Challenger tienen su propio motor (servicio challenger).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useModelFocus } from '@/lib/use-model-focus';
import { useStarted } from '@/lib/use-started';
import { useQueries, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarX, ChevronRight } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { useMember } from './AuthGate';
import { cn, odd } from '@/lib/format';
import { targetOfMatch } from '@/lib/odds-targets';
import { RefreshOdds } from './RefreshOdds';
import type { SlipLive } from '@/lib/types';
import { MIN_PRICE, TENNIS_GROUPS, TENNIS_SCOPES, arrangeTennis, boardPicks, capOf, dayBest, hasValue, type TennisBoardPick, type TennisFilters, type TennisGroup, type TennisOrder, type TennisScope } from '@/lib/tennis-picks';
import type { TennisBoard, TennisBoardMatch, TennisForm, TennisFormContext, TennisMatch, TennisPick, TennisSurface, Tour } from '@/lib/types';
import { useMedia } from '@/lib/use-media';
import { AdSlot } from './AdSlot';
import { useTennisPhotos } from './Faces';
import type { TennisPhotoOf } from './TennisList';
import { TennisPickCard, TennisTopPick, type TennisCardPick } from './TennisPickCard';
import { Toggle, addDays, dayName, isoDay, today } from './sport';
import { Empty, ErrorBox, FoldOnPhone, Loading, Select } from './ui';
import { SaveStar } from './SavedPicks';
import { modeloOf, tennisFace, tennisPlanPick } from '@/lib/plan-sources';
import type { PlanPick } from '@/lib/plan';
import { TvBand, TvFrame, TvHeader, TvStat, TvTabs, panel, surname } from './viz';
import { PickWhy } from './PickWhy';
import { memberOnly } from './MemberOnly';
import { ChallengerBestRows, ChallengerBoard, challengerQuery, shownChallenger } from './ChallengerPicks';
import { BookSelect, FromAlert, PickAvatar, PickNums, PickOdd, PickOddText, PicksTitle, SMALL_LIST, TierTabs, p0, signed, type TierDef } from './PickParts';
import { bookQuery, usePickBook } from '@/lib/pick-book';
import type { PickBook } from '@/lib/basket-picks';
import { useAlertFocus } from '@/lib/alert-focus';
import { CircuitBadge, CircuitMark } from './tennis-logos';

const SURFACE: Record<TennisSurface, string> = { Hard: 'Pista dura', Clay: 'Tierra', Grass: 'Hierba' };
// Los filtros guardados antes del 31-12-2026 («tennis-picks») no valen: llevaban cuotas mínimas de 1,15 y el orden por probabilidad
const PREFS = 'tennis-picks-2';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch { return {}; } };
// Nada por debajo de 1,50 (MIN_PRICE de lib/tennis-picks.ts, decisión de Hugo)
const MIN_ODDS = [MIN_PRICE, 1.7, 1.85, 2, 2.5];
const STALE_MS = 6 * 3600e3;
const PAGE = 8;
const NEXT = 'next';
const ago = (ms: number) => { const m = Math.round(ms / 60e3); return m < 1 ? 'recién leídas' : m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`; };
const esTime = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
// La hora, y el día si no es hoy: en las próximas 24 horas entran partidos de mañana
const when = (iso: string) => { const d = dayName(isoDay(new Date(iso))); return d === 'Hoy' ? esTime(iso) : `${d.toLowerCase()}, ${esTime(iso)}`; };
const vs = (a: string, b: string) => `${surname(a)} - ${surname(b)}`;
const vsOf = (m: TennisMatch) => vs(m.a.name, m.b.name);
const tip = (p: TennisPick) => `${p.market}: ${p.selection}. Modelo ${p0(p.pModel)}, casa ${p0(p.pMarket)}. Fiabilidad ${p.rel.score}/100. Cuota justa ${odd(p.fair)}`;
const list = (names: string[], max = 5) => names.slice(0, max).join(', ') + (names.length > max ? ` y ${names.length - max} más` : '');

const restart = (e: unknown) => /No handler registered|is not a function/.test(String(e))
  ? <ErrorBox error="La app tiene que reiniciarse para ver las recomendaciones">Para <code>npm run dev</code> (Ctrl+C) y vuelve a lanzarlo.</ErrorBox>
  : <ErrorBox error={e} />;

const usePickAdd = () => {
  const { addToSlip } = useApp();
  return (p: TennisBoardPick) => {
    const m = p.match.m;
    const [key, out] = p.id.split('#');
    addToSlip({
      sport: 'tennis', status: 'pending', league: m.tournament, event: `${m.a.name} vs ${m.b.name}`, market: p.market, selection: p.selection, bookmaker: p.book, odds: p.price,
      // Con su ref sale en «Tus apuestas» y el servidor la resuelve sola
      ...(key && out ? { ref: { sport: 'tennis' as const, match: m.id, key, out, start: m.date, modelo: modeloOf(p, `${m.a.name} vs ${m.b.name}`, tennisFace(m, p)) }, live: { match: targetOfMatch(m).match, key, out } } : {})
    });
  };
};

// ---------- Datos ----------
// book: sólo con las cuotas de esa casa (filtro «Casa» de la pantalla Recomendaciones); sin él, la misma consulta que la lista de partidos
const boardQuery = (date: string, book: PickBook = 'all') => ({ queryKey: book === 'all' ? ['tennis', 'board', date] : ['tennis', 'board', date, book], queryFn: () => window.api.tennis.picksBoard(date, bookQuery(book)), staleTime: 60_000, refetchInterval: 3 * 60e3, retry: false });

// Circuito de un partido para el filtro. Los Challenger tienen sus recomendaciones aparte (motor de los Challenger, ChallengerBoard)
type Circuit = Tour | 'challenger';
const CIRCUITS: { value: Tour; label: string }[] = [{ value: 'atp', label: 'ATP' }, { value: 'wta', label: 'WTA' }];
const circuitOf = (m: TennisMatch): Circuit => m.tour;
const circuitOfId = (id: string): Circuit => (id.startsWith('wta:') ? 'wta' : 'atp');

// Los partidos sin empezar de las próximas 24 horas (por defecto: los de esta noche y los de mañana por la mañana van juntos) o de un día
export function useUpcomingTennis() {
  const days = useMemo(() => [0, 1, 2].map(n => addDays(today(), n)), []);
  const [range, setRange] = useState(NEXT);
  const [tour, setTour] = useState<'all' | Circuit>('all');
  const [matchId, setMatchId] = useState('');
  const [book] = usePickBook('tennis');
  const started = useStarted();
  const wanted = range === NEXT ? days.slice(0, 2) : [range];
  const qs = useQueries({ queries: wanted.map(d => boardQuery(d, book)) });
  const stamp = qs.map(q => q.dataUpdatedAt).join();

  const r = useMemo(() => {
    const limit = Date.now() + 24 * 3600e3;
    const inRange = (date: string) => range !== NEXT || +new Date(date) < limit;
    const all = qs.flatMap(q => q.data?.matches ?? []).filter(x => inRange(x.m.date));
    const tours: { value: Circuit; label: string }[] = [...CIRCUITS.filter(c => all.some(x => circuitOf(x.m) === c.value)), { value: 'challenger', label: 'Challenger' }];
    const byTour = all.filter(x => tour === 'all' || circuitOf(x.m) === tour).sort((a, b) => +new Date(a.m.date) - +new Date(b.m.date));
    const noOdds = matchId ? [] : qs.flatMap(q => q.data?.noOdds ?? []).filter(x => inRange(x.date) && (tour === 'all' || circuitOfId(x.id) === tour));
    return { tours, byTour, matches: byTour.filter(x => !matchId || x.m.id === matchId), noOdds };
  }, [stamp, range, tour, matchId, book]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = (x: { m: { id: string } }) => started.has(x.m.id);
  return {
    ...r, byTour: r.byTour.filter(x => !live(x)), matches: r.matches.filter(x => !live(x)), days, range, tour, matchId, book,
    loading: qs.some(q => q.isLoading), error: qs.find(q => q.error)?.error,
    pickRange: (v: string) => { setRange(v); setMatchId(''); },
    pickTour: (t: 'all' | Circuit) => { setTour(t); setMatchId(''); },
    pickMatch: setMatchId
  };
}

// En el filtro de circuito, cada uno con su logo: los de la ATP y la WTA ya son su nombre; el Challenger, su placa verde y el nombre
const tourTab = (c: Circuit) => (c === 'challenger' ? <><CircuitMark circuit="challenger" />Challenger</> : <CircuitMark circuit={c} className="h-2.5" />);

function RangeFilters({ u }: { u: ReturnType<typeof useUpcomingTennis> }) {
  const [book, setBook] = usePickBook('tennis');
  return (
    <div className={cn(panel, 'flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-2.5')}>
      <TvTabs value={u.range} onChange={u.pickRange} items={[{ value: NEXT, label: 'Próximas 24 h' }, ...u.days.map(d => ({ value: d, label: dayName(d) }))]} />
      <TvTabs value={u.tour} onChange={u.pickTour} items={[{ value: 'all' as const, label: 'Todos' }, ...u.tours.map(t => ({ value: t.value, label: tourTab(t.value), title: t.label }))]} />
      {u.tour !== 'challenger' && <Select aria-label="Partido" className="h-7 w-full text-xs sm:w-72 lg:h-7 lg:text-xs" value={u.matchId} onChange={e => u.pickMatch(e.target.value)}>
        <option value="">Todos los partidos con cuotas ({u.byTour.length})</option>
        {u.byTour.map(x => <option key={x.m.id} value={x.m.id}>{vsOf(x.m)}, {when(x.m.date)}</option>)}
      </Select>}
      {u.tour !== 'challenger' && <BookSelect value={book} onChange={setBook} />}
    </div>
  );
}

// ---------- Piezas ----------
// Las sencillas, para una lista corta de recomendaciones: las usan también el fútbol y las MMA (FootballPicks, MmaPicks)
export function ValueChip({ pick }: { pick: TennisPick }) {
  const good = hasValue(pick);
  return (
    <span title="Valor esperado por cada euro con esta probabilidad y esta cuota. Si es negativo, a la larga gana la casa."
      className={cn('font-score text-[12px] font-semibold tnum', good ? 'text-[var(--tv-mark)]' : 'text-zinc-400')}>{good ? 'Con valor ' : ''}{signed(pick.ev)}</span>
  );
}

// note: lo que va debajo (la noticia que puede cambiarla, NewsHint)
// save: la línea en la forma del plan, para la estrella de las favoritas (plan-sources.ts)
export function PickRow({ pick, onAdd, match, note, save }: { pick: TennisPick; onAdd: (p: TennisPick) => void; match?: SlipLive['match']; note?: ReactNode; save?: PlanPick }) {
  return (
    <div className="px-3 py-2 transition hover:bg-white/[.04]" title={`${pick.market}: ${pick.selection}. Modelo ${p0(pick.pModel)}, casa ${p0(pick.pMarket)}`}>
      <div className="text-[14px] font-semibold leading-[18px] text-zinc-50">{pick.title}</div>
      <div className="mt-1 flex items-center gap-2.5">
        <div className="line-clamp-2 min-w-0 flex-1 text-[11px] leading-[14px] text-zinc-400">{pick.why}</div>
        <PickNums p={pick.p} ev={pick.ev} good={hasValue(pick)} />
        {match && <RefreshOdds match={match} focus={pick.id.split('#')[0]} />}
        <PickOdd price={pick.price} book={pick.book} fair={pick.fair} onAdd={() => onAdd(pick)} />
        {save && <SaveStar pick={save} />}
      </div>
      {note && <div className="mt-1">{note}</div>}
      <div className="mt-1 h-[2px] bg-zinc-800"><div className="h-full bg-[var(--tv-mark)]" style={{ width: `${pick.p * 100}%` }} /></div>
    </div>
  );
}

// El partido (si hay varios, con el logo de su circuito: en la misma lista van la ATP y la WTA) y lo que le falta al modelo
function Context({ pick, oneMatch, why = true }: { pick: TennisBoardPick; oneMatch: boolean; why?: boolean }) {
  return <>
    {!oneMatch && <span className="text-zinc-200"><CircuitMark circuit={pick.match.m.tour} className="mr-1.5" />{vsOf(pick.match.m)}, {when(pick.match.m.date)}{why && ' · '}</span>}
    {why && pick.warn && <span className="text-amber-300">{pick.warn} · </span>}
  </>;
}

// La cara de la recomendación en una fila, como en el baloncesto: la foto del jugador de la apuesta con su bandera; en las del partido
// (totales), las dos banderas
const sideOf = (p: TennisPick) => p.side ?? (p.who === 'a' || p.who === 'b' ? p.who : null);
function TennisFace({ pick, photoOf }: { pick: TennisBoardPick; photoOf: TennisPhotoOf }) {
  const m = pick.match.m, side = sideOf(pick);
  return side ? <PickAvatar photo={photoOf({ tour: m.tour, name: m[side].name, id: m[side].id })} name={m[side].name} badge={m[side].flag} /> : <PickAvatar pair={[m.a.flag, m.b.flag]} />;
}
const usePhotos = (matches: TennisBoardMatch[]) => useTennisPhotos(matches.flatMap(({ m }) => [m.a, m.b].map(p => ({ tour: m.tour, name: p.name, id: p.id }))));

// Lo que pinta la tarjeta (TennisPickCard.tsx)
function cardOf(p: TennisBoardPick, photoOf: TennisPhotoOf): TennisCardPick {
  const m = p.match.m, face = (k: 'a' | 'b') => ({ name: m[k].name, photo: photoOf({ tour: m.tour, name: m[k].name, id: m[k].id }), flag: m[k].flag });
  return {
    circuit: m.level === 'challenger' ? 'challenger' : m.tour, surface: p.match.surface, a: face('a'), b: face('b'), side: sideOf(p),
    title: p.title, tip: tip(p), p: p.p, ev: p.ev, good: hasValue(p), price: p.price, book: p.book, fair: p.fair, rel: p.rel, why: p.why
  };
}

// Las tres listas por perfil de riesgo, en pestañas (TierTabs, como en el baloncesto). Los límites, en lib/tennis-picks.ts
type Tier = 'easy' | 'mid' | 'hard';
const TIERS: TierDef<Tier>[] = [
  { value: 'easy', label: 'Más fáciles', short: 'Fáciles', hint: 'Probabilidad de 55 % o más, con cuotas de 1,50 a 1,80 más o menos: salen más a menudo y pagan menos' },
  { value: 'mid', label: 'Equilibradas', short: 'Equilibradas', hint: 'Probabilidad de 42 a 55 %, con cuotas de 1,80 a 2,30 más o menos' },
  { value: 'hard', label: 'Más complicadas', short: 'Complicadas', hint: 'Probabilidad de menos de 42 %: pagan más y salen poco' }
];

// Las mejores del día: la apuesta arriba y el partido debajo, en dos líneas (en una sola fila el móvil cortaba las dos)
function BestRows({ best, photoOf, onOpen }: { best: TennisBoardPick[]; photoOf: TennisPhotoOf; onOpen?: (x: TennisBoardMatch) => void }) {
  return <>
    {best.map(p => (
      <button key={p.match.m.id} onClick={() => onOpen?.(p.match)} title={tip(p)} className="flex w-full cursor-pointer items-center gap-3 border-b border-zinc-800 px-4 py-2.5 text-left transition hover:bg-zinc-800/40">
        <TennisFace pick={p} photoOf={photoOf} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13px] font-semibold leading-[17px] text-zinc-50">{p.title}</span>
          <span className="block truncate text-xs text-zinc-500"><CircuitMark circuit={p.match.m.tour} className="mr-1.5 text-zinc-300" /><span className="tnum">{esTime(p.match.m.date)}</span> · {vsOf(p.match.m)}</span>
        </span>
        <PickNums p={p.p} ev={p.ev} good={hasValue(p)} />
        <PickOddText price={p.price} book={p.book} />
        <ChevronRight size={14} className="shrink-0 text-zinc-600" />
      </button>
    ))}
  </>;
}

const Note = ({ children }: { children: ReactNode }) => <div className="flex items-start gap-2 text-xs text-amber-300"><AlertTriangle size={12} className="mt-0.5 shrink-0" /><span>{children}</span></div>;

// La cabecera de un partido solo: quién gana según el modelo, las casas y la mezcla, y los juegos que se esperan
function MatchStats({ x }: { x: TennisBoardMatch }) {
  const s = x.summary, m = x.m, aFav = s.pFinal >= 0.5;
  const fav = aFav ? m.a : m.b, side = (v: number) => (aFav ? v : 1 - v);
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:gap-y-1">
      <TvStat label={`Gana ${surname(fav.name)}`} value={p0(side(s.pFinal))} sub="estimación final" />
      <TvStat label="Modelo" value={p0(side(s.pModel))} sub="sin mirar cuotas" title={`Elo y estadísticas: ${p0(s.pElo)} y ${p0(s.pStats)} para ${m.a.name}`} />
      {s.pMarket != null && <TvStat label="Casas" value={p0(side(s.pMarket))} sub="sin su margen" />}
      <TvStat label="Juegos" value={s.expectedGames.toFixed(1).replace('.', ',')} sub="esperados" />
    </div>
  );
}

// Cómo llegan los dos al partido (TennisMyLife): forma, racha, horas en pista, superficie y cara a cara. Va encima del tablero de un
// partido, como el contexto del analizador del baloncesto
const SURF_ES: Record<TennisSurface, string> = { Hard: 'pista dura', Clay: 'tierra', Grass: 'hierba' };
function Arrival({ c, m }: { c: TennisFormContext; m: TennisMatch }) {
  const wl = (r: { won: number; lost: number } | null) => (r && r.won + r.lost ? `${r.won}-${r.lost}` : '–');
  const h = (v: number) => (v ? `${v.toFixed(1).replace('.', ',')} h` : '–');
  const rows: [string, (f: TennisForm) => string][] = [
    ['Últimos 10', f => wl(f.last10)],
    ['Racha', f => (f.streak ? `${f.streak.n} ${f.streak.win ? 'ganados' : 'perdidos'}` : '–')],
    ['Últimas 4 semanas', f => wl(f.weeks4)],
    ['Horas en pista (2 semanas)', f => `${h(f.hours14)}${f.matches14 ? ` · ${f.matches14} partidos` : ''}`],
    ...(c.surface ? [[`En ${SURF_ES[c.surface]}, este año`, (f: TennisForm) => wl(f.surface)] as [string, (f: TennisForm) => string]] : [])
  ];
  return (
    <div className="overflow-x-auto border-b border-zinc-800">
      <table className="w-full min-w-[360px] text-[13px]">
        <thead className="bg-zinc-900/60"><tr><th className="px-4 py-2 text-left text-xs font-medium text-zinc-400">Cómo llegan</th><th className="px-3 py-2 text-right text-xs font-medium text-zinc-300">{surname(m.a.name)}</th><th className="px-4 py-2 text-right text-xs font-medium text-zinc-300">{surname(m.b.name)}</th></tr></thead>
        <tbody className="divide-y divide-zinc-800/60">
          {rows.map(([l, f]) => <tr key={l}><td className="px-4 py-1.5 text-zinc-400">{l}</td><td className="px-3 py-1.5 text-right tnum text-zinc-100">{f(c.a)}</td><td className="px-4 py-1.5 text-right tnum text-zinc-100">{f(c.b)}</td></tr>)}
          {c.h2h.a + c.h2h.b > 0 && <tr><td className="px-4 py-1.5 text-zinc-400">Cara a cara</td><td colSpan={2} className="px-4 py-1.5 text-right tnum text-zinc-100">{c.h2h.a}-{c.h2h.b}</td></tr>}
        </tbody>
      </table>
      <p className="px-4 py-1.5 text-[11px] text-zinc-500">De TennisMyLife, con días de retraso. Haber jugado muchas horas en el torneo anterior es, en el histórico, estar en forma: el modelo lo suma.</p>
    </div>
  );
}

// ---------- Tablero ----------
// matches: un partido (pestaña de su ficha) o varios (pantalla de recomendaciones). onOpen: abrir el partido de una recomendación.
// Como el del baloncesto (desde el 31-12-2026): la mejor opción en grande y las tres listas en tarjetas, a todo el ancho
// book: la casa del filtro «Casa» con la que se han calculado (pantalla Recomendaciones)
// circuit 'challenger': las de los Challenger que calcula este modelo (sets, total de juegos y hándicap; el ganador es de su motor)
export function TennisPicksBoard({ matches, noOdds = [], onOpen, book = 'all', circuit }: {
  matches: TennisBoardMatch[]; noOdds?: TennisBoard['noOdds']; onOpen?: (x: TennisBoardMatch) => void; book?: PickBook; circuit?: 'challenger';
}) {
  const one = matches.length === 1 && !noOdds.length ? matches[0] : null;
  const oneMatch = !!one;
  const prefs = useMemo(loadPrefs, []);
  const [group, setGroup] = useState<TennisGroup | 'all'>(TENNIS_GROUPS.some(g => g.value === prefs.group) ? prefs.group : 'all');
  const [scope, setScope] = useState<TennisScope>(TENNIS_SCOPES.some(s => s.value === prefs.scope) ? prefs.scope : 'all');
  const [order, setOrder] = useState<TennisOrder>(prefs.order === 'p' ? 'p' : 'value');
  const [minOdds, setMinOdds] = useState<number>(MIN_ODDS.includes(prefs.minOdds) ? prefs.minOdds : MIN_PRICE);
  const [onlyValue, setOnlyValue] = useState<boolean>(prefs.onlyValue === true);
  useEffect(() => { try { localStorage.setItem(PREFS, JSON.stringify({ group, scope, order, minOdds, onlyValue })); } catch { /* sin almacenamiento */ } }, [group, scope, order, minOdds, onlyValue]);

  const add = usePickAdd();
  const photoOf = usePhotos(matches);
  const all = useMemo(() => matches.flatMap(boardPicks), [matches]);
  const filters: TennisFilters = { group, scope, order, minOdds, onlyValue };
  const focus = useModelFocus();
  const A = useMemo(() => arrangeTennis(all, filters, oneMatch, focus), [all, group, scope, order, minOdds, onlyValue, oneMatch, focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const youngest = matches.length ? Math.min(...matches.map(x => x.oddsAge)) : null;
  // Con varios partidos, la cabecera dice de qué circuitos son, con sus logos, como la de los Challenger debajo (ChallengerBoard):
  // antes las dos se llamaban casi igual y no se veía dónde acababa una y empezaba la otra
  const tours = (['atp', 'wta'] as const).filter(t => matches.some(x => x.m.tour === t));
  const heading = circuit ? 'Challenger · sets, juegos y hándicap' : tours.length === 1 ? tours[0].toUpperCase() : 'ATP y WTA';
  const sub = one
    ? [one.surface ? SURFACE[one.surface] : 'Superficie sin confirmar', one.indoor ? 'bajo techo' : '', `al mejor de ${one.bestOf}`, `cuotas ${ago(one.oddsAge)}`].filter(Boolean).join(' · ')
    : [`${matches.length} de ${matches.length + noOdds.length} partidos con cuotas${book !== 'all' ? ` de ${book}` : ''}`, youngest != null ? `cuotas ${ago(youngest)}` : ''].filter(Boolean).join(' · ');
  const stale = matches.filter(x => x.oddsAge > STALE_MS);
  const notes = one ? one.warnings : [
    ...(noOdds.length ? [`Sin cuotas todavía: ${list(noOdds.map(x => vs(x.a, x.b)))}. El lector las trae solo unas horas antes de cada partido.`] : []),
    ...(stale.length ? [`Cuotas de hace más de 6 h en ${list(stale.map(x => vsOf(x.m)))}: actualízalas antes de apostar.`] : []),
    // Fuera de temporada (diciembre) o con un solo torneo, que no parezca que el modelo no encuentra nada
    ...(matches.length && matches.length <= 8 ? [`Hoy hay pocos partidos ${circuit ? 'de Challenger' : 'de ATP y WTA'} con cuotas (${matches.length}): por eso salen menos que en baloncesto. Con tan pocos, cada lista enseña hasta ${capOf(matches.length)} de cada partido.`] : [])
  ];
  // Sin ninguna en este partido, lo normal es que el modelo y las casas no se pongan de acuerdo sobre quién gana
  const gap = one && one.summary.pMarket != null ? Math.abs(one.summary.pModel - one.summary.pMarket) : 0;
  const toolsOf = (p: TennisBoardPick, className?: string) => <RefreshOdds match={targetOfMatch(p.match.m).match} focus={p.id.split('#')[0]} className={className} />;
  const open = (p: TennisBoardPick) => onOpen && (() => onOpen(p.match));
  // En la tarjeta, la hora y el rival (el circuito ya lo dice su color); en la ficha de un partido, el mercado
  const card = (p: TennisBoardPick) => (
    <TennisPickCard x={cardOf(p, photoOf)} onAdd={() => add(p)} onOpen={open(p)} tools={toolsOf(p, 'h-10 w-7')} save={tennisPlanPick(p.match.m, p)}
      context={oneMatch ? p.market : sideOf(p) ? `${esTime(p.match.m.date)} · contra ${surname(p.match.m[sideOf(p) === 'a' ? 'b' : 'a'].name)}` : when(p.match.m.date)}
      note={p.warn && <p className="text-amber-300">{p.warn}</p>} />
  );
  const noTop = (
    <p className="px-4 py-3 text-[13px] text-zinc-300">
      {!all.length
        ? (one && gap >= 0.1 ? `Ninguna llega al nivel en este partido: el modelo y las casas no coinciden en quién gana (${p0(one.summary.pModel)} y ${p0(one.summary.pMarket!)} para ${surname(one.m.a.name)}), y con esa diferencia no hay en qué fiarse.` : 'Las casas todavía no tienen líneas que el modelo sepa calcular, o ninguna llega al nivel.')
        : 'Ninguna llega al nivel con estos filtros: hace falta un valor de +2 % o más o, si no, que sea probable (55 % o más), de fiar y casi sin margen de la casa. Abajo tienes las que más se acercan.'}
    </p>
  );

  const filtersPanel = (
    <FoldOnPhone always label="Más filtros" remember="tennis-picks-more" summary={[TENNIS_GROUPS.find(g => g.value === group)?.label, TENNIS_SCOPES.find(s => s.value === scope && s.value !== 'all')?.label, order === 'value' ? 'por valor' : '', onlyValue && 'con valor', `cuota ≥ ${odd(minOdds).replace('.', ',')}`].filter(Boolean).join(' · ')}>
      <div className={cn(panel, 'flex flex-col gap-2.5 px-3.5 py-2.5')}>
        <TvTabs value={group} onChange={setGroup} items={TENNIS_GROUPS.map(g => ({ ...g, disabled: g.value !== 'all' && g.value !== group && !all.some(x => x.group === g.value), title: g.value !== 'all' && !all.some(x => x.group === g.value) ? 'Las casas no dan este mercado en estos partidos' : g.title }))} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-zinc-400">
          <TvTabs value={scope} onChange={setScope} items={TENNIS_SCOPES} />
          <label className="flex items-center gap-2" title="Dentro de cada lista: primero lo más probable o primero lo que más valor tiene">Ordenar
            <Select className="h-7 w-40 text-xs lg:h-7 lg:text-xs" value={order} onChange={e => setOrder(e.target.value === 'value' ? 'value' : 'p')}>
              <option value="value">Por valor</option><option value="p">Por probabilidad</option>
            </Select>
          </label>
          <label className="flex items-center gap-2" title="Fuera lo que paga menos. Por debajo de 1,50 no se recomienda nada">Cuota mínima
            <Select className="h-7 w-24 text-xs lg:h-7 lg:text-xs" value={minOdds} onChange={e => setMinOdds(Number(e.target.value))}>{MIN_ODDS.map(m => <option key={m} value={m}>{odd(m).replace('.', ',')}</option>)}</Select>
          </label>
          <span title="Valor esperado de 2 % o más y fiabilidad de 55 o más"><Toggle on={onlyValue} onChange={setOnlyValue} label="Sólo con valor" /></span>
        </div>
      </div>
    </FoldOnPhone>
  );

  const main = (
      <TvFrame>
        {one?.context && <Arrival c={one.context} m={one.m} />}
        <TvHeader title={<PicksTitle>{one ? (circuit ? 'Sets, juegos y hándicap' : 'Recomendaciones') : heading}</PicksTitle>} sub={sub}
          media={!one && <span className="flex shrink-0 gap-1.5">{(circuit ? (['challenger'] as const) : tours).map(t => <CircuitBadge key={t} circuit={t} />)}</span>}>
          {one ? <MatchStats x={one} /> : (
            <>
            <p className="w-full text-xs text-zinc-400 sm:hidden">{A.count} opciones · {A.withValue} con valor</p>
            <div className="hidden sm:flex sm:flex-wrap sm:gap-x-3 sm:gap-y-1">
              <TvStat label="Opciones" value={A.count} sub={`de ${matches.reduce((t, x) => t + x.considered, 0)} líneas`} title="Las que pasan los filtros, de todas las líneas de las casas que el modelo sabe calcular" />
              <TvStat label="Con valor" value={A.withValue} sub="valor 2 % o más" title="Valor esperado de 2 % o más y fiabilidad de 55 o más" />
              {A.bestEv != null && <TvStat label="Mejor valor" value={signed(A.bestEv)} sub="por euro" />}
            </div>
            </>
          )}
        </TvHeader>

        <TvBand>{A.top && A.topBy === 'reliability' ? 'La más fiable' : 'La mejor opción'}</TvBand>
        {A.top ? (
          <TennisTopPick x={cardOf(A.top, photoOf)} onAdd={() => add(A.top!)} onOpen={open(A.top)} tools={toolsOf(A.top)} save={tennisPlanPick(A.top.match.m, A.top)}
            sub={<Context pick={A.top} oneMatch={oneMatch} />} last10={sideOf(A.top) ? A.top.match.context?.[sideOf(A.top)!].last10 : null}
            below={<><PickWhy p={A.top.p} ev={A.top.ev} rel={A.top.rel.score} by={A.topBy} className="px-1" />{A.top.story && <p className="hidden px-1 text-xs leading-[17px] text-zinc-400 sm:block">{A.top.story}</p>}</>} />
        ) : noTop}

        <TierTabs tiers={TIERS} lists={{ easy: A.easy, mid: A.mid, hard: A.hard }} remember="tennis-picks-tier" page={PAGE} cards={SMALL_LIST} empty="Ninguna que merezca la pena con estos filtros."
          keyOf={p => `${p.match.m.id}:${p.id}`} row={card} />

        {!!notes.length && <div className="flex flex-col gap-1 border-t border-zinc-800 px-3 py-1.5">{notes.map(n => <Note key={n}>{n}</Note>)}</div>}
        <p className="border-t border-zinc-800 px-3 py-1.5 text-[11px] text-zinc-400">
          Es una estimación, no una garantía: mezcla el modelo con las casas y las casas pesan más. El modelo cuenta con todos los niveles (circuito, Challenger, previas e ITF) y está probado con unos 10.500 partidos de la ATP y la WTA de 2025 y 2026: cuando dice 75 %, se cumple cerca del 75 %. El primer juego al saque, los primeros juegos y el primer break no se pueden comprobar así y cuentan menos en la fiabilidad. No se recomienda nada que pague menos de 1,50. Todavía no hay cuotas guardadas suficientes para saber si a la larga da dinero: se están guardando todas para medirlo.
        </p>
      </TvFrame>
  );

  return <div className="flex flex-col gap-2.5">{filtersPanel}{main}</div>;
}

// ---------- Challenger: sets, total de juegos y hándicap ----------
// Del modelo de tenis con los datos de los Challenger (challengerBoardOf del servicio tennis); el ganador lo recomienda su motor aparte
// (ChallengerBoard, ChallengerPicksPanel). days: los de la pantalla; id: sólo ese partido (su pestaña Recomendaciones)
export function ChallengerMarkets({ days, until, id, onOpen }: { days: string[]; until?: number; id?: string; onOpen?: (x: TennisBoardMatch) => void }) {
  const started = useStarted();
  const member = useMember(); // piden cuenta, como el resto de recomendaciones (la pestaña del partido la ve también quien no la tiene)
  const qs = useQueries({ queries: days.map(d => ({ enabled: member, queryKey: ['tennis', 'board', d, 'challenger'], queryFn: () => window.api.tennis.picksBoard(d, undefined, 'challenger'), staleTime: 60_000, refetchInterval: 3 * 60e3, retry: false })) });
  const stamp = qs.map(q => q.dataUpdatedAt).join();
  const matches = useMemo(() => qs.flatMap(q => q.data?.matches ?? []).filter(x => (!id || x.m.id === id) && (!until || +new Date(x.m.date) <= until)), [stamp, id, until]); // eslint-disable-line react-hooks/exhaustive-deps
  if (qs.some(q => q.isLoading)) return <Loading label="Calculando sets, juegos y hándicap…" />;
  const pending = matches.filter(x => !started.has(x.m.id));
  if (!pending.length) return null;
  return <TennisPicksBoard matches={pending} circuit="challenger" onOpen={id ? undefined : onOpen} />;
}

// ---------- Pantallas ----------
// Pestaña Recomendaciones de la ficha de un partido
function TennisPicksPanelInner({ m, date, onOdds }: { m: TennisMatch; date: string; onOdds: () => void }) {
  const q = useQuery({ queryKey: ['tennis', 'picks', m.id], queryFn: () => window.api.tennis.picks(date, m.id), enabled: m.state === 'pre', refetchInterval: 60_000, retry: false });
  const af = useAlertFocus(m.id);
  const add = usePickAdd();
  const r = q.data;
  const matches = useMemo(() => (r?.ready ? [{ ...r, m, day: date }] : []), [r, m, date]);
  if (m.state !== 'pre') return <Empty>Las recomendaciones son para antes de empezar: el modelo no sigue el marcador en directo.</Empty>;
  if (q.isLoading) return <Loading label="Calculando las recomendaciones…" />;
  if (q.error) return restart(q.error);
  if (!r?.ready) {
    return r?.reason === 'noodds'
      ? <div className="flex flex-col items-center gap-2"><Empty>Todavía no hay cuotas de este partido, y sin ellas no se puede recomendar nada.</Empty><button onClick={onOdds} className="cursor-pointer text-[13px] text-amber-400 hover:underline">Ir a Cuotas y actualizarlas</button></div>
      : <Empty>Las recomendaciones son para antes de empezar: el modelo no sigue el marcador en directo.</Empty>;
  }
  const hit = af ? matches.flatMap(boardPicks).find(p => p.id === `${af.key}#${af.out}`) : null;
  if (!hit) return <TennisPicksBoard matches={matches} />;
  return (
    <div className="flex flex-col gap-2.5">
      <TvFrame><FromAlert via={af?.via}><PickRow pick={hit} onAdd={() => add(hit)} match={targetOfMatch(m).match} save={tennisPlanPick(m, hit)} /></FromAlert></TvFrame>
      <TennisPicksBoard matches={matches} />
    </div>
  );
}

// Pantalla Recomendaciones: todos los partidos con cuotas de las próximas 24 horas o del día que se elija
// onOpenChallenger: abrir un Challenger por su id y su día (sus recomendaciones no son del tablero)
function TennisPicksPageInner({ onOpen, onOpenChallenger }: { onOpen: (x: TennisBoardMatch) => void; onOpenChallenger: (id: string, day: string) => void }) {
  const u = useUpcomingTennis();
  const ad = useMedia('(min-width: 1280px) and (max-width: 1399px)'); // más ancho, ya hay anuncios en la columna del cupón (App.tsx)
  const chDays = u.range === NEXT ? u.days.slice(0, 2) : [u.range];
  const until = useMemo(() => (u.range === NEXT ? Date.now() + 24 * 3600e3 : undefined), [u.range]);
  const challengers = (u.tour === 'all' || u.tour === 'challenger') && !u.matchId && <><ChallengerBoard days={chDays} until={until} onOpen={onOpenChallenger} /><ChallengerMarkets days={chDays} until={until} onOpen={x => onOpenChallenger(x.m.id, x.day)} /></>;
  if (u.tour === 'challenger') return <div className="flex flex-col gap-2.5"><RangeFilters u={u} />{challengers}</div>;
  return (
    <div className="flex flex-col gap-2.5">
      <RangeFilters u={u} />
      {u.loading ? <Loading label="Calculando las recomendaciones…" /> : u.error ? restart(u.error) : !u.matches.length
        ? <Empty icon={<CalendarX size={26} />}>{u.noOdds.length && u.book !== 'all'
          ? `${u.book} no tiene cuotas de estos partidos (${list(u.noOdds.map(x => vs(x.a, x.b)), 3)}). Elige «Todas» en Casa para ver las de las demás casas.`
          : u.noOdds.length
          ? `Todavía no hay cuotas de estos partidos (${list(u.noOdds.map(x => vs(x.a, x.b)), 3)}), y sin ellas no se puede recomendar nada. El lector las trae solo unas horas antes de cada partido.`
          : 'No quedan partidos de la ATP ni de la WTA por empezar en ese intervalo. Prueba con otro día.'}</Empty>
        : <TennisPicksBoard matches={u.matches} noOdds={u.noOdds} onOpen={onOpen} book={u.book} />}
      {challengers}
      {ad && <AdSlot size="rect" />}
    </div>
  );
}

// La mejor de cada partido del día, en la lista de partidos
function TennisDayPicksInner({ date, onOpen, onAll, onOpenChallenger }: { date: string; onOpen: (x: TennisBoardMatch) => void; onAll: () => void; onOpenChallenger: (id: string, day: string) => void }) {
  const q = useQuery({ ...boardQuery(date), enabled: date >= today() });
  const minOdds = useMemo(() => { const m = loadPrefs().minOdds; return MIN_ODDS.includes(m) ? m : MIN_PRICE; }, []);
  const started = useStarted();
  const matches = useMemo(() => (q.data?.matches ?? []).filter(x => !started.has(x.m.id)), [q.data, started.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const photoOf = usePhotos(matches);
  const focus = useModelFocus();
  const best = useMemo(() => dayBest(matches, minOdds, 4, focus), [matches, minOdds, focus]);
  const ch = useQuery(challengerQuery(date));
  const chCount = (ch.data?.partidos ?? []).reduce((t, m) => t + m.picks.filter(p => shownChallenger(p) && p.tipo === 'probabilidad').length, 0);
  if (!best.length && !chCount) return null;
  return (
    <TvFrame>
      <TvBand>Las mejores del día</TvBand>
      {best.length ? <BestRows best={best} photoOf={photoOf} onOpen={onOpen} /> : <p className="border-b border-zinc-800 px-4 py-2.5 text-[13px] text-zinc-400">De la ATP y la WTA, ninguna {matches.length ? 'que merezca la pena con las cuotas de ahora' : 'todavía: sin cuotas no se puede recomendar nada'}.</p>}
      <ChallengerBestRows date={date} onOpen={onOpenChallenger} />
      <button onClick={onAll} className="w-full cursor-pointer py-2 text-xs text-zinc-400 transition hover:text-zinc-100">Ver todas las recomendaciones</button>
    </TvFrame>
  );
}

// Sin cuenta, en su lugar sale cómo conseguirlas (las recomendaciones piden cuenta: gateway/public.js)
export const TennisPicksPanel = memberOnly(TennisPicksPanelInner, 'las recomendaciones del modelo');
export const TennisPicksPage = memberOnly(TennisPicksPageInner, 'las recomendaciones del modelo');
export const TennisDayPicks = memberOnly(TennisDayPicksInner, 'las recomendaciones del modelo', true);

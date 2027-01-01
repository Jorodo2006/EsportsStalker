// Esports · Partidos (LoL, CS2, Valorant y Dota 2): misma estructura que el baloncesto y el tenis.
// LoL viene de lolesports; los otros tres, de Liquipedia (una sola página de partidos por juego, sin días anteriores ni siguientes). Título, tira de días, filtro por estado, cuotas de
// ganador opcionales y los partidos de cada liga en tarjetas grandes con el tema del juego (EsportsBoard), primero los que están en juego.
// Al abrir uno se ve su ficha completa (marcador, cuotas y partida en vivo).
import { useCardOdd, useSlipSides } from '@/lib/card-odds';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { sectionId, useApp, useLostMatch, useRefreshMs, useRouteDay, useRouteMatch, useSections } from '@/lib/app-context';
import { cn, odd } from '@/lib/format';
import type { EsportGame, MatchEvent } from '@/lib/types';
import { GAMES, GAME_NAME, gameOfId, leagueTag } from '@/lib/esports';
import { PediaAge } from '@/components/PediaAge';
import { PediaCredit } from '@/components/PediaCredit';
import { GameIcon } from '@/components/GameIcon';
import { useUser } from '@/components/AuthGate';
import { DayStrip, MatchesTitle, OddsLegend, NoGames, StateFilterBar, Toggle, SheetScroll, isoDay, noGamesText, today, type MatchState, type StateFilter } from '@/components/sport';
import { Button, ErrorBox, Select, seg, segWrap } from '@/components/ui';
import { lazyPage } from '@/lib/lazy-page';
import { GamesSkeleton, MatchSkeleton } from '@/components/Skeletons';
import { FavoritesStrip } from '@/components/Favorites';
import { BarraApuestas } from '@/components/BarraApuestas';
import { cardNote } from '@/lib/odds-window';
import { EsportsBoard, EsportsLeague, esTag } from '@/components/EsportsBoard';
import './basket/moderno.css';

// La región en minúsculas normales («INTERNACIONAL» → «Internacional»); las siglas («EMEA») se quedan
const regionEs = (r?: string) => (r && r.length > 4 && r === r.toUpperCase() ? r.charAt(0) + r.slice(1).toLowerCase() : r || '');

const stateOf = (m: MatchEvent): MatchState => (m.state === 'inProgress' ? 'live' : m.state === 'completed' ? 'post' : 'pre');
const dayOf = (m: MatchEvent) => isoDay(new Date(m.startTime));
const fmtHour = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

function loadPref<T>(key: string, def: T): T { try { const v = localStorage.getItem(key); return v == null ? def : JSON.parse(v); } catch { return def; } }
function savePref(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }

// La ficha va en su trozo; se adelanta con la lista ya a la vista
const MatchDetail = lazyPage(() => import('./MatchDetail'));

export default function MatchesView() {
  useEffect(() => { const t = setTimeout(MatchDetail.preload, 1500); return () => clearTimeout(t); }, []);
  const { settings, saveSettings, openMatch: opened, setOpenMatch } = useApp();
  const addOdd = useCardOdd(), slipSides = useSlipSides('lol');
  const refreshMs = useRefreshMs();
  const [page, setPage] = useState<string | null>(null);
  const [date, setDate] = useRouteDay();
  // El partido abierto va en la dirección (/lol/partido/<id>); si se entra por un enlace o al recargar, el contexto no lo
  // tiene entero y se busca en el calendario cargado
  const openId = useRouteMatch('lol');
  const [filter, setFilter] = useState<StateFilter>('all');
  const [showOdds, setShowOdds] = useState(() => loadPref('lol-odds', true));
  const [closed, setClosed] = useState<string[]>(() => loadPref('lol-closed', []));
  const isAdmin = !!useUser().data?.isAdmin;
  // El juego elegido (se recuerda); un partido abierto por su dirección manda: su identificador lleva el juego
  const [picked, setPicked] = useState<EsportGame>(() => { const g = loadPref<string>('esport-game', 'lol'); return (GAMES as string[]).includes(g) ? g as EsportGame : 'lol'; });
  const game: EsportGame = openId ? gameOfId(openId) : picked;
  const other = game !== 'lol';
  // En LoL, la liga favorita es un ajuste de la cuenta; en los otros juegos (los torneos cambian cada semana) se recuerda en el navegador
  const [otherLeague, setOtherLeague] = useState<string>(() => loadPref(`esport-league-${picked}`, ''));
  const league = other ? otherLeague : settings?.favoriteLeagues?.[0] || '';
  const chooseGame = (g: EsportGame) => { setPicked(g); savePref('esport-game', g); setPage(null); setFilter('all'); setOtherLeague(loadPref(`esport-league-${g}`, '')); };
  const chooseLeague = (id: string) => {
    setPage(null);
    if (other) { setOtherLeague(id); savePref(`esport-league-${game}`, id); } else saveSettings({ favoriteLeagues: id ? [id] : [] });
  };
  // Las consultas de LoL conservan sus claves de siempre (otras pantallas las comparten)
  const gk = other ? [game] : [];
  const leagues = useQuery({ queryKey: ['leagues', ...gk], queryFn: () => window.api.esports.leagues(game), staleTime: other ? 5 * 60e3 : 6 * 3600e3, retry: !other });
  const live = useQuery({ queryKey: ['live', ...gk], queryFn: () => window.api.esports.live(game), refetchInterval: refreshMs, retry: !other });
  const schedule = useQuery({
    queryKey: ['schedule', ...gk, league, page],
    queryFn: () => window.api.esports.schedule({ leagueIds: league ? [league] : [], pageToken: page, game }),
    // Liquipedia se lee cada 10 min (3 con partidos en juego) y una lectura nueva puede tardar: lo de antes se enseña mientras llega lo nuevo
    refetchInterval: other ? 2 * 60e3 : false, retry: !other
  });

  // Calendario cargado + los que están en juego (pueden no estar en la página)
  const events = useMemo(() => {
    const map = new Map<string, MatchEvent>();
    for (const e of [...(schedule.data?.events ?? []), ...(live.data ?? [])]) if (e.teams.length === 2) map.set(e.id, e);
    return [...map.values()].sort((a, b) => +new Date(a.startTime) - +new Date(b.startTime));
  }, [schedule.data, live.data]);
  const counts = useMemo(() => {
    const out: Record<string, { total: number; live: number }> = {};
    for (const e of events) { const d = (out[dayOf(e)] ??= { total: 0, live: 0 }); d.total++; if (e.state === 'inProgress') d.live++; }
    return out;
  }, [events]);
  const ofDay = events.filter(e => dayOf(e) === date);
  const shown = ofDay.filter(e => filter === 'all' || stateOf(e) === filter);
  // Por liga, con los que están en juego primero dentro de la suya, y primero las ligas con alguno en juego
  const liveNow = shown.filter(e => e.state === 'inProgress');
  const byLeague = useMemo(() => {
    const m = new Map<string, MatchEvent[]>();
    const live = (e: MatchEvent) => Number(e.state === 'inProgress');
    for (const e of shown) m.set(e.league, [...(m.get(e.league) ?? []), e]);
    return [...m.entries()].map(([k, l]) => [k, l.slice().sort((x, y) => live(y) - live(x) || +new Date(x.startTime) - +new Date(y.startTime))] as const)
      .sort((x, y) => live(y[1][0]) - live(x[1][0]));
  }, [shown]);

  // Sólo los que no han empezado: en juego, las cuotas guardadas son de antes (lib/in-play.ts)
  const pending = useMemo(() => ofDay.filter(e => e.state === 'unstarted').map(e => ({ id: e.id, a: e.teams[0], b: e.teams[1], start: e.startTime, ...(e.game ? { game: e.game } : {}) })), [ofDay]);
  const board = useQuery({
    queryKey: ['board', pending.map(e => e.id).join()], queryFn: () => window.api.odds.board(pending),
    enabled: showOdds && pending.length > 0, refetchInterval: 60_000
  });

  const openMatch = opened ?? (openId ? events.find(e => e.id === openId) ?? null : null);
  useSections(openId ? [] : [
    ...(liveNow.length ? [{ id: 'comp-en-directo', label: 'En directo', count: liveNow.length, live: liveNow.length }] : []),
    ...byLeague.map(([name, list]) => ({ id: sectionId(name), label: name, count: list.length, live: list.filter(e => e.state === 'inProgress').length }))
  ]);
  useLostMatch(!!openId && !openMatch && schedule.isSuccess && !live.isLoading);

  if (openMatch) return <Suspense fallback={<MatchSkeleton app="lol"><SheetScroll /></MatchSkeleton>}><MatchDetail match={openMatch} onClose={() => setOpenMatch(null)} /></Suspense>;
  if (openId) return <MatchSkeleton app="lol" />;

  const stateCounts = { all: ofDay.length, live: ofDay.filter(e => e.state === 'inProgress').length, pre: ofDay.filter(e => e.state === 'unstarted').length, post: ofDay.filter(e => e.state === 'completed').length };
  const loaded = Object.keys(counts).sort();
  const outside = !!loaded.length && (date < loaded[0] || date > loaded[loaded.length - 1]);
  // El próximo día con partidos de lo que ya está cargado, para la lista vacía
  const nd = loaded.find(d => d > date && counts[d].total > 0);
  const nextDay = nd ? { day: nd, count: counts[nd].total } : null;
  const toggle = (name: string) => { const n = closed.includes(name) ? closed.filter(x => x !== name) : [...closed, name]; setClosed(n); savePref('lol-closed', n); };
  const firstLive = liveNow[0]?.id;
  const addFor = (m: MatchEvent, s: 'a' | 'b') => addOdd({ id: m.id, done: false, sport: 'lol', league: leagueTag(m), event: `${m.teams[0].code || m.teams[0].name} vs ${m.teams[1].code || m.teams[1].name}`, match: { a: m.teams[0], b: m.teams[1], start: m.startTime, sport: 'lol', ...(m.game ? { game: m.game } : {}) } }, s);
  // La tarjeta (abre el partido) y, antes de empezar, las cuotas del ganador o desde cuándo las habrá. Las lecturas programadas son de LoL y de los
  // torneos principales de los otros juegos: en el resto, las cuotas salen al abrir el partido y pulsar «Actualizar cuotas»
  const cell = (m: MatchEvent, i: number) => {
    const [a, b] = m.teams, pre = m.state === 'unstarted';
    const o = showOdds && pre ? board.data?.[m.id] ?? null : null;
    const note = showOdds && pre && board.data && !o ? (m.game ? 'Cuotas al abrir el partido' : cardNote(m.startTime, { sport: 'lol' }, settings)) : null;
    const inSlip = slipSides(m.id), best = o ? Math.min(o.a || 99, o.b || 99) : 0;
    const score = pre ? '' : `, ${a.wins ?? 0} a ${b.wins ?? 0}`;
    return (
      <div key={m.id} id={m.id === firstLive ? 'comp-en-directo' : undefined} className="ec-cel scroll-mt-4">
        <button type="button" data-partido onClick={() => setOpenMatch(m)} aria-label={`${a.name} contra ${b.name}${score}, ${pre ? fmtHour(m.startTime) : m.state === 'inProgress' ? 'en juego' : 'final'}`}>
          <EsportsBoard m={m} eager={i < 4} />
        </button>
        {o ? (
          <div className="ec-cu">
            {(['a', 'b'] as const).map((side, k) => {
              const t = m.teams[k], v = o[side], on = inSlip.includes(side);
              return <button key={side} type="button" disabled={!v} onClick={() => addFor(m, side)} aria-pressed={on} aria-label={`${on ? 'Quitar del' : 'Añadir al'} cupón: ${t.name} a ${odd(v)}`} title={`${t.name}${v === best ? ' · la del favorito' : ''}`} className={cn(on ? 'on' : v === best && 'fav')}><span>{t.code || t.name}</span><b>{v ? odd(v) : '–'}</b></button>;
            })}
          </div>
        ) : note && <div className="ec-cu"><p>{note}</p></div>}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <MatchesTitle date={date} />
      <div className={cn(segWrap, 'self-start')} role="tablist" aria-label="Juego">
        {GAMES.map(g => (
          <button key={g} role="tab" aria-selected={g === game} onClick={() => chooseGame(g)} className={cn(seg(g === game), 'inline-flex items-center gap-2')}>
            <GameIcon game={g} size={16} />{GAME_NAME[g]}
          </button>
        ))}
      </div>
      <BarraApuestas favoritas={false} />
      <FavoritesStrip />
      <StateFilterBar above={<DayStrip value={date} onChange={setDate} counts={counts} />} value={filter} onChange={setFilter} counts={stateCounts}>
        <Toggle on={showOdds} onChange={v => { setShowOdds(v); savePref('lol-odds', v); }} label="Cuotas" />
        <Select className="h-9 min-w-0 flex-1 sm:w-52 sm:flex-none" value={league} onChange={e => chooseLeague(e.target.value)}>
          <option value="">{other ? 'Todos los torneos' : 'Todas las ligas'}</option>
          {leagues.data?.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
        <Button variant="secondary" size="icon" title="Actualizar" onClick={() => { live.refetch(); schedule.refetch(); }}>
          <RefreshCw size={15} className={schedule.isFetching ? 'animate-spin' : ''} />
        </Button>
      </StateFilterBar>
      {showOdds && !!shown.length && <OddsLegend />}

      {other && <PediaAge at={schedule.data?.readAt} />}

      {schedule.isLoading ? <GamesSkeleton app="lol" /> : schedule.error ? (
        // El motivo técnico (falta el contacto de Liquipedia, nos limitan las lecturas…) sólo para el administrador
        other && !isAdmin ? <NoGames app="lol" text={`Los partidos de ${GAME_NAME[game]} no están disponibles ahora mismo. Prueba otra vez dentro de unos minutos.`} onDay={setDate} /> : <ErrorBox error={schedule.error} />
      ) : !shown.length ? (
        filter !== 'all' && ofDay.length
          ? <NoGames app="lol" text="Ningún partido de ese día con este filtro." onDay={setDate}><Button size="sm" variant="secondary" onClick={() => setFilter('all')}>Ver todos</Button></NoGames>
          : <NoGames app="lol" text={noGamesText('lol', date)} next={nextDay} onDay={setDate}>
            {outside && date < loaded[0] && schedule.data?.older && <Button size="sm" variant="secondary" onClick={() => setPage(schedule.data!.older)}>Ver días anteriores</Button>}
            {outside && date > loaded[loaded.length - 1] && schedule.data?.newer && <Button size="sm" variant="secondary" onClick={() => setPage(schedule.data!.newer)}>Ver días siguientes</Button>}
            {page && <Button size="sm" variant="ghost" onClick={() => { setPage(null); setDate(today()); }}>Volver a hoy</Button>}
          </NoGames>
      ) : <>
        {byLeague.map(([name, list], n) => {
          const meta = leagues.data?.find(l => l.name === name), live = list.filter(e => e.state === 'inProgress').length;
          return (
            <EsportsLeague key={name} id={sectionId(name)} game={game} name={name} logo={meta?.image} tag={esTag(list[0].startTime)}
              open={!closed.includes(name)} onToggle={() => toggle(name)}
              sub={[regionEs(meta?.region), list[0]?.blockName, `${list.length} ${list.length === 1 ? 'partido' : 'partidos'}`, live && `${live} en juego`].filter(Boolean).join(' · ')}>
              <div className="ec-lista">{list.map((m, i) => cell(m, n === 0 ? i : 9))}</div>
            </EsportsLeague>
          );
        })}
      </>}
      {game !== 'lol' && <PediaCredit game={game} />}
    </div>
  );
}

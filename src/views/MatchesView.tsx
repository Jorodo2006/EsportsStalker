// Esports · Partidos (LoL, CS2, Valorant y Dota 2): misma estructura que el baloncesto y el tenis.
// LoL viene de lolesports; los otros tres, de Liquipedia (una sola página de partidos por juego, sin días anteriores ni siguientes). Título, tira de días, filtro por estado, cuotas de
// ganador opcionales, los partidos en juego destacados arriba y el resto en tarjetas agrupadas por liga.
// Al abrir uno se ve su ficha completa (marcador, cuotas y partida en vivo).
import { useCardOdd, useSlipSides } from '@/lib/card-odds';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { sectionId, useApp, useLostMatch, useRefreshMs, useRouteDay, useRouteMatch, useSections } from '@/lib/app-context';
import { cn, fmtTime } from '@/lib/format';
import type { EsportGame, MatchEvent } from '@/lib/types';
import { GAMES, GAME_NAME, gameOfId, leagueTag } from '@/lib/esports';
import { PediaCredit } from '@/components/PediaCredit';
import { GameIcon } from '@/components/GameIcon';
import { useUser } from '@/components/AuthGate';
import { CompetitionBlock, DayStrip, LiveSection, MatchCard, MatchesTitle, OddsLegend, NoGames, StateFilterBar, Toggle, SheetScroll, isoDay, noGamesText, today, type MatchState, type StateFilter } from '@/components/sport';
import { Button, ErrorBox, Select, seg, segWrap } from '@/components/ui';
import { lazyPage } from '@/lib/lazy-page';
import { GamesSkeleton, MatchSkeleton } from '@/components/Skeletons';
import { FavoritesStrip } from '@/components/Favorites';
import { MyBetsLive } from '@/components/MyBetsLive';
import { cardNote } from '@/lib/odds-window';

const stateOf = (m: MatchEvent): MatchState => (m.state === 'inProgress' ? 'live' : m.state === 'completed' ? 'post' : 'pre');
const dayOf = (m: MatchEvent) => isoDay(new Date(m.startTime));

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
    // Liquipedia se lee como mucho cada 30 s y una lectura nueva puede tardar: lo de antes se enseña mientras llega lo nuevo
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
  // Los que están en juego van arriba, destacados; el resto por liga
  const liveNow = shown.filter(e => e.state === 'inProgress');
  const byLeague = useMemo(() => {
    const m = new Map<string, MatchEvent[]>();
    for (const e of shown) if (e.state !== 'inProgress') m.set(e.league, [...(m.get(e.league) ?? []), e]);
    return [...m.entries()];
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
    ...byLeague.map(([name, list]) => ({ id: sectionId(name), label: name, count: list.length, live: 0 }))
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
  const card = (m: MatchEvent, featured?: boolean) => {
    const [a, b] = m.teams, st = stateOf(m);
    return (
      <MatchCard key={m.id} state={st} inSlip={slipSides(m.id)} onClick={() => setOpenMatch(m)} onOdd={s => addOdd({ id: m.id, done: false, sport: 'lol', league: leagueTag(m), event: `${m.teams[0].code || m.teams[0].name} vs ${m.teams[1].code || m.teams[1].name}`, match: { a: m.teams[0], b: m.teams[1], start: m.startTime, sport: 'lol', ...(m.game ? { game: m.game } : {}) } }, s)} odds={showOdds ? board.data?.[m.id] : null}
        // Las lecturas programadas son de LoL: en los otros juegos las cuotas salen al abrir el partido y pulsar «Actualizar cuotas»
        noOdds={showOdds && board.data ? (m.game ? 'Cuotas al abrir el partido' : cardNote(m.startTime, { sport: 'lol' }, settings)) : null} featured={featured}
        competition={featured ? m.league : undefined} status={featured ? m.blockName : undefined}
        time={st === 'pre' ? fmtTime(m.startTime) : st === 'live' ? 'En juego' : 'Final'} tag={m.bestOf ? `Bo${m.bestOf}` : undefined}
        a={{ name: a.name, short: a.code, alt: a.code, logo: a.image, score: st === 'pre' ? null : a.wins ?? 0, win: a.outcome === 'win', lose: a.outcome === 'loss' }}
        b={{ name: b.name, short: b.code, alt: b.code, logo: b.image, score: st === 'pre' ? null : b.wins ?? 0, win: b.outcome === 'win', lose: b.outcome === 'loss' }} />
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
      <MyBetsLive />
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
        {!!liveNow.length && <LiveSection count={liveNow.length}>{liveNow.map(m => card(m, true))}</LiveSection>}
        {byLeague.map(([name, list]) => {
          const meta = leagues.data?.find(l => l.name === name);
          return (
            <CompetitionBlock key={name} id={sectionId(name)} name={name} sub={[meta?.region, list[0]?.blockName].filter(Boolean).join(', ')} logo={meta?.image}
              count={list.length} open={!closed.includes(name)} onToggle={() => toggle(name)}>
              {list.map(m => card(m))}
            </CompetitionBlock>
          );
        })}
      </>}
      {game !== 'lol' && <PediaCredit game={game} />}
    </div>
  );
}

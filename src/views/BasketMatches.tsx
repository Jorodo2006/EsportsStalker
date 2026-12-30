// Baloncesto · Partidos. Tira de días (hora de España), filtro por estado, la lista (views/basket/GameList.tsx: una sola tarjeta para
// todos y uno destacado) y, al pulsar uno, su ficha (views/basket/GameDetail.tsx).
import { useCardOdd, useSlipSides } from '@/lib/card-odds';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarX } from 'lucide-react';
import { cn } from '@/lib/format';
import { roundGames, type GroupBy, teamName } from '@/lib/basket-list';
import { injuryEs } from '@/lib/basket-labels';
import { sectionId, useApp, useLostMatch, useRouteDay, useRouteMatch, useSections } from '@/lib/app-context';
import { madridDay } from '@/lib/route';
import type { BasketGame, BasketLeagueId } from '@/lib/types';
import { LEAGUE_NAME } from '@/lib/basket-names';
import { DayStrip, ModeSwitch, SheetScroll, longDay, NoGames, StateFilterBar, Toggle, noGamesText, useNextDay, type MatchState, type StateFilter } from '@/components/sport';
import { NewsDay, type NewsDayGame } from '@/components/MatchNews';
import { matchOfGame, targetOfGame } from '@/components/BasketOdds';
import { BasketDayPicks, BasketPicksBoard } from '@/components/BasketPicks';
import { useBasketBacks } from '@/lib/use-basket-picks';
import { RangeFilters, useUpcomingGames } from '@/components/BasketRange';
import type { BasketPick } from '@/lib/basket-picks';
import { useBasketColors } from '@/lib/team-colors';
import { GameList } from './basket/GameList';
import { lazyPage } from '@/lib/lazy-page';
import { GamesSkeleton, MatchSkeleton } from '@/components/Skeletons';
import { Button, Empty, ErrorBox, Loading, seg, segWrap } from '@/components/ui';
import { AdSlot } from '@/components/AdSlot';
import { useMedia } from '@/lib/use-media';
import { FavoritesStrip } from '@/components/Favorites';
import { MyBetsLive } from '@/components/MyBetsLive';
import { SavedPicksPanel } from '@/components/SavedPicks';
import { cardNote } from '@/lib/odds-window';
import { gameColors } from '@/lib/basket-colors';
import type { BasketTeamColor } from '@/lib/types';
import { NewsHead } from './basket/NewsHead';
import './basket/moderno.css';

const ORDER: BasketLeagueId[] = ['nba', 'euroleague', 'eurocup', 'nbl', 'wnba'];
const stateOf = (g: BasketGame): MatchState => (g.state === 'in' ? 'live' : g.state);
type Mode = 'games' | 'picks' | 'news';
// short: el nombre en el teléfono, para que la fila quepa con el interruptor de las cuotas
const GROUPS: [GroupBy, string, string, string?][] = [
  ['league', 'Competición', 'Partidos agrupados por competición', 'Liga'], ['round', 'Jornada', 'Jornada completa de cada competición, con los partidos de madrugada'], ['hour', 'Horario', 'Todos los partidos por hora de inicio']
];

function loadSet(key: string) { try { return new Set<string>(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set<string>(); } }
function saveSet(key: string, s: Set<string>) { try { localStorage.setItem(key, JSON.stringify([...s])); } catch { /* sin almacenamiento */ } }

// La ficha va en su trozo; se adelanta con la lista ya a la vista
const GameDetail = lazyPage(async () => ({ default: (await import('./basket/GameDetail')).GameDetail }));

export default function BasketMatches() {
  useEffect(() => { const t = setTimeout(GameDetail.preload, 1500); return () => clearTimeout(t); }, []);
  // Para saber desde cuándo se leen las cuotas (lib/odds-window.ts) y decirlo en las tarjetas que aún no tienen
  const { settings, openGame, closeMatch } = useApp();
  const addOdd = useCardOdd(), slipSides = useSlipSides('basket');
  const [date, setDate] = useRouteDay();
  const [filter, setFilter] = useState<StateFilter>('all');
  // Se entra siempre en Partidos (lo primero son los partidos); Recomendaciones es la otra pestaña
  const [mode, pickMode] = useState<Mode>('games');
  const side = useMedia('(min-width: 1280px)'); // las más fiables del día, debajo de los próximos
  const wide = useMedia('(min-width: 1400px)'); // con la columna del cupón y los anuncios a la derecha (App.tsx)
  // El partido abierto va en la dirección (/baloncesto/partido/<id>): atrás del navegador lo cierra
  const openId = useRouteMatch('basket');
  // La recomendación puede ser de otro día que el de la tira: se guarda el partido que abre. Sólo vale para ese partido
  // (from y open lo comprueban), así que no hace falta borrarla al cerrar, que con atrás no pasa por onClose
  const [fromPick, setFromPick] = useState<BasketPick | null>(null);
  const [closed, setClosed] = useState(() => loadSet('basket-closed'));
  const [showOdds, setShowOdds] = useState(() => { try { return localStorage.getItem('basket-odds') !== '0'; } catch { return true; } });
  const [by, setBy] = useState<GroupBy>(() => { try { const v = localStorage.getItem('basket-group'); return GROUPS.find(([k]) => k === v)?.[0] ?? 'league'; } catch { return 'league'; } });
  const ok = !!window.api.basket;

  const leagues = useQuery({ queryKey: ['basket', 'leagues'], queryFn: () => window.api.basket.leagues(), staleTime: 24 * 3600e3, enabled: ok });
  const days = useQuery({ queryKey: ['basket', 'days', date], queryFn: () => window.api.basket.days(addWeekStart(date), 7), staleTime: 5 * 60e3, enabled: ok });
  const games = useQuery({
    queryKey: ['basket', 'games', date], queryFn: () => window.api.basket.games(date), enabled: ok,
    refetchInterval: q => (q.state.data?.some(g => g.state === 'in') ? 20_000 : 120_000)
  });
  // Por jornada hace falta también el día siguiente: la noche de la NBA acaba de madrugada en España
  const tomorrow = addDays(date, 1), round = by === 'round';
  const after = useQuery({
    queryKey: ['basket', 'games', tomorrow], queryFn: () => window.api.basket.games(tomorrow), enabled: ok && round,
    refetchInterval: q => (q.state.data?.some(g => g.state === 'in') ? 20_000 : 120_000)
  });
  const injuries = useQuery({ queryKey: ['basket', 'injuries'], queryFn: () => window.api.basket.injuries(), staleTime: 10 * 60e3, enabled: ok });

  const all = useMemo(() => (round ? roundGames(date, games.data ?? [], after.data ?? []) : games.data ?? []), [round, date, games.data, after.data]);
  const loading = games.isLoading || (round && after.isLoading), failed = games.error ?? (round ? after.error : null);
  const colors = useBasketColors(ORDER.filter(id => all.some(g => g.league === id)));
  const counts = useMemo(() => ({
    all: all.length, live: all.filter(g => g.state === 'in').length, pre: all.filter(g => g.state === 'pre').length, post: all.filter(g => g.state === 'post').length
  }), [all]);
  const shown = all.filter(g => filter === 'all' || stateOf(g) === filter);
  // Cuota de ganador de cada partido por jugar: Winamax primero (de lo que ya ha leído el lector). En juego no: las casas se dejan de leer al
  // empezar y salía la de antes (Portland a 1,34 perdiendo de 12 a falta de 2:26)
  const pending = useMemo(() => all.filter(g => g.state === 'pre').map(g => ({ id: g.id, ...matchOfGame(g) })), [all]);
  const board = useQuery({
    queryKey: ['board', 'basket', pending.map(e => e.id).join()], queryFn: () => window.api.odds.board(pending, 'winamax'),
    enabled: ok && showOdds && pending.length > 0, refetchInterval: 60_000
  });
  // Los que están en juego van arriba, destacados; el resto por competición
  const liveNow = shown.filter(g => g.state === 'in');
  const byLeague = ORDER.map(id => ({ id, list: shown.filter(g => g.league === id && g.state !== 'in') })).filter(x => x.list.length);
  const open = games.data?.find(g => g.id === openId) ?? all.find(g => g.id === openId) ?? (fromPick?.game.id === openId ? fromPick?.game : null) ?? null;
  useSections(open || mode !== 'games' ? [] : [
    ...(liveNow.length ? [{ id: 'comp-en-directo', label: 'En directo', count: liveNow.length, live: liveNow.length }] : []),
    ...byLeague.map(({ id, list }) => ({ id: sectionId(LEAGUE_NAME[id]), label: LEAGUE_NAME[id], count: list.length, live: 0 }))
  ]);
  useLostMatch(!!openId && games.isSuccess && !open);
  // De cuándo es el marcador de un partido: la lista de su día
  const readAt = (g: BasketGame) => (after.data?.some(x => x.id === g.id) ? after.dataUpdatedAt : games.dataUpdatedAt);
  const nextDay = useNextDay('basket', date, !loading && !failed && !all.length);

  if (!ok) return <ErrorBox error="Falta reiniciar la app">Para el baloncesto hay que parar <code>npm run dev</code> y volver a lanzarlo (cambió el preload).</ErrorBox>;

  const toggle = (id: string) => { const s = new Set(closed); if (s.has(id)) s.delete(id); else s.add(id); setClosed(s); saveSet('basket-closed', s); };
  const openPick = (p: BasketPick) => { setFromPick(p); openGame(p.game.id, madridDay(p.game.date)); };

  if (open) return <Suspense fallback={<MatchSkeleton app="basket"><SheetScroll /></MatchSkeleton>}><GameDetail key={open.id} game={open} at={readAt(open)} injuries={injuries.data ?? []} from={fromPick?.game.id === open.id ? fromPick : null} onClose={closeMatch} /></Suspense>;
  if (openId && loading) return <MatchSkeleton app="basket" />;

  const modes = <ModeSwitch value={mode} onChange={pickMode} news sub={longDay(date)} />;
  // Noticias y bajas del día: las bajas de la NBA con la foto del jugador (ESPN) y las noticias de cada equipo
  const headshotNba = (id: string | null) => (id ? `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png` : null);
  if (mode === 'news') {
    const outsOf = (teamId: string) => (injuries.data ?? []).filter(i => i.teamId === teamId).map(i => ({ name: i.name, team: i.team, status: injuryEs(i.status), detail: i.detail, photo: headshotNba(i.playerId) }));
    return (
      <div className="flex min-w-0 flex-col gap-5">{modes}
        <DayStrip value={date} onChange={setDate} />
        <BasketNewsDay games={all} outsOf={outsOf} colorOf={colors.of} />
      </div>
    );
  }
  if (mode === 'picks') return <div className="flex min-w-0 flex-col gap-5">{modes}<PicksPage onOpen={openPick} /></div>;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {modes}
      <MyBetsLive />
      <SavedPicksPanel />
      <FavoritesStrip />
      <StateFilterBar above={<DayStrip value={date} onChange={setDate} counts={round ? undefined : days.data} />} value={filter} onChange={setFilter} counts={counts}>
        <div role="group" aria-label="Agrupar los partidos" className={segWrap}>
          {GROUPS.map(([k, label, title, short]) => (
            <button key={k} type="button" title={title} aria-pressed={by === k} className={cn(seg(by === k), 'max-sm:px-2')} onClick={() => { setBy(k); try { localStorage.setItem('basket-group', k); } catch { /* sin almacenamiento */ } }}>{short ? <><span className="sm:hidden">{short}</span><span className="max-sm:hidden">{label}</span></> : label}</button>
          ))}
        </div>
        <Toggle on={showOdds} onChange={v => { setShowOdds(v); try { localStorage.setItem('basket-odds', v ? '1' : '0'); } catch { /* sin almacenamiento */ } }} label="Cuotas" />
      </StateFilterBar>
      {showOdds && (loading || !!all.length) && <p className="-mt-2 px-1 text-[13px] text-zinc-400 max-sm:hidden">Cuotas de Winamax o, si no las tiene, de otra casa: pulsa una para añadirla al cupón. El porcentaje sale de esas cuotas, sin su margen.</p>}
      {loading ? <GamesSkeleton app="basket" /> : failed ? <ErrorBox error={failed} />
        : !all.length ? <NoGames app="basket" text={`${noGamesText('basket', date)} Aquí salen la NBA, la Euroliga, la EuroCup, la NBL y la WNBA.`} next={nextDay} onDay={setDate} />
          : !shown.length ? <NoGames app="basket" text="Ningún partido de ese día con este filtro." onDay={setDate}><Button size="sm" variant="secondary" onClick={() => setFilter('all')}>Ver todos</Button></NoGames>
            : !colors.ready ? <GamesSkeleton app="basket" />
              : <GameList key={date} games={shown} readAt={readAt} by={by} order={ORDER} colorOf={colors.of} leagues={leagues.data} closed={closed} onToggle={toggle} slipOf={slipSides}
                oddsOf={g => (showOdds ? board.data?.[g.id] ?? null : null)} noteOf={g => (showOdds && board.data ? cardNote(g.date, { sport: 'basket' }, settings) : null)}
                onOpen={g => openGame(g.id, madridDay(g.date))} onOdd={(g, s) => addOdd(targetOfGame(g), s)}
                extra={side && (
                  <div className={cn('grid items-start gap-4', !wide && 'grid-cols-[minmax(0,1fr)_300px]')}>
                    <DayBand onOpen={openPick} onAll={() => pickMode('picks')} />
                    {!wide && <AdSlot size="rect" />}
                  </div>
                )} />}
    </div>
  );
}

// Las recomendaciones de los partidos que aún no han empezado, de las próximas 24 horas o del día que se elija
function PicksPage({ onOpen }: { onOpen: (p: BasketPick) => void }) {
  const u = useUpcomingGames();
  return (
    <div className="flex flex-col gap-2.5">
      <RangeFilters u={u} />
      {u.loading ? <Loading label="Cargando partidos…" /> : u.error ? <ErrorBox error={u.error} /> : !u.games.length
        ? <Empty icon={<CalendarX size={26} />}>No quedan partidos por empezar en ese intervalo. Prueba con otro día.</Empty>
        : <BasketPicksBoard games={u.games} onOpen={onOpen} />}
    </div>
  );
}

function DayBand({ onOpen, onAll }: { onOpen: (p: BasketPick) => void; onAll: () => void }) {
  const u = useUpcomingGames();
  return <BasketDayPicks games={u.games} onOpen={onOpen} onAll={onAll} />;
}

const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
// El día de la tira va al centro: la semana que se pide empieza 3 días antes
const addWeekStart = (d: string) => addDays(d, -3);

// Noticias y bajas del día con quién vuelve según sus partidos: el mismo cálculo que las recomendaciones (gameCtx, en el servidor),
// con todas las líneas que tienen las casas y no sólo las de valor. Que las casas le pongan líneas dice que se le espera
function BasketNewsDay({ games, outsOf, colorOf }: { games: BasketGame[]; outsOf: (teamId: string) => NonNullable<NewsDayGame['outs']>; colorOf: (league: BasketGame['league'], teamId: string) => BasketTeamColor | null }) {
  const pre = useMemo(() => games.filter(g => g.state === 'pre'), [games]);
  const q = useBasketBacks(pre);
  const backsOf = (g: BasketGame) => (q.data ?? []).filter(b => b.game === g.id).map(b => ({
    name: b.name, team: teamName(g.league, b.teamId === g.away.id ? g.away : g.home), photo: b.photo,
    why: `vuelve tras ${b.missed} partidos${b.debut ? ', su primero esta temporada' : ''}`
  }));
  return (
    <NewsDay sport="basket" cards backsLoading={q.isLoading} head={id => {
      const g = games.find(x => x.id === id);
      return g ? <NewsHead game={g} colors={gameColors(colorOf(g.league, g.away.id), colorOf(g.league, g.home.id))} /> : null;
    }} games={games.map(g => ({
      id: g.id, title: `${teamName(g.league, g.away)} @ ${teamName(g.league, g.home)}`, when: new Date(g.date).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
      teams: [g.away, g.home].map(t => ({ key: `${g.league}:${t.id}`, name: teamName(g.league, t), logo: t.logo })),
      outs: g.league === 'nba' ? [...outsOf(g.away.id), ...outsOf(g.home.id)] : [],
      backs: backsOf(g)
    }))} />
  );
}

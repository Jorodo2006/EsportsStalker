// Fútbol · Partidos. Tira de días (hora de España), filtro por estado y los partidos por competición, cada una con su tema (football/LeagueCard.tsx):
// en juego, próximos y terminados, con las cuotas 1, X y 2 de los que no han empezado, y en pantallas anchas las recomendaciones del día al
// lado. El selector de arriba cambia a la pantalla Recomendaciones. Al pulsar un partido, su ficha: marcador grande con los
// goleadores, resumen (goles, tarjetas y cambios), cuotas de Winamax, Betway y Bet365, estadísticas, alineaciones, forma, cara a cara
// y clasificación.
import { useCardOdd, useSlipSides } from '@/lib/card-odds';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { sectionId, useApp, useLostMatch, useRouteDay, useRouteMatch, useSections } from '@/lib/app-context';
import type { FootballMatch } from '@/lib/types';
import { SportOdds } from '@/components/BasketOdds';
import { targetOfFootball } from '@/lib/odds-targets';
import { FootballDayPicks, FootballPicksPage, FootballPicksPanel, footballDayQuery } from '@/components/FootballPicks';
import { FootballProps } from '@/components/FootballProps';
import { FootballNewsHead } from '@/components/FootballPickCard';
import './basket/moderno.css';
import { useMember } from '@/components/AuthGate';
import { AdSlot } from '@/components/AdSlot';
import { useMedia } from '@/lib/use-media';
import { SheetScroll, DayStrip, ModeSwitch, longDay, OddsLegend, NoGames, SheetTabs, StateFilterBar, Toggle, addDays, dayName, noGamesText, today, useNextDay, type StateFilter } from '@/components/sport';
import { Button, Empty, ErrorBox, Loading, Tabs } from '@/components/ui';
import { FootballMatchPlan } from '@/components/MatchPlan';
import { GamesSkeleton } from '@/components/Skeletons';
import { FavoritesStrip } from '@/components/Favorites';
import { BarraApuestas } from '@/components/BarraApuestas';
import { stateOf } from './football/shared';
import { MatchHeader } from './football/MatchHeader';
import { LeagueList } from './football/LeagueList';
import { byLeagueDay } from '@/lib/football-card';
import { Timeline } from './football/Timeline';
import { MatchShotMap } from './football/Shots';
import { Stats } from './football/Stats';
import { Lineups } from './football/Lineups';
import { MatchNews, NewsDay } from '@/components/MatchNews';
import { FootballTrends, Form, Table } from './football/Form';
import { cardNote } from '@/lib/odds-window';
import { peekAlertFocus } from '@/lib/alert-focus';

type Mode = 'games' | 'picks' | 'news';
const hhmm = (d: string) => new Date(d).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const addWeekStart = (d: string) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() - 3); return x.toISOString().slice(0, 10); };

function loadList(key: string): string[] { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } }
function saveList(key: string, v: string[]) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }
function loadFlag(key: string, def: boolean): boolean { try { const v = localStorage.getItem(key); return v == null ? def : v === '1'; } catch { return def; } }
function saveFlag(key: string, v: boolean) { try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* sin almacenamiento */ } }


export default function FootballMatches() {
  // Para saber desde cuándo se leen las cuotas (lib/odds-window.ts) y decirlo en las tarjetas que aún no tienen
  const { settings, openGame, closeMatch } = useApp();
  const addOdd = useCardOdd(), slipSides = useSlipSides('football');
  const [date, setDate] = useRouteDay();
  const [filter, setFilter] = useState<StateFilter>('all');
  // El partido abierto va en la dirección (/futbol/partido/<id>): atrás del navegador lo cierra
  const openId = useRouteMatch('football');
  // La pestaña con la que se abrió, sólo para ese partido (con atrás no se pasa por onClose para olvidarla)
  const [openTab, setOpenTab] = useState<{ id: string; tab: Tab } | null>(null);
  // Se entra siempre en Partidos (lo primero son los partidos); Recomendaciones es la otra pestaña
  const [mode, pickMode] = useState<Mode>('games');
  const side = useMedia('(min-width: 1280px)'); // con las recomendaciones del día debajo de la lista
  const wide = useMedia('(min-width: 1400px)'); // con la columna del cupón y los anuncios a la derecha (App.tsx)
  const [closed, setClosed] = useState(() => loadList('football-closed'));
  const [shownPost, setShownPost] = useState<string[]>([]); // ligas (de un día) con sus terminados desplegados
  const [showOdds, setShowOdds] = useState(() => loadFlag('football-odds', true));
  const ok = !!window.api.football;

  const leagues = useQuery({ queryKey: ['football', 'leagues'], queryFn: () => window.api.football.leagues(), staleTime: 24 * 3600e3, enabled: ok });
  const days = useQuery({ queryKey: ['football', 'days', date], queryFn: () => window.api.football.days(addWeekStart(date), 7), staleTime: 5 * 60e3, enabled: ok });
  const games = useQuery({
    queryKey: ['football', 'games', date], queryFn: () => window.api.football.games(date), enabled: ok,
    refetchInterval: q => (q.state.data?.some(g => g.state === 'in') ? 20_000 : 120_000)
  });

  const all = games.data ?? [];
  const counts = useMemo(() => ({
    all: all.length, live: all.filter(g => g.state === 'in').length, pre: all.filter(g => g.state === 'pre').length, post: all.filter(g => g.state === 'post').length
  }), [all]);
  const shown = all.filter(g => filter === 'all' || stateOf(g) === filter);
  const order = (leagues.data ?? []).map(l => l.id);
  const blocks = useMemo(() => byLeagueDay(shown, order), [shown, order.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveCount = shown.filter(g => g.state === 'in').length;
  // Cuota 1X2 de las tarjetas: la mejor de las casas ya leídas
  // Sólo los que no han empezado: en juego, las cuotas guardadas son de antes (lib/in-play.ts)
  const pending = useMemo(() => all.filter(g => g.state === 'pre' && !g.off).map(g => ({ id: g.id, ...targetOfFootball(g).match, start: g.date })), [all]);
  const board = useQuery({
    queryKey: ['board', 'football', pending.map(e => e.id).join()], queryFn: () => window.api.odds.board(pending),
    enabled: ok && showOdds && pending.length > 0, refetchInterval: 60_000
  });
  const open = openId ? all.find(g => g.id === openId) ?? null : null;
  useSections(openId || mode !== 'games' ? [] : [
    ...(liveCount ? [{ id: 'comp-en-directo', label: 'En directo', count: liveCount, live: liveCount }] : []),
    ...blocks.map(x => ({ id: sectionId(x.name), label: x.name, count: x.count, live: x.live }))
  ]);
  // Un id que no es de ninguna liga (dirección escrita a mano o de una liga que ya no se sigue) no se pide: a la lista
  const known = !openId || /^(laliga|champions|premier|seriea|bundesliga|ligue1|europa|conference|segunda|copa|supercopait|aleague|nations|amistosos|wchampions|ligaf|wsl):\d+$/.test(openId);
  useLostMatch(!known);
  const nextDay = useNextDay('football', date, games.isSuccess && !all.length);
  // Las recomendaciones del día van debajo de la lista, a lo ancho: al lado, las tarjetas sólo cabían de una en una. Salen si hay
  // alguna (o un anuncio, entre 1280 y 1400 px); sin cuenta, cómo conseguirlas
  const member = useMember();
  const dayPicks = useQuery({ ...footballDayQuery(date), enabled: ok && member && side && mode === 'games' });
  const showSide = side && (!member || !wide || !!dayPicks.data?.length);

  if (!ok) return <ErrorBox error="Falta reiniciar la app">Para el fútbol hay que volver a lanzar <code>npm run backend</code> y recargar la página.</ErrorBox>;
  // La ficha se carga por su id: también abre los partidos que llegan desde la columna de directo aunque sean de otro día
  if (openId && known) return <MatchDetail key={openId} id={openId} preview={open} previewAt={games.dataUpdatedAt} initialTab={openTab?.id === openId ? openTab.tab : undefined} onClose={closeMatch} />;

  const modes = <ModeSwitch value={mode} onChange={pickMode} news sub={longDay(date)} />;
  // Noticias del día: las de los dos equipos de cada partido (ESPN, Mundo Deportivo, BBC y The Guardian)
  if (mode === 'news') {
    return (
      <div className="flex min-w-0 flex-col gap-5">{modes}
        <DayStrip value={date} onChange={setDate} />
        <div className="bk-moderno min-w-0">
          <NewsDay sport="football" cards games={all.map(g => ({
            id: g.id, title: `${g.home.name} - ${g.away.name}`, when: `${g.leagueName} · ${hhmm(g.date)}`,
            teams: [g.home, g.away].map(t => ({ key: String(t.id), name: t.name, logo: t.logo }))
          }))} head={id => {
            // Como en baloncesto y MMA: la cabecera de cada partido con el color y el escudo de los dos equipos; en medio, la hora o el marcador
            const g = all.find(x => x.id === id);
            return g ? <FootballNewsHead m={g} middle={g.state === 'pre' || g.home.score == null ? hhmm(g.date) : `${g.home.score}-${g.away.score}`} /> : null;
          }} />
        </div>
      </div>
    );
  }
  // La ficha de fútbol se carga por su id, así que el día sólo dice a qué lista se vuelve: la que se estaba viendo
  const openPick = (id: string) => { setOpenTab({ id, tab: 'picks' }); openGame(id, date); };
  if (mode === 'picks') {
    const next = [0, 1, 2].map(n => addDays(today(), n)).map(d => ({ value: d, label: dayName(d) }));
    return <div className="flex min-w-0 flex-col gap-5">{modes}<div className="bk-moderno min-w-0"><FootballPicksPage days={next} onOpen={openPick} /></div></div>;
  }

  const toggle = (k: string) => { const n = closed.includes(k) ? closed.filter(x => x !== k) : [...closed, k]; setClosed(n); saveList('football-closed', n); };
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {modes}
      <BarraApuestas />
      <FavoritesStrip />
      <StateFilterBar above={<DayStrip value={date} onChange={setDate} counts={days.data} />} value={filter} onChange={setFilter} counts={counts} inline>
        <Toggle on={showOdds} onChange={v => { setShowOdds(v); saveFlag('football-odds', v); }} label="Cuotas" />
      </StateFilterBar>
      {showOdds && !!shown.length && <OddsLegend once="football-ayuda" />}
      {games.isLoading ? <GamesSkeleton app="football" /> : games.error ? <ErrorBox error={games.error} />
        : !shown.length ? (
          filter !== 'all' && all.length
            ? <NoGames app="football" text="Ningún partido de ese día con este filtro." onDay={setDate}><Button size="sm" variant="secondary" onClick={() => setFilter('all')}>Ver todos</Button></NoGames>
            : <NoGames app="football" text={noGamesText('football', date)} next={nextDay} onDay={setDate} />
        )
          : <div className="flex min-w-0 flex-col gap-7">
            <LeagueList blocks={blocks} at={games.dataUpdatedAt} closed={closed} onToggle={toggle} shown={shownPost} onShow={k => setShownPost(l => (l.includes(k) ? l.filter(x => x !== k) : [...l, k]))} onOpen={g => openGame(g.id, date)}
              oddsOf={g => (showOdds ? board.data?.[g.id] : null)} noteOf={g => (showOdds && board.data ? cardNote(g.date, { sport: 'football' }, settings) : null)}
              slipOf={slipSides} onOdd={(g, s) => addOdd(targetOfFootball(g), s)} />
            {showSide && (
              <div className="flex items-start justify-center gap-4">
                <div className="min-w-0 flex-1 empty:hidden"><FootballDayPicks date={date} onOpen={openPick} onAll={() => pickMode('picks')} /></div>
                {!wide && <AdSlot size="rect" />}
              </div>
            )}
          </div>}
    </div>
  );
}

// ---------- ficha del partido ----------
type Tab = 'summary' | 'picks' | 'plan' | 'players' | 'odds' | 'news' | 'stats' | 'lineups';
// Lo que hay dentro de Estadísticas: sueltas en el menú eran once pestañas
type StatView = 'compare' | 'h2h' | 'form' | 'table';

// initialTab: la pestaña con la que se abre (desde Recomendaciones, la suya)
function MatchDetail({ id, preview, previewAt, initialTab, onClose }: { id: string; preview: FootballMatch | null; previewAt: number; initialTab?: Tab; onClose: () => void }) {
  const { openBet } = useApp();
  const q = useQuery({
    queryKey: ['football', 'match', id], queryFn: () => window.api.football.match(id),
    refetchInterval: r => (r.state.data?.match.state === 'in' ? 20_000 : false)
  });
  const m = q.data?.match ?? preview;
  // Una línea de jugador del plan (Combinadas de jugadores, clave wmx|…) se abre en su pestaña, la de remates y faltas
  const [tab, setTab] = useState<Tab | null>(() => initialTab ?? (peekAlertFocus(id)?.key.startsWith('wmx|') ? 'players' : null));
  const [statView, setStatView] = useState<StatView>('compare');
  const back = (
    <button onClick={onClose} className="flex w-fit cursor-pointer items-center gap-1.5 text-[13px] text-zinc-400 transition hover:text-zinc-100">
      <ArrowLeft size={16} />Volver a partidos
    </button>
  );
  if (!m) return <div className="flex flex-col gap-3">{back}{q.error ? <ErrorBox error={q.error} /> : <Loading label="Cargando el partido…" />}</div>;
  const st = stateOf(m);
  // Antes de empezar no hay resumen ni estadísticas: se abren las recomendaciones
  const current: Tab = tab ?? (st === 'pre' && !m.off ? 'picks' : 'summary');
  const d = q.data;
  return (
    <div className="flex flex-col gap-3">
      <SheetScroll />
      {back}
      <MatchHeader m={m} d={d} at={d ? q.dataUpdatedAt : previewAt}>
        <SheetTabs value={current} onChange={setTab} items={[
          ['summary', 'Resumen'], ...(st === 'pre' && !m.off ? [['picks', 'Recomendaciones'], ['plan', 'Plan'], ['players', 'Córners, remates y faltas']] as [Tab, string][] : []),
          ...(st === 'post' || m.off ? [] : [['odds', 'Cuotas']] as [Tab, string][]),
          ['news', 'Noticias'],
          ['stats', 'Estadísticas'], ['lineups', 'Alineaciones']
        ]} right={<Button size="sm" onClick={() => openBet({ sport: 'football', league: m.leagueName, event: targetOfFootball(m).event })}><Plus size={14} /><span className="max-sm:sr-only">Apuesta</span></Button>} />
      </MatchHeader>
      {current === 'odds' ? <SportOdds target={targetOfFootball(m)} />
        : current === 'picks' ? <FootballPicksPanel m={m} onOdds={() => setTab('odds')} />
        : current === 'plan' ? (st === 'pre' ? <FootballMatchPlan m={m} /> : <Empty>El partido ya ha empezado: el plan es para antes.</Empty>)
        : current === 'players' ? <FootballProps m={m} />
        : current === 'news' ? <MatchNews sport="football" teams={[m.home, m.away].map(t => ({ key: String(t.id), name: t.name, logo: t.logo }))} />
        : !d ? (q.error ? <ErrorBox error={q.error} /> : <Loading label="Cargando la ficha…" />)
        : current === 'summary' ? <Timeline d={d} />
          : current === 'stats' ? (
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex"><Tabs value={statView} onChange={setStatView} items={[
                { value: 'compare', label: 'Comparativa' }, { value: 'h2h', label: 'H2H' }, { value: 'form', label: 'Forma' },
                ...(m.league !== 'copa' && m.league !== 'supercopait' ? [{ value: 'table' as const, label: 'Clasificación' }] : [])
              ]} /></div>
              {statView === 'h2h' ? <FootballTrends d={d} /> : statView === 'form' ? <Form d={d} /> : statView === 'table' ? <Table m={m} />
                : <>{!!d.shots?.length && <MatchShotMap m={m} shots={d.shots} />}<Stats key={m.id} d={d} /></>}
            </div>
          )
            : <Lineups d={d} />}
    </div>
  );
}

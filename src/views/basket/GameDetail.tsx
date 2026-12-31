// La ficha de un partido de baloncesto: la cabecera con los dos equipos y cinco pestañas (lib/basket-tabs.ts). Cada una lleva sus vistas dentro
import { teamLabel, teamName } from '@/lib/basket-list';
import { phaseOf } from '@/lib/basket-live';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { cn } from '@/lib/format';
import { useApp } from '@/lib/app-context';
import { useBackLayer } from '@/lib/history';
import { basketPlayerLine, useAlertFocus } from '@/lib/alert-focus';
import { clearFocus, focusedPlayer } from '@/lib/focus-player';
import { gameColors } from '@/lib/basket-colors';
import { winnerOf } from '@/lib/basket-match';
import { BASKET_MARKETS, type BasketMarket } from '@/lib/basket-model';
import { startView, tabOf, tabsFor, viewFor, type GameTab, type GameView } from '@/lib/basket-tabs';
import { useBasketColors } from '@/lib/team-colors';
import type { BasketPick } from '@/lib/basket-picks';
import type { BasketGame, BasketInjury, BasketSide } from '@/lib/types';
import { BasketAnalyzer, type Picked } from '@/components/BasketAnalyzer';
import { LEAGUE_NAME } from '@/lib/basket-names';
import { BasketLineScanner } from '@/components/BasketLineScanner';
import { useBasketOdds } from '@/components/BasketOdds';
import { GamePoints } from '@/components/BasketPoints';
import { BasketTeamSheet, useTeam } from '@/components/BasketTeamSheet';
import { BasketMatchPlan } from '@/components/MatchPlan';
import { MatchNews } from '@/components/MatchNews';
import { FavStar } from '@/components/Favorites';
import { SheetScroll } from '@/components/sport';
import { useLiveGame } from '@/lib/use-live-game';
import { useMember } from '@/components/AuthGate';
import { Button, Tabs } from '@/components/ui';
import { LiveBoard } from './LiveBoard';
import { ProbBar } from './shared';
import { GameStats, useBox } from './match/GameStats';
import { HeadToHead } from './match/HeadToHead';
import { OddsMain } from './match/OddsMain';
import { Rosters, type OnPlayer } from './match/Rosters';
import { Summary } from './match/Summary';
import { TeamsTab } from './match/TeamsTab';
import { TopPicks } from './match/TopPicks';

const pickedOf = (p: BasketPick): Picked => ({
  id: p.who!.id, name: p.who!.name, league: p.game.league, headshot: p.who!.headshot, teamId: p.who!.teamId, game: p.game, market: p.marketKey ?? undefined, line: p.line,
  seen: { side: p.side, price: p.price, book: p.book, ev: p.ev, at: Date.now() }
});

// from: la recomendación con la que se abrió, para ir directo a su análisis
// at: cuándo se leyó el marcador de la lista
export function GameDetail({ game, at, injuries, from, onClose }: { game: BasketGame; at: number; injuries: BasketInjury[]; from?: BasketPick | null; onClose: () => void }) {
  const { openBet } = useApp(), st = game.state;
  // Abierto desde «Tus apuestas» con una línea de jugador: directo a sus estadísticas en el partido (lib/focus-player.ts)
  const [focus] = useState(() => focusedPlayer(game.id));
  useEffect(() => clearFocus(game.id), [game.id]);
  // Abierto desde un aviso de valor: una línea de jugador va a su análisis (Valor de jugador); las de equipo, a las recomendaciones
  const af = useAlertFocus(game.id), afLine = af ? basketPlayerLine(af.key) : null;
  const member = useMember();
  const [chosen, setView] = useState<GameView>(() => startView(st, { member, focus: !!focus, pick: from ? (from.who ? 'player' : 'team') : undefined, alert: af ? (afLine ? 'player' : 'other') : undefined }));
  const view = viewFor(chosen, st), tab = tabOf(view), tabs = tabsFor(st), views = tabs.find(t => t.id === tab)!.views;
  // Al volver a una pestaña, la vista que se dejó en ella
  const last = useRef<Partial<Record<GameTab, GameView>>>({});
  last.current[tab] = view;
  const openTab = (id: GameTab) => setView(last.current[id] ?? tabs.find(t => t.id === id)!.views[0][0]);

  const odds = useBasketOdds(game);
  // El marcador de toda la ficha. En juego se pide en todas las pestañas (cada 10 s); terminado, sólo en Estadísticas
  const live = useLiveGame(game, at, useBox(game, st === 'in' || st === 'post' && view === 'box').data, view === 'box');
  const [player, setPlayer] = useState<Picked | null>(from?.who ? pickedOf(from) : null);
  const [teamPick, setTeamPick] = useState<BasketPick | null>(from && !from.who ? from : null);
  // El jugador del aviso, por su nombre en la plantilla (la clave del comparador sólo lleva el nombre), con ese mercado y esa línea
  const rosterOf = (t: BasketSide) => ({ queryKey: ['basket', 'roster', game.league, t.id], queryFn: () => window.api.basket.roster(game.league, t.id), staleTime: 30 * 60e3, enabled: !!afLine && !player });
  const ra = useQuery(rosterOf(game.away)), rh = useQuery(rosterOf(game.home));
  useEffect(() => {
    if (!afLine || player) return;
    for (const [q, t] of [[ra, game.away], [rh, game.home]] as const) {
      const p = q.data?.find(x => x.name.toLowerCase() === afLine.name);
      if (!p) continue;
      const market = (Object.keys(BASKET_MARKETS) as BasketMarket[]).find(k => BASKET_MARKETS[k].label === afLine.label);
      setPlayer({ id: p.id, name: p.name, league: game.league, headshot: p.headshot, teamId: t.id, game, market, line: afLine.line });
      return;
    }
  }, [ra.data, rh.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Valor de jugador» sin jugador elegido enseña las dos plantillas para elegirlo ahí mismo
  const pick: OnPlayer = (p, teamId) => { setPlayer({ id: p.id, name: p.name, league: game.league, headshot: p.headshot, teamId, game }); setView('value'); };
  const openPick = (p: BasketPick) => {
    if (p.who) { setPlayer(pickedOf(p)); setView('value'); } else { setTeamPick(p); setView('points'); }
  };

  const palette = useBasketColors([game.league]);
  const colors = gameColors(palette.of(game.league, game.away.id), palette.of(game.league, game.home.id));
  const ta = useTeam(game.league, game.away.id), th = useTeam(game.league, game.home.id);
  const teams = { away: ta.data, home: th.data, loading: ta.isLoading || th.isLoading };
  const [sheet, setSheet] = useState<string | null>(null);
  useBackLayer(!!sheet, () => setSheet(null));
  if (sheet) return <BasketTeamSheet key={sheet} league={game.league} teamId={sheet} backLabel="Volver al partido" onBack={() => setSheet(null)}
    onPlayer={(p, teamId) => { setSheet(null); pick(p, teamId); }} />;

  const record = (t: BasketSide, x: typeof ta) => [t.record || (x.data?.standing ? `${x.data.standing.w}-${x.data.standing.l}` : ''), st !== 'pre' && x.data?.standing?.pos ? `${x.data.standing.pos}.º` : ''].filter(Boolean).join(' • ');
  const winner = winnerOf(odds.data);
  const rosters = <Rosters game={game} colors={colors} injuries={injuries} current={player?.id} onPick={pick} />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SheetScroll />
      <div className="flex items-center gap-3">
        <button type="button" onClick={onClose} className="flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap text-[15px] font-semibold text-zinc-300 transition hover:text-zinc-50"><ArrowLeft size={17} />Volver<span className="max-sm:sr-only"> a partidos</span></button>
        <Button size="sm" className="ml-auto" onClick={() => openBet({ sport: 'basket', league: LEAGUE_NAME[game.league], event: `${game.away.abbr} @ ${game.home.abbr}` })}><Plus size={14} /><span className="max-sm:sr-only">Apuesta</span></Button>
      </div>
      <h1 className="sr-only">{teamName(game.league, game.away)} contra {teamName(game.league, game.home)}</h1>
      {!palette.ready ? <div className="mk"><div className="mk-caja bg-surface" /></div>
        : <LiveBoard game={game} colors={colors} a={live.a} b={live.b} clock={live.clock} at={live.at} mode={live.mode} run={live.run} phase={phaseOf(game)}
          info={{ a: record(game.away, ta), b: record(game.home, th) }} pos={{ a: ta.data?.standing?.pos, b: th.data?.standing?.pos }} className="vt-partido"
          corner={k => { const t = k === 'a' ? game.away : game.home; return <FavStar name={t.name} logo={t.logo} className={cn('mk-fav text-white/60 hover:bg-white/10 hover:text-white', k === 'a' ? 'l' : 'r')} />; }} />}
      {st === 'pre' && winner && <ProbBar odds={{ a: winner.sides[0].prices[0].price, b: winner.sides[1].prices[0].price }} colors={colors} labels={[teamLabel(game, game.away), teamLabel(game, game.home)]} />}
      <div role="tablist" aria-label="Secciones del partido" className="no-scrollbar flex overflow-x-auto rounded-xl bg-surface p-[5px] sm:gap-1.5">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => openTab(t.id)}
            className={cn('min-h-11 flex-auto cursor-pointer whitespace-nowrap rounded-[9px] px-[5px] text-[13px] font-semibold transition sm:px-4 sm:text-[15px]', tab === t.id ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-400 hover:text-zinc-50')}>{t.label}</button>
        ))}
      </div>
      {views.length > 1 && <div className="flex"><Tabs value={view} onChange={setView} items={views.map(([value, label]) => ({ value, label: value === 'value' && player ? `Valor: ${player.name}` : label }))} /></div>}
      {view === 'claves' ? <Summary game={game} colors={colors} teams={teams} odds={odds.data} injuries={injuries} />
        : view === 'picks' ? <TopPicks game={game} colors={colors} onOpen={openPick} onOdds={() => setView('odds')} />
        : view === 'plan' ? <BasketMatchPlan game={game} />
        : view === 'odds' ? <OddsMain game={game} colors={colors} odds={odds.data} />
        : view === 'points' ? <GamePoints key={teamPick?.id} game={game} odds={odds.data} initial={teamPick?.period && teamPick.pointKind ? { period: teamPick.period, kind: teamPick.pointKind, line: teamPick.line } : undefined} />
        : view === 'lines' ? <BasketLineScanner games={[game]} injuries={injuries} onPick={p => { setPlayer(p); setView('value'); }} />
        : view === 'box' ? <GameStats game={game} colors={colors} live={live} onPick={pick} focus={focus} />
        : view === 'teams' ? <TeamsTab game={game} colors={colors} teams={teams} error={ta.error ?? th.error} onTeam={setSheet} />
        : view === 'h2h' ? <HeadToHead game={game} odds={odds.data} colors={colors} />
        : view === 'rosters' ? rosters
        : view === 'news' ? <MatchNews cards sport="basket" teams={[game.away, game.home].map(t => ({ key: `${game.league}:${t.id}`, name: teamName(game.league, t), logo: t.logo }))} />
        : player ? <BasketAnalyzer key={`${player.id}:${player.market}:${player.line}`} player={player} games={[game]} injuries={injuries} odds={odds.data} />
        : <div className="flex flex-col gap-3"><p className="px-1 text-sm text-zinc-300">Elige un jugador para ver su proyección y el valor de sus líneas en este partido.</p>{rosters}</div>}
    </div>
  );
}

// MMA · Combates: como las demás apps, pero con una tira de carteleras en vez de la de días (las de la UFC en América cogen dos
// días en España: MmaCardStrip, lib/mma-cards.ts). Filtro por estado y organización (UFC, PFL, WOW), combates
// agrupados por evento con el principal arriba y, al pulsar uno, su ficha: comparativa de los luchadores con lo que dice el
// modelo, recomendaciones, cuotas de Winamax, Betway y Bet365 y noticias. Como fútbol y baloncesto, con Partidos / Recomendaciones / Noticias.
import { useCardOdd, useSlipSides } from '@/lib/card-odds';
import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { sectionId, useApp, useLostMatch, useRouteDay, useRouteMatch, useSections } from '@/lib/app-context';
import { useBackLayer } from '@/lib/history';
import { cn } from '@/lib/format';
import type { MmaCard, MmaFight, MmaFighter, MmaOrg } from '@/lib/types';
import { cardDays, cardDaysText, cardKeyOf, defaultCard } from '@/lib/mma-cards';
import { MmaCardStrip } from '@/components/MmaCardStrip';
import { SportOdds } from '@/components/BasketOdds';
import { MmaDayPicks, MmaPicksPage, MmaPicksPanel, PredBlock, usePicks } from '@/components/MmaPicks';
import { MatchNews, NewsDay } from '@/components/MatchNews';
import { useMedia } from '@/lib/use-media';
import { MmaFighterSheet } from '@/components/MmaFighterSheet';
import { MmaSpotlight } from '@/components/MmaSpotlight';
import { fightTime, weightEs, METHOD_ES, resultShort, surname, targetOfFight, winnerText } from '@/components/mma';
import { mmaPhoto } from '@/components/Faces';
import { SheetScroll, CompetitionBlock, LiveSection, addDays, MatchCard, ModeSwitch, longDay, OddsLegend, NoGames, Scoreboard, SheetTabs, StateFilterBar, Toggle, noGamesText, useNextDay, type MatchState, type StateFilter } from '@/components/sport';
import { Badge, Button, ErrorBox, Loading } from '@/components/ui';
import { Panel, TvFrame, TvHeader, panel } from '@/components/viz';
import { GamesSkeleton, MatchSkeleton } from '@/components/Skeletons';
import { FavoritesStrip } from '@/components/Favorites';
import { MyBetsLive } from '@/components/MyBetsLive';
import { SavedPicksPanel } from '@/components/SavedPicks';
import { cardNote } from '@/lib/odds-window';

const stateOf = (f: MmaFight): MatchState => (f.state === 'in' ? 'live' : f.state);
const ORGS: { id: MmaOrg; label: string }[] = [{ id: 'ufc', label: 'UFC' }, { id: 'pfl', label: 'PFL' }, { id: 'wow', label: 'WOW' }];

function loadPref<T>(key: string, def: T): T { try { const v = localStorage.getItem(key); return v == null ? def : JSON.parse(v); } catch { return def; } }
function savePref(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }

type Mode = 'games' | 'picks' | 'news';
// Un luchador en las noticias: su id es la clave (mma/news.js) y su foto, o su bandera, el escudo
const newsSide = (x: MmaFighter) => ({ key: String(x.id), name: x.name, logo: x.photo || x.flag });

export default function MmaFights() {
  // Para saber desde cuándo se leen las cuotas (lib/odds-window.ts) y decirlo en las tarjetas que aún no tienen
  const { settings, openGame, closeMatch } = useApp();
  const addOdd = useCardOdd(), slipSides = useSlipSides('mma');
  const [date, setDate] = useRouteDay();
  const [filter, setFilter] = useState<StateFilter>('all');
  // Se entra siempre en Partidos, como en los demás deportes
  const [mode, pickMode] = useState<Mode>('games');
  const side = useMedia('(min-width: 1280px)'); // las mejores del día al lado de la lista
  // El combate abierto va en la dirección (/mma/partido/<id>): atrás del navegador lo cierra
  const openId = useRouteMatch('mma');
  const [closed, setClosed] = useState<string[]>(() => loadPref('mma-closed', []));
  const [showOdds, setShowOdds] = useState(() => loadPref('mma-odds', true));
  const [orgs, setOrgs] = useState<Record<MmaOrg, boolean>>(() => ({ ufc: true, pfl: true, wow: true, ...loadPref<Partial<Record<MmaOrg, boolean>>>('mma-orgs', {}) }));
  const ok = !!window.api.mma;

  // Carteleras de 4 semanas antes a 6 después del día elegido; el día es el de su combate principal (server/services/mma/dates.js)
  const cardsFrom = addDays(date, -28);
  const cardsQ = useQuery({
    queryKey: ['mma', 'cards', cardsFrom], queryFn: () => window.api.mma.cards(cardsFrom, 70), enabled: ok,
    staleTime: 60e3, refetchInterval: 120_000, placeholderData: keepPreviousData
  });
  const cards = (cardsQ.data ?? []).filter(c => orgs[c.org]);
  const [cardKey, setCardKey] = useState<string | null>(null);
  const dayCards = cards.filter(c => c.day === date);
  // Dos carteleras el mismo día (UFC y PFL): la elegida; si no, la primera
  const sel = dayCards.find(c => c.key === cardKey) ?? dayCards[0] ?? null;
  const pickCard = (c: MmaCard) => { setCardKey(c.key); setDate(c.day); };
  // Al entrar en un día sin cartelera (hoy, casi siempre), a la que está en juego o la próxima. Una vez, y nunca con un combate abierto
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !cardsQ.isSuccess || cardsQ.isPlaceholderData) return;
    jumped.current = true;
    if (openId || cards.some(c => c.day === date)) return;
    const c = defaultCard(cards);
    if (c) { setCardKey(c.key); setDate(c.day); }
  }, [cardsQ.isSuccess, cardsQ.isPlaceholderData, cards, date, openId, setDate]);
  const games = useQuery({
    queryKey: ['mma', 'games', date], queryFn: () => window.api.mma.games(date), enabled: ok,
    refetchInterval: q => (q.state.data?.some(g => g.state === 'in') ? 15_000 : 120_000)
  });
  const all = (games.data ?? []).filter(f => orgs[f.org] && (!sel || cardKeyOf(f) === sel.key));
  const counts = useMemo(() => ({
    all: all.length, live: all.filter(g => g.state === 'in').length, pre: all.filter(g => g.state === 'pre').length, post: all.filter(g => g.state === 'post').length
  }), [all]);
  const shown = all.filter(g => filter === 'all' || stateOf(g) === filter);
  const liveNow = shown.filter(g => g.state === 'in');
  // Por evento: el principal arriba (cardPos 1), y los eventos por hora de su primer combate
  const byEvent = useMemo(() => {
    const m = new Map<string, MmaFight[]>();
    for (const g of shown) if (g.state !== 'in') m.set(g.eventId || g.event, [...(m.get(g.eventId || g.event) ?? []), g]);
    return [...m.entries()].map(([k, list]) => [k, list.slice().sort((x, y) => x.cardPos - y.cardPos)] as const)
      .sort((x, y) => x[1].map(f => f.date).sort()[0].localeCompare(y[1].map(f => f.date).sort()[0]));
  }, [shown]);
  // Sólo los que no han empezado: en juego, las cuotas guardadas son de antes (lib/in-play.ts)
  const pending = useMemo(() => all.filter(g => g.state === 'pre' && !g.cancelled).map(g => ({ id: g.id, ...targetOfFight(g).match, start: g.date })), [all]);
  const board = useQuery({
    queryKey: ['board', 'mma', pending.map(e => e.id).join()], queryFn: () => window.api.odds.board(pending),
    enabled: ok && showOdds && pending.length > 0, refetchInterval: 60_000
  });
  const open = (games.data ?? []).find(g => g.id === openId) ?? null;
  useSections(open || mode !== 'games' ? [] : [
    ...(liveNow.length ? [{ id: 'comp-en-directo', label: 'En directo', count: liveNow.length, live: liveNow.length }] : []),
    ...byEvent.map(([k, list]) => ({ id: sectionId(k), label: list[0].event, count: list.length, live: 0 }))
  ]);
  useLostMatch(!!openId && games.isSuccess && !open);
  const nextDay = useNextDay('mma', date, games.isSuccess && !games.data?.length);
  const openFight = (id: string) => openGame(id, date);

  if (!ok) return <ErrorBox error="Falta reiniciar la app">Para MMA hay que parar <code>npm run dev</code> y volver a lanzarlo.</ErrorBox>;
  if (open) return <FightDetail key={open.id} f={open} onClose={closeMatch} />;
  if (openId && games.isLoading) return <MatchSkeleton app="mma" />;

  const modes = <ModeSwitch value={mode} onChange={pickMode} news sub={sel ? `${sel.event} · ${cardDaysText(sel)}` : longDay(date)} />;
  const strip = <MmaCardStrip cards={cards} value={sel?.key ?? null} onChange={pickCard} loading={cardsQ.isLoading} />;
  // En una cartelera de dos días, cada combate con el suyo delante de la hora («sáb 23:00»)
  const twoDays = !!sel && cardDays(sel).length > 1;
  const whenOf = (g: MmaFight) => (twoDays && g.org !== 'wow' ? `${new Date(g.date).toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' })} ${fightTime(g)}` : fightTime(g));
  // Noticias del día: las de los dos luchadores de cada combate (por si uno se lesiona o se cae del cartel), por evento
  if (mode === 'news') {
    return (
      <div className="flex min-w-0 flex-col gap-5">{modes}
        {strip}
        {games.isLoading ? <GamesSkeleton app="mma" /> : games.error ? <ErrorBox error={games.error} />
          : <NewsDay sport="mma" games={[...liveNow, ...byEvent.flatMap(([, list]) => list)].map(g => ({
            id: g.id, title: `${g.a.name} vs ${g.b.name}`, when: `${g.event} · ${g.cancelled ? 'Cancelado' : whenOf(g)}`, teams: [newsSide(g.a), newsSide(g.b)]
          }))} />}
      </div>
    );
  }
  if (mode === 'picks') {
    return (
      <div className="flex min-w-0 flex-col gap-5">{modes}
        {strip}
        <MmaPicksPage date={date} onOpen={openFight} />
      </div>
    );
  }

  const toggle = (k: string) => { const n = closed.includes(k) ? closed.filter(x => x !== k) : [...closed, k]; setClosed(n); savePref('mma-closed', n); };
  const setOrg = (id: MmaOrg, v: boolean) => { const n = { ...orgs, [id]: v }; setOrgs(n); savePref('mma-orgs', n); };
  const card = (g: MmaFight, featured?: boolean) => {
    const st = stateOf(g), r = g.result;
    const side = (f: MmaFighter, w: 'a' | 'b') => ({ name: f.name, alt: surname(f.name), logo: f.flag, win: !!r && r.winner === w, lose: st === 'post' && !!r && r.winner != null && r.winner !== w });
    return (
      <MatchCard key={g.id} state={st} inSlip={slipSides(g.id)} onClick={() => openFight(g.id)} onOdd={s => addOdd(targetOfFight(g), s)} odds={showOdds && !g.cancelled ? board.data?.[g.id] : null} noOdds={showOdds && board.data && !g.cancelled ? cardNote(g.date, { sport: 'mma' }, settings) : null} featured={featured}
        competition={featured ? g.event : undefined} tag={g.cardPos === 1 ? 'Principal' : g.cardPos === 2 ? 'Co-principal' : undefined}
        time={g.cancelled ? 'Cancelado' : st === 'pre' ? whenOf(g) : st === 'live' ? 'En juego' : 'Final'}
        status={st === 'post' ? [resultShort(g), weightEs(g.weightClass)].filter(Boolean).join(' · ') : st === 'live' ? g.status : [weightEs(g.weightClass), g.rounds >= 5 ? '5 asaltos' : ''].filter(Boolean).join(' · ')}
        a={side(g.a, 'a')} b={side(g.b, 'b')} />
    );
  };
  return (
    <div className="flex flex-col gap-5">
      {modes}
      <MyBetsLive />
      <SavedPicksPanel />
      <FavoritesStrip />
      <StateFilterBar above={strip} value={filter} onChange={setFilter} counts={counts}>
        {ORGS.map(o => <Toggle key={o.id} on={orgs[o.id]} onChange={v => setOrg(o.id, v)} label={o.label} />)}
        <Toggle on={showOdds} onChange={v => { setShowOdds(v); savePref('mma-odds', v); }} label="Cuotas" />
      </StateFilterBar>
      {showOdds && !!shown.length && <OddsLegend />}
      <div className={cn('grid items-start gap-4', side && 'grid-cols-[minmax(0,1fr)_minmax(300px,380px)]')}>
      <div className="flex min-w-0 flex-col gap-5">
      {games.isLoading ? <GamesSkeleton app="mma" /> : games.error ? <ErrorBox error={games.error} />
        : !shown.length ? (
          filter !== 'all' && all.length
            ? <NoGames app="mma" text="Ningún combate de ese día con este filtro." onDay={setDate}><Button size="sm" variant="secondary" onClick={() => setFilter('all')}>Ver todos</Button></NoGames>
            : games.data?.length
              ? <NoGames app="mma" text="Los combates de ese día son de organizaciones que tienes ocultas." onDay={setDate}>
                <Button size="sm" variant="secondary" onClick={() => { const n = { ufc: true, pfl: true, wow: true }; setOrgs(n); savePref('mma-orgs', n); }}>Enseñarlos</Button>
              </NoGames>
              : <NoGames app="mma" text={noGamesText('mma', date)} next={nextDay} onDay={setDate} />
        )
          : <>
            {!!liveNow.length && <LiveSection count={liveNow.length}>{liveNow.map(g => card(g, true))}</LiveSection>}
            {byEvent.map(([k, list]) => (
              <CompetitionBlock key={k} id={sectionId(k)} name={list[0].event} sub={[list[0].orgName, list[0].city].filter(Boolean).join(', ')}
                count={list.length} open={!closed.includes(k)} onToggle={() => toggle(k)}>
                {list.map(g => card(g))}
              </CompetitionBlock>
            ))}
          </>}
      </div>
      {side && <div className="sticky top-0 flex min-w-0 flex-col gap-4"><MmaDayPicks date={date} onOpen={openFight} /></div>}
      </div>
    </div>
  );
}

type Tab = 'tape' | 'picks' | 'odds' | 'news';

function FightDetail({ f, onClose }: { f: MmaFight; onClose: () => void }) {
  const { openBet } = useApp();
  const st = stateOf(f);
  const [tab, setTab] = useState<Tab>(st === 'pre' ? 'picks' : 'tape');
  const [sheet, setSheet] = useState<string | null>(null);
  useBackLayer(!!sheet, () => setSheet(null));
  const t = targetOfFight(f);
  if (sheet) return <MmaFighterSheet key={sheet} id={sheet} backLabel="Combate" onBack={() => setSheet(null)} onFighter={setSheet} />;
  const done = st === 'post' || !!f.cancelled;
  // Su foto en grande con la bandera en la esquina (sin foto, sus iniciales)
  const side = (x: MmaFighter) => ({ name: x.name, short: x.record, logo: x.flag, person: true, photo: mmaPhoto(x) });
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3">
      <SheetScroll />
      <button onClick={onClose} className="flex w-fit cursor-pointer items-center gap-1.5 text-sm text-zinc-400 transition hover:text-zinc-100"><ArrowLeft size={16} />Volver a combates</button>
      <Scoreboard competition={f.event} detail={[f.orgName, weightEs(f.weightClass), `${f.rounds} asaltos`, f.city].filter(Boolean).join(' · ')} state="pre"
        a={side(f.a)} b={side(f.b)}
        center={f.cancelled ? 'Cancelado' : st === 'pre' ? fightTime(f) : st === 'live' ? 'En juego' : f.result?.method ? METHOD_ES[f.result.method] : 'Final'}
        centerSub={st === 'pre' && !f.cancelled ? new Date(f.date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) : st === 'live' ? f.status : [winnerText(f), resultShort(f)].filter(Boolean).join(' · ')}>
        <SheetTabs value={tab} onChange={setTab} items={[
          ['tape', 'Comparativa'], ...(st === 'pre' && !f.cancelled ? [['picks', 'Recomendaciones']] as [Tab, string][] : []), ...(done ? [] : [['odds', 'Cuotas']] as [Tab, string][]), ['news', 'Noticias'] as [Tab, string]
        ]} right={<Button size="sm" onClick={() => openBet({ sport: 'mma', league: f.orgName, event: t.event })}><Plus size={14} /><span className="max-sm:sr-only">Apuesta</span></Button>} />
      </Scoreboard>
      {tab === 'tape' ? <Tape f={f} onFighter={setSheet} /> : tab === 'odds' ? <SportOdds target={t} /> : tab === 'news' ? <MatchNews sport="mma" teams={[newsSide(f.a), newsSide(f.b)]} /> : <MmaPicksPanel m={f} onOdds={() => setTab('odds')} />}
    </div>
  );
}

// Lo que dice el modelo (si no ha empezado), los datos de cada luchador cara a cara y sus últimos combates
function Tape({ f, onFighter }: { f: MmaFight; onFighter: (id: string) => void }) {
  const pre = f.state === 'pre' && !f.cancelled;
  const picks = usePicks(f);
  const qa = useQuery({ queryKey: ['mma', 'fighter', f.a.id], queryFn: () => window.api.mma.fighter(f.a.id), staleTime: 30 * 60e3, retry: false });
  const qb = useQuery({ queryKey: ['mma', 'fighter', f.b.id], queryFn: () => window.api.mma.fighter(f.b.id), staleTime: 30 * 60e3, retry: false });
  const ea = qa.data?.rating?.elo ?? null, eb = qb.data?.rating?.elo ?? null;
  return (
    <div className="flex flex-col gap-2.5">
      {pre && picks.data?.pred && <TvFrame><TvHeader title="Lo que dice el modelo" sub={`fiabilidad ${picks.data.pred.reliability}`}><PredBlock m={f} pred={picks.data.pred} /></TvHeader></TvFrame>}
      <MmaSpotlight f={f} eloA={ea} eloB={eb} cardA={qa.data} cardB={qb.data} onFighter={onFighter} />
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {([[f.a, qa], [f.b, qb]] as const).map(([x, q]) => (
          <div key={x.id} className={cn(panel, 'overflow-hidden')}>
            <div className="flex items-center gap-2.5 border-b border-zinc-800 bg-zinc-900 px-3.5 py-2 text-zinc-50">
              <button onClick={() => onFighter(x.id)} title="Ver su ficha" className="min-w-0 flex-1 cursor-pointer truncate text-left text-[15px] font-semibold hover:text-amber-400">{x.name}</button>
              <span className="font-mono text-[13px] font-bold text-zinc-400">{x.record}</span>
            </div>
            {q.isLoading ? <div className="px-4"><Loading /></div> : !q.data?.history.length ? <div className="px-3.5 py-2.5 text-[13px] text-zinc-500">Sin combates en el historial.</div> : (
              <div className="divide-y divide-zinc-800/60">
                {q.data.history.slice(0, 5).map(h => (
                  <div key={h.id} className="flex items-center gap-2.5 px-3.5 py-1.5 text-[13px]">
                    <Badge tone={h.result === 'G' ? 'success' : h.result === 'P' ? 'danger' : 'neutral'}>{h.result === 'N' ? 'NC' : h.result}</Badge>
                    <div className="min-w-0 flex-1"><div className="truncate">vs {surname(h.opponent.name)}</div><div className="truncate text-xs text-zinc-500">{h.event}</div></div>
                    <span className="shrink-0 text-xs text-zinc-400">{[METHOD_ES[h.method], h.round ? `R${h.round}` : ''].filter(Boolean).join(' ')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <Panel title="Sobre estos datos">
        <p className="px-4 py-2.5 text-[13px] text-zinc-400">El Elo y el historial salen de los combates de UFC, PFL y WOW desde 2016. ESPN no da el método de cada victoria ni la edad, la altura o el peso; WOW sí.</p>
      </Panel>
    </div>
  );
}

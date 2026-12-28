// MMA · Combates: como las demás apps, pero con una tira de carteleras en vez de la de días (las de la UFC en América cogen dos
// días en España: MmaCardStrip, lib/mma-cards.ts). Filtro por estado y organización (UFC, PFL, WOW), combates
// agrupados por evento con el principal arriba y, al pulsar uno, su ficha: comparativa de los luchadores con lo que dice el
// modelo, recomendaciones, cuotas de Winamax, Betway y Bet365 y noticias. Como fútbol y baloncesto, con Partidos / Recomendaciones / Noticias.
import { useCardOdd, useSlipSides } from '@/lib/card-odds';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { sectionId, useApp, useLostMatch, useRouteDay, useRouteMatch, useSections } from '@/lib/app-context';
import { useBackLayer } from '@/lib/history';
import { cn } from '@/lib/format';
import type { MmaCard, MmaFight, MmaFighter, MmaFighterCard, MmaOrg } from '@/lib/types';
import { cardDays, cardDaysText, cardKeyOf, defaultCard } from '@/lib/mma-cards';
import { MmaCardStrip } from '@/components/MmaCardStrip';
import { SportOdds } from '@/components/BasketOdds';
import { MmaDayPicks, MmaPicksPage, MmaPicksPanel, PredBlock, usePicks } from '@/components/MmaPicks';
import { MatchNews, NewsDay } from '@/components/MatchNews';
import { useMedia } from '@/lib/use-media';
import { MmaFighterSheet } from '@/components/MmaFighterSheet';
import { MmaSpotlight } from '@/components/MmaSpotlight';
import { MmaFightCard, MmaNewsHead, MmaPoster } from '@/components/MmaPoster';
import { OrgLogo, withoutOrg } from '@/components/mma-logos';
import { fightCap, fightTime, weightEs, METHOD_ES, surname, targetOfFight } from '@/components/mma';
import { mmaPhoto } from '@/components/Faces';
import { FavStar } from '@/components/Favorites';
import { PickAvatar } from '@/components/PickParts';
import { SheetScroll, CompetitionBlock, LiveSection, addDays, ModeSwitch, longDay, OddsLegend, NoGames, StateFilterBar, Toggle, noGamesText, useNextDay, type MatchState, type StateFilter } from '@/components/sport';
import { Badge, Button, ErrorBox, Loading } from '@/components/ui';
import { Panel, panel } from '@/components/viz';
import { MMA_COLORS, mmaFade, type MmaSide } from '@/lib/mma-colors';
import { teamTint } from '@/lib/basket-colors';
import './basket/moderno.css';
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
    const day = [...liveNow, ...byEvent.flatMap(([, list]) => list)];
    const head = (id: string) => { const g = day.find(x => x.id === id); return g ? <MmaNewsHead f={g} when={fightCap(g)?.big ?? whenOf(g)} /> : null; };
    return (
      <div className="flex min-w-0 flex-col gap-5">{modes}
        {strip}
        {games.isLoading ? <GamesSkeleton app="mma" /> : games.error ? <ErrorBox error={games.error} />
          : <NewsDay sport="mma" head={head} games={day.map(g => ({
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
  // Cada combate, su cartel: la hora y el peso en la cápsula (o cómo va o acabó) y arriba si es el principal y si es por el título
  const card = (g: MmaFight) => {
    const cap = fightCap(g), weight = weightEs(g.weightClass);
    const tags: [ReactNode, ReactNode] = [g.cardPos === 1 ? 'Principal' : g.cardPos === 2 ? 'Co-principal' : null, g.title ? 'Por el título' : g.rounds >= 5 ? '5 asaltos' : null];
    return (
      <MmaFightCard key={g.id} f={g} when={cap?.big ?? whenOf(g)} sub={g.state === 'pre' || g.cancelled ? weight : cap?.sub || weight} tags={tags}
        odds={showOdds && !g.cancelled ? board.data?.[g.id] : null} note={showOdds && board.data && !g.cancelled ? cardNote(g.date, { sport: 'mma' }, settings) : null}
        inSlip={slipSides(g.id)} onOpen={() => openFight(g.id)} onOdd={s => addOdd(targetOfFight(g), s)} />
    );
  };
  // Sin recomendaciones del día (lo normal hasta 48 h antes), la columna de al lado se esconde (empty:hidden) y los carteles cogen todo el ancho
  const cardGrid = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-x-5 gap-y-6';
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
      <div className={cn('grid items-start gap-4', side && 'grid-cols-[minmax(0,1fr)_auto]')}>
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
            {!!liveNow.length && <LiveSection count={liveNow.length}>{liveNow.map(g => card(g))}</LiveSection>}
            {byEvent.map(([k, list]) => (
              <CompetitionBlock key={k} id={sectionId(k)} name={withoutOrg(list[0].event, list[0].orgName)} sub={list[0].city || undefined}
                mark={<OrgLogo org={list[0].org} className="h-4 text-zinc-50" />} count={list.length} open={!closed.includes(k)} onToggle={() => toggle(k)} grid={cardGrid}>
                {list.map(g => card(g))}
              </CompetitionBlock>
            ))}
          </>}
      </div>
      {side && <div className="sticky top-0 flex w-[min(380px,30vw)] min-w-[300px] flex-col gap-4 empty:hidden"><MmaDayPicks date={date} onOpen={openFight} /></div>}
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
  if (sheet) return <MmaFighterSheet key={sheet} id={sheet} side={sheet === f.b.id ? 'b' : 'a'} backLabel="Combate" onBack={() => setSheet(null)} onFighter={setSheet} />;
  const done = st === 'post' || !!f.cancelled;
  const cap = fightCap(f);
  const tabs: [Tab, string][] = [['tape', 'Comparativa'], ...(st === 'pre' && !f.cancelled ? [['picks', 'Recomendaciones']] as [Tab, string][] : []), ...(done ? [] : [['odds', 'Cuotas']] as [Tab, string][]), ['news', 'Noticias']];
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <SheetScroll />
      <div className="flex items-center gap-3">
        <button type="button" onClick={onClose} className="flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap text-[15px] font-semibold text-zinc-300 transition hover:text-zinc-50"><ArrowLeft size={17} />Volver<span className="max-sm:sr-only"> a combates</span></button>
        <Button size="sm" className="ml-auto" onClick={() => openBet({ sport: 'mma', league: f.orgName, event: t.event })}><Plus size={14} /><span className="max-sm:sr-only">Apuesta</span></Button>
      </div>
      <h1 className="sr-only">{f.a.name} contra {f.b.name}</h1>
      <MmaPoster big f={f} className="vt-partido" when={cap?.big ?? fightTime(f)}
        sub={cap ? cap.sub : new Date(f.date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' })}
        top={<><b>{f.event}</b><small>{[weightEs(f.weightClass), `${f.rounds} asaltos`, f.title ? 'por el título' : '', f.city].filter(Boolean).join(' · ')}</small></>}
        org={<><OrgLogo org={f.org} className="h-3" />{f.cardPos === 1 ? ' · principal' : f.cardPos === 2 ? ' · co-principal' : ''}</>}
        corner={k => <FavStar name={f[k].name} logo={f[k].flag} className="shrink-0 text-white/60 hover:bg-white/10 hover:text-white" />} />
      <div role="tablist" aria-label="Secciones del combate" className="no-scrollbar flex overflow-x-auto rounded-xl bg-surface p-[5px] sm:gap-1.5">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={cn('min-h-11 flex-auto cursor-pointer whitespace-nowrap rounded-[9px] px-[5px] text-[13px] font-semibold transition sm:px-4 sm:text-[15px]', tab === id ? 'bg-zinc-100 text-zinc-950' : 'text-zinc-400 hover:text-zinc-50')}>{label}</button>
        ))}
      </div>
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
    <div className="flex flex-col gap-3">
      {pre && picks.data?.pred && <Panel title="Lo que dice el modelo" aside={`fiabilidad ${picks.data.pred.reliability}`}><div className="p-4"><PredBlock m={f} pred={picks.data.pred} /></div></Panel>}
      <MmaSpotlight f={f} eloA={ea} eloB={eb} cardA={qa.data} cardB={qb.data} onFighter={onFighter} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {([['a', qa], ['b', qb]] as const).map(([k, q]) => <LastFights key={k} x={f[k]} side={k} q={q} onFighter={onFighter} />)}
      </div>
      <Panel title="Sobre estos datos">
        <p className="px-4 py-2.5 text-[13px] text-zinc-400">El Elo y el historial salen de los combates de UFC, PFL y WOW desde 2016. ESPN no da el método de cada victoria ni la edad, la altura o el peso; WOW sí.</p>
      </Panel>
    </div>
  );
}

// Los últimos cinco combates de uno, con la cabecera de su color (rojo el primero, azul el segundo) y sus filas teñidas
function LastFights({ x, side, q, onFighter }: { x: MmaFighter; side: MmaSide; q: UseQueryResult<MmaFighterCard>; onFighter: (id: string) => void }) {
  const c = MMA_COLORS[side];
  return (
    <div className={cn(panel, 'overflow-hidden')}>
      <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: mmaFade(side) }}>
        <PickAvatar photo={mmaPhoto(x)} name={x.name} badge={x.flag || undefined} />
        <button onClick={() => onFighter(x.id)} title="Ver su ficha" className="min-w-0 flex-1 cursor-pointer text-left hover:underline">
          <span className="block truncate text-base font-extrabold uppercase tracking-[.02em]">{surname(x.name)}</span>
          <span className="block truncate text-xs text-white/75">{x.name.split(' ')[0]} · últimos combates</span>
        </button>
        <span className="shrink-0 text-[15px] font-bold tnum">{x.record}</span>
      </div>
      {q.isLoading ? <div className="px-4"><Loading /></div> : !q.data?.history.length ? <div className="px-4 py-3 text-[13px] text-zinc-500">Sin combates en el historial.</div> : (
        <div className="divide-y divide-white/[.06]">
          {q.data.history.slice(0, 5).map(h => (
            <div key={h.id} className="flex items-center gap-3 px-4 py-2 text-[13px]" style={teamTint(c.bar, '40%')}>
              <Badge tone={h.result === 'G' ? 'success' : h.result === 'P' ? 'danger' : 'neutral'}>{h.result === 'N' ? 'NC' : h.result}</Badge>
              <div className="min-w-0 flex-1">
                <button onClick={() => onFighter(h.opponent.id)} title="Ver su ficha" className="block max-w-full cursor-pointer truncate text-left font-semibold text-zinc-100 hover:underline">vs {surname(h.opponent.name)}</button>
                <div className="truncate text-xs text-zinc-500">{h.event}</div>
              </div>
              <span className="shrink-0 text-xs text-zinc-400">{[METHOD_ES[h.method], h.round ? `R${h.round}` : ''].filter(Boolean).join(' ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

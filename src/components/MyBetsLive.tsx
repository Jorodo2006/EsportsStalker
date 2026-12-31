// «Tus apuestas» arriba de Partidos, plegadas en la barra de BarraApuestas.tsx: las pendientes de hoy del deporte que se ve (primero las que se están jugando) y cómo van,
// con una barra para las líneas (puntos de un jugador, totales) y quién va por delante en el resto (lib/bet-track.ts). Pulsar
// una abre su partido y, si es de un jugador de baloncesto, sus estadísticas en ese partido (lib/focus-player.ts).
// Sólo las apuestas que saben su partido (ref, las que salen del cupón); las apuntadas a mano sin partido no se pueden seguir.
// Cada selección lleva su cara a la izquierda, como las recomendaciones: la foto del jugador, el tenista o el luchador, o el escudo
// del equipo; en las del partido (totales, empate), las dos (useRefFaces).
import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useApp, useBets, useCurrency } from '@/lib/app-context';
import { periodsDone } from '@/lib/basket-live';
import { trackOf, playerOf, type LiveGame, type Track } from '@/lib/bet-track';
import { focusPlayer } from '@/lib/focus-player';
import { cn, decEs, money, odd } from '@/lib/format';
import { madridDay } from '@/lib/route';
import type { BasketBox, BasketGame, Bet, BetLeg, BetRef, FootballMatch, MmaFight, PickFaceData, Sport, TennisMatch } from '@/lib/types';
import { mmaPhoto, useBasketPhotos, useFootballPhotos, useTennisPhotos } from './Faces';
import { PickAvatar } from './PickParts';

// Desde 24 h antes del partido hasta 12 h después (por si tarda en resolverse)
const BEFORE = 24 * 3600e3, AFTER = 12 * 3600e3;
const sum = (xs: number[]) => xs.reduce((s, x) => s + (Number(x) || 0), 0);

// Una selección: de una combinada salen todas, también las ya resueltas y las que no saben su partido (sin ref: sólo el texto)
type Leg = Pick<BetLeg, 'event' | 'market' | 'selection' | 'odds' | 'status' | 'sport'> & { ref?: BetRef };
const SPORT_NAME: Record<Sport, string> = { lol: 'Esports', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };
type Row = { bet: Bet; legs: Leg[] };
// El partido de una selección como lo enseña la fila, y lo que necesita el seguimiento
export type Snap = { live: LiveGame; label: string; status: string };

const inWindow = (ref: BetRef, now: number) => !!ref.start && +new Date(ref.start) > now - AFTER && +new Date(ref.start) < now + BEFORE;

// Las listas del día de cada deporte, con las mismas claves que sus pantallas: si ya están cargadas no se vuelven a pedir
export function listQuery(sport: Sport, day: string, doubles: boolean) {
  if (sport === 'basket') return { queryKey: ['basket', 'games', day], queryFn: () => window.api.basket.games(day) };
  if (sport === 'football') return { queryKey: ['football', 'games', day], queryFn: () => window.api.football.games(day) };
  if (sport === 'tennis') return doubles
    ? { queryKey: ['tennis', 'doubles', day], queryFn: () => window.api.tennis.doubles(day) }
    : { queryKey: ['tennis', 'games', day], queryFn: () => window.api.tennis.games(day) };
  if (sport === 'mma') return { queryKey: ['mma', 'games', day], queryFn: () => window.api.mma.games(day) };
  return null;
}
const listId = (ref: BetRef) => `${ref.sport}|${/^dbl:/.test(ref.match) ? 'd' : 'g'}|${madridDay(ref.start!)}`;

function basketSnap(g: BasketGame, box?: BasketBox): Snap {
  const away = box?.teams.find(t => t.side === 'away'), home = box?.teams.find(t => t.side === 'home');
  const pa = away?.periods ?? [], pb = home?.periods ?? [];
  // La lista y la ficha no llegan a la vez: manda la que lleva más puntos, como en la cabecera (lib/basket-live.ts). Sin esto el marcador
  // iba por detrás del total del cuarto de la fila de al lado
  const ahead = pa.length === pb.length && sum(pa) + sum(pb) > Number(g.away.score ?? 0) + Number(g.home.score ?? 0);
  const [sa, sb] = ahead ? [sum(pa), sum(pb)] : [g.away.score, g.home.score], fa = Number(sa), fb = Number(sb);
  return {
    live: {
      state: g.state,
      // Como settle.js: 1-2 las mitades (la segunda con la prórroga) y 11-14 los cuartos; en juego, lo que se lleve
      score: p => (p === 0 ? (sa == null ? null : [fa, fb])
        : p === 1 ? (pa.length ? [sum(pa.slice(0, 2)), sum(pb.slice(0, 2))] : null)
          : p === 2 ? (pa.length > 2 ? [sum(pa.slice(2)), sum(pb.slice(2))] : null)
            : p >= 11 && p <= 14 && pa.length > p - 11 ? [pa[p - 11], pb[p - 11]] : null),
      closed: p => { const last = p === 1 ? 2 : p >= 11 && p <= 14 ? p - 10 : null; return last != null && last <= periodsDone(g.status); },
      players: box ? [...(away?.players ?? []), ...(home?.players ?? [])] : undefined
    },
    label: g.state === 'pre' ? `${g.away.abbr} @ ${g.home.abbr}` : `${g.away.abbr} ${sa ?? 0}-${sb ?? 0} ${g.home.abbr}`,
    // En el último minuto ESPN da «15.5» segundos
    status: g.state === 'in' ? g.status.replace(/· (\d{1,2})\.\d$/, (_, s: string) => `· 0:${s.padStart(2, '0')}`) : ''
  };
}

function footballSnap(m: FootballMatch): Snap {
  const goals = m.incidents.filter(e => ['goal', 'penalty', 'owngoal'].includes(e.kind));
  const first = [0, 0] as [number, number];
  for (const e of goals) if (parseInt(e.minute, 10) <= 45) first[e.team === m.home.id ? 0 : 1]++;
  const fa = m.home.score ?? 0, fb = m.away.score ?? 0;
  return {
    live: {
      state: m.off ? 'pre' : m.state,
      score: p => (p === 0 ? [fa, fb] : p === 1 ? first : p === 2 && m.state === 'post' ? [fa - first[0], fb - first[1]] : null),
      scorers: goals.filter(e => e.kind !== 'owngoal').map(e => e.player)
    },
    label: m.state === 'pre' ? `${m.home.short || m.home.name} - ${m.away.short || m.away.name}` : `${m.home.short || m.home.name} ${fa}-${fb} ${m.away.short || m.away.name}`,
    status: m.state === 'in' ? m.status : ''
  };
}

function tennisSnap(m: TennisMatch): Snap {
  const sa = m.a.sets ?? [], sb = m.b.sets ?? [];
  return {
    live: {
      state: m.state,
      score: p => (p === 0 ? [sum(sa), sum(sb)] : p >= 21 && p <= 25 && sa.length > p - 21 ? [sa[p - 21], sb[p - 21]] : null),
      sets: [m.a.setWins.filter(Boolean).length, m.b.setWins.filter(Boolean).length],
      winner: m.state === 'post' ? (m.a.winner ? 'a' : m.b.winner ? 'b' : null) : null
    },
    label: m.state === 'pre' ? `${m.a.short} - ${m.b.short}` : `${m.a.short} ${sa.map((x, i) => `${x}-${sb[i]}`).join(' ')} ${m.b.short}`,
    status: ''
  };
}

function mmaSnap(f: MmaFight): Snap {
  return {
    live: { state: f.cancelled ? 'pre' : f.state, score: () => null, winner: f.state === 'post' && !f.result?.draw && !f.result?.noContest ? f.result?.winner ?? null : null },
    label: `${f.a.name} - ${f.b.name}`, status: f.state === 'in' ? f.status : ''
  };
}

// El partido de cada selección (marcador y cómo va), con las listas del día de su deporte (y la ficha de baloncesto cuando hace falta):
// lo usan «Tus apuestas» y las apuestas favoritas (SavedPicks.tsx). Sólo las que saben su partido y su hora
type AnyGame = BasketGame | FootballMatch | TennisMatch | MmaFight;
function useRefGames(refs: BetRef[]) {
  const lists = [...new Map(refs.map(r => [listId(r), r])).values()];
  // ¿Alguna en juego ahora? Por la hora (el estado llega con la propia consulta): empezada hace menos de 4 h
  const anyLive = refs.some(r => { const t = +new Date(r.start!); return t < Date.now() && t > Date.now() - 4 * 3600e3; });
  const listQs = useQueries({
    // Cada 15 s mientras se juega alguna, y al volver a la app (en el móvil, al desbloquear); si no, cada minuto
    queries: lists.map(r => ({ ...listQuery(r.sport, madridDay(r.start!), /^dbl:/.test(r.match))!, staleTime: 10_000, refetchInterval: anyLive ? 15_000 : 60_000, refetchOnWindowFocus: true }))
  });
  const games = new Map<string, AnyGame>();
  lists.forEach((r, i) => { for (const g of (listQs[i]?.data ?? []) as { id: string }[]) games.set(`${r.sport}|${g.id}`, g as never); });
  return games;
}

export function useRefSnaps(all: (BetRef | undefined)[]) {
  const refs = all.filter((r): r is BetRef => !!r?.start && r.sport !== 'lol');
  const games = useRefGames(refs);

  // La ficha de baloncesto sólo hace falta para las líneas de jugador y los periodos, y desde que empieza
  const boxIds = [...new Set(refs.filter(r => {
    if (r.sport !== 'basket') return false;
    const g = games.get(`basket|${r.match}`) as BasketGame | undefined;
    const [type, period] = r.key.split('|');
    return g && g.state !== 'pre' && (type === 'player' || Number(period) > 0);
  }).map(r => r.match))];
  const boxQs = useQueries({
    queries: boxIds.map(id => {
      const live = (games.get(`basket|${id}`) as BasketGame | undefined)?.state === 'in';
      return { queryKey: ['basket', 'box', id], queryFn: () => window.api.basket.boxscore(id), refetchInterval: live ? 15_000 : false as const, staleTime: live ? 10_000 : 3600e3, refetchOnWindowFocus: live };
    })
  });
  const boxes = new Map(boxIds.map((id, i) => [id, boxQs[i]?.data]));

  return (ref?: BetRef): Snap | null => {
    if (!ref) return null;
    const g = games.get(`${ref.sport}|${ref.match}`);
    if (!g) return null;
    if (ref.sport === 'basket') return basketSnap(g as BasketGame, boxes.get(ref.match));
    if (ref.sport === 'football') return footballSnap(g as FootballMatch);
    if (ref.sport === 'tennis') return tennisSnap(g as TennisMatch);
    if (ref.sport === 'mma') return mmaSnap(g as MmaFight);
    return null;
  };
}

// La cara de una selección: una (el jugador, el tenista o luchador elegido, el equipo) o las dos del partido; null si no se sabe.
// names: el nombre del futbolista de cada línea de jugador (por clave|selección), que su clave no lleva: fprop|estadística|n|equipo|id
// en las recomendaciones y wmx|mercado| en Remates y faltas, donde la selección es el nombre
export type RefFace = PickFaceData | [PickFaceData, PickFaceData];
const httpsUrl = (u?: string | null) => (u && /^https:\/\//.test(u) ? u : undefined);
const titleCase = (s: string) => s.replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

type FaceRef = BetRef & { selection?: string };
// ¿La selección de una de Winamax o de Remates y faltas es un jugador? Un nombre de persona: sin cifras ni las palabras de los
// mercados de equipo
const looksLikePlayer = (s: string) => /^\p{Lu}[\p{L}'’. -]+$/u.test(s.trim()) && !/^(sí|si|no|empate|más|menos|local|visitante|ambos|ninguno|otro|cualquier)\b/i.test(s.trim());

export function useRefFaces(all: (FaceRef | undefined)[], names: Map<string, string> = new Map()) {
  const refs = all.filter((r): r is FaceRef => !!r?.start && r.sport !== 'lol');
  const nameOf = (r: FaceRef) => names.get(r.key + '|' + (r.selection ?? '')) ?? '';
  const footPlayer = (r: FaceRef) => r.sport === 'football' && (r.key.startsWith('fprop|') || (r.key.startsWith('wmx|') && looksLikePlayer(nameOf(r))));
  const games = useRefGames(refs);
  const game = (r: BetRef) => games.get(`${r.sport}|${r.match}`);
  // Las fotos de los jugadores: plantillas de baloncesto, el lote de fútbol y el de tenis
  const basketPhoto = useBasketPhotos(refs.filter(r => r.sport === 'basket' && r.key.startsWith('player|')).flatMap(r => {
    const g = game(r) as BasketGame | undefined;
    return g ? [g.away, g.home].map(t => ({ league: g.league, id: t.id })) : [];
  }));
  const footPhoto = useFootballPhotos(refs.filter(footPlayer).flatMap(r => {
    const g = game(r) as FootballMatch | undefined;
    const [type, , , team, id] = r.key.split('|');
    if (!g) return [];
    return type === 'fprop' ? [{ id, name: nameOf(r), team: (team === g.home.id ? g.home : g.away).name }] : [{ name: nameOf(r), team: '' }];
  }));
  const tennisPhoto = useTennisPhotos(refs.filter(r => r.sport === 'tennis').flatMap(r => {
    const m = game(r) as TennisMatch | undefined;
    return m ? [m.a, m.b].map(p => ({ tour: m.tour, name: p.name, id: p.id })) : [];
  }));

  return (ref?: FaceRef): RefFace | null => {
    const g = ref && game(ref);
    if (!ref || !g) return null;
    const parts = ref.key.split('|');
    const [type, , side] = parts;
    // El lado elegido (ganador, hándicap, 1X2, puntos de un equipo); si no hay, los dos (totales, empate)
    const pick = (a: PickFaceData, b: PickFaceData): RefFace => {
      const s = ref.out === 'a' || ref.out === 'b' ? ref.out : type === 'team_total' && (side === 'a' || side === 'b') ? side : null;
      return s === 'a' ? a : s === 'b' ? b : [a, b];
    };
    const team = (t: { name: string; logo?: string | null }): PickFaceData => ({ logo: httpsUrl(t.logo), name: t.name });
    if (ref.sport === 'basket') {
      const x = g as BasketGame;
      if (type === 'player' && side) {
        const hit = basketPhoto(x.league, { name: side });
        const t = hit?.team === x.home.id ? x.home : hit?.team === x.away.id ? x.away : null;
        return { photo: hit?.photo, name: titleCase(side), badge: httpsUrl(t?.logo) };
      }
      return pick(team(x.away), team(x.home)); // en baloncesto, a es el visitante
    }
    if (ref.sport === 'football') {
      const x = g as FootballMatch;
      if (type === 'fprop') {
        const t = parts[3] === x.home.id ? x.home : x.away;
        const name = nameOf(ref);
        return { photo: footPhoto({ id: parts[4], name }), name: name || t.name, badge: httpsUrl(t.logo) };
      }
      if (footPlayer(ref)) return { photo: footPhoto({ name: nameOf(ref) }), name: nameOf(ref) };
      return pick(team(x.home), team(x.away));
    }
    if (ref.sport === 'tennis') {
      const x = g as TennisMatch;
      const p = (s: TennisMatch['a']): PickFaceData => ({ photo: tennisPhoto({ tour: x.tour, name: s.name, id: s.id }), name: s.name, badge: httpsUrl(s.flag) });
      return pick(p(x.a), p(x.b));
    }
    if (ref.sport === 'mma') {
      const x = g as MmaFight;
      const p = (s: MmaFight['a']): PickFaceData => ({ photo: mmaPhoto(s), name: s.name, badge: httpsUrl(s.flag) });
      return pick(p(x.a), p(x.b));
    }
    return null;
  };
}

// La cara a la izquierda de una selección: una foto o escudo, o los dos del partido montados uno sobre otro
export function RefAvatar({ face }: { face: RefFace | null }) {
  if (!face) return null;
  if (Array.isArray(face)) {
    return (
      <span className="relative h-10 w-10 shrink-0" aria-hidden="true">
        <span className="absolute left-0 top-0 flex"><PickAvatar sm {...face[0]} /></span>
        <span className="absolute bottom-0 right-0 flex"><PickAvatar sm {...face[1]} /></span>
      </span>
    );
  }
  return <span className="flex shrink-0" aria-hidden="true"><PickAvatar {...face} /></span>;
}

export type MyBets = ReturnType<typeof useMyBets>;

// Las pendientes con algún partido de hoy de este deporte, en el orden en que se enseñan, con lo que necesita la barra para
// resumirlas plegadas: cuántas se juegan ahora, cuántas selecciones en juego van bien y cuándo empieza la próxima
export function useMyBets() {
  const { app } = useApp();
  const bets = useBets();

  // Una combinada sale entera (todas sus selecciones, de cualquier deporte y también las ya resueltas), en cada deporte que tenga
  // alguna selección suya por jugarse: una de tenis y fútbol, en los dos
  const rows = useMemo<Row[]>(() => {
    const now = Date.now();
    return (bets.data ?? []).filter(b => b.status === 'pending').flatMap(b => {
      if (b.legs?.length) {
        const mine = b.legs.some(l => l.ref && l.status === 'pending' && l.ref.sport === app && inWindow(l.ref, now));
        return mine ? [{ bet: b, legs: b.legs.map(l => ({ event: l.event, market: l.market, selection: l.selection, odds: l.odds, status: l.status, sport: l.sport, ref: l.ref })) }] : [];
      }
      return b.ref?.sport === app && inWindow(b.ref, now)
        ? [{ bet: b, legs: [{ event: b.event, market: b.market, selection: b.selection, odds: b.odds, status: 'pending' as const, sport: b.ref.sport, ref: b.ref }] }] : [];
    });
  }, [bets.data, app]);

  // Sólo hace falta el partido de las que aún se juegan
  const refs = rows.flatMap(r => r.legs.filter(l => l.status === 'pending').map(l => l.ref)).filter((r): r is BetRef => !!r?.start && r.sport !== 'lol');
  const snapOf = useRefSnaps(refs);
  // El nombre del futbolista de sus líneas, del texto de la selección: «Nombre: 2 o más remates» en las recomendaciones y el nombre
  // solo en las de Remates y faltas (wmx|…, como las de Winamax)
  const names = new Map(rows.flatMap(r => r.legs).filter(l => l.ref?.sport === 'football' && /^(fprop|wmx)\|/.test(l.ref.key))
    .map(l => [l.ref!.key + '|' + l.selection, [l.selection, l.market].map(t => /^([^:]+):/.exec(t ?? '')?.[1]).find(Boolean)?.trim() ?? l.selection.trim()]));
  const faceOf = useRefFaces(rows.flatMap(r => r.legs.map(l => l.ref && { ...l.ref, selection: l.selection })), names);

  // Primero lo que se está jugando, luego lo que empieza antes
  const rank = (r: Row) => {
    const snaps = r.legs.map(l => snapOf(l.ref));
    const live = snaps.some(s => s?.live.state === 'in');
    const next = Math.min(...r.legs.filter(l => l.status === 'pending' && l.ref?.start).map(l => +new Date(l.ref!.start!)));
    return (live ? 0 : 1e15) + (isFinite(next) ? next : 0);
  };
  const list = rows.slice().sort((a, b) => rank(a) - rank(b));
  const playing = rows.flatMap(r => r.legs).filter(l => l.status === 'pending' && !!l.ref && snapOf(l.ref)?.live.state === 'in');
  const live = rows.filter(r => r.legs.some(l => playing.includes(l))).length;
  const good = playing.filter(l => trackOf(l.ref!, snapOf(l.ref)?.live, l.selection)?.mood === 'good').length;
  const now = Date.now();
  const next = rows.flatMap(r => r.legs).filter(l => l.status === 'pending' && l.ref?.start && +new Date(l.ref.start) > now)
    .map(l => l.ref!.start!).sort()[0] ?? null;
  return { list, snapOf, faceOf, live, good, next };
}

export function MyBetsList({ data }: { data: MyBets }) {
  const { app, openGame, openList, go } = useApp();
  const cur = useCurrency();
  const { list, snapOf, faceOf } = data;
  const shown = list.slice(0, 8);

  const open = (l: Leg) => {
    const { ref } = l;
    if (!ref) return;
    if (ref.sport === 'lol') { openList('lol'); return; }
    const who = playerOf(ref);
    if (who && ref.sport === 'basket') focusPlayer(ref.match, who);
    openGame(ref.match, ref.start ? madridDay(ref.start) : undefined, ref.sport);
  };

  return (
    <div className="divide-y divide-zinc-800/60">
      {shown.map(({ bet, legs }) => {
        const combo = !!bet.legs?.length;
        // Cómo va la combinada: las ya acertadas y, de las que se juegan, las que ahora mismo van bien
        const won = legs.filter(l => l.status === 'won').length;
        const going = legs.filter(l => l.status === 'pending' && !!l.ref && trackOf(l.ref, snapOf(l.ref)?.live, l.selection)?.mood === 'good').length;
        return (
          <div key={bet.id} className="py-1">
            {combo && (
              <div className="flex items-baseline justify-between gap-3 px-5 pt-1.5 text-xs">
                <span className="font-medium text-zinc-300">Combinada de {legs.length}
                  {(won > 0 || going > 0) && <span className="font-normal text-emerald-400"> · {[won && `${won} acertada${won === 1 ? '' : 's'}`, going && `${going} va${going === 1 ? '' : 'n'} bien`].filter(Boolean).join(', ')}</span>}
                </span>
                <span className="text-zinc-500 tnum">{money(bet.stake, cur)} a {odd(bet.odds)}</span>
              </div>
            )}
            {legs.map((l, i) => (
              <LegRow key={i} leg={l} snap={l.status === 'pending' ? snapOf(l.ref) : null} face={faceOf(l.ref && { ...l.ref, selection: l.selection })} onOpen={() => open(l)}
                other={!!l.sport && l.sport !== app} stake={combo ? null : money(bet.stake, cur)} />
            ))}
          </div>
        );
      })}
      <button type="button" onClick={() => go('bets')} className="flex w-full cursor-pointer items-center justify-center gap-1 px-5 py-2.5 text-xs text-zinc-400 transition hover:text-zinc-100">
        {list.length > shown.length ? `${list.length - shown.length} más en Mis apuestas` : 'Ver todas en Mis apuestas'}<ChevronRight size={13} />
      </button>
    </div>
  );
}

const MOOD_TEXT = { good: 'text-emerald-400', bad: 'text-rose-300', even: 'text-zinc-300' } as const;
const MOOD_FILL = { good: 'bg-emerald-500', bad: 'bg-rose-400', even: 'bg-amber-500' } as const;

function when(ref: BetRef) {
  const d = new Date(ref.start!);
  const today = madridDay(new Date().toISOString()) === madridDay(ref.start!);
  const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
  return today ? `Hoy ${time}` : `${d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' })} ${time}`;
}

// Las selecciones ya resueltas de una combinada: lo que fue, sin barra
const SETTLED = { won: ['Acertada', 'text-emerald-400'], lost: ['Fallada', 'text-rose-300'], void: ['Nula', 'text-sky-300'] } as const;

function LegRow({ leg, snap, face, stake, other, onOpen }: { leg: Leg; snap: Snap | null; face: RefFace | null; stake: string | null; other: boolean; onOpen: () => void }) {
  const { ref } = leg;
  const t: Track | null = ref && leg.status === 'pending' ? trackOf(ref, snap?.live, leg.selection) : null;
  const state = snap?.live.state;
  const player = ref?.sport === 'basket' && !!playerOf(ref);
  const done = leg.status !== 'pending' ? SETTLED[leg.status] : null;
  // El marcador va a la derecha, para que no se corte en el móvil; debajo, el cuarto y el reloj, o la hora. Una selección sin
  // partido (apuntada a mano) no se puede abrir
  return (
    <button type="button" onClick={onOpen} disabled={!ref} title={!ref ? undefined : player ? 'Ver sus estadísticas en el partido' : 'Abrir el partido'}
      className={cn('group flex w-full flex-col gap-1.5 px-5 py-2 text-left transition', ref ? 'cursor-pointer hover:bg-zinc-800/30' : 'cursor-default')}>
      <span className="flex w-full items-center gap-3">
        <RefAvatar face={face} />
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-sm font-medium', done ? 'text-zinc-300' : 'text-zinc-50')}>{decEs(leg.selection) || decEs(leg.market)}</span>
          <span className="block truncate text-xs text-zinc-500">
            {[other && leg.sport && SPORT_NAME[leg.sport], decEs(leg.market), stake ? `${stake} a ${odd(leg.odds)}` : leg.odds > 1 ? odd(leg.odds) : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="max-w-[45%] shrink-0 text-right text-xs tnum">
          <span className="block truncate font-medium text-zinc-200">{snap?.label ?? leg.event}</span>
          {done ? <span className={cn('block', done[1])}>{done[0]}</span>
            : state === 'in' ? <span className="block truncate text-directo">{snap?.status || 'En juego'}</span>
              : state === 'post' ? <span className="block text-zinc-500">Final · por resolver</span>
                : ref?.start ? <span className="block text-zinc-400">{when(ref)}</span> : null}
        </span>
        <ChevronRight size={14} className={cn('shrink-0 text-zinc-600 transition group-hover:text-zinc-300', !ref && 'invisible')} />
      </span>
      {t?.kind === 'bar' && <span className={cn('flex w-full', face && 'pl-[52px]')}><TrackBar t={t} /></span>}
      {t?.kind === 'lead' && <span className={cn('text-xs font-medium', MOOD_TEXT[t.mood], face && 'pl-[52px]')}>{t.text}</span>}
    </button>
  );
}

// La cifra frente a la línea. En un «más de», la barra se llena hasta la línea; en un «menos de», también, y pasarla es perderla
export function TrackBar({ t }: { t: Extract<Track, { kind: 'bar' }> }) {
  const fill = Math.min(1, t.line > 0 ? t.value / t.line : 1);
  const v = String(t.value).replace('.', ',');
  const note = t.dnp ? 'No ha jugado'
    : t.over ? (t.value > t.line ? 'Conseguida' : t.done ? 'No llegó' : `Faltan ${String(Math.ceil(t.line - t.value)).replace('.', ',')}`)
      : (t.value > t.line ? 'Se ha pasado' : t.done ? 'Conseguida' : `Margen ${String(Math.ceil(t.line - t.value) - 1).replace('.', ',')}`);
  return (
    <span className="flex w-full items-center gap-3">
      <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuemin={0} aria-valuemax={t.line} aria-valuenow={t.value}
        aria-label={`${t.player ? t.player + ', ' : ''}${t.what.toLowerCase()}: ${v} de ${decEs(String(t.line))}`}>
        <span className={cn('absolute inset-y-0 left-0 rounded-full', MOOD_FILL[t.mood])} style={{ width: `${Math.max(fill * 100, t.value ? 4 : 0)}%` }} />
      </span>
      <span className="shrink-0 text-xs tnum">
        <span className={cn('font-semibold', MOOD_TEXT[t.mood])}>{v}</span>
        <span className="text-zinc-500"> / {decEs(String(t.line))}<span className="max-sm:hidden"> {t.what.toLowerCase()}</span></span>
        <span className={cn('ml-2', MOOD_TEXT[t.mood])}>{note}</span>
      </span>
    </span>
  );
}

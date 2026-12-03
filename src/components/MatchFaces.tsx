// Las caras de los partidos de las cuotas (Surebets y «Bet365 paga más»): escudos, tenistas y luchadores, y en las líneas de jugador
// de baloncesto, su foto. Esos partidos no llevan el id de la app, sólo los nombres con que los guardó el programador de lecturas
// (odds.matches: baloncesto a = visitante, fútbol a = local, tenis y MMA como en la app), así que se buscan por los nombres en la
// lista de su día (las mismas consultas que Partidos: no cuesta peticiones nuevas si ya se han abierto)
import { useQueries } from '@tanstack/react-query';
import { tennisHeadshot } from '@/lib/plan-sources';
import { madridDay } from '@/lib/route';
import { cn } from '@/lib/format';
import type { BasketGame, BasketRosterPlayer, FootballMatch, MmaFight, PickFaceData, Sport, TennisMatch } from '@/lib/types';
import { listQuery } from './MyBetsLive';
import { PickAvatar } from './PickParts';

export interface OddsMatchRef { a: { name: string }; b: { name: string }; start: string; sport: Sport; league: string }
interface Found { a: PickFaceData; b: PickFaceData; basket?: BasketGame }

const SPORTS: Sport[] = ['basket', 'football', 'tennis', 'mma'];
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+(jr|sr|ii|iii|iv)\.?$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const https = (u?: string | null) => (u && /^https:\/\//.test(u) ? u : undefined);
const pairKey = (sport: Sport, a: string, b: string) => `${sport}|${norm(a)}|${norm(b)}`;
// Un equipo: su escudo y, si no lo tiene (equipos pequeños de la Copa), sus iniciales
const team = (t: { name: string; logo?: string | null }): PickFaceData => ({ logo: https(t.logo), name: t.name });

// Cada partido de la lista de un deporte con sus dos caras, en el orden de las cuotas
function sidesOf(sport: Sport, g: unknown): [string, string, Found] | null {
  if (sport === 'basket') {
    const x = g as BasketGame;
    return [x.away.name, x.home.name, { a: team(x.away), b: team(x.home), basket: x }];
  }
  if (sport === 'football') {
    const x = g as FootballMatch;
    return [x.home.name, x.away.name, { a: team(x.home), b: team(x.away) }];
  }
  if (sport === 'tennis') {
    const x = g as TennisMatch;
    const p = (s: TennisMatch['a']): PickFaceData => ({ photo: tennisHeadshot(s.id), name: s.name, badge: https(s.flag) });
    return [x.a.name, x.b.name, { a: p(x.a), b: p(x.b) }];
  }
  if (sport === 'mma') {
    const x = g as MmaFight;
    const p = (s: MmaFight['a']): PickFaceData => ({ photo: https(s.photo), name: s.name, badge: https(s.flag) });
    return [x.a.name, x.b.name, { a: p(x.a), b: p(x.b) }];
  }
  return null;
}

// items: cada partido con las claves de sus mercados (para saber si hacen falta las plantillas de baloncesto). Devuelve
// sides(m): las dos caras del partido (o null si no se encuentra) y faceOf(m, key, out): la cara de una selección
// (el jugador de una línea de jugador, el equipo o jugador de un ganador, hándicap o puntos de un equipo) o null si es del partido
export function useMatchFaces(items: { match: OddsMatchRef; keys: string[] }[]) {
  const lists = [...new Map(items.filter(x => SPORTS.includes(x.match.sport) && x.match.start)
    .map(x => { const day = madridDay(x.match.start); return [`${x.match.sport}|${day}`, { sport: x.match.sport, day }] as const; })).values()];
  const listQs = useQueries({ queries: lists.map(l => ({ ...listQuery(l.sport, l.day, false)!, staleTime: 5 * 60e3 })) });
  const found = new Map<string, Found>();
  lists.forEach((l, i) => {
    for (const g of (listQs[i]?.data ?? []) as unknown[]) {
      const s = sidesOf(l.sport, g);
      if (!s) continue;
      found.set(pairKey(l.sport, s[0], s[1]), s[2]);
      found.set(pairKey(l.sport, s[1], s[0]), { ...s[2], a: s[2].b, b: s[2].a }); // por si se guardó al revés
    }
  });
  const sides = (m: OddsMatchRef) => found.get(pairKey(m.sport, m.a.name, m.b.name)) ?? null;

  // Plantillas de los dos equipos de los partidos de baloncesto con líneas de jugador (las fotos de los jugadores)
  const teams = [...new Map(items.filter(x => x.match.sport === 'basket' && x.keys.some(k => k.startsWith('player|')))
    .map(x => sides(x.match)?.basket).filter((g): g is BasketGame => !!g)
    .flatMap(g => [g.away, g.home].map(t => [`${g.league}|${t.id}`, { league: g.league, id: t.id, logo: t.logo }] as const))).values()];
  const rosterQs = useQueries({
    queries: teams.map(t => ({ queryKey: ['basket', 'roster', t.league, t.id], queryFn: () => window.api.basket.roster(t.league, t.id), staleTime: 30 * 60e3 }))
  });
  const players = new Map<string, PickFaceData>();
  teams.forEach((t, i) => {
    for (const p of (rosterQs[i]?.data ?? []) as BasketRosterPlayer[]) players.set(`${t.league}|${norm(p.name)}`, { photo: https(p.headshot), name: p.name, badge: https(t.logo) });
  });

  const faceOf = (m: OddsMatchRef, key: string, out?: string): PickFaceData | null => {
    const s = sides(m);
    const [type, , side = ''] = key.split('|');
    if (type === 'player') {
      const who = side;
      const hit = s?.basket && players.get(`${s.basket.league}|${norm(who)}`);
      return hit || { name: who.replace(/\b\w/g, c => c.toUpperCase()) };
    }
    if (!s) return null;
    if (out === 'a' || out === 'b') return s[out];
    if (side === 'a' || side === 'b') return s[side];
    return null;
  };
  return { sides, faceOf };
}

// Las dos caras de un partido, una junto a la otra (escudos, o fotos con su bandera)
export function MatchDuo({ sides, className }: { sides: Found | { a: PickFaceData; b: PickFaceData } | null; className?: string }) {
  if (!sides) return null;
  return (
    <span className={cn('flex shrink-0 items-center -space-x-2', className)} aria-hidden="true">
      <PickAvatar {...sides.a} />
      <PickAvatar {...sides.b} />
    </span>
  );
}

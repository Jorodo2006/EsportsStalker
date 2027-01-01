import { tipOf } from './basket-names';
import { teamName } from './basket-list';
import type { BasketLeagueId, BetModelo, BetRef, FootballLineRow, FootballTeam, MmaFighter, MmaLineRow, PickFaceData, TennisBoard, TennisMatch, TennisPick } from '@/lib/types';
import { farAbove, isApart, playerKeyOf, type BasketPick } from '@/lib/basket-picks';
import { cheapLadder } from '@/lib/value';
import { basketPrediction } from '@/lib/predictions';
import type { PlanPick, PlanSport } from '@/lib/plan';

// Adaptadores: pasan todas las líneas calculadas de cada deporte (no sólo la más fiable de cada partido) a la forma común del
// plan. Con todas, el plan puede buscar la mejor combinada o sencilla para la cuota pedida, no sólo juntar las de cuota baja

const HALF_DAY = 12 * 3600_000;

// Días (hora de España, AAAA-MM-DD) que hay que pedir a los servicios para cubrir las próximas 48 h. Sin repetir y en orden.
// Se mira cada 12 h: con saltos de 24 h, el día de 23 h del cambio de hora de octubre podía quedarse sin pedir
export function windowDays(now: number): string[] {
  const fmt = (t: number) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  return [...new Set([0, 1, 2, 3, 4].map(i => fmt(now + i * HALF_DAY)))];
}

// La parte de la apuesta, a o b: la selección de un jugador o equipo (side) o la de quien se habla en una línea suya (who)
type Side = 'a' | 'b' | null;
const sideOf = (pk: { side?: 'a' | 'b' | null; who?: 'a' | 'b' | null }): Side => pk.side ?? (pk.who === 'a' || pk.who === 'b' ? pk.who : null);
const https = (v?: string | null) => (v && /^https:\/\//.test(v) ? v : undefined);
// Las caras, como en las recomendaciones de cada deporte (PickAvatar) y en los avisos de valor (photoOf de alerts.js): el jugador
// o el luchador de la selección con su bandera; en fútbol, el escudo del equipo; en las del partido entero, los dos
export const tennisHeadshot = (id: string) => (/^\d+$/.test(id) ? `https://a.espncdn.com/i/headshots/tennis/players/full/${id}.png` : undefined);
const pair = (a?: string | null, b?: string | null): PickFaceData => ({ pair: [https(a), https(b)].filter((x): x is string => !!x) });
export const tennisFace = (m: Pick<TennisMatch, 'a' | 'b'>, pk: TennisPick): PickFaceData => {
  const s = sideOf(pk);
  return s ? { photo: tennisHeadshot(m[s].id), name: m[s].name, badge: https(m[s].flag) } : pair(m.a.flag, m.b.flag);
};
export const footballFace = (r: { home: Pick<FootballTeam, 'logo'>; away: Pick<FootballTeam, 'logo'> }, pk: TennisPick & { who?: Side }): PickFaceData => {
  const s = sideOf(pk), team = s === 'a' ? r.home : s === 'b' ? r.away : null;
  return team?.logo ? { logo: https(team.logo) } : pair(r.home.logo, r.away.logo);
};
export const mmaFace = (r: { a: Pick<MmaFighter, 'name' | 'photo' | 'flag'>; b: Pick<MmaFighter, 'name' | 'photo' | 'flag'> }, pk: TennisPick & { who?: Side }): PickFaceData => {
  const s = sideOf(pk);
  return s ? { photo: fotoMma(r[s].photo), name: r[s].name, badge: https(r[s].flag) } : pair(r.a.flag, r.b.flag);
};
// La del luchador: la de ESPN o wowmma.com, o la de SofaScore que da nuestro servidor (mma/sofascore.js), sin dominio
const fotoMma = (u?: string | null) => (u && /^\/api\/mma\/foto\/[A-Za-z0-9%:-]+(\?v=\d+)?$/.test(u) ? u : https(u));
export const basketFace = (pk: BasketPick): PickFaceData => {
  const g = pk.game;
  if (pk.who) {
    const team = g.home.id === pk.who.teamId ? g.home : g.away.id === pk.who.teamId ? g.away : null;
    return { photo: https(pk.who.headshot), name: pk.who.name, badge: https(team?.logo) };
  }
  if (pk.pointKind === 'home' || pk.pointKind === 'away') return { logo: https(g[pk.pointKind].logo) };
  return pair(g.away.logo, g.home.logo);
};

// Una línea de tenis, fútbol o MMA en la forma del plan. El id de la línea es «clave#selección» (como en las recomendaciones)
// Lo que decía una recomendación, para la apuesta que sale de ella (ref.modelo): el canal de Telegram lo usa para el sello «Modelo
// Sharpex», la probabilidad, el porqué y la tarjeta (server/services/bets/canal)
export const modeloOf = (pk: TennisPick, partido: string, cara?: PickFaceData): BetModelo =>
  ({ p: pk.p, fiab: pk.rel.score, ev: pk.ev, titulo: pk.title, partido, ...(pk.why ? { porque: pk.why } : {}), ...(cara ? { cara } : {}) });

function one(sport: Exclude<PlanSport, 'basket'>, matchId: string, start: string, event: string, league: string, pk: TennisPick, face: PickFaceData): PlanPick {
  return {
    id: `${sport}:${matchId}:${pk.id}`, sport, match: `${sport}:${matchId}`, event, league, title: pk.title, start, book: pk.book,
    price: pk.price, p: pk.p, ev: pk.ev, rel: pk.rel.score, market: pk.market, selection: pk.selection, face, side: sideOf(pk), pm: pk.pModel,
    ...(pk.story || pk.why ? { why: pk.story || pk.why } : {}), ...refOf(sport, matchId, start, pk.id)
  };
}
const unique = (list: PlanPick[]) => [...new Map(list.map(p => [p.id, p])).values()];

// El id de una línea es «clave#selección» (como en las recomendaciones de cada deporte)
function refOf(sport: PlanSport, match: string, start: string, id: string): { ref?: BetRef } {
  const [key, out] = String(id).split('#');
  return key && out ? { ref: { sport, match, key, out, start } } : {};
}

// Una sola línea de cada deporte (la estrella de las recomendaciones la guarda así) y todas las de su pantalla (el plan)
export const tennisPlanPick = (m: Pick<TennisMatch, 'id' | 'date' | 'tournament' | 'a' | 'b'>, pk: TennisPick) =>
  one('tennis', m.id, m.date, `${m.a.name} vs ${m.b.name}`, m.tournament, pk, tennisFace(m, pk));
export const fromTennisBoard = (board: TennisBoard): PlanPick[] => unique(board.matches.flatMap(x => x.picks.map(pk => tennisPlanPick(x.m, pk))));

type FootballRow = Pick<FootballLineRow, 'id' | 'date' | 'leagueName' | 'home' | 'away'>;
export const footballPlanPick = (r: FootballRow, pk: FootballLineRow['pick']) =>
  one('football', r.id, r.date, `${r.home.name} vs ${r.away.name}`, r.leagueName, pk, footballFace(r, pk));
export const fromFootballLines = (rows: FootballLineRow[]): PlanPick[] => unique(rows.map(r => footballPlanPick(r, r.pick)));

type MmaRow = Pick<MmaLineRow, 'id' | 'date' | 'orgName' | 'a' | 'b'>;
export const mmaPlanPick = (r: MmaRow, pk: MmaLineRow['pick']) => one('mma', r.id, r.date, `${r.a.name} vs ${r.b.name}`, r.orgName, pk, mmaFace(r, pk));
export const fromMmaLines = (rows: MmaLineRow[]): PlanPick[] => unique(rows.map(r => mmaPlanPick(r, r.pick)));

const BASKET_LEAGUE: Record<BasketLeagueId, string> = { nba: 'NBA', wnba: 'WNBA', euroleague: 'Euroliga', eurocup: 'EuroCup', nbl: 'NBL' };

// Baloncesto: las recomendaciones que calcula el servicio basket (useBasketPicks), jugadores y puntos de equipo. El ref de las de jugador
// lleva la clave del cupón (playerKeyOf); las de puntos, la de bets.predictions (basketPrediction), con la que también se siguen
export function basketPlanPick(pk: BasketPick): PlanPick {
  const g = pk.game;
  const key = playerKeyOf(pk) ?? basketPrediction(pk)?.key;
  return {
    id: `basket:${g.id}:${pk.id}`, sport: 'basket', match: `basket:${g.id}`, event: `${teamName(g.league, g.away)} @ ${teamName(g.league, g.home)}`, league: BASKET_LEAGUE[g.league] ?? g.league,
    title: pk.title, start: tipOf(g), book: pk.book ?? '', price: pk.price, p: pk.p, ev: pk.ev, rel: pk.rel.score,
    market: pk.market, selection: pk.selection, face: basketFace(pk), pm: pk.pModel, ...(isApart(pk) ? { apart: true } : {}), ...(farAbove(pk) ? { doubtful: true } : {}), ...(cheapLadder(pk.oneSided, pk.price) ? { cheap: true } : {}),
    side: pk.who ? (pk.who.teamId === g.away.id ? 'a' : pk.who.teamId === g.home.id ? 'b' : null) : pk.pointKind === 'away' ? 'a' : pk.pointKind === 'home' ? 'b' : null,
    ...(key ? { ref: { sport: 'basket' as const, match: g.id, key, out: pk.side, start: tipOf(g) } } : {})
  };
}
// Las que se alejan mucho de la casa y en las que las casas no coinciden no entran: el plan busca lo más probable y ahí la probabilidad sale inflada
export const fromBasket = (picks: BasketPick[]): PlanPick[] => unique(picks.filter(pk => !farAbove(pk) && !isApart(pk)).map(basketPlanPick));

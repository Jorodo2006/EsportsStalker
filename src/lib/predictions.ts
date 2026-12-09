// Manda al servidor las recomendaciones que se están viendo, para medir después si el modelo acierta (Mis apuestas →
// Acierto del modelo), de partidos que no han empezado: de baloncesto, todas las líneas que calcula (las recomendadas se separan al
// mirarlas, y así se puede medir cuánto debe pesar el modelo frente a la casa sin quedarse sólo con aquellas en que no coinciden); de
// tenis y fútbol, todas las que enseña (la principal es "la más fiable", que puede no tener valor). No repite las que no han cambiado
// y las manda en tandas de 400 cada pocos segundos hasta acabar: una jornada de baloncesto son miles de líneas.
import { BASKET_MARKETS } from './basket-model';
import { POINT_PERIODS } from './basket-teams';
import type { BasketPick } from './basket-picks';
import { alert, firstTime } from './notify';
import type { ChallengerMatchPicks, ChallengerPick, FootballPick, MmaPick, PredictionIn, TennisPick } from './types';

const sent = new Map<string, string>();
let queue: PredictionIn[] = [];
let timer: number | undefined;

// Una recomendación que merece aviso: mucho valor y bastante fiable (como las de arriba de Recomendaciones)
const STRONG_EV = 0.08, STRONG_REL = 65;

// alert: false, sin aviso de recomendación fuerte (las que se registran para medirlas pero no se enseñan, como el Valor de los Challenger)
export function logPredictions(list: PredictionIn[], { alert: notify = true }: { alert?: boolean } = {}) {
  const now = Date.now();
  const strong: PredictionIn[] = [];
  for (const x of list) {
    if (!x.start || +new Date(x.start) <= now) continue;
    if (notify && x.ev >= STRONG_EV && (x.rel ?? 0) >= STRONG_REL && firstTime(`pick:${x.match}|${x.key}|${x.out}`)) strong.push(x);
    const id = `${x.match}|${x.key}|${x.out}`, sig = `${x.price}|${x.p.toFixed(3)}`;
    if (sent.get(id) === sig) continue;
    sent.set(id, sig);
    queue = queue.filter(q => `${q.match}|${q.key}|${q.out}` !== id);
    queue.push(x);
  }
  // Un solo aviso aunque salgan varias a la vez (al abrir la app por la mañana pueden ser decenas): la mejor, y cuántas más
  if (strong.length) {
    const x = strong.sort((a, b) => b.ev - a.ev)[0];
    const what = `${x.title} (${x.event}) · cuota ${x.price.toFixed(2)}${x.book ? ` en ${x.book}` : ''} · probabilidad ${Math.round(x.p * 100)} %`;
    alert('picks', strong.length === 1 ? 'Recomendación fuerte' : `${strong.length} recomendaciones fuertes`, strong.length === 1 ? what : `La mejor: ${what}`, 'picks');
  }
  flush();
}

function flush() {
  if (!queue.length || timer) return;
  timer = window.setTimeout(() => {
    const batch = queue.splice(0, 400);
    // Si falla no pasa nada: se volverá a mandar la próxima vez que cambie
    window.api.bets.recordPredictions(batch)
      .catch(() => { for (const x of batch) sent.delete(`${x.match}|${x.key}|${x.out}`); })
      .finally(() => { timer = undefined; flush(); });
  }, 4000);
}

// Baloncesto: la clave del mercado es la misma del comparador de cuotas, con la que se resuelven las apuestas
export function basketPrediction(p: BasketPick): PredictionIn | null {
  const base = { sport: 'basket' as const, match: p.game.id, start: p.game.date, event: `${p.game.away.abbr} @ ${p.game.home.abbr}`, league: p.game.cup ? 'NBA Cup' : p.game.league.toUpperCase(), out: p.side, title: p.title, book: p.book, price: p.price, p: p.p, pModel: p.pModel, pMarket: p.pMarket, ev: p.ev, rel: p.rel.score,
    photo: p.who?.headshot || (p.pointKind === 'home' || p.pointKind === 'away' ? p.game[p.pointKind].logo : undefined) || undefined };
  if (p.kind === 'player' && p.who && p.marketKey) {
    const label = BASKET_MARKETS[p.marketKey].label;
    return { ...base, key: `player|${label}|${p.who.name.toLowerCase()}|${p.line}`, group: label };
  }
  if (p.period && p.pointKind) {
    const per = POINT_PERIODS.find(x => x.id === p.period)!;
    const key = p.pointKind === 'total' ? `total|${per.odds}||${p.line}` : `team_total|${per.odds}|${p.pointKind === 'away' ? 'a' : 'b'}|${p.line}`;
    return { ...base, key, group: `${p.pointKind === 'total' ? 'Total' : 'Puntos de equipo'} · ${per.label.toLowerCase()}` };
  }
  return null;
}

// Sólo los mercados que sabe resolver el servidor (settle.js); el resto ("betway|Ganará un set|", sin normalizar) no se cerraría nunca
const KNOWN = /^(moneyline|total|team_total|spread|double|dnb|btts|player|method|distance|total_rounds)\|/;
// En fútbol, además, los córneres y las líneas de jugador de Winamax (wmx|…, que se resuelven con el nombre del jugador, selection):
// hasta el 9-12-2026 no se guardaban y no se podía medir ni reajustar su peso frente a la casa (server/services/bets/tuning.js)
const FOOTBALL_KNOWN = /^(corners|wmx)\|/;

// Tenis: el id de cada recomendación es "<clave del mercado>#<selección>"
export function tennisPredictions(m: { id: string; date: string; tournament?: string; level?: string; a: { name: string }; b: { name: string } }, picks: (TennisPick | null | undefined)[]): PredictionIn[] {
  return picks.filter((x): x is TennisPick => !!x).map((x): PredictionIn => {
    const [key, out] = x.id.split('#');
    return {
      sport: 'tennis', match: m.id, start: m.date, key, out, group: m.level === 'challenger' ? `Challenger · ${x.market}` : x.market, title: x.title, event: `${m.a.name} - ${m.b.name}`,
      league: m.tournament ?? '', book: x.book, price: x.price, p: x.p, pModel: x.pModel, pMarket: x.pMarket, ev: x.ev, rel: x.rel.score
    };
  }).filter(x => x.key && x.out && KNOWN.test(x.key));
}

// Challenger (motor aparte, servicio challenger): el ganador del partido, con el tipo y el tramo de cuota en el grupo para medir
// cada uno por separado. which: cuáles (las que se enseñan o las que no)
export function challengerPredictions(m: ChallengerMatchPicks, which: (p: ChallengerPick) => boolean = () => true): PredictionIn[] {
  return m.picks.filter(which).map((p): PredictionIn => ({
    sport: 'tennis', match: m.id, start: m.fecha, key: 'moneyline|0||', out: p.lado,
    group: `Challenger · ${p.tipo === 'valor' ? 'Valor' : 'Más probables'} · cuota ${p.tramo}`, title: `Gana ${p.jugador}`,
    event: `${m.a} - ${m.b}`, league: m.torneo, book: p.casa, price: p.cuota, p: p.p, pModel: p.pModelo, pMarket: p.pCasa, ev: p.valor, rel: p.fiabilidad
  }));
}

// Fútbol: igual que el tenis (el mismo formato de id); el local es el primero
export function footballPredictions(m: { id: string; date: string; leagueName: string; home: { name: string }; away: { name: string } }, picks: (FootballPick | null | undefined)[]): PredictionIn[] {
  return picks.filter((x): x is FootballPick => !!x).map((x): PredictionIn => {
    const [key, out] = x.id.split('#');
    return {
      sport: 'football', match: m.id, start: m.date, key, out, group: x.market, title: x.title, event: `${m.home.name} - ${m.away.name}`,
      league: m.leagueName, book: x.book, price: x.price, p: x.p, pModel: x.pModel, pMarket: x.pMarket, ev: x.ev, rel: x.rel.score,
      ...(key.startsWith('wmx|') ? { selection: x.selection } : {})
    };
  }).filter(x => x.key && x.out && (KNOWN.test(x.key) || FOOTBALL_KNOWN.test(x.key)));
}

// MMA: el mismo formato de id (clave del mercado + "#" + selección); a es la esquina roja
export function mmaPredictions(m: { id: string; date: string; orgName: string; a: { name: string }; b: { name: string } }, picks: (MmaPick | null | undefined)[]): PredictionIn[] {
  return picks.filter((x): x is MmaPick => !!x).map((x): PredictionIn => {
    const [key, out] = x.id.split('#');
    return {
      sport: 'mma', match: m.id, start: m.date, key, out, group: x.market, title: x.title, event: `${m.a.name} - ${m.b.name}`,
      league: m.orgName, book: x.book, price: x.price, p: x.p, pModel: x.pModel, pMarket: x.pMarket, ev: x.ev, rel: x.rel.score
    };
  }).filter(x => x.key && x.out && KNOWN.test(x.key));
}

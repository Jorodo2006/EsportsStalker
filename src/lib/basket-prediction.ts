// Una línea de baloncesto como se guarda en bets.predictions para medir si el modelo acierta. La usan el servidor (picks.js, que las
// guarda) y la interfaz (el aviso de recomendación fuerte y la clave de las de puntos)
import { tipOf } from './basket-names';
import { BASKET_MARKETS } from './basket-model';
import { POINT_PERIODS } from './basket-teams';
import type { BasketPick } from './basket-picks';
import type { PredictionIn } from './types';

// Baloncesto: la clave del mercado es la misma del comparador de cuotas, con la que se resuelven las apuestas
export function basketPrediction(p: BasketPick): PredictionIn | null {
  const base = { sport: 'basket' as const, match: p.game.id, start: tipOf(p.game), event: `${p.game.away.abbr} @ ${p.game.home.abbr}`, league: p.game.cup ? 'NBA Cup' : p.game.league.toUpperCase(), out: p.side, title: p.title, book: p.book, price: p.price, p: p.p, pModel: p.pModel, pMarket: p.pMarket, ev: p.ev, rel: p.rel.score,
    ...(p.gap != null ? { booksGap: p.gap, booksAvg: p.pAvg, booksLow: p.pLow } : {}),
    photo: p.who?.headshot || (p.pointKind === 'home' || p.pointKind === 'away' ? p.game[p.pointKind].logo : undefined) || undefined };
  if (p.kind === 'player' && p.who && p.marketKey) {
    const label = BASKET_MARKETS[p.marketKey].label;
    return { ...base, key: `player|${label}|${p.who.name.toLowerCase()}|${p.line}`, group: label, oneSided: !!p.oneSided };
  }
  if (p.period && p.pointKind) {
    const per = POINT_PERIODS.find(x => x.id === p.period)!;
    const key = p.pointKind === 'total' ? `total|${per.odds}||${p.line}` : `team_total|${per.odds}|${p.pointKind === 'away' ? 'a' : 'b'}|${p.line}`;
    return { ...base, key, group: `${p.pointKind === 'total' ? 'Total' : 'Puntos de equipo'} · ${per.label.toLowerCase()}` };
  }
  return null;
}

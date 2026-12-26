// Cuota pulsada en una tarjeta de partido o en una fila de tenis: va directa al cupón, sin abrir el partido.
// La tarjeta sólo conoce la mejor cuota de ganador; la casa y el mercado salen de las cuotas completas del partido,
// que se piden (o se sacan de la caché) al pulsar. Es la misma selección que se haría desde la pestaña Cuotas.
import { useQueryClient } from '@tanstack/react-query';
import { useApp } from '@/lib/app-context';
import { oddsMeta } from '@/lib/odds-live';
import { winnerOf } from '@/lib/basket-match';
import { sidesInSlip } from '@/lib/slip-has';
import type { Sport } from '@/lib/types';
import type { OddsTarget } from '@/components/BasketOdds';

export type CardSide = 'a' | 'x' | 'b';

// Los lados de un partido que ya están en el cupón, para marcarlos en su tarjeta
export function useSlipSides(sport: Sport) {
  const { slip } = useApp();
  return (match: string) => sidesInSlip(slip, sport, match);
}

// Misma clave de caché que la pestaña Cuotas de cada deporte (la de LoL es ['odds', id])
export function useCardOdd() {
  const qc = useQueryClient();
  const { addToSlip, toast } = useApp();
  return async (t: OddsTarget, side: CardSide) => {
    if (t.started || t.done) { toast('El partido ha empezado: esa cuota es de antes y ya no vale'); return; }
    try {
      const data = await qc.fetchQuery({
        queryKey: t.sport === 'lol' ? ['odds', t.id] : ['odds', t.sport, t.id], queryFn: () => window.api.odds.match(t.match), staleTime: 60_000, meta: oddsMeta(t.match)
      });
      const line = data.markets.find(l => l.key === 'moneyline|0||');
      const out = line?.outcomes.find(o => o.id === side);
      // En baloncesto, la que enseña la tarjeta: la de Winamax o, si no la tiene, la de otra casa
      const main = t.sport === 'basket' ? winnerOf(data)?.sides.find(s => s.id === side)?.prices[0] : null;
      const best = main ? [main.book, main.price] as const : Object.entries(out?.prices ?? {}).sort((x, y) => y[1] - x[1])[0];
      if (!line || !out || !best) { toast('Todavía no hay cuotas de este partido'); return; }
      const [bookmaker, odds] = best;
      addToSlip({
        sport: t.sport, league: t.league, event: t.event, market: line.group, selection: out.label, bookmaker, odds, status: 'pending',
        // Con su ref, para que el servidor la resuelva sola
        ref: { sport: t.sport, match: t.id, key: line.key, out: out.id, ...(t.match.start ? { start: t.match.start } : {}) }
      });
    } catch (e) { toast((e as Error).message || 'No se han podido leer las cuotas'); }
  };
}

// Cuotas con el partido ya empezado. Las casas se dejan de leer solas al empezar cada partido, así que las guardadas son de antes: se
// llegó a dar a Portland a 1,34 perdiendo de 12 a falta de 2:26. Una cuota nuestra de un partido empezado sólo vale si se ha leído en
// juego hace menos de un minuto («Actualizar cuotas» sí trae las de directo). El servidor comprueba lo mismo al guardar
// (server/services/bets/en-juego.js, con el mismo minuto: si cambias uno, cambia el otro). Puro, con pruebas
import type { BetQuote, SlipLeg } from './types';

export const LIVE_MS = 60_000;

// ¿Es de verdad una cuota de directo? at: cuándo se leyó. La de Bet365 llega de OddsPapi unas pocas veces al día: nunca lo es
export const realLive = (book: string | undefined, at: number | undefined | null, start: string | undefined, now = Date.now()) =>
  !!book && book !== 'Bet365' && !!at && !!start && at >= +new Date(start) && now - at < LIVE_MS;

// De dónde sale la cuota de una selección, si la hemos puesto nosotros. null: la ha escrito el usuario, o va sin cuota
export function quoteOf(l: SlipLeg): BetQuote | null {
  if (!(l.odds > 1)) return null;
  const q: BetQuote | undefined = l.quote ?? (l.ref || l.live ? { sport: l.sport ?? 'lol', match: l.ref?.match, start: l.ref?.start ?? l.live?.match.start } : undefined);
  if (!q) return null;
  return { ...q, ...(l.bookmaker ? { book: l.bookmaker } : {}), ...(l.live ? { live: { match: l.live.match, key: l.live.key, out: l.live.out } } : {}) };
}

// Selección del cupón que ya no se puede usar: su partido ha empezado y la cuota no es de directo. Sin comprobar aún con la última
// lectura (checked), la hora es la del clic y no la de la cuota: no cuenta como de directo
export function blocked(l: SlipLeg, started: boolean, now = Date.now()) {
  const q = quoteOf(l);
  return !!q && started && !(l.live?.checked && !l.live.gone && realLive(l.bookmaker, l.live.at, q.start, now));
}

// El mismo partido por los nombres, en cualquier orden (Surebets y Bet365 paga más no llevan el id de la app)
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const pairOf = (sport: string, a: string, b: string) => `${sport}|${[norm(a), norm(b)].sort().join('|')}`;

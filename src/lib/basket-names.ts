// Lo más pequeño y repetido del baloncesto, aparte del analizador: el menú y las listas lo usan sin tener que bajarse el analizador
import type { BasketLeagueId } from './types';

export const LEAGUE_NAME: Record<BasketLeagueId, string> = { nba: 'NBA', wnba: 'WNBA', euroleague: 'Euroliga', eurocup: 'EuroCup', nbl: 'NBL' };
export const esTime = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
// Cuándo empieza de verdad: en la NBA, el salto inicial es 10 min después de la hora anunciada (server/shared/tip.js). Para enseñar la hora, para
// saber si ha empezado y como inicio de cuotas y apuestas. `date` es la oficial: sólo para el día y para el modelo, que la compara con los historiales
export const tipOf = (g: { date: string; tip?: string }) => g.tip ?? g.date;
export const badInjury = (s: string) => /out/i.test(s);

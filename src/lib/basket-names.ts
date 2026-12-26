// Lo más pequeño y repetido del baloncesto, aparte del analizador: el menú y las listas lo usan sin tener que bajarse el analizador
import type { BasketLeagueId } from './types';

export const LEAGUE_NAME: Record<BasketLeagueId, string> = { nba: 'NBA', wnba: 'WNBA', euroleague: 'Euroliga', eurocup: 'EuroCup', nbl: 'NBL' };
export const esTime = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const badInjury = (s: string) => /out/i.test(s);

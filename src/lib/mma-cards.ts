// Carteleras de MMA para la tira de arriba (GET /api/mma/cards): cómo se dicen sus días y cuál se elige al entrar. Las de la UFC
// en América empiezan a las 23:00 y acaban de madrugada en España, así que cogen dos días: «sáb 12 – dom 13 dic».
import type { MmaCard } from './types';
import { madridDay } from './route';

const WEEK = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTH = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const parts = (ymd: string) => { const d = new Date(ymd + 'T12:00:00Z'); return { w: WEEK[d.getUTCDay()], d: d.getUTCDate(), m: MONTH[d.getUTCMonth()] }; };

// Los días (hora de España) en que se pelea una cartelera: uno o el primero y el último. WOW no da la hora: su día
export function cardDays(c: Pick<MmaCard, 'org' | 'day' | 'first' | 'last'>): string[] {
  if (c.org === 'wow') return [c.day];
  const a = madridDay(c.first), b = madridDay(c.last);
  return a === b ? [a] : [a, b];
}

// «sáb 12 dic», «sáb 12 – dom 13 dic» o, cambiando de mes, «mié 31 dic – jue 1 ene»
export function cardDaysText(c: Pick<MmaCard, 'org' | 'day' | 'first' | 'last'>): string {
  const [a, b] = cardDays(c).map(parts);
  if (!b) return `${a.w} ${a.d} ${a.m}`;
  return a.m === b.m ? `${a.w} ${a.d} – ${b.w} ${b.d} ${b.m}` : `${a.w} ${a.d} ${a.m} – ${b.w} ${b.d} ${b.m}`;
}

// «UFC 335: Oliveira vs. Lopes» → título «UFC 335» y combate principal «Oliveira vs. Lopes»
export function cardTitle(event: string): { title: string; main: string } {
  const i = event.indexOf(':');
  return i > 0 ? { title: event.slice(0, i).trim(), main: event.slice(i + 1).trim() } : { title: event, main: '' };
}

export const cardKeyOf = (f: { org: string; eventId?: string; event: string }) => `${f.org}|${f.eventId || f.event}`;

// La cartelera con la que se abre la pantalla cuando el día no tiene ninguna: la que está en juego, si no la próxima por
// acabar y, si ya han pasado todas, la última
export function defaultCard(cards: MmaCard[], now = Date.now()): MmaCard | null {
  return cards.find(c => c.live > 0) ?? cards.find(c => new Date(c.last).getTime() + 3 * 3600e3 >= now) ?? cards[cards.length - 1] ?? null;
}

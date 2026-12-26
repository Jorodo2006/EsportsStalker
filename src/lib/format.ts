import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import type { Bet, BetStatus } from './types';

// Los tamaños de letra propios (--text-* de src/index.css) tienen que estar aquí: sin ellos tailwind-merge los toma por colores y
// borra `text-nota` en cuanto la misma clase lleva `text-emerald-300` (las insignias y las pestañas salían con la letra del padre)
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['insignia', 'nota', 'fila', 'nombre', 'cifra', 'titulo'] } } });
export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export function money(x: number, currency = '€', sign = false) {
  const v = Number(x) || 0;
  const s = v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign && v > 0 ? '+' : ''}${s} ${currency}`;
}
// «sáb 7» o, a una semana o más de hoy, «sáb 7 feb»: sin el mes, un partido de dentro de un mes parecía de esta semana. En hora de España
export function shortDay(t: string | number | Date, now = Date.now()) {
  const tz = { timeZone: 'Europe/Madrid' } as const, d = new Date(t);
  const day = (x: Date) => +new Date(x.toLocaleDateString('sv-SE', tz));
  const far = Math.abs(day(d) - day(new Date(now))) >= 7 * 864e5;
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('es-ES', { ...tz, ...o }).replace('.', '');
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })}${far ? ` ${part({ month: 'short' })}` : ''}`;
}
// Para los ejes de las gráficas: con espacio que no parte la línea, porque Recharts bajaba el «€» a una segunda línea
export const moneyTick = (x: number, currency = '€') => money(x, currency).replace(/ /g, '\u00a0');
export const pct = (x: number) => `${((Number(x) || 0) * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 })}%`;
// Coma decimal en todo, como en el dinero y los porcentajes (antes las cuotas y las líneas iban con punto y el resto con
// coma: «2.10» al lado de «4,5 puntos»)
export const odd = (x: number | null | undefined) => (x ? Number(x).toFixed(2).replace('.', ',') : '–');
// Dos cuotas que se ven iguales («1,91») empatan, aunque una casa mande más decimales
export const sameOdd = (a?: number | null, b?: number | null) => !!a && !!b && odd(a) === odd(b);
export const decimal = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
// Textos que llegan del servidor con punto decimal ("MEM -9.5", "Más de 220.5"): sólo al enseñarlos. Lo guardado no se
// toca, porque el resolvedor de apuestas lee esos textos
export const decEs = (s: string | null | undefined) => String(s ?? '').replace(/(\d)\.(\d)/g, '$1,$2');
export const tone = (v: number) => (v > 0 ? 'text-emerald-400' : v < 0 ? 'text-rose-400' : '');

export const fmtTime = (d: string | number) => new Date(d).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
export const fmtDay = (d: string) => new Date(d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtDate = (d: string) => new Date(d).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });
// Leaguepedia devuelve "2026-10-19 10:00:00" en UTC
export const utc = (d: string) => d.replace(' ', 'T') + 'Z';
export const k = (v: number) => `${decimal(v / 1000)}k`;
// Unidades («+2,50 u»): el beneficio como lo cuentan los tipsters, sin enseñar el dinero. El redondeo antes del signo evita
// «-0,00 u» con restos de céntimos
export function units(v: number) {
  const r = Math.round((Number(v) || 0) * 100) / 100 || 0;
  return `${r > 0 ? '+' : ''}${decimal(r, 2)} u`;
}

// El stake del canal de Telegram, escrito a mano en el cupón o en la bandeja: más de 0 y hasta 5, con dos decimales como mucho (el
// servidor lo comprueba igual, stakeCanal de canal.js); null si no vale
export function stakeCanalDe(v: string): number | null {
  const t = v.trim().replace(',', '.');
  const n = t && /^\d*\.?\d*$/.test(t) ? Math.round(Number(t) * 100) / 100 : NaN;
  return Number.isFinite(n) && n > 0 && n <= 5 ? n : null;
}

// El importe de una apuesta escrito a mano: más de 0, con dos decimales como mucho, coma o punto. n: lo que vale (0 si está vacío o no
// vale); error: por qué no vale, o null. Antes «-5» y «abc» contaban como vacío sin decir nada y «5abc», como 5. El servidor lo
// comprueba igual en las apuestas nuevas (checkNewStake de store.js)
export const MAX_STAKE = 1e6;
export function stakeOf(v: string): { n: number; error: string | null } {
  const t = v.trim().replace(',', '.');
  if (!t) return { n: 0, error: null };
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return { n: 0, error: 'Escribe un número, por ejemplo 12,50' };
  const n = Number(t);
  if (n <= 0) return { n: 0, error: 'Tiene que ser más de 0' };
  if (/\.\d{3,}$/.test(t)) return { n: 0, error: 'Dos decimales como mucho' };
  if (n > MAX_STAKE) return { n: 0, error: 'Es demasiado' };
  return { n, error: null };
}

export const STATUS_LABEL: Record<BetStatus, string> = {
  pending: 'Pendiente', won: 'Ganada', lost: 'Perdida', void: 'Nula',
  cashout: 'Cash out', halfwon: 'Medio ganada', halflost: 'Medio perdida'
};
// El color de la etiqueta (Badge) de cada estado: en Mis apuestas y en las que se pasan los amigos. La nula en azul, como su
// botón de Mis apuestas (antes era gris y no se distinguía de una pendiente)
export const STATUS_TONE: Record<BetStatus, 'neutral' | 'success' | 'danger' | 'warning' | 'info'> = {
  pending: 'neutral', won: 'success', halfwon: 'success', lost: 'danger', halflost: 'danger', void: 'info', cashout: 'warning'
};

// Beneficio de una apuesta resuelta (las pendientes y nulas cuentan 0)
export function betProfit(b: Bet) {
  switch (b.status) {
    case 'won': return b.stake * (b.odds - 1);
    case 'lost': return -b.stake;
    case 'halfwon': return (b.stake / 2) * (b.odds - 1);
    case 'halflost': return -b.stake / 2;
    case 'cashout': return b.cashout - b.stake;
    default: return 0;
  }
}

// Cartera única para todas las apps (LoL, baloncesto, tenis): banca inicial + beneficio − lo que está en juego
export function wallet(list: Bet[], initial = 0) {
  const s = summarize(list);
  return { balance: initial + s.profit - s.pendingStake, profit: s.profit, inPlay: s.pendingStake, pendingReturn: s.pendingReturn, total: initial + s.profit };
}

// Las que cuentan para el acierto: ni las nulas ni los cash out, que no son acierto ni fallo. La misma lista en todas las tarjetas de Mis
// apuestas: antes una contaba los cash out con beneficio como acierto y otra no, y salían dos aciertos distintos (33,8 % y 30,7 %)
export const decisiveOf = (list: Bet[]) => list.filter(b => b.status !== 'pending' && b.status !== 'void' && b.status !== 'cashout' && b.odds > 1);

export function summarize(list: Bet[]) {
  const settled = list.filter(b => b.status !== 'pending' && b.status !== 'void');
  const staked = settled.reduce((s, b) => s + b.stake, 0);
  const profit = settled.reduce((s, b) => s + betProfit(b), 0);
  const decisive = decisiveOf(list);
  const hits = decisive.filter(b => betProfit(b) > 0).length;
  const pending = list.filter(b => b.status === 'pending');
  return {
    count: list.length,
    settled: settled.length,
    // hits de decided son los aciertos; cashouts, los que se quedan fuera
    staked, profit, hits, decided: decisive.length, cashouts: settled.filter(b => b.status === 'cashout').length,
    roi: staked ? profit / staked : 0,
    hit: decisive.length ? hits / decisive.length : 0,
    avgOdds: settled.length ? settled.reduce((s, b) => s + b.odds, 0) / settled.length : 0,
    pendingCount: pending.length,
    pendingStake: pending.reduce((s, b) => s + b.stake, 0),
    pendingReturn: pending.reduce((s, b) => s + b.stake * b.odds, 0)
  };
}

export function groupBy<T>(list: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(x);
  }
  return m;
}

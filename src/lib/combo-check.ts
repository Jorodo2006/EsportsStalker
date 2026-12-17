// Valorar una combinada de una captura (sólo administradores, en el plan): cada selección leída del ticket (server/services/bets/scan.js)
// se busca entre las líneas que el modelo ya ha calculado (las del plan, usePlanPool) por su partido, mercado y selección, y con la
// cuota del ticket sale la probabilidad de que salga entera, la cuota justa y el valor esperado. Es una estimación del modelo: nunca
// dice que vaya a salir. Funciones puras, con sus pruebas en combo-check.test.ts.
import type { PlanPick } from './plan';
import type { BetRef, TicketScan } from './types';

export type ComboLevel = 'good' | 'fair' | 'bad' | 'unknown';
export interface CheckLeg {
  text: string; game: string | null; odds: number; ref: BetRef | null;
  // Lo que se apuesta tal como lo leyó el ticket (en las de jugador de fútbol, el jugador: su ref sólo dice el mercado)
  selection: string;
  // La línea del modelo de esa selección (la de mejor cuota si la tienen varias casas), o null si no la ha calculado
  pick: PlanPick | null; ev: number | null; started: boolean; why: string | null;
}
export interface ComboCheck {
  level: ComboLevel; title: string; detail: string; notes: string[];
  p: number | null; fair: number | null; odds: number; ev: number | null; minRel: number | null;
  weakest: number | null; legs: CheckLeg[];
}

// Desde qué valor esperado es buena (y desde cuál deja de ser ajustada) y la fiabilidad mínima para darla por buena. Son una
// decisión, no una medida: las mismas ideas que el veredicto de las recomendaciones, más prudentes porque se multiplican los errores
export const GOOD_EV = 0.02;
export const FAIR_EV = -0.05;
export const GOOD_REL = 55;

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// La clave del mercado sin mayúsculas, acentos ni «19.50» frente a «19.5»
export const normKey = (k: string) => k.split('|').map(x => (/^[+-]?\d+(\.\d+)?$/.test(x.trim()) ? String(Number(x)) : plain(x))).join('|');
const sameRef = (a: BetRef, b: BetRef) => a.sport === b.sport && String(a.match) === String(b.match) && normKey(a.key) === normKey(b.key) && plain(String(a.out)) === plain(String(b.out));
// El mismo jugador con el nombre escrito de otra forma («Iglesias», «B. Iglesias», «Borja Iglesias»): mismo apellido y, si los dos
// traen nombre, la misma inicial (samePlayer de server/services/football/picks.js)
export function samePerson(a: string, b: string) {
  const words = (s: string) => plain(s).replace(/[^a-z ]+/g, ' ').trim().split(/\s+/).filter(w => !/^(jr|sr|ii|iii|iv)$/.test(w));
  const x = words(a), y = words(b);
  if (!x[0] || !y[0]) return false;
  if (x.join(' ') === y.join(' ')) return true;
  if (x.at(-1) !== y.at(-1) || x.at(-1)!.length < 4) return false;
  return x.length === 1 || y.length === 1 || x[0][0] === y[0][0];
}
// Las de jugador de fútbol («wmx|Realiza 2 o más remates|…»): el ticket pone «sí» y el jugador aparte, y la casa lleva su id y un
// sufijo en la clave. Se comparan el mercado (el título) y el jugador
const isWmx = (k: string) => k.startsWith('wmx|');
const titleOf = (k: string) => plain(k.split('|')[1] ?? '');
// Las de jugador de baloncesto («player|Puntos|deni avdija|9.5»): el nombre del ticket sale del OCR y el de la línea, de ESPN
const isPlayer = (k: string) => k.startsWith('player|');
const sameBasketPlayer = (a: BetRef, b: BetRef) => {
  const [, sa, wa, la] = a.key.split('|'), [, sb, wb, lb] = b.key.split('|');
  return plain(sa) === plain(sb) && Number(la) === Number(lb) && plain(String(a.out)) === plain(String(b.out)) && samePerson(wa, wb);
};
const samePick = (p: PlanPick, ref: BetRef, selection: string) => {
  if (!p.ref || p.ref.sport !== ref.sport || String(p.ref.match) !== String(ref.match)) return false;
  if (isWmx(ref.key)) return isWmx(p.ref.key) && titleOf(p.ref.key) === titleOf(ref.key) && samePerson(p.selection ?? '', selection);
  if (isPlayer(ref.key) && isPlayer(p.ref.key)) return sameBasketPlayer(p.ref, ref);
  return sameRef(p.ref, ref);
};

const pctText = (v: number) => `${Math.round(v * 100)} %`;
const oddText = (v: number) => v.toFixed(2).replace('.', ',');
const evText = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))} %`;

export function checkCombo(scan: TicketScan, pool: PlanPick[], now: number = Date.now()): ComboCheck {
  const d = scan.draft;
  const rows = d.legs ?? [d];
  const legs: CheckLeg[] = rows.map((l, i) => {
    const info = scan.legs[i];
    const ref = l.ref ?? null;
    const odds = l.odds && l.odds > 1 ? l.odds : 0;
    const started = !!ref?.start && Date.parse(ref.start) <= now;
    const text = l.selection ? [l.market, l.selection].filter(Boolean).join(': ') : info?.text || l.market || 'Sin leer';
    const selection = l.selection || '';
    if (!ref) return { text, selection, game: info?.game ?? null, odds, ref, pick: null, ev: null, started, why: info?.why || 'No se ha enlazado a ningún partido' };
    // Si una casa la tiene leída, la suya antes que la calculada con la cuota del ticket
    const same = pool.filter(p => samePick(p, ref, selection)).sort((a, b) => Number(a.book === 'Ticket') - Number(b.book === 'Ticket') || b.price - a.price);
    const pick = same[0] ?? null;
    const why = pick ? null : started ? 'Ya ha empezado: el modelo sólo valora lo que está por jugar' : 'El modelo no calcula esta línea (o no hay cuotas leídas de ese partido)';
    return { text, selection, game: info?.game ?? l.event ?? null, odds, ref, pick, ev: pick && odds ? pick.p * odds - 1 : null, started, why };
  });

  const odds = d.odds && d.odds > 1 ? d.odds : legs.every(l => l.odds) ? legs.reduce((a, l) => a * l.odds, 1) : 0;
  const found = legs.filter(l => l.pick);
  const notes: string[] = [];
  const matches = legs.map(l => l.ref?.match).filter(Boolean);
  if (scan.kind === 'builder' || new Set(matches).size < matches.length) {
    notes.push('Hay selecciones del mismo partido: van ligadas entre sí y la probabilidad de que salgan todas es aproximada (la casa también lo sabe y paga menos en «Crear apuesta»).');
  }
  if (!odds) notes.push('No se ha leído la cuota total: sin ella sólo sale la probabilidad y la cuota justa.');
  // La que más resta: la de menor valor esperado o, sin cuotas por selección, la menos probable
  const scored = legs.map((l, i) => ({ i, v: l.ev ?? (l.pick ? l.pick.p - 1 : null) })).filter((x): x is { i: number; v: number } => x.v != null);
  const weakest = scored.length > 1 ? scored.reduce((a, b) => (b.v < a.v ? b : a)).i : null;

  if (found.length < legs.length) {
    const bad = found.filter(l => l.ev != null && l.ev < FAIR_EV).length;
    return {
      level: 'unknown', title: 'No se puede valorar entera',
      detail: `El modelo tiene ${found.length} de ${legs.length} selecciones.${bad ? ` De esas, ${bad === 1 ? 'una no compensa' : `${bad} no compensan`} a la cuota del ticket.` : ''} Sin las demás no se puede decir si la combinada vale la pena.`,
      notes, p: null, fair: null, odds, ev: null, minRel: found.length ? Math.min(...found.map(l => l.pick!.rel)) : null, weakest, legs
    };
  }

  const p = legs.reduce((a, l) => a * l.pick!.p, 1);
  const fair = 1 / p;
  const minRel = Math.min(...legs.map(l => l.pick!.rel));
  const ev = odds ? p * odds - 1 : null;
  let level: ComboLevel = ev == null ? 'unknown' : ev >= GOOD_EV ? 'good' : ev >= FAIR_EV ? 'fair' : 'bad';
  if (level === 'good' && minRel < GOOD_REL) { level = 'fair'; notes.push(`Alguna selección tiene una fiabilidad del cálculo baja (${minRel}): el valor puede ser un error del modelo.`); }
  const title = level === 'good' ? 'Buena según el modelo' : level === 'fair' ? 'Ajustada' : level === 'bad' ? 'No compensa' : 'Sin cuota para valorarla';
  const detail = `El modelo da un ${pctText(p)} de que salga entera (cuota justa ${oddText(fair)}).`
    + (ev != null ? ` A cuota ${oddText(odds)}, el valor esperado es ${evText(ev)}: ${level === 'good' ? 'paga más de lo que debería' : level === 'fair' ? 'paga más o menos lo que debería' : 'paga bastante menos de lo que debería'}.` : '')
    + ' Es una estimación, no quiere decir que vaya a salir.';
  return { level, title, detail, notes, p, fair, odds, ev, minRel, weakest, legs };
}

// Valorar una combinada de una captura (sólo administradores, en el plan): cada selección leída del ticket (server/services/bets/scan.js)
// se busca entre las líneas que el modelo ya ha calculado (las del plan, usePlanPool) por su partido, mercado y selección, y con la
// cuota del ticket sale la probabilidad de que salga entera, la cuota justa y el valor esperado. Es una estimación del modelo: nunca
// dice que vaya a salir. Funciones puras, con sus pruebas en combo-check.test.ts.
import { jointOf, rangeOf } from './combo-corr';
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
  // El margen de duda del cálculo, y lo que saldría multiplicándolas como si no fueran ligadas (distinto sólo con varias del mismo partido)
  range: [number, number] | null; product: number | null;
  // Sin la que más resta: cómo quedaría (odds 0 si no se sabe la cuota de esa selección)
  without: { i: number; p: number; odds: number; ev: number | null; need: number } | null; // need: desde qué cuota compensaría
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

// Una selección de «Crear apuesta» no trae su cuota: se calculó con una de relleno (NO_ODDS), así que sólo vale lo que dice el modelo solo.
// Sin casa con la que compararlo, la fiabilidad se queda en ALONE_REL: nunca llega para «Buena»
export const NO_ODDS = 2;
export const ALONE_REL = 45;
const alone = (p: PlanPick | null, odds: number): PlanPick | null => (!p || p.book !== 'Ticket' || odds > 1 ? p : { ...p, p: p.pm ?? p.p, price: 0, ev: 0, rel: Math.min(p.rel, ALONE_REL) });
// Lo que el modelo no calcula: la probabilidad que le da la casa, su cuota suelta con el margen supuesto. No dice si hay valor, sólo deja
// saber lo demás de la combinada; con esta fiabilidad nunca sale «Buena»
export const OWN_REL = 30;
const OWN_MARGIN = 1.07;
function ownPick(l: ComboLegDraft, text: string): PlanPick | null {
  if (!l.own || l.own <= 1) return null;
  const sport = (l.ref?.sport ?? l.sport ?? 'football') as PlanPick['sport'];
  return { id: `own:${text}`, sport, match: l.ref ? `${l.ref.sport}:${l.ref.match}` : l.at || l.event || text, event: l.event ?? '', league: l.league ?? '', title: text, start: l.ref?.start ?? '', book: 'Tu casa', price: l.own,
    p: Math.min(0.95, 1 / l.own / OWN_MARGIN), ev: 1 / OWN_MARGIN - 1, rel: OWN_REL, market: l.market, selection: l.selection ?? '' } as PlanPick;
}
// La línea calculada sin cuota de ninguna casa
export const onlyModel = (p: PlanPick): PlanPick => alone(p, 0)!;

// Por debajo del 10 %, con un decimal: 2,3 % y 2,0 % no son lo mismo y salían iguales
const pctText = (v: number) => `${v > 0 && v < 0.0995 ? (v * 100).toFixed(1).replace('.', ',') : Math.round(v * 100)} %`;
const oddText = (v: number) => v.toFixed(2).replace('.', ',');
const evText = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))} %`;

// La probabilidad de que salgan todas: las del mismo partido, contando con lo ligadas que van (combo-corr.ts); entre partidos, el producto
export function chanceOf(legs: CheckLeg[], pool: PlanPick[]) {
  const by = new Map<string, CheckLeg[]>();
  for (const l of legs) { const k = l.pick!.match; by.set(k, [...(by.get(k) ?? []), l]); }
  let p = 1, product = 1, loose = false, clash = false, linked = false;
  for (const [match, list] of by) {
    const j = jointOf(list.map(l => ({ sport: l.pick!.sport, key: l.ref?.key ?? 'own', out: String(l.ref?.out ?? ''), p: l.pick!.p, who: l.selection || l.pick!.selection, side: l.pick!.side })),
      list.length > 1 && list[0].pick!.sport === 'football' ? pool.filter(x => x.match === match && x.ref).map(x => ({ key: x.ref!.key, out: String(x.ref!.out), p: x.p })) : []);
    p *= j.p; product *= list.reduce((a, l) => a * l.pick!.p, 1);
    loose ||= j.loose; clash ||= j.clash; linked ||= list.length > 1;
  }
  return { p, product, loose, clash, linked };
}

// Lo que pagaría otra casa por las mismas selecciones, con sus cuotas leídas (pool: sólo de esa casa). null si le falta alguna. No vale con
// varias del mismo partido: ahí la casa no multiplica
export function bookPrice(legs: CheckLeg[], pool: PlanPick[], book: string): number | null {
  let total = 1;
  for (const l of legs) {
    const hit = l.ref && pool.find(p => p.book === book && p.price > 1 && samePick(p, l.ref!, l.selection));
    if (!hit) return null;
    total *= hit.price;
  }
  return total;
}

// El ticket con sus selecciones corregidas. La cuota total se rehace multiplicando si todas tienen la suya, salvo en «Crear apuesta» o con
// dos del mismo partido (la pone la casa) o si se escribe
type DraftLeg = NonNullable<TicketScan['draft']['legs']>[number];
// own: lo que paga ella sola en la casa, escrito a mano cuando el modelo no la calcula (OWN_REL)
// at: su partido («football:123»), si no tiene ref
export type ComboLegDraft = DraftLeg & { own?: number; at?: string };
export const legsOf = (scan: TicketScan): ComboLegDraft[] => scan.draft.legs ?? [scan.draft as DraftLeg];
export function withLegs(scan: TicketScan, legs: ComboLegDraft[], total?: number): TicketScan {
  const before = legsOf(scan);
  const info = legs.map(l => { const i = before.indexOf(l); return i >= 0 ? scan.legs[i] : { linked: !!l.ref, text: [l.market, l.selection].filter(Boolean).join(': '), game: l.event || null, why: null }; });
  const auto = scan.kind !== 'builder' && new Set(legs.map(l => l.ref?.match ?? l)).size === legs.length && legs.length > 0 && legs.every(l => l.odds > 1) ? legs.reduce((a, l) => a * l.odds, 1) : scan.draft.odds;
  return { ...scan, draft: { ...scan.draft, legs, odds: total ?? auto }, legs: info };
}

// Quitar una selección del ticket: la total baja con ella. Con su cuota se divide; sin ella («Crear apuesta»), la casa daría otra que no
// sabemos y se pregunta (0). Una que no se había enlazado puede ser ruido de la lectura: la total es la que era
export function dropLeg(scan: TicketScan, i: number): TicketScan {
  const legs = legsOf(scan), gone = legs[i], next = legs.filter((_, j) => j !== i);
  const total = scan.draft.odds ?? 0;
  if (!gone?.ref) return withLegs(scan, next, total);
  return withLegs(scan, next, gone.odds > 1 && total > 1 ? Math.max(0, total / gone.odds) : 0);
}

export function checkCombo(scan: TicketScan, pool: PlanPick[], now: number = Date.now()): ComboCheck {
  const d = scan.draft;
  const rows = legsOf(scan);
  const legs: CheckLeg[] = rows.map((l, i) => {
    const info = scan.legs[i];
    const ref = l.ref ?? null;
    const odds = l.odds && l.odds > 1 ? l.odds : 0;
    const started = !!ref?.start && Date.parse(ref.start) <= now;
    const text = l.selection ? [l.market, l.selection].filter(Boolean).join(': ') : info?.text || l.market || 'Sin leer';
    const selection = l.selection || '';
    const own = ownPick(l, text);
    if (!ref) return { text, selection, game: info?.game ?? null, odds, ref, pick: own, ev: own && odds ? own.p * odds - 1 : null, started, why: info?.why || 'No se ha enlazado a ningún partido' };
    // Si una casa la tiene leída, la suya antes que la calculada con la cuota del ticket
    const same = pool.filter(p => samePick(p, ref, selection)).sort((a, b) => Number(a.book === 'Ticket') - Number(b.book === 'Ticket') || b.price - a.price);
    const pick = alone(same[0] ?? null, odds) ?? own;
    const why = pick ? null : started ? 'Ya ha empezado: el modelo sólo valora lo que está por jugar' : 'El modelo no calcula esta línea (o no hay cuotas leídas de ese partido)';
    return { text, selection, game: info?.game ?? l.event ?? null, odds, ref, pick, ev: pick && odds ? pick.p * odds - 1 : null, started, why };
  });

  const odds = d.odds && d.odds > 1 ? d.odds : legs.every(l => l.odds) ? legs.reduce((a, l) => a * l.odds, 1) : 0;
  const found = legs.filter(l => l.pick);
  const notes: string[] = [];
  if (!odds) notes.push('No se ha leído la cuota total: sin ella sólo sale la probabilidad y la cuota justa.');
  // La que más resta: la de menor valor esperado o, sin cuotas por selección, la menos probable
  const scored = legs.map((l, i) => ({ i, v: l.ev ?? (l.pick ? l.pick.p - 1 : null) })).filter((x): x is { i: number; v: number } => x.v != null);
  const weakest = scored.length > 1 ? scored.reduce((a, b) => (b.v < a.v ? b : a)).i : null;

  if (legs.length && legs.every(l => l.started)) {
    return { level: 'unknown', title: 'Ya ha empezado', detail: legs.length > 1 ? 'Todos estos partidos ya han empezado o se han jugado: sólo se valora lo que está por jugar.' : 'Ese partido ya ha empezado o se ha jugado: sólo se valora lo que está por jugar.',
      notes: [], p: null, fair: null, odds, ev: null, minRel: null, weakest: null, legs, range: null, product: null, without: null };
  }
  if (found.length < legs.length) {
    const bad = found.filter(l => l.ev != null && l.ev < FAIR_EV).length;
    return {
      level: 'unknown', title: 'No se puede valorar entera',
      detail: `El modelo tiene ${found.length} de ${legs.length} selecciones.${bad ? ` De esas, ${bad === 1 ? 'una no compensa' : `${bad} no compensan`} a la cuota del ticket.` : ''} Sin las demás no se puede decir si la combinada vale la pena.`,
      notes, p: null, fair: null, odds, ev: null, minRel: found.length ? Math.min(...found.map(l => l.pick!.rel)) : null, weakest, legs, range: null, product: null, without: null
    };
  }

  const c = chanceOf(legs, pool);
  const p = c.p;
  if (c.clash || p <= 0) {
    return { level: 'bad', title: 'No puede salir', detail: 'Dos de las selecciones se contradicen: no pueden acertar las dos a la vez. Comprueba que están bien leídas.', notes, p: 0, fair: null, odds, ev: odds ? -1 : null,
      minRel: Math.min(...legs.map(l => l.pick!.rel)), weakest: null, legs, range: [0, 0], product: c.product, without: null };
  }
  if (c.linked && !c.loose && Math.abs(p / c.product - 1) >= 0.02 && pctText(p) !== pctText(c.product)) {
    notes.push(`Hay selecciones del mismo partido y van ligadas: salen juntas ${p > c.product ? 'más' : 'menos'} de lo que parece (multiplicándolas saldría un ${pctText(c.product)}). La casa también lo sabe y por eso «Crear apuesta» paga otra cosa.`);
  }
  const byHouse = legs.filter(l => l.pick!.book === 'Tu casa' || l.pick!.house).length;
  if (byHouse) notes.push(`${byHouse === 1 ? 'De una selección' : `De ${byHouse} selecciones`} sólo se sabe lo que paga la casa, porque el modelo no la calcula: cuenta${byHouse === 1 ? '' : 'n'} con su probabilidad, no con la del modelo.`);
  if (c.loose) notes.push('Hay selecciones del mismo partido y no hemos medido cuánto van ligadas: la probabilidad es sólo aproximada y no se da por buena.');
  const fair = 1 / p;
  const range = rangeOf(p, legs.map(l => ({ p: l.pick!.p, rel: l.pick!.rel })));
  const minRel = Math.min(...legs.map(l => l.pick!.rel));
  const ev = odds ? p * odds - 1 : null;
  let level: ComboLevel = ev == null ? 'unknown' : ev >= GOOD_EV ? 'good' : ev >= FAIR_EV ? 'fair' : 'bad';
  const seen = level;
  if (level === 'good' && c.loose) level = 'fair';
  // Con dos del mismo partido ninguna casa paga el producto de las cuotas: si la total es ésa, no es la que se va a cobrar
  const times = legs.every(l => l.odds) ? legs.reduce((a, l) => a * l.odds, 1) : 0;
  if (c.linked && odds && times && scan.kind !== 'builder' && Math.abs(odds / times - 1) < 0.02) {
    if (level === 'good') level = 'fair';
    notes.push('La cuota total es la de multiplicar, y con selecciones del mismo partido la casa no la paga: pon la que te da en «Crear apuesta».');
  }
  if (level === 'good' && minRel < GOOD_REL) { level = 'fair'; notes.push(`Alguna selección tiene una fiabilidad del cálculo baja (${minRel}): el valor puede ser un error del modelo.`); }
  if (legs.some(l => l.pick!.apart)) {
    if (level === 'good') level = 'fair';
    notes.push('Las casas no coinciden en alguna selección: se ha contado con la probabilidad más baja y no se da por buena.');
  }
  if (legs.some(l => l.pick!.doubtful)) {
    if (level === 'good') level = 'fair';
    notes.push('El modelo y la casa no coinciden en alguna selección: puede ser un error del cálculo y no se da por buena.');
  }
  if (legs.some(l => l.pick!.cheap)) {
    if (level === 'good') level = 'fair';
    notes.push('Alguna selección es de las que la casa sólo da en «más» con cuota baja: ahí el cálculo se pasa de optimista y no se da por buena.');
  }
  const title = level === 'good' ? 'Buena según el modelo' : level === 'fair' ? 'Ajustada' : level === 'bad' ? 'No compensa' : 'Sin cuota para valorarla';
  const detail = `El modelo da un ${pctText(p)} de que salga entera (entre ${pctText(range[0])} y ${pctText(range[1])}, contando con lo que se puede equivocar) y la cuota justa es ${oddText(fair)}.`
    + (ev != null ? ` A cuota ${oddText(odds)}, el valor esperado es ${evText(ev)}: ${level === 'good' ? 'paga más de lo que debería' : level === 'fair' && seen === 'good' ? 'tendría valor, pero no es de fiar (mira los avisos)' : level === 'fair' ? 'paga más o menos lo que debería' : 'paga bastante menos de lo que debería'}.` : '')
    + ' Es una estimación, no quiere decir que vaya a salir.';
  let without: ComboCheck['without'] = null;
  if (weakest != null && legs.length > 2) {
    // Quitarla de un «Crear apuesta» cambia la cuota a gusto de la casa: ahí sólo se sabe la probabilidad
    const q = chanceOf(legs.filter((_, i) => i !== weakest), pool).p, own = legs[weakest].odds;
    const left = odds && own > 1 && !c.linked ? odds / own : 0;
    without = { i: weakest, p: q, odds: left, ev: left ? q * left - 1 : null, need: Math.ceil(((1 + GOOD_EV) / q) * 100 - 1e-9) / 100 };
  }
  return { level, title, detail, notes, p, fair, odds, ev, minRel, weakest, legs, range, product: c.product, without };
}

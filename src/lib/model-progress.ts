// Resumen semanal del modelo con objetivos (Administración → Resumen semanal, src/views/admin/WeeklyTab.tsx): cómo progresa semana a
// semana, de lunes a domingo en hora de España, frente a cuatro objetivos fijos. Dos poblaciones, como en Acierto del modelo:
//  · Recomendaciones (isPick): lo que la app enseña como apuesta; de ellas salen el beneficio a 1 unidad y la cuota de cierre (CLV)
//  · Todas las líneas resueltas: si acierta lo que dice (calibración) y si acierta más que la casa sin margen (Brier, mismas líneas)
// Puro y con pruebas (model-progress.test.ts)
import { farOver, verdictOf } from './value';
import type { PredictionRow, Sport } from './types';
import { mondayOf } from './model-weeks';

// De baloncesto se guardan todas las líneas calculadas: recomendadas son las de valor (hasValue en basket-picks.ts); en el resto
// sólo se guardan las que se enseñan, salvo las de «Remates y faltas» sin cuota de la casa, que no son recomendación
// Las de baloncesto en las que el modelo se aleja demasiado de la casa (dudosas) dejaron de recomendarse el 27-12-2026: las de partidos
// anteriores sí lo fueron y siguen contando
export const FAR_SINCE = Date.parse('2026-12-27T04:00:00Z');
const wasValue = (r: PredictionRow) => verdictOf(r.ev, r.rel ?? 0) === 'BET' && !r.apart && !r.ladder && !!r.book;
export const isDoubt = (r: PredictionRow) => r.sport === 'basket' && wasValue(r) && farOver(r.pModel, r.pMarket);
export const isPick = (r: PredictionRow) => (r.sport !== 'basket' ? !!r.book : wasValue(r) && !(isDoubt(r) && Date.parse(r.start) >= FAR_SINCE));

export type GoalId = 'roi' | 'calib' | 'market' | 'clv';
export interface Goal {
  id: GoalId; label: string; text: string; target: number;
  min: number; // casos mínimos para juzgar la semana: con menos, «poca muestra», ni cumplido ni no
  unit: 'pct' | 'pts' | 'mil';
}
// Objetivos del equipo. Beneficio: +2 % de ROI (cubre algo más que el ruido de una semana sin pedir lo imposible). Calibrado: que
// acierte lo que dice con 3 puntos de margen. Mejor que la casa: que la app falle menos que la casa sola (si no, el modelo no aporta).
// Cuota de cierre: que el mercado vaya de media hacia lo recomendado. Es el principal y va el primero: con las mismas apuestas dice si
// hay ventaja mucho antes que el beneficio, que durante cientos de apuestas es casi todo suerte
export const GOALS: Goal[] = [
  { id: 'clv', label: 'Cuota de cierre', text: 'la cuota baja de media después de recomendar (CLV de 0 % o más)', target: 0, min: 30, unit: 'pct' },
  { id: 'roi', label: 'Beneficio', text: 'ROI de las recomendaciones de +2 % o más', target: 0.02, min: 30, unit: 'pct' },
  { id: 'calib', label: 'Calibrado', text: 'acierta lo que dice, con 3 puntos de margen como mucho', target: 0.03, min: 100, unit: 'pts' },
  { id: 'market', label: 'Mejor que la casa', text: 'falla menos que la casa sola (Brier con las mismas líneas)', target: 0, min: 100, unit: 'mil' }
];

export interface GoalState { value: number | null; n: number; ok: boolean | null } // ok null: poca muestra
export interface SportWeek { sport: Sport; n: number; hit: number | null; pl: number; roi: number | null }
export interface WeekProgress {
  week: string; current: boolean;
  picks: { n: number; decided: number; hit: number | null; pl: number; roi: number | null; clv: number | null; clvN: number };
  lines: { n: number; hit: number | null; said: number | null; brierApp: number | null; brierMarket: number | null; nMarket: number };
  goals: Record<GoalId, GoalState>;
  met: number; judged: number; // objetivos cumplidos y juzgados (con muestra)
  sports: SportWeek[];
}

const madridDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
const decided = (r: PredictionRow) => r.status !== 'void';
const won = (r: PredictionRow) => r.status === 'won';
const profit = (r: PredictionRow) => (!r.book ? 0 : won(r) ? r.price - 1 : r.status === 'lost' ? -1 : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const SPORTS: Sport[] = ['basket', 'tennis', 'football', 'mma', 'lol'];

function goalsOf(picks: WeekProgress['picks'], lines: WeekProgress['lines']): Record<GoalId, GoalState> {
  const judge = (g: Goal, value: number | null, n: number, ok: (v: number) => boolean): GoalState =>
    ({ value, n, ok: value == null || n < g.min ? null : ok(value) });
  const [clv, roi, calib, market] = GOALS;
  const off = lines.hit != null && lines.said != null ? Math.abs(lines.hit - lines.said) : null;
  // Ventaja frente a la casa en milésimas de Brier: positiva, la app falla menos
  const edge = lines.brierApp != null && lines.brierMarket != null ? (lines.brierMarket - lines.brierApp) * 1000 : null;
  return {
    roi: judge(roi, picks.roi, picks.decided, v => v >= roi.target),
    calib: judge(calib, off, lines.n, v => v <= calib.target),
    market: judge(market, edge, lines.nMarket, v => v > market.target),
    clv: judge(clv, picks.clv, picks.clvN, v => v >= clv.target)
  };
}

function summary(rows: PredictionRow[]) {
  const ps = rows.filter(isPick), pd = ps.filter(decided);
  const pl = ps.reduce((s, r) => s + profit(r), 0);
  const cl = ps.filter(r => r.firstPrice > 1 && r.closePrice && r.closePrice > 1).map(r => r.firstPrice / r.closePrice! - 1);
  const picks = { n: ps.length, decided: pd.length, hit: pd.length ? pd.filter(won).length / pd.length : null, pl, roi: ps.length ? pl / ps.length : null, clv: avg(cl), clvN: cl.length };
  const ld = rows.filter(r => decided(r) && !r.extra), lm = ld.filter(r => r.pMarket != null);
  const sq = (p: number, r: PredictionRow) => (p - (won(r) ? 1 : 0)) ** 2;
  const lines = {
    n: ld.length, hit: ld.length ? ld.filter(won).length / ld.length : null, said: avg(ld.map(r => r.p)),
    brierApp: avg(lm.map(r => sq(r.p, r))), brierMarket: avg(lm.map(r => sq(r.pMarket!, r))), nMarket: lm.length
  };
  return { picks, lines };
}

// Las últimas `weeks` semanas seguidas hasta la de hoy (también las vacías, para que los gráficos no salten semanas)
export function weeklyProgress(rows: PredictionRow[], today: string, weeks = 12): WeekProgress[] {
  const last = mondayOf(today);
  const keys = Array.from({ length: weeks }, (_, i) => new Date(Date.parse(`${last}T12:00:00Z`) - (weeks - 1 - i) * 7 * 864e5).toISOString().slice(0, 10));
  const byWeek = new Map<string, PredictionRow[]>(keys.map(k => [k, []]));
  for (const r of rows) byWeek.get(mondayOf(madridDay(r.start)))?.push(r);
  return keys.map(week => {
    const rs = byWeek.get(week)!;
    const { picks, lines } = summary(rs);
    const goals = goalsOf(picks, lines);
    const states = Object.values(goals);
    const sports = SPORTS.map(sport => {
      const ps = rs.filter(r => r.sport === sport && isPick(r)), d = ps.filter(decided);
      const pl = ps.reduce((s, r) => s + profit(r), 0);
      return { sport, n: ps.length, hit: d.length ? d.filter(won).length / d.length : null, pl, roi: d.length ? pl / d.length : null };
    }).filter(s => s.n);
    return { week, current: week === last, picks, lines, goals, met: states.filter(s => s.ok === true).length, judged: states.filter(s => s.ok != null).length, sports };
  });
}

// Cuota de cierre por deporte con todo lo de los últimos días: la media de cada partido (sus líneas se mueven juntas: contadas sueltas,
// el margen de error salía ridículo), su margen de error (95 %) y si ya se puede decir que hay ventaja o que no la hay
export const CLV_MATCHES = 20; // partidos por debajo de los cuales no se dice nada
export interface SportClv { sport: Sport; n: number; matches: number; clv: number; margin: number | null; beat: number; verdict: 'up' | 'down' | 'unknown' }
export function clvBySport(rows: PredictionRow[], since = 0): SportClv[] {
  return SPORTS.flatMap(sport => {
    const cl = rows.filter(r => r.sport === sport && isPick(r) && r.firstPrice > 1 && !!r.closePrice && r.closePrice > 1 && Date.parse(r.start) >= since)
      .map(r => ({ m: `${r.event}|${r.start}`, v: r.firstPrice / r.closePrice! - 1 }));
    if (!cl.length) return [];
    const by = new Map<string, number[]>();
    for (const x of cl) by.set(x.m, [...(by.get(x.m) ?? []), x.v]);
    const ms = [...by.values()].map(v => avg(v)!), clv = avg(ms)!;
    const margin = ms.length > 1 ? 1.96 * Math.sqrt(ms.reduce((s, v) => s + (v - clv) ** 2, 0) / (ms.length - 1) / ms.length) : null;
    const verdict = ms.length < CLV_MATCHES || margin == null || Math.abs(clv) <= margin ? 'unknown' : clv > 0 ? 'up' : 'down';
    return [{ sport, n: cl.length, matches: ms.length, clv, margin, beat: cl.filter(x => x.v > 0).length / cl.length, verdict } satisfies SportClv];
  });
}

// Semanas seguidas, hacia atrás desde la última terminada, que cumplen todos los objetivos juzgados (y alguno juzgado)
export function streak(ws: WeekProgress[]) {
  let n = 0;
  for (const w of [...ws].reverse()) {
    if (w.current) continue;
    if (w.judged && w.met === w.judged) n++;
    else break;
  }
  return n;
}

// Calibración por tramos de 10 puntos de lo que decía: ¿cuando dice 60 %, sale un 60 %? Sólo tramos con `min` casos
export function calibration(rows: PredictionRow[], min = 20) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ from: i / 10, n: 0, said: 0, hit: 0 }));
  for (const r of rows) {
    if (!decided(r) || r.extra) continue;
    const b = bins[Math.min(9, Math.floor(r.p * 10))];
    b.n++; b.said += r.p; b.hit += won(r) ? 1 : 0;
  }
  return bins.filter(b => b.n >= min).map(b => ({ from: b.from, n: b.n, said: b.said / b.n, hit: b.hit / b.n }));
}

// Filas de una semana (para la calibración de la semana elegida)
export const rowsOfWeek = (rows: PredictionRow[], week: string) => rows.filter(r => mondayOf(madridDay(r.start)) === week);

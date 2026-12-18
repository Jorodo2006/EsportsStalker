// Foco de las recomendaciones (Resumen semanal → «Foco de la semana»): copia para la interfaz de server/shared/focus.js, que es donde
// están explicadas las reglas. Baloncesto y tenis eligen su mejor opción en el navegador; fútbol y MMA, en el servidor. Si cambias una
// regla, cambia las dos y sus pruebas (focus.test.ts, server/test/foco-recomendaciones.test.js)
import { BET_EV, BET_REL } from './value';
import { mondayOf } from './model-weeks';

export type Focus = 'balanced' | 'hit' | 'value';
export const FOCUS: { value: Focus; label: string; text: string }[] = [
  { value: 'balanced', label: 'Equilibrado', text: 'La más fiable entre las probables, como hasta ahora. Puede pagar poco.' },
  { value: 'hit', label: 'Más acierto', text: 'Arriba las más probables, aunque paguen poco. Las listas, de más a menos probable.' },
  { value: 'value', label: 'Más beneficio', text: 'Arriba sólo lo que tiene valor (2 % o más y fiabilidad 55), de más a menos valor. Aciertan menos a menudo.' }
];
export const focusName = (f: Focus) => FOCUS.find(x => x.value === f)?.label ?? 'Equilibrado';
const isFocus = (v: unknown): v is Focus => v === 'balanced' || v === 'hit' || v === 'value';
export const asFocus = (v: unknown): Focus => (isFocus(v) ? v : 'balanced');

export type FocusPlan = Record<string, Focus>;
// El foco que vale un día: el del lunes más reciente que no sea posterior a ese día; sin ninguno, Equilibrado
export function focusAt(plan: FocusPlan | null | undefined, day: string): Focus {
  const monday = mondayOf(day);
  const keys = Object.keys(plan ?? {}).filter(k => k <= monday && isFocus(plan![k])).sort();
  return keys.length ? plan![keys[keys.length - 1]] : 'balanced';
}
// El lunes siguiente a un día
export const nextMonday = (day: string) => new Date(Date.parse(`${mondayOf(day)}T12:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10);

interface Line { p: number; ev: number; rel: { score: number } }
// Reglas de tenis (las mismas que fútbol y MMA en el servidor): desde qué probabilidad puede ser la mejor, cómo se puntúa y qué tiene
// que cumplir. extra: lo que resta un set suelto
export function focusRules(focus: Focus) {
  if (focus === 'hit') return {
    minP: 0.6, score: (q: Line, extra = 0) => q.p + 0.3 * q.ev + 0.05 * (q.rel.score / 100) + extra,
    topOk: (q: Line) => q.rel.score >= 55 && q.ev >= -0.05, dayOrder: (a: Line, b: Line) => b.p - a.p
  };
  if (focus === 'value') return {
    minP: 0.4, score: (q: Line, extra = 0) => q.ev + 0.05 * (q.rel.score / 100) + 0.05 * q.p + extra,
    topOk: (q: Line) => q.ev >= BET_EV && q.rel.score >= BET_REL, dayOrder: (a: Line, b: Line) => b.ev - a.ev
  };
  return {
    minP: 0.6, score: (q: Line, extra = 0) => q.p + q.ev + 0.05 * (q.rel.score / 100) + extra,
    topOk: (q: Line) => q.rel.score >= 50 && q.ev >= -0.07, dayOrder: (a: Line, b: Line) => b.p - a.p
  };
}

// Por qué sale arriba (PickWhy): con Equilibrado, lo de cada deporte (baloncesto por valor; el resto, la más fiable)
export const whyBy = (focus: Focus, normal: 'value' | 'reliability'): 'value' | 'reliability' | 'probability' =>
  focus === 'hit' ? 'probability' : focus === 'value' ? 'value' : normal;

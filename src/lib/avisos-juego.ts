// Los tres mensajes obligatorios sobre el riesgo del juego, tal cual los fija la Resolución de 18-9-2026 de la Dirección General de
// Ordenación del Juego (BOE-A-2026-20745, apartado segundo.1; en vigor desde el 5-12-2026), que sustituye al «Juega con
// responsabilidad» del Real Decreto 958/2020. Partidos en líneas como en los modelos del anexo II para webs y apps. No cambies ni
// una letra: la resolución prohíbe modificarlos. En webs y apps se alternan «de forma tendencialmente equitativa» (segundo.3.iii).
export const AVISOS = [
  ['La ludopatía es', 'un riesgo', 'del juego'],
  ['La probabilidad de ser un', 'jugador que pierde dinero', 'es del 75 %'],
  ['Las pérdidas del total de', 'jugadores superan en', '4 veces sus ganancias']
] as const;

export const MENORES = 'Solo para mayores de 18 años';
export const JUEGO_SEGURO = 'www.juegoseguro.es';

export const avisoTexto = (i: number) => AVISOS[i].join(' ');

// Cada cuánto cambia el de la columna derecha (decisión de Hugo, 31-12-2026)
export const CADA = 5 * 60_000;

// El que toca en un momento: cambia cada CADA y va por turnos, igual en todas las pestañas, así ninguno sale más que los otros
export const avisoAhora = (t = Date.now()) => Math.floor(t / CADA) % AVISOS.length;

// La ventana del arranque enseña cada vez el siguiente: el turno guardado, dentro de los que hay (un valor raro vuelve al primero)
export const turnoDe = (guardado: string | null) => {
  const n = Math.floor(Number(guardado));
  return Number.isFinite(n) && n >= 0 ? n % AVISOS.length : 0;
};

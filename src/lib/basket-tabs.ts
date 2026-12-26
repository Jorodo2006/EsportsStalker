// Las pestañas de la ficha de un partido de baloncesto: cinco, y dentro de cada una sus vistas. Eran once en una fila. Puro: pruebas en
// basket-tabs.test.ts
import type { BasketGame } from './types';

export type GameTab = 'resumen' | 'cuotas' | 'estadisticas' | 'jugadores' | 'noticias';
export type GameView = 'claves' | 'picks' | 'plan' | 'odds' | 'points' | 'lines' | 'box' | 'teams' | 'h2h' | 'rosters' | 'value' | 'news';
export interface TabDef { id: GameTab; label: string; views: [GameView, string][] }
type State = BasketGame['state'];

export function tabsFor(state: State): TabDef[] {
  const pre = state === 'pre', post = state === 'post';
  return [
    { id: 'resumen', label: 'Resumen', views: pre ? [['picks', 'Recomendaciones'], ['claves', 'Claves'], ['plan', 'Plan']] : [['claves', 'Claves']] },
    // Terminado ya no hay cuotas: queda Puntos, y la pestaña lo dice
    { id: 'cuotas', label: post ? 'Puntos' : 'Cuotas', views: [...(post ? [] : [['odds', 'Cuotas']] as [GameView, string][]), ['points', 'Puntos'], ...(pre ? [['lines', 'Líneas']] as [GameView, string][] : [])] },
    { id: 'estadisticas', label: 'Estadísticas', views: [...(pre ? [] : [['box', state === 'in' ? 'En directo' : 'El partido']] as [GameView, string][]), ['teams', 'Equipos'], ['h2h', 'H2H']] },
    { id: 'jugadores', label: 'Jugadores', views: [['rosters', 'Plantillas'], ['value', 'Valor de jugador']] },
    { id: 'noticias', label: 'Noticias', views: [['news', 'Noticias']] }
  ];
}

const HOME: Record<GameView, GameTab> = {
  claves: 'resumen', picks: 'resumen', plan: 'resumen', odds: 'cuotas', points: 'cuotas', lines: 'cuotas', box: 'estadisticas', teams: 'estadisticas', h2h: 'estadisticas',
  rosters: 'jugadores', value: 'jugadores', news: 'noticias'
};
export const tabOf = (view: GameView) => HOME[view];

// La vista que se enseña: la elegida o, si al empezar o acabar el partido ha dejado de estar, la primera de su pestaña
export function viewFor(view: GameView, state: State): GameView {
  const views = tabsFor(state).find(t => t.id === tabOf(view))!.views;
  return views.some(([v]) => v === view) ? view : views[0][0];
}

// Con qué se abre: la apuesta de un jugador va a sus estadísticas; una recomendación o un aviso, a su análisis; antes de empezar, las
// recomendaciones (sin cuenta no se ven: las claves), y en juego o terminado, las estadísticas
export function startView(state: State, from: { focus?: boolean; pick?: 'player' | 'team'; alert?: 'player' | 'other'; member?: boolean }): GameView {
  if (from.focus) return viewFor('box', state);
  if (from.pick) return from.pick === 'player' ? 'value' : 'points';
  if (from.alert === 'player') return 'value';
  if (state !== 'pre') return 'box';
  return from.alert || from.member ? 'picks' : 'claves';
}

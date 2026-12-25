// Uso de las pantallas (Administración → Uso; server/services/bets/usage.js): al abrir una pantalla se cuenta una vez, sin decir
// quién (el servidor sólo suma por día, pantalla, deporte y si había sesión). No usa cookies ni guarda nada en el navegador.
import type { Route } from '@/lib/route';

export type Screen = 'partidos' | 'ficha' | 'recomendaciones' | 'noticias' | 'combinadas' | 'jugadores' | 'apuestas' | 'plan' | 'surebets' | 'bet365'
  | 'lineas' | 'ranking' | 'perfil' | 'amigos' | 'cuenta' | 'ajustes' | 'admin' | 'legal';

// La pantalla de una dirección, o null si no se cuenta (una página que no existe). Pura (pruebas en usage.test.ts)
export function screenOf(r: Pick<Route, 'view' | 'param' | 'match'>): Screen | null {
  switch (r.view) {
    case 'matches': return r.match ? 'ficha' : 'partidos';
    case 'players': return 'jugadores';
    case 'bets': return 'apuestas';
    case 'plan': return 'plan';
    case 'surebets': return r.param === 'bet365' ? 'bet365' : r.param === 'lineas' ? 'lineas' : 'surebets';
    case 'ranking': return r.param ? 'perfil' : 'ranking';
    case 'friends': return 'amigos';
    case 'account': return 'cuenta';
    case 'settings': return 'ajustes';
    case 'admin': case 'telegram': return 'admin';
    case 'notfound': return null;
    default: return 'legal';
  }
}

// La misma pantalla dos veces seguidas (volver a pintar, cambiar de día en la lista) cuenta una
let last = '';
export function countScreen(screen: Screen, sport: string) {
  const k = `${screen}|${sport}`;
  if (k === last) return;
  last = k;
  window.api.usage(screen, sport).catch(() => {});
}

// Nombre de cada pantalla en Administración → Uso
export const SCREEN_NAME: Record<Screen, string> = {
  partidos: 'Partidos', ficha: 'Ficha del partido', recomendaciones: 'Recomendaciones', noticias: 'Noticias', combinadas: 'Combinadas de jugadores',
  jugadores: 'Jugadores / Equipos', apuestas: 'Mis apuestas', plan: 'Plan de apuestas', surebets: 'Surebets', bet365: 'Bet365 paga más', lineas: 'Líneas raras',
  ranking: 'Ranking', perfil: 'Perfil público', amigos: 'Amigos', cuenta: 'Tu cuenta', ajustes: 'Ajustes', admin: 'Administración', legal: 'Aviso legal y privacidad'
};

type UsageRow = { day: string; screen: string; sport: string; member: boolean; n: number };
// Lo contado, junto por lo que diga key (pantalla, deporte…): total y cuántas sin cuenta, de más a menos. Pura (usage.test.ts)
export function usageBy(rows: UsageRow[], key: (r: UsageRow) => string) {
  const m = new Map<string, { key: string; n: number; guest: number }>();
  for (const r of rows) {
    const k = key(r), a = m.get(k) ?? { key: k, n: 0, guest: 0 };
    a.n += r.n;
    if (!r.member) a.guest += r.n;
    m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

// Lo que dice la tarjeta de un partido de fútbol: la caja del centro, los goleadores (sólo si cuadran con el marcador), las rojas, y cómo se reparte la
// lista de un día. Puro: pruebas en football-card.test.ts
import { madridDay } from './route';
import type { FootballEvent, FootballLeagueId, FootballMatch, FootballTeam } from './types';

const isGoal = (e: FootballEvent) => e.kind === 'goal' || e.kind === 'penalty' || e.kind === 'owngoal';
const NOTE: Partial<Record<FootballEvent['kind'], string>> = { penalty: ' (p.)', owngoal: ' (p.p.)' };
// «45'+2'» → «45+2'»
export const minuteOf = (s: string) => s.replace(/^(\d+)'\+(\d+)'?$/, "$1+$2'");
// Sólo el apellido: «Randal Kolo Muani» → «Kolo Muani»
export const surname = (n: string) => { const p = n.trim().split(/\s+/); return p.length < 2 || /^(j[uú]nior|jr\.?)$/i.test(p[1]) ? n.trim() : p.slice(1).join(' '); };

// Hay marcador que enseñar: también en uno suspendido, que se paró con él
export const hasScore = (m: FootballMatch) => m.state !== 'pre' && (!m.off || m.status === 'Suspendido') && m.home.score != null && m.away.score != null;

// La caja del centro: la hora, el minuto con su parte, Descanso, Final (con prórroga o la tanda), Aplazado, Suspendido o Cancelado
export function boxOf(m: FootballMatch, time: string): { big: string; sub: string; live: boolean } {
  if (m.off) return { big: m.status, sub: '', live: false };
  if (m.state === 'pre') return { big: time, sub: '', live: false };
  const pens = m.home.pens != null && m.away.pens != null ? `Pen. ${m.home.pens}-${m.away.pens}` : '';
  if (m.state === 'post') return { big: 'Final', sub: /penaltis/i.test(m.status) ? pens || 'Penaltis' : /prórroga/i.test(m.status) ? 'Prórroga' : '', live: false };
  if (m.status === 'Penaltis') return { big: pens || 'Penaltis', sub: pens && 'Penaltis', live: true };
  const extra = /^prórroga\s*/i.test(m.status), big = minuteOf(m.status.replace(/^prórroga\s*/i, '')) || 'Prórroga', n = parseInt(big, 10);
  return { big, sub: extra && big !== 'Prórroga' ? 'Prórroga' : !Number.isFinite(n) ? '' : n <= 45 ? '1.ª parte' : n <= 90 ? '2.ª parte' : 'Prórroga', live: true };
}

// Los goles, de la primera fuente que cuadre con el marcador; si ninguna cuadra, null y no se enseñan
export function goalsOf(m: FootballMatch, ...sources: (FootballEvent[] | undefined)[]): FootballEvent[] | null {
  if (!hasScore(m)) return null;
  for (const events of sources) {
    const goals = (events ?? []).filter(isGoal), n = (t: FootballTeam) => goals.filter(e => e.team === t.id).length;
    if (events && n(m.home) === m.home.score && n(m.away) === m.away.score) return goals;
  }
  return null;
}

// Los de un equipo: con más de dos, los dos últimos y cuántos más. all: todos, para leerlos al pasar por encima
export function scorersOf(goals: FootballEvent[], team: string): { text: string; more: number; all: string } {
  const mine = goals.filter(e => e.team === team);
  const say = (list: FootballEvent[]) => {
    const by = new Map<string, string[]>();
    for (const e of list) { const k = e.player ? surname(e.player) : 'Gol'; by.set(k, [...(by.get(k) ?? []), minuteOf(e.minute) + (NOTE[e.kind] ?? '')]); }
    return [...by].map(([k, v]) => `${k} ${v.join(', ')}`.replace(/ /g, '\u00a0')).join(', '); // cada jugador con su minuto, sin partirse
  };
  return { text: say(mine.slice(-2)), more: Math.max(0, mine.length - 2), all: say(mine).replace(/\u00a0/g, ' ') };
}
export const redsOf = (events: FootballEvent[] | undefined, team: string) => (events ?? []).filter(e => e.kind === 'red' && e.team === team);

// La lista de un día: un bloque por liga y día (su fecha vale para todo lo que lleva debajo), con lo que está en juego primero, luego lo próximo y al
// final lo terminado. Arriba, las ligas con algo en juego
export type Run = 'in' | 'pre' | 'post';
const RUNS: Run[] = ['in', 'pre', 'post'];
const runOf = (m: FootballMatch): Run => (m.off ? 'post' : m.state);
export interface LeagueDay { key: string; league: FootballLeagueId; name: string; day: string; stage: string; count: number; live: number; runs: { run: Run; games: FootballMatch[] }[] }
export function byLeagueDay(games: FootballMatch[], order: FootballLeagueId[]): LeagueDay[] {
  const map = new Map<string, FootballMatch[]>();
  for (const g of games) { const k = `${g.league}:${madridDay(g.date)}`; map.set(k, [...(map.get(k) ?? []), g]); }
  const at = (l: FootballLeagueId) => { const i = order.indexOf(l); return i < 0 ? 99 : i; };
  return [...map].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => +new Date(a.date) - +new Date(b.date)), g = sorted[0];
    return {
      key, league: g.league, name: g.leagueName, day: madridDay(g.date), stage: list.every(x => x.stage === g.stage) ? g.stage : '', count: list.length, live: list.filter(x => runOf(x) === 'in').length,
      runs: RUNS.map(run => ({ run, games: sorted.filter(x => runOf(x) === run) })).filter(r => r.games.length)
    };
  }).sort((a, b) => Number(!a.live) - Number(!b.live) || at(a.league) - at(b.league) || a.day.localeCompare(b.day));
}
// En una liga con algo en juego o por jugar, los terminados van plegados; si ya ha acabado todo (o se filtra por terminados), salen
export const foldsPost = (x: LeagueDay) => x.runs.some(r => r.run !== 'post');
// «Mié 30 dic»
export const dayTag = (iso: string) => new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' }).replace(/[.,]/g, '').replace(/^./, c => c.toUpperCase());

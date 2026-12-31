// El marcador de un partido de baloncesto en juego y todo lo que sale de él. Un partido llega de varias fuentes que no van a la vez (el
// marcador de la lista, el de la ficha, el boxscore y las jugadas): aquí se decide cuál manda, para que la página entera enseñe el mismo.
// Puro: pruebas en basket-live.test.ts. a = visitante, b = local
import type { BasketBox, BasketGame, BasketLeagueId, BoxTeam, FlowPoint } from './types';
import { pointsOf } from './basket-list';

export type SourceId = 'list' | 'head' | 'box' | 'plays';
// at: la hora de la lectura; per: el cuarto por el que va, si lo dice
export interface Reading { id: SourceId; a: number; b: number; at: number; status: string; per: number | null }
// since: desde cuándo da ese marcador; seen: cuándo contestó por última vez; lag: desde cuándo otra ha avanzado y ella no; late: desde
// cuándo va por detrás del marcador que se enseña
export interface Source extends Reading { since: number; seen: number; lag: number | null; late: number | null }
// shown: los marcadores que se han ido enseñando, con su hora
// fixes: las correcciones vivas. La fuente by ha bajado by puntos (less) a un equipo; las que no están en ok aún pueden llevarlos de más
export interface Fix { by: SourceId; side: 'a' | 'b'; less: number; ok: SourceId[] }
export interface LiveState { sources: Source[]; pick: Source | null; shown: { a: number; b: number; t: number }[]; fixes: Fix[] }

export const STALL = 60e3; // sin responder o sin cambiar mientras las demás avanzan: deja de contar
export const LATE = 25e3; // una actualización (20 s) y lo que tarda en llegar la siguiente: menos que esto no se avisa, para que no parpadee
const sum = (x: { a: number; b: number }) => x.a + x.b;
const same = (x: { a: number; b: number }, y: { a: number; b: number }) => x.a === y.a && x.b === y.b;

// Una respuesta vieja (el reloj va hacia atrás) no es una corrección
const playedAt = (status: string) => { const c = clockOf(status, 'in', 12); return c.per == null || c.left == null ? null : c.per * 100 - c.left; };
const rewound = (old: Reading, r: Reading) => { const x = playedAt(old.status), y = playedAt(r.status); return x != null && y != null && y < x; };

// Las correcciones de antes y las de esta lectura. La primera fuente que baja a un equipo la abre; si otra baja después, es que también
// se ha corregido. Una que ya da lo mismo que la que corrigió está al día
function fixesOf(prev: LiveState | null, next: Source[]): Fix[] {
  const out = (prev?.fixes ?? []).map(f => ({ ...f, ok: [...f.ok] }));
  for (const s of next) for (const side of ['a', 'b'] as const) {
    const old = prev?.sources.find(x => x.id === s.id);
    if (!old || s[side] >= old[side] || rewound(old, s)) continue;
    const other = out.find(f => f.side === side && f.by !== s.id && !f.ok.includes(s.id)), mine = out.find(f => f.side === side && f.by === s.id);
    if (other) other.ok.push(s.id);
    else if (mine) { mine.less += old[side] - s[side]; mine.ok = []; }
    else out.push({ by: s.id, side, less: old[side] - s[side], ok: [] });
  }
  for (const f of out) {
    const by = next.find(s => s.id === f.by);
    if (by) for (const s of next) if (s !== by && s[f.side] === by[f.side] && !f.ok.includes(s.id)) f.ok.push(s.id);
  }
  return out.filter(f => next.some(s => s.id === f.by) && next.some(s => s.id !== f.by && !f.ok.includes(s.id)));
}

export function step(prev: LiveState | null, reads: Reading[], now: number): LiveState {
  const next = reads.map((r): Source => {
    const old = prev?.sources.find(s => s.id === r.id);
    const moved = !old || !same(old, r);
    return { ...r, since: !old ? Math.min(r.at, now) : moved ? now : old.since, seen: old && old.at === r.at ? old.seen : now, lag: moved ? null : old!.lag, late: moved ? null : old!.late };
  });
  const fixes = fixesOf(prev, next);
  // Lo que s tiene de más sobre la que corrigió es sólo lo corregido: ninguna canasta nueva de ese equipo
  const stale = (s: Source, f: Fix, by: Source) => s !== by && !f.ok.includes(s.id) && s[f.side] > by[f.side] && s[f.side] - f.less <= by[f.side];
  const nothingNew = (s: Source, by: Source) => fixes.some(f => { const o = f.side === 'a' ? 'b' : 'a'; return f.by === by.id && stale(s, f, by) && s[o] <= by[o]; });
  for (const s of next) {
    // Otra ha cambiado después que ésta y no dicen lo mismo
    const ahead = next.filter(o => o !== s && !same(o, s) && o.since > s.since && !nothingNew(o, s));
    s.lag = ahead.length ? s.lag ?? Math.min(...ahead.map(o => o.since)) : null;
  }
  const answering = Math.max(0, ...next.map(s => s.seen));
  const ok = next.filter(s => !(s.lag != null && now - s.lag > STALL) && !(answering - s.seen > STALL));
  // Los puntos de los dos, siempre de la misma: la suma más alta y, a igualdad, la que ha cambiado la última
  // …sin contar las que aún llevan los puntos que otra ya ha corregido: el marcador iba 47, 48 y 47
  const live = ok.length ? ok : next, right = live.filter(s => !fixes.some(f => { const by = live.find(x => x.id === f.by); return by && stale(s, f, by); }));
  const pick = [...(right.length ? right : live)].sort((x, y) => sum(y) - sum(x) || y.since - x.since)[0] ?? null;
  const before = prev?.shown ?? [], kept = pick ? before.filter(x => x.a <= pick.a && x.b <= pick.b) : [], end = kept.at(-1);
  const shown = pick && !(end && same(end, pick)) ? [...kept, { a: pick.a, b: pick.b, t: now }].slice(-40) : kept;
  // Desde cuándo se enseña el primer marcador al que aún no ha llegado: una que avanza pero siempre tarde también va por detrás
  for (const s of next) s.late = pick && !same(s, pick) ? shown.find(x => x.a > s.a || x.b > s.b)?.t ?? s.late ?? now : null;
  return { sources: next, pick, shown, fixes };
}
// La hora de los datos de una fuente si lleva más de una actualización por detrás del marcador; si no, null
export function lateAt(st: LiveState, id: SourceId, now: number): number | null {
  const s = st.sources.find(x => x.id === id);
  return s?.late != null && now - s.late >= LATE ? s.since : null;
}

// ---------- el reloj ----------
export const regLen = (l: BasketLeagueId) => (l === 'nba' ? 12 : 10);
export const lenOf = (per: number, len: number) => (per <= 4 ? len : 5);
export const startOf = (per: number, len: number) => (per <= 4 ? (per - 1) * len : 4 * len + (per - 5) * 5);
export const perName = (p: number) => (p <= 4 ? `${p}.${p === 1 || p === 3 ? 'er' : 'º'} cuarto` : p === 5 ? 'Prórroga' : `${p - 4}.ª prórroga`);
export const perShort = (p: number) => (p <= 4 ? `${p}.º` : p === 5 ? 'Pr.' : `${p - 4}.ª pr.`);

// left: minutos que quedan del cuarto; big: lo grande (el reloj o, parado, qué pasa); sub: debajo
export interface Clock { per: number | null; left: number | null; big: string; sub: string; progress: number | null }
const mmss = (min: number) => { const s = Math.max(0, Math.round(min * 60)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// El texto del estado (statusEs del servidor): «2.º cuarto · 14.6», «Prórroga · 3:20», «Fin del 1.er cuarto», «Descanso»…
export function periodIn(status: string): number | null {
  if (/^descanso/i.test(status)) return 2;
  const pr = /(?:(\d+)\.ª )?prórroga/i.exec(status);
  if (pr) return 4 + (Number(pr[1]) || 1);
  const q = /(\d+)\.\S+ cuarto/i.exec(status);
  return q ? Number(q[1]) : null;
}
// Cuántos cuartos han acabado ya: «Descanso», 2; «Fin del 1.er cuarto», 1; en el tercero, 2
export const periodsDone = (status: string): number => { const per = periodIn(status); return per == null ? 0 : /^(descanso|fin )/i.test(status) ? per : per - 1; };
export function clockOf(status: string, state: BasketGame['state'], len: number): Clock {
  // «Aplazado» o «Suspendido»: ESPN los da por cerrados, pero no han acabado
  if (state === 'post' && status && !/final/i.test(status)) return { per: null, left: null, big: status, sub: '', progress: null };
  if (state === 'post') {
    const extra = /\((.+)\)/.exec(status)?.[1];
    return { per: null, left: null, big: 'Final', sub: extra ? (/^\d/.test(extra) ? `Tras ${extra}` : `Tras una ${extra}`) : '', progress: null };
  }
  const per = periodIn(status), m = /· (?:(\d+):)?([\d.]+)$/.exec(status);
  if (per && m) {
    const left = (Number(m[1]) || 0) + Number(m[2]) / 60, total = lenOf(per, len);
    // El último minuto llega con décimas («14.6»)
    return { per, left, big: m[1] != null ? `${m[1]}:${m[2].padStart(2, '0')}` : `0:${String(Math.floor(Number(m[2]))).padStart(2, '0')}`, sub: perName(per), progress: Math.min(1, Math.max(0, 1 - left / total)) };
  }
  if (/^descanso/i.test(status)) return { per: 2, left: 0, big: 'Descanso', sub: '', progress: 1 };
  if (per && /^fin /i.test(status)) return { per, left: 0, big: 'Fin', sub: perName(per), progress: 1 };
  return { per, left: null, big: status || 'En juego', sub: '', progress: null };
}
// Lo que pone la cápsula del marcador en cada momento. word: letras y no un reloj; live: la luz roja, sólo con el cuarto en marcha
export interface Cap { big: string; sub: string; word: boolean; live: boolean }
const capPer = (p: number) => (p > 4 ? `Prórroga ${p - 4}` : `${p}.${p === 1 || p === 3 ? 'er' : 'º'} cuarto`);
export function capOf(c: Clock, state: BasketGame['state'], date: string): Cap {
  if (state === 'pre') return { big: new Date(date).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), sub: '', word: false, live: false };
  if (/^\d+[:.]\d/.test(c.big)) return { big: c.big, sub: c.per ? capPer(c.per) : c.sub, word: false, live: state === 'in' };
  if (c.big === 'Final') return { big: 'FINAL', sub: c.sub, word: true, live: false };
  if (c.big === 'Descanso') return { big: 'DESCANSO', sub: 'Vuelve el 3.º', word: true, live: false };
  if (c.big === 'Fin' && c.per) return { big: c.per > 4 ? 'Fin' : `Fin del ${c.per}.º`, sub: c.per > 4 ? capPer(c.per) : '', word: true, live: false };
  // Una fuente que no da el reloj: «3.er cuarto» y debajo «En juego»
  return { big: c.big, sub: c.sub || (state === 'in' && c.per ? 'En juego' : ''), word: true, live: state === 'in' };
}
// Cuánto se corre la mezcla de los dos colores: medio punto por punto de ventaja del visitante, y nunca más del 6 % del ancho
export const LEAN_MAX = 6;
export const leanOf = (a: number | null, b: number | null) => (a == null || b == null ? 0 : Math.max(-LEAN_MAX, Math.min(LEAN_MAX, (a - b) / 2)));
// El día y la fase, en la etiqueta de la cabecera: la ronda si la hay (NBA Cup, jornada) y, si no, la fase de la temporada
const PHASE: Record<NonNullable<BasketGame['phase']>, string> = { reg: 'Temporada regular', post: 'Playoffs', pre: 'Pretemporada', playin: 'Play-in' };
export const phaseOf = (g: Pick<BasketGame, 'round' | 'phase' | 'date'>) =>
  [new Date(g.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace(/ /g, '\u00a0'), g.round || (g.phase ? PHASE[g.phase] : '')].filter(Boolean).join(' • ');

// El reloj de un punto guardado, al repetir el partido
export function clockAt(p: FlowPoint, len: number): Clock {
  const total = lenOf(p.per, len), left = Math.min(total, Math.max(0, startOf(p.per, len) + total - p.t));
  return { per: p.per, left, big: mmss(left), sub: perName(p.per), progress: 1 - left / total };
}

// El reloj del marcador que se enseña: de las fuentes que lo dan, la que va más adelantada
export function clockNow(st: LiveState, state: BasketGame['state'], len: number, fallback: string): Clock {
  const l = st.sources.filter(s => st.pick && same(s, st.pick)).map(s => clockOf(s.status, state, len));
  const at = (c: Clock) => (c.per == null ? -1 : startOf(c.per, len) + lenOf(c.per, len) - (c.left ?? lenOf(c.per, len)));
  // En la misma hora, «Descanso» o «Fin» mejor que un reloj a cero
  return l.sort((x, y) => at(y) - at(x) || Number(/^\d/.test(x.big)) - Number(/^\d/.test(y.big)))[0] ?? clockOf(fallback, state, len);
}

// ---------- las lecturas de un partido ----------
export function readingsOf(game: BasketGame, listAt: number, box: BasketBox | undefined): Reading[] {
  const out: Reading[] = [], la = pointsOf(game.away), lb = pointsOf(game.home);
  if (la != null && lb != null) out.push({ id: 'list', a: la, b: lb, at: listAt, status: game.status, per: periodIn(game.status) });
  if (!box) return out;
  const per = periodIn(box.status), base = { at: box.at, status: box.status };
  if (box.score.a != null && box.score.b != null) out.push({ ...base, id: 'head', a: box.score.a, b: box.score.b, per });
  const [ta, tb] = (['away', 'home'] as const).map(s => box.teams.find(t => t.side === s));
  if (ta?.players.length && tb?.players.length) out.push({ ...base, id: 'box', a: ta.totals.pts, b: tb.totals.pts, per });
  const last = box.flow?.points.at(-1);
  if (last && box.flow!.points.length > 1) out.push({ ...base, id: 'plays', a: last.a, b: last.b, per: last.per });
  return out;
}

// ---------- los cuartos ----------
export interface Quarter { per: number; a: number | null; b: number | null }
// Los puntos por cuarto. Si no suman el marcador, la diferencia es del cuarto en juego, pero sólo si las dos fuentes van por el mismo: con
// una en el 3.º y la otra en el 2.º no se sabe de cuál son esos puntos y se dejan como están. exact: suman el marcador
export function quartersOf(teams: BoxTeam[], perOfBox: number | null, pick: Pick<Reading, 'a' | 'b' | 'per'> | null): { list: Quarter[]; exact: boolean } {
  const [pa, pb] = (['away', 'home'] as const).map(s => teams.find(t => t.side === s)?.periods ?? []);
  const n = Math.max(pa.length, pb.length), list = Array.from({ length: n }, (_, i): Quarter => ({ per: i + 1, a: pa[i] ?? null, b: pb[i] ?? null }));
  if (!n || !pick) return { list, exact: true };
  const da = pick.a - pa.reduce((s, v) => s + v, 0), db = pick.b - pb.reduce((s, v) => s + v, 0);
  if (!da && !db) return { list, exact: true };
  const last = list[n - 1], a = (last.a ?? 0) + da, b = (last.b ?? 0) + db;
  if (pick.per == null || pick.per !== perOfBox || pick.per !== n || a < 0 || b < 0) return { list, exact: false };
  list[n - 1] = { per: n, a, b };
  return { list, exact: true };
}
// Los cuartos hasta un punto, al repetir el partido
export function quartersAt(points: FlowPoint[], i: number): Quarter[] {
  const past = points.slice(0, i + 1), per = past.at(-1)?.per ?? 1, end = (p: number) => past.filter(x => x.per <= p).at(-1) ?? { a: 0, b: 0 };
  return Array.from({ length: per }, (_, k) => { const e = end(k + 1), s = k ? end(k) : { a: 0, b: 0 }; return { per: k + 1, a: e.a - s.a, b: e.b - s.b }; });
}

// ---------- cómo va ----------
export interface Run { side: 'a' | 'b'; pts: number; per: number }
export interface FlowFacts { maxLead: { a: number; b: number }; leadChanges: number; ties: number; best: { a: Run | null; b: Run | null }; run: Run | null }
// run: el parcial de ahora mismo (puntos seguidos del mismo equipo hasta el último punto)
export function factsOf(points: FlowPoint[]): FlowFacts {
  const f: FlowFacts = { maxLead: { a: 0, b: 0 }, leadChanges: 0, ties: 0, best: { a: null, b: null }, run: null };
  let leader: 'a' | 'b' | null = null;
  for (let i = 1; i < points.length; i++) {
    const x = points[i], p = points[i - 1], d = x.a - x.b, ga = x.a - p.a, gb = x.b - p.b;
    f.maxLead.a = Math.max(f.maxLead.a, d); f.maxLead.b = Math.max(f.maxLead.b, -d);
    const now = d > 0 ? 'a' : d < 0 ? 'b' : null;
    if (!now && p.a !== p.b) f.ties++;
    if (now && leader && now !== leader) f.leadChanges++;
    if (now) leader = now;
    // Una corrección a la baja o los dos a la vez cortan el parcial: no se sabe quién anotó
    const side = ga > 0 && gb === 0 ? 'a' : gb > 0 && ga === 0 ? 'b' : null;
    if (!side) { f.run = null; continue; }
    f.run = f.run?.side === side ? { side, per: f.run.per, pts: f.run.pts + ga + gb } : { side, per: x.per, pts: ga + gb };
    if (f.run.pts > (f.best[side]?.pts ?? 0)) f.best[side] = f.run;
  }
  return f;
}
export const RUN_MIN = 6;

// Las jugadas con el marcador de ahora al final, si va por delante de ellas y se sabe en qué minuto
export function withNow(points: FlowPoint[], now: { a: number; b: number; clock: Clock } | null, len: number): FlowPoint[] {
  const last = points.at(-1);
  if (!last || !now || same(last, now) || now.clock.per == null || now.clock.left == null || sum(now) < sum(last)) return points;
  const t = startOf(now.clock.per, len) + lenOf(now.clock.per, len) - now.clock.left;
  return t >= last.t ? [...points, { t, a: now.a, b: now.b, per: now.clock.per }] : points;
}

// La ventaja dibujada en una caja de 1000 × 132: arriba el visitante, abajo el local. Todos los cuartos con el mismo ancho, también las
// prórrogas: cada uno queda encima de sus puntos
export const BOX_W = 1000, BOX_H = 132, MID = BOX_H / 2;
export function chartOf(points: FlowPoint[], periods: number, len: number, max: number) {
  const x = (p: FlowPoint) => ((p.per - 1 + Math.min(1, Math.max(0, (p.t - startOf(p.per, len)) / lenOf(p.per, len)))) / periods) * BOX_W;
  const y = (d: number) => MID - (Math.max(-max, Math.min(max, d)) / max) * (MID - 4);
  let d = `M0 ${MID}`;
  points.forEach((p, i) => { const o = points[i - 1] ?? p, X = x(p).toFixed(1); d += ` L${X} ${y(o.a - o.b).toFixed(1)} L${X} ${y(p.a - p.b).toFixed(1)}`; });
  const last = points.at(-1)!, X = x(last);
  return { d: `${d} L${X.toFixed(1)} ${MID} Z`, x: X / BOX_W * 100, y: y(last.a - last.b) / BOX_H * 100 };
}

// ---------- los bloques del boxscore ----------
export const shotsOf = (s: string): { made: number; att: number } | null => { const m = /^(\d+)-(\d+)$/.exec(s); return m ? { made: +m[1], att: +m[2] } : null; };
// De dos, triples y libres, en puntos. Los de dos se calculan: (TC − T3) × 2. Null si no suman los puntos del equipo o falta algo
export function sourcesOf(t: BoxTeam): { two: number; three: number; free: number } | null {
  const fg = shotsOf(t.totals.fg), t3 = shotsOf(t.totals.fg3), ft = shotsOf(t.totals.ft);
  if (!fg || !t3 || !ft) return null;
  const out = { two: (fg.made - t3.made) * 2, three: t3.made * 3, free: ft.made };
  return out.two >= 0 && t.totals.pts > 0 && out.two + out.three + out.free === t.totals.pts ? out : null;
}

// Lo que se lee en cada tramo: los puntos y, aparte, cuántas canastas son. «15 triples» a secas se leía como 15 metidos, y eran 5
export function madeOf(kind: 'two' | 'three' | 'free', pts: number): { pts: string; made: string; say: string } {
  const n = pts / { two: 2, three: 3, free: 1 }[kind], one = n === 1, p = pts === 1 ? 'punto' : 'puntos';
  const made = { two: 'de dos', three: one ? 'triple' : 'triples', free: one ? 'libre' : 'libres' }[kind];
  const say = { two: one ? 'canasta de dos' : 'canastas de dos', three: made, free: one ? 'tiro libre' : 'tiros libres' }[kind];
  return { pts: `${pts} ${pts === 1 ? 'pt' : 'pts'}`, made: `${n} ${made}`, say: `${pts} ${p} de ${n} ${say}` };
}

type Player = BoxTeam['players'][number];
// Los dos que más anotan de un equipo (a igualdad, el que más hace de lo demás) y lo que mejor cuenta el resto de su partido
export const leadersOf = (t: BoxTeam, n = 2): Player[] => [...t.players].filter(p => p.pts > 0).sort((x, y) => y.pts - x.pts || rest(y) - rest(x)).slice(0, n);
const rest = (p: Player) => p.reb + p.ast * 1.3 + p.stl * 2 + p.blk * 2;
export function alsoOf(p: Player): { value: number; label: string }[] {
  const all: [number, string, number][] = [[p.reb, 'REB', 1], [p.ast, 'AST', 1.3], [p.stl, 'ROB', 2], [p.blk, 'TAP', 2]];
  return all.filter(x => x[0] > 0).sort((x, y) => y[0] * y[2] - x[0] * x[2]).slice(0, 2).map(([value, label]) => ({ value, label }));
}

export interface LiveDuel { label: string; a: number; b: number; win: 'a' | 'b' | null }
// En pérdidas gana el que tiene menos
export function duelsOf(a: BoxTeam, b: BoxTeam): LiveDuel[] {
  return ([['Rebotes', 'reb'], ['Asistencias', 'ast'], ['Robos', 'stl'], ['Tapones', 'blk'], ['Pérdidas', 'tov']] as const).map(([label, k]) => {
    const x = a.totals[k], y = b.totals[k], low = k === 'tov';
    return { label, a: x, b: y, win: x === y ? null : (low ? x < y : x > y) ? 'a' : 'b' };
  });
}

// ---------- los que no han jugado ----------
// ESPN da a todo el que aún no ha salido como «decisión técnica» desde el primer minuto. En juego eso sólo dice que todavía no ha
// entrado; los que tienen otro motivo (lesión, sanción…) sí se sabe que no juegan
export function benchOf<T extends { reason: string }>(out: T[], inPlay: boolean): { waiting: T[]; out: T[] } {
  const may = (o: T) => inPlay && /^(decisión técnica|no jugó)$/i.test(o.reason);
  return { waiting: out.filter(may), out: out.filter(o => !may(o)) };
}

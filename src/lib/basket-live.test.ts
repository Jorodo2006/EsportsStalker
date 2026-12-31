import { describe, expect, it } from 'vitest';
import type { BoxTeam, FlowPoint } from './types';
import { LATE, STALL, alsoOf, benchOf, capOf, chartOf, clockAt, clockNow, clockOf, duelsOf, factsOf, lateAt, leadersOf, leanOf, madeOf, periodIn, phaseOf, quartersAt, quartersOf, sourcesOf, step, withNow, type LiveState, type Reading, type SourceId } from './basket-live';

const read = (id: SourceId, a: number, b: number, at: number, per: number | null = 3): Reading => ({ id, a, b, at, status: '', per });
const score = (s: LiveState) => `${s.pick!.a}-${s.pick!.b}`;
// Varias actualizaciones seguidas: [segundo, lecturas]
const run = (l: [number, Reading[]][]) => l.reduce<LiveState | null>((s, [t, r]) => step(s, r, t * 1000), null)!;
const T = (s: number) => s * 1000;

describe('qué marcador manda', () => {
  it('los puntos de los dos equipos salen de la misma fuente, la de la suma más alta', () => {
    // Una va por delante en el visitante y la otra en el local: 49-53 (102) gana a 50-51 (101), y nunca 50-53, que no existió
    expect(score(run([[0, [read('list', 49, 53, 0), read('box', 50, 51, 0)]]]))).toBe('49-53');
    expect(score(run([[0, [read('list', 47, 53, 0), read('head', 49, 53, 0), read('box', 49, 52, 0)]]]))).toBe('49-53');
  });
  it('con la misma suma, la que ha cambiado la última', () => {
    expect(score(run([[0, [read('list', 50, 50, 0), read('box', 50, 50, 0)]], [20, [read('list', 50, 52, T(20)), read('box', 52, 50, 0)]], [21, [read('list', 50, 52, T(20)), read('box', 50, 52, T(21))]]]))).toBe('50-52');
  });
  it('una corrección baja el marcador en cuanto la da una, aunque otra siga con los puntos de antes', () => {
    const a = run([[0, [read('list', 63, 60, 0), read('box', 63, 60, 0)]], [20, [read('list', 61, 60, T(20)), read('box', 63, 60, T(20))]]]);
    expect(score(a)).toBe('61-60');
    expect(score(step(a, [read('list', 61, 60, T(40)), read('box', 61, 60, T(40))], T(40)))).toBe('61-60');
  });
  it('una fuente parada más de 60 s mientras las demás avanzan deja de contar, y vuelve a contar si se pone al día', () => {
    // El boxscore se queda en un 66-60 malo; la lista lo corrige y sigue
    const bad = (t: number) => read('box', 66, 60, T(t));
    let s = run([[0, [read('list', 66, 60, 0), bad(0)]], [20, [read('list', 63, 60, T(20)), bad(20)]]]);
    expect(score(s)).toBe('63-60');
    s = step(s, [read('list', 63, 62, T(60)), bad(60)], T(60));
    expect(score(s)).toBe('63-62');
    s = step(s, [read('list', 63, 62, T(81)), bad(81)], T(20) + STALL + 1000);
    expect(score(s)).toBe('63-62');
    s = step(s, [read('list', 63, 62, T(100)), read('box', 65, 62, T(100))], T(100));
    expect(score(s)).toBe('65-62');
  });
  it('una fuente que no contesta deja de contar aunque nadie anote', () => {
    const s = run([[0, [read('list', 63, 60, 0), read('box', 66, 60, 0)]], [40, [read('list', 63, 60, T(40)), read('box', 66, 60, 0)]]]);
    expect(score(s)).toBe('66-60');
    expect(score(step(s, [read('list', 63, 60, T(61)), read('box', 66, 60, 0)], T(61)))).toBe('63-60');
  });
  it('si nadie avanza (el descanso), nadie está parado', () => {
    const l = (t: number) => [read('list', 56, 64, T(t)), read('box', 56, 64, T(t))];
    const s = run([[0, l(0)], [900, l(900)]]);
    expect(s.sources.every(x => x.lag == null && x.late == null)).toBe(true);
    expect(score(s)).toBe('56-64');
  });
});

// Pelicans–Nets, 27-12-2026: ESPN dejó en 47 un triple de los Nets que había dado como 48, y la ficha hizo 47, 48 y 47
describe('una corrección de puntos', () => {
  const both = (t: number, x: number, y: number, a = 40): [number, Reading[]] => [t, [read('list', a, x, T(t)), read('box', a, y, T(t))]];
  const seen = (l: [number, Reading[]][]) => { let s: LiveState | null = null; return l.map(([t, r]) => { s = step(s, r, T(t)); return s.pick!.b; }); };
  it('otra fuente que llega tarde al valor de antes no lo devuelve', () => {
    expect(seen([both(0, 45, 45), both(10, 48, 45), both(20, 47, 45), both(30, 47, 48), both(40, 47, 47)])).toEqual([45, 48, 47, 47, 47]);
  });
  it('ni aunque la que corrigió pase más de 60 s sin cambiar', () => {
    expect(seen([both(0, 48, 45), both(10, 47, 45), both(20, 47, 48), both(60, 47, 48), both(90, 47, 48), both(150, 47, 48)]).slice(1)).toEqual([47, 47, 47, 47, 47]);
  });
  it('sube con una canasta nueva, la dé la que corrigió o la otra', () => {
    expect(seen([both(0, 48, 48), both(10, 47, 48), both(20, 49, 48)])).toEqual([48, 47, 49]);
    expect(seen([both(0, 48, 48), both(10, 47, 48), both(20, 47, 50)])).toEqual([48, 47, 50]);
  });
  it('y si la que bajó vuelve a subir al valor de antes', () => expect(seen([both(0, 48, 48), both(10, 47, 48), both(20, 48, 48), both(30, 48, 48)])).toEqual([48, 47, 48, 48]));
  it('una canasta del otro equipo no devuelve los puntos quitados', () => {
    const s = run([both(0, 48, 48), both(10, 47, 48), [20, [read('list', 40, 47, T(20)), read('box', 42, 48, T(20))]], [30, [read('list', 42, 47, T(30)), read('box', 42, 48, T(30))]]]);
    expect(score(s)).toBe('42-47');
  });
  it('cuando las dos se han corregido, vuelve a mandar la que va por delante', () => {
    expect(seen([both(0, 48, 48), both(10, 47, 48), both(20, 47, 47), both(30, 47, 48)])).toEqual([48, 47, 47, 48]);
  });
  it('una respuesta vieja, con el reloj hacia atrás, no es una corrección', () => {
    const at = (id: SourceId, b: number, t: number, status: string): Reading => ({ ...read(id, 40, b, T(t), 2), status });
    const s = run([[0, [at('list', 48, 0, '2.º cuarto · 3:10'), at('box', 48, 0, '2.º cuarto · 3:10')]], [10, [at('list', 45, 10, '2.º cuarto · 3:40'), at('box', 48, 10, '2.º cuarto · 3:10')]]]);
    expect(score(s)).toBe('40-48');
  });
});

describe('de dónde salen los puntos', () => {
  it('los puntos y, aparte, cuántas canastas son', () => {
    expect(madeOf('three', 15)).toEqual({ pts: '15 pts', made: '5 triples', say: '15 puntos de 5 triples' });
    expect(madeOf('two', 24)).toMatchObject({ pts: '24 pts', made: '12 de dos' });
    expect(madeOf('free', 12)).toMatchObject({ pts: '12 pts', made: '12 libres' });
  });
  it('en singular si es uno', () => {
    expect(madeOf('three', 3)).toEqual({ pts: '3 pts', made: '1 triple', say: '3 puntos de 1 triple' });
    expect(madeOf('free', 1)).toEqual({ pts: '1 pt', made: '1 libre', say: '1 punto de 1 tiro libre' });
    expect(madeOf('two', 2)).toMatchObject({ made: '1 de dos' });
  });
});

describe('el aviso de que un bloque va por detrás', () => {
  it('sale sólo si el retraso dura más de una actualización, con la hora de sus datos', () => {
    let s = run([[0, [read('list', 50, 50, 0), read('box', 50, 50, 0)]], [20, [read('list', 53, 50, T(20)), read('box', 50, 50, T(20))]]]);
    expect(lateAt(s, 'box', T(20))).toBeNull();
    s = step(s, [read('list', 53, 50, T(20)), read('box', 50, 50, T(32))], T(32));
    expect(lateAt(s, 'box', T(32))).toBeNull();
    s = step(s, [read('list', 53, 50, T(40)), read('box', 50, 50, T(32))], T(40));
    expect(lateAt(s, 'box', T(40))).toBeNull();
    s = step(s, [read('list', 53, 50, T(40)), read('box', 50, 50, T(52))], T(52));
    expect(lateAt(s, 'box', T(52))).toBe(0);
    expect(lateAt(s, 'list', T(52))).toBeNull();
    s = step(s, [read('list', 53, 50, T(60)), read('box', 53, 50, T(72))], T(72));
    expect(lateAt(s, 'box', T(72))).toBeNull();
  });
  it('un bloque que llega algo después, pero antes de la siguiente actualización, no avisa', () => {
    let s: LiveState | null = null;
    for (let t = 0; t <= 200; t += 10) s = step(s, [read('list', 50 + Math.floor(t / 20) * 2, 50, T(t)), read('box', 50 + Math.floor((t - 10) / 20) * 2, 50, T(t))], T(t));
    expect(lateAt(s!, 'box', T(200))).toBeNull();
    expect(LATE).toBeGreaterThan(20e3);
    expect(LATE).toBeLessThan(40e3);
  });
  it('uno que avanza, pero siempre con más de una actualización de retraso, sí avisa', () => {
    let s: LiveState | null = null;
    for (let t = 0; t <= 200; t += 20) s = step(s, [read('list', 50 + t / 10, 50, T(t)), read('box', 50 + Math.max(0, t - 60) / 10, 50, T(t))], T(t));
    expect(lateAt(s!, 'box', T(200))).not.toBeNull();
  });
});

const line = { min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fg: '0-0', fg3: '0-0', ft: '0-0', pm: '' };
const team = (side: 'away' | 'home', periods: number[], totals: Partial<BoxTeam['totals']> = {}, players: Partial<BoxTeam['players'][number]>[] = []): BoxTeam => ({
  id: side, name: side, abbr: side, logo: '', side, periods, totals: { ...line, ...totals }, players: players.map((p, i) => ({ ...line, id: String(i), name: `J${i}`, starter: false, ...p }))
});

describe('los cuartos', () => {
  const teams = [team('away', [22, 25]), team('home', [30, 23])];
  const last = (r: ReturnType<typeof quartersOf>) => [r.list.at(-1)!.a, r.list.at(-1)!.b, r.exact];
  it('lo que falta para el marcador es del cuarto en juego si las dos fuentes van por el mismo', () => {
    const r = quartersOf(teams, 2, { a: 49, b: 53, per: 2 });
    expect(last(r)).toEqual([27, 23, true]);
    expect(r.list[0]).toEqual({ per: 1, a: 22, b: 30 });
  });
  it('con una en el 3.º y la otra en el 2.º no se reparte nada', () => {
    expect(last(quartersOf(teams, 2, { a: 52, b: 53, per: 3 }))).toEqual([25, 23, false]);
    expect(last(quartersOf(teams, 3, { a: 52, b: 53, per: 3 }))).toEqual([25, 23, false]); // dice que va por el 3.º y sólo trae dos
    expect(last(quartersOf(teams, 2, { a: 52, b: 53, per: null }))).toEqual([25, 23, false]);
  });
  it('si ya suman, se dejan, sea cual sea el cuarto', () => expect(last(quartersOf(teams, 2, { a: 47, b: 53, per: 3 }))).toEqual([25, 23, true]));
  it('una prórroga es un cuarto más', () => {
    const ot = [team('away', [26, 26, 28, 25, 9]), team('home', [35, 21, 22, 27, 2])];
    expect(quartersOf(ot, 5, { a: 114, b: 107, per: 5 })).toMatchObject({ exact: true, list: { length: 5 } });
  });
});

describe('el reloj', () => {
  it.each([['2.º cuarto · 7:41', 2], ['1.er cuarto · 14.6', 1], ['Descanso', 2], ['Fin del 3.er cuarto', 3], ['Prórroga · 3:20', 5], ['2.ª prórroga · 0:30', 6], ['En juego', null]])('%s', (s, per) => expect(periodIn(s)).toBe(per));
  it('progreso con cuartos de 12, de 10 y prórrogas de 5', () => {
    expect(clockOf('1.er cuarto · 6:00', 'in', 12).progress).toBe(0.5);
    expect(clockOf('1.er cuarto · 5:00', 'in', 10).progress).toBe(0.5);
    expect(clockOf('Prórroga · 2:30', 'in', 12)).toMatchObject({ per: 5, big: '2:30', sub: 'Prórroga', progress: 0.5 });
    expect(clockOf('2.º cuarto · 14.6', 'in', 12).big).toBe('0:14');
  });
  it('parado, terminado y sin reloj', () => {
    expect(clockOf('Descanso', 'in', 12)).toMatchObject({ big: 'Descanso', progress: 1 });
    expect(clockOf('Final (prórroga)', 'post', 12)).toMatchObject({ big: 'Final', sub: 'Tras una prórroga', progress: null });
    expect(clockOf('Final (2 prórrogas)', 'post', 12).sub).toBe('Tras 2 prórrogas');
    expect(clockOf('En juego', 'in', 10)).toMatchObject({ big: 'En juego', progress: null });
  });
  it('de las que dan el mismo marcador, el más adelantado', () => {
    const r = (id: SourceId, status: string, a = 56): Reading => ({ ...read(id, a, 64, 0), status });
    const now = (...l: Reading[]) => clockNow(step(null, l, 0), 'in', 12, '').big;
    expect(now(r('list', '2.º cuarto · 1:10'), r('head', '2.º cuarto · 0:41'))).toBe('0:41');
    expect(now(r('list', '2.º cuarto · 0.0'), r('head', 'Descanso'))).toBe('Descanso');
    expect(now(r('list', '2.º cuarto · 1:10'), r('head', '2.º cuarto · 0:41', 54))).toBe('1:10');
  });
  it('de un punto guardado', () => {
    expect(clockAt({ t: 7.5, a: 0, b: 0, per: 1 }, 12)).toMatchObject({ big: '4:30', sub: '1.er cuarto' });
    expect(clockAt({ t: 42, a: 0, b: 0, per: 5 }, 10)).toMatchObject({ big: '3:00', sub: 'Prórroga' });
  });
});

const P = (l: [number, number, number, number][]): FlowPoint[] => l.map(([t, a, b, per]) => ({ t, a, b, per }));
describe('cómo va', () => {
  const pts = P([[0, 0, 0, 1], [1, 2, 0, 1], [2, 2, 3, 1], [3, 4, 3, 1], [4, 4, 4, 1], [5, 4, 7, 1], [13, 4, 9, 2], [14, 4, 10, 2]]);
  it('ventajas, cambios de líder, empates y parciales', () => {
    const f = factsOf(pts);
    expect(f).toMatchObject({ maxLead: { a: 2, b: 6 }, leadChanges: 3, ties: 1, run: { side: 'b', pts: 7 } });
    expect(f.best.b).toMatchObject({ pts: 7, per: 1 });
  });
  it('una corrección corta el parcial', () => expect(factsOf([...pts, { t: 15, a: 4, b: 9, per: 2 }]).run).toBeNull());
  it('los cuartos al repetir', () => expect(quartersAt(pts, 6)).toEqual([{ per: 1, a: 4, b: 7 }, { per: 2, a: 0, b: 2 }]));
  it('la mezcla de colores: en medio con empate y nunca más de un 6 %', () => expect([leanOf(80, 80), leanOf(84, 80), leanOf(114, 74), leanOf(70, 114), leanOf(null, 3)]).toEqual([0, 2, 6, -6, 0]));
  it('la cápsula del marcador: hora, reloj, pausas, prórroga y final', () => {
    const cap = (status: string, state: 'pre' | 'in' | 'post' = 'in') => { const c = capOf(clockOf(status, state, 12), state, '2026-12-27T20:30:00'); return [c.big, c.sub, c.live]; };
    expect(cap('', 'pre')).toEqual(['20:30', '', false]);
    expect(cap('3.er cuarto · 4:12')).toEqual(['4:12', '3.er cuarto', true]);
    expect(cap('3.er cuarto')).toEqual(['3.er cuarto', 'En juego', true]);
    expect(cap('En juego')).toEqual(['En juego', '', true]);
    expect(cap('Descanso')).toEqual(['DESCANSO', 'Vuelve el 3.º', false]);
    expect(cap('Fin del 1.er cuarto')).toEqual(['Fin del 1.º', '', false]);
    expect(cap('Prórroga · 2:00')).toEqual(['2:00', 'Prórroga 1', true]);
    expect(cap('Aplazado', 'post')).toEqual(['Aplazado', '', false]);
    expect(cap('Final (prórroga)', 'post')).toEqual(['FINAL', 'Tras una prórroga', false]);
  });
  it('la fase: la ronda si la hay y, si no, la de la temporada', () => {
    expect(phaseOf({ round: undefined, phase: 'reg', date: '2026-12-27T20:30:00' })).toBe('27\u00a0dic • Temporada regular');
    expect(phaseOf({ round: 'Jornada 18', date: '2026-12-27T20:30:00' })).toBe('27\u00a0dic • Jornada 18');
  });
  it('el marcador de ahora se añade al final sólo si va por delante de las jugadas', () => {
    const clock = clockOf('2.º cuarto · 9:00', 'in', 12);
    expect(withNow(pts, { a: 6, b: 10, clock }, 12).at(-1)).toEqual({ t: 15, a: 6, b: 10, per: 2 });
    expect(withNow(pts, { a: 4, b: 10, clock }, 12)).toBe(pts);
    expect(withNow(pts, { a: 6, b: 10, clock: clockOf('En juego', 'in', 12) }, 12)).toBe(pts);
  });
  it('el dibujo: una prórroga ocupa lo mismo que un cuarto', () => {
    expect(chartOf(P([[0, 0, 0, 1], [12, 3, 0, 1]]), 4, 12, 20).x).toBe(25);
    expect(chartOf(P([[0, 0, 0, 1], [50.5, 3, 0, 5]]), 5, 12, 20)).toMatchObject({ x: 90 });
  });
});

describe('los bloques del boxscore', () => {
  it('de dos = (TC − T3) × 2, y sólo si suman los puntos del equipo', () => {
    expect(sourcesOf(team('away', [], { pts: 114, fg: '42-89', fg3: '11-34', ft: '19-21' }))).toEqual({ two: 62, three: 33, free: 19 });
    expect(sourcesOf(team('away', [], { pts: 113, fg: '42-89', fg3: '11-34', ft: '19-21' }))).toBeNull();
    expect(sourcesOf(team('away', [], { pts: 0 }))).toBeNull();
  });
  it('en pérdidas gana el que tiene menos', () => {
    const d = duelsOf(team('away', [], { reb: 26, tov: 8, blk: 0 }), team('home', [], { reb: 15, tov: 5, blk: 0 }));
    expect(d.map(x => x.win)).toEqual(['a', null, null, null, 'b']);
  });
  it('los dos que más anotan y lo mejor del resto', () => {
    const t = team('away', [], {}, [{ pts: 8, reb: 7, ast: 1 }, { pts: 13, reb: 4, ast: 3 }, { pts: 8 }, { pts: 0, reb: 9 }]);
    expect(leadersOf(t).map(p => p.name)).toEqual(['J1', 'J0']);
    expect(leadersOf(t).map(alsoOf)).toEqual([[{ value: 4, label: 'REB' }, { value: 3, label: 'AST' }], [{ value: 7, label: 'REB' }, { value: 1, label: 'AST' }]]);
  });
});

describe('los que no han jugado', () => {
  const out = [{ name: 'Harris', reason: 'Decisión técnica' }, { name: 'Barnes', reason: 'No jugó' }, { name: 'Sochan', reason: 'Lesión: left knee' }];
  const names = (inPlay: boolean) => { const b = benchOf(out, inPlay); return [b.waiting.map(x => x.name), b.out.map(x => x.name)]; };
  it('en juego, quien no ha salido puede salir todavía; el lesionado no', () => expect(names(true)).toEqual([['Harris', 'Barnes'], ['Sochan']]));
  it('terminado, no jugaron', () => expect(names(false)).toEqual([[], ['Harris', 'Barnes', 'Sochan']]));
});

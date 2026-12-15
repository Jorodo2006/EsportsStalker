import { describe, expect, it } from 'vitest';
import { bestCombo, bestOfN, bestSingle, buildPlan, isEligible, leagueKey, leaguesOf, levelOf, MAX_LEGS, MAX_OPTIONS, MAX_OPTIONS_ALL, MAX_MIX, mixBooks, mixToggle, VERY_RELIABLE, parseEuros, parseOdds, planWarnings, poolStats, riskOf, targetOf, ticketOf, type PlanPick, type Risk, type Ticket } from './plan';

const NOW = Date.parse('2026-11-18T10:00:00Z');
const H = 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();

let seq = 0;
function pick(over: Partial<PlanPick> = {}): PlanPick {
  seq++;
  return {
    id: `p${seq}`, sport: 'tennis', match: `m${seq}`, event: 'A vs B', league: 'Liga', title: 'Gana A', start: iso(NOW + 5 * H),
    book: 'Winamax', price: 1.5, p: 0.7, ev: 0, rel: 70, ...over
  };
}

describe('isEligible', () => {
  it('aplica los límites de fiabilidad, valor, cuota y ventana', () => {
    expect(isEligible(pick(), NOW)).toBe(true);
    expect(isEligible(pick({ rel: 44 }), NOW)).toBe(false);
    expect(isEligible(pick({ rel: 45 }), NOW)).toBe(true);
    expect(isEligible(pick({ ev: -0.101 }), NOW)).toBe(false);
    expect(isEligible(pick({ ev: -0.10 }), NOW)).toBe(true);
    expect(isEligible(pick({ price: 1.09 }), NOW)).toBe(false);
    expect(isEligible(pick({ price: 1.10 }), NOW)).toBe(true);
    expect(isEligible(pick({ price: 15 }), NOW)).toBe(true);
    expect(isEligible(pick({ price: 15.01 }), NOW)).toBe(false);
  });
  it('deja fuera lo que empieza a 48 h o más, lo ya empezado y las fechas inválidas', () => {
    expect(isEligible(pick({ start: iso(NOW + 48 * H) }), NOW)).toBe(false);
    expect(isEligible(pick({ start: iso(NOW + 48 * H - 1) }), NOW)).toBe(true);
    expect(isEligible(pick({ start: iso(NOW) }), NOW)).toBe(false);
    expect(isEligible(pick({ start: iso(NOW - H) }), NOW)).toBe(false);
    expect(isEligible(pick({ start: 'no-es-una-fecha' }), NOW)).toBe(false);
  });
});

describe('poolStats', () => {
  it('cuenta sólo las elegibles y los partidos distintos', () => {
    const pool = [pick({ match: 'x' }), pick({ match: 'x' }), pick({ match: 'y' }), pick({ sport: 'football', rel: 10 })];
    expect(poolStats(pool, NOW)).toEqual({
      tennis: { matches: 2, picks: 3 }, football: { matches: 0, picks: 0 }, mma: { matches: 0, picks: 0 }, basket: { matches: 0, picks: 0 }
    });
  });
});

describe('ticketOf', () => {
  it('multiplica cuota y probabilidad de las patas', () => {
    const t = ticketOf([pick({ price: 2, p: 0.5 }), pick({ price: 1.5, p: 0.8, match: 'otro' })], 10);
    expect(t.price).toBeCloseTo(3, 10);
    expect(t.p).toBeCloseTo(0.4, 10);
    expect(t.stake).toBe(10);
    expect(t.toReturn).toBeCloseTo(30, 10);
  });
});

describe('levelOf', () => {
  it('usa los umbrales 60 / 35 / 15 %', () => {
    expect(levelOf(0.6)).toBe('bajo');
    expect(levelOf(0.5999)).toBe('medio');
    expect(levelOf(0.35)).toBe('medio');
    expect(levelOf(0.3499)).toBe('alto');
    expect(levelOf(0.15)).toBe('alto');
    expect(levelOf(0.1499)).toBe('muy alto');
    expect(levelOf(0)).toBe('muy alto');
  });
});

const BAD = /garantiz|segur|asegur|gana/i;
const two = (): Ticket[] => [
  { legs: [pick()], price: 2, p: 0.5, stake: 50, toReturn: 100 },
  { legs: [pick()], price: 2, p: 0.5, stake: 50, toReturn: 100 }
];

describe('riskOf', () => {
  it('enumera los resultados de tickets independientes', () => {
    const r = riskOf(two(), 100, 0);
    expect(r.pReach).toBeCloseTo(0.75, 10);
    expect(r.pProfit).toBeCloseTo(0.25, 10);
    expect(r.pLoseAll).toBeCloseTo(0.25, 10);
    expect(r.expectedReturn).toBeCloseTo(100, 10);
    expect(riskOf(two(), 100, 100).pReach).toBeCloseTo(0.25, 10);
  });
  it('sin tickets no hay nada que llegar', () => {
    const r = riskOf([], 100, 20);
    expect(r).toMatchObject({ pReach: 0, pProfit: 0, pLoseAll: 1, expectedReturn: 0, level: 'muy alto' });
  });
  it('el mensaje no promete nada', () => {
    for (const r of [riskOf(two(), 100, 0), riskOf(two(), 100, 100), riskOf([], 100, 20)]) expect(r.message).not.toMatch(BAD);
  });
});

describe('planWarnings', () => {
  const risk = (expectedReturn: number): Risk => ({ pReach: 0.5, pProfit: 0.5, pLoseAll: 0.1, expectedReturn, level: 'medio', message: '' });
  it('avisa de valor esperado negativo', () => {
    const w = planWarnings(risk(90), 100, 20);
    const neg = w.find(x => /pierde dinero/.test(x));
    expect(neg).toBeDefined();
    expect(neg).toMatch(/90/);
    expect(planWarnings(risk(110), 100, 20).some(x => /pierde dinero/.test(x))).toBe(false);
  });
  it('avisa si la cuota necesaria pasa de 3', () => {
    expect(planWarnings(risk(100), 100, 250).some(x => /3,5/.test(x))).toBe(true);
    expect(planWarnings(risk(100), 100, 200).some(x => /cuota necesaria/i.test(x))).toBe(false);
  });
  it('lleva siempre el aviso fijo y no promete', () => {
    const w = planWarnings(risk(100), 100, 20);
    expect(w.some(x => /modelo/.test(x) && /independ/.test(x) && /cuotas/.test(x))).toBe(true);
    for (const x of w) expect(x).not.toMatch(/garantiz|segur|asegur/i);
  });
});

describe('parseEuros', () => {
  it('acepta cifras válidas', () => {
    expect(parseEuros('100')).toBe(100);
    expect(parseEuros('100,5')).toBe(100.5);
    expect(parseEuros('100.50')).toBe(100.5);
    expect(parseEuros('0,01')).toBe(0.01);
    expect(parseEuros('1000000')).toBe(1000000);
  });
  it('rechaza lo demás', () => {
    for (const t of ['', 'abc', '-5', '0', '1,234', '1e6', '1000000,01', ' ']) expect(parseEuros(t)).toBeNull();
  });
});

describe('buildPlan', () => {
  const mk = (n: number, matches = n): PlanPick[] => Array.from({ length: n }, (_, i) => pick({
    // Cuota coherente con la probabilidad (valor esperado −2 %), como las recomendaciones reales
    id: `b${n}-${i}`, match: `bm${i % matches}`, p: 0.62 + ((i * 7) % 24) / 100, price: Math.round((0.98 / (0.62 + ((i * 7) % 24) / 100)) * 100) / 100, ev: -0.02
  }));
  const pool = mk(12);
  const cases: [number, number][] = [[100, 5], [100, 20], [100, 80], [33.33, 10], [0.01, 0.01], [250, 40]];

  it.each(cases)('cumple las reglas con %s € y +%s €', (budget, target) => {
    const plan = buildPlan(pool, budget, target, NOW);
    const cents = plan.tickets.reduce((s, t) => s + Math.round(t.stake * 100), 0);
    expect(cents).toBe(Math.round(budget * 100));
    const ids = plan.tickets.flatMap(t => t.legs.map(l => l.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of plan.tickets) {
      expect(new Set(t.legs.map(l => l.match)).size).toBe(t.legs.length);
      expect(t.stake).toBeGreaterThan(0);
    }
    if (plan.tickets.length >= 3) for (const t of plan.tickets) expect(t.stake).toBeLessThanOrEqual(0.6 * budget + 0.005);
    expect(plan.tickets.length).toBeLessThanOrEqual(12);
    expect(plan.risk.pReach).toBeCloseTo(riskOf(plan.tickets, budget, target).pReach, 10);
  });

  it('es determinista', () => {
    expect(buildPlan(pool, 100, 20, NOW)).toEqual(buildPlan(pool, 100, 20, NOW));
  });
  it('cuanto más difícil el objetivo, menos probable', () => {
    const a = buildPlan(pool, 100, 5, NOW).risk.pReach;
    const b = buildPlan(pool, 100, 20, NOW).risk.pReach;
    const c = buildPlan(pool, 100, 80, NOW).risk.pReach;
    expect(a).toBeGreaterThanOrEqual(b);
    expect(b).toBeGreaterThanOrEqual(c);
  });
  it('un objetivo fácil es probable y uno difícil obliga a combinar', () => {
    expect(buildPlan(pool, 100, 5, NOW).risk.pReach).toBeGreaterThanOrEqual(0.5);
    expect(buildPlan(pool, 100, 80, NOW).tickets.some(t => t.legs.length >= 2)).toBe(true);
  });
  it('un objetivo disparatado sigue dando plan, con nivel muy alto y aviso de cuota', () => {
    const plan = buildPlan(pool, 100, 500, NOW);
    expect(plan.tickets.length).toBeGreaterThan(0);
    expect(plan.risk.level).toBe('muy alto');
    expect(plan.warnings.some(w => /6,0/.test(w))).toBe(true);
  });
  it('descarta lo que no pasa el filtro y cuenta las elegibles', () => {
    const bad = pick({ id: 'malo', rel: 40 });
    const plan = buildPlan([...pool, bad], 100, 20, NOW);
    expect(plan.tickets.flatMap(t => t.legs).some(l => l.id === 'malo')).toBe(false);
    expect(plan.eligible).toBe(pool.length);
  });
  it('sin elegibles no inventa nada', () => {
    for (const p of [[], [pick({ rel: 1 })]]) {
      const plan = buildPlan(p, 100, 20, NOW);
      expect(plan.tickets).toEqual([]);
      expect(plan.eligible).toBe(0);
      expect(plan.risk.pReach).toBe(0);
      expect(plan.warnings.some(w => /no hay/i.test(w))).toBe(true);
    }
  });
  it('una elegible lleva todo el dinero; dos del mismo partido no se combinan', () => {
    const one = buildPlan([pick()], 100, 20, NOW);
    expect(one.tickets).toHaveLength(1);
    expect(one.tickets[0].stake).toBe(100);
    const same = buildPlan([pick({ match: 'mm' }), pick({ match: 'mm' })], 100, 20, NOW);
    expect(same.tickets).toHaveLength(1);
    expect(same.tickets[0].stake).toBe(100);
  });
  it('tarda menos de 200 ms con 80 apuestas', () => {
    const big = mk(80, 60);
    const t0 = performance.now();
    buildPlan(big, 100, 40, NOW);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe('cuota objetivo, deporte y tipo de apuesta', () => {
  // Varias líneas por partido, como llegan ahora (todas las calculadas, no sólo la más fiable)
  const pool = [
    pick({ id: 'b1', sport: 'basket', match: 'b:1', price: 1.2, p: 0.8 }),
    pick({ id: 'b2', sport: 'basket', match: 'b:1', price: 1.9, p: 0.5 }),
    pick({ id: 'b3', sport: 'basket', match: 'b:1', price: 2.1, p: 0.47 }),
    pick({ id: 'b4', sport: 'basket', match: 'b:2', price: 1.45, p: 0.66 }),
    pick({ id: 'b5', sport: 'basket', match: 'b:2', price: 1.3, p: 0.6 }), // peor que b4 en las dos cosas: no se mira
    pick({ id: 't1', sport: 'tennis', match: 't:1', price: 1.25, p: 0.78 }),
    pick({ id: 't2', sport: 'tennis', match: 't:1', price: 2.05, p: 0.46 }),
    pick({ id: 'f1', sport: 'football', match: 'f:1', price: 1.4, p: 0.69 }),
    pick({ id: 'f2', sport: 'football', match: 'f:2', price: 2.4, p: 0.4 })
  ];
  const ids = (l: PlanPick[] | null) => (l ?? []).map(x => x.id).sort();

  it('la cuota objetivo da el beneficio y se lee como cuota', () => {
    expect(targetOf(100, 1.75)).toBe(75);
    expect(targetOf(10.6, 2)).toBe(10.6);
    expect(parseOdds('1,5')).toBe(1.5);
    expect(parseOdds('2.75')).toBe(2.75);
    expect(parseOdds('1')).toBeNull();
    expect(parseOdds('51')).toBeNull();
    expect(parseOdds('abc')).toBeNull();
  });

  it('simple: la más probable de las que pagan la cuota o más, de cualquier deporte elegido', () => {
    expect(bestSingle(pool, 2)?.id).toBe('b3');
    expect(bestSingle(pool.filter(p => p.sport !== 'basket'), 2)?.id).toBe('t2');
    expect(bestSingle(pool, 3)).toBeNull();
    const plan = buildPlan(pool, 100, targetOf(100, 2), NOW, { mode: 'single', odds: 2 });
    expect(plan.tickets).toHaveLength(1);
    expect(plan.tickets[0]).toMatchObject({ stake: 100, legs: [{ id: 'b3' }] });
    expect(plan.risk.pReach).toBeCloseTo(0.47);
  });

  it('simple que no existe: no se inventa y dice la cuota más alta', () => {
    const plan = buildPlan(pool, 100, targetOf(100, 3), NOW, { mode: 'single', odds: 3 });
    expect(plan.tickets).toHaveLength(0);
    expect(plan.warnings[0]).toMatch(/Ninguna apuesta sencilla .* paga 3,00 o más: la más alta es 2,40/);
  });

  it('combinada a cuota 2: la más probable, con cualquier línea de cada partido y nunca dos del mismo', () => {
    // b4 × f1 = 2,03 con 0,455 gana a b1 × t1 × f1 = 2,10 con 0,43 y a cualquier sencilla de 2 o más
    const legs = bestCombo(pool, 2)!;
    expect(ids(legs)).toEqual(['b4', 'f1']);
    expect(new Set(legs.map(l => l.match)).size).toBe(legs.length);
    const plan = buildPlan(pool, 100, targetOf(100, 2), NOW, { mode: 'combo', odds: 2 });
    expect(plan.tickets[0].price).toBeGreaterThanOrEqual(2);
    expect(plan.risk.pReach).toBeCloseTo(0.66 * 0.69);
  });

  it('combinada de un solo deporte', () => {
    const plan = buildPlan(pool, 100, targetOf(100, 1.5), NOW, { mode: 'combo', sports: ['basket'], odds: 1.5 });
    expect(plan.tickets[0].legs.every(l => l.sport === 'basket')).toBe(true);
    expect(ids(plan.tickets[0].legs)).toEqual(['b1', 'b4']); // 1,74 con 0,528
    expect(plan.warnings.some(w => /baloncesto son una estimación/.test(w))).toBe(true);
  });

  it('combinada que no llega: no se arma y dice la cuota más alta', () => {
    const plan = buildPlan(pool, 100, targetOf(100, 40), NOW, { mode: 'combo', sports: ['tennis', 'football'], odds: 40 });
    expect(plan.tickets).toHaveLength(0);
    expect(plan.warnings[0]).toMatch(/ninguna combinada llega a cuota 40,00: la más alta posible en una misma casa es 6,89/);
  });

  it('la combinada es la mejor posible (frente a probarlas todas)', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 25; round++) {
      const list: PlanPick[] = [];
      for (let m = 0; m < 6; m++) for (let k = 0; k < 3; k++) {
        const price = 1.1 + rnd() * 2.5;
        list.push(pick({ id: `r${round}-${m}-${k}`, match: `m${m}`, price, p: Math.min(0.95, (1 / price) * (0.85 + rnd() * 0.2)) }));
      }
      const need = 1.5 + rnd() * 4;
      // Todas: para cada partido, ninguna línea o una de las tres
      let bestP = -1;
      const walk = (m: number, price: number, p: number, legs: number) => {
        if (m === 6) { if (legs >= 2 && legs <= MAX_LEGS && price >= need && p > bestP) bestP = p; return; }
        walk(m + 1, price, p, legs);
        for (const l of list.filter(x => x.match === `m${m}`)) walk(m + 1, price * l.price, p * l.p, legs + 1);
      };
      walk(0, 1, 1, 0);
      const got = bestCombo(list, need);
      if (bestP < 0) { expect(got).toBeNull(); continue; }
      const p = got!.reduce((a, l) => a * l.p, 1), price = got!.reduce((a, l) => a * l.price, 1);
      expect(price).toBeGreaterThanOrEqual(need - 1e-9);
      // Los tramos de cuota pueden juntar dos casi iguales: como mucho un 1 % peor que la mejor
      expect(p).toBeGreaterThanOrEqual(bestP * 0.99);
    }
  });

  it('sin apuestas del deporte elegido lo dice', () => {
    const plan = buildPlan(pool, 100, 100, NOW, { mode: 'combo', sports: ['mma'], odds: 2 });
    expect(plan.tickets).toHaveLength(0);
    expect(plan.warnings[0]).toMatch(/No hay apuestas de MMA/);
  });

  it('cuenta las de baloncesto por partido', () => {
    expect(poolStats(pool, NOW).basket).toEqual({ matches: 2, picks: 5 });
  });

  it('varias opciones: distintas de verdad (sin partido en común), de más a menos probable, cada una con todo el dinero', () => {
    const many = Array.from({ length: 14 }, (_, i) => pick({ id: `o${i}`, match: `om${i}`, price: 1.3 + i * 0.05, p: 0.75 - i * 0.02 }));
    for (const mode of ['combo', 'single'] as const) {
      const plan = buildPlan(many, 100, 50, NOW, { mode, odds: 1.5 });
      expect(plan.options.length).toBe(MAX_OPTIONS);
      expect(plan.tickets[0]).toBe(plan.options[0]);
      const matches = plan.options.flatMap(t => t.legs.map(l => l.match));
      expect(new Set(matches).size).toBe(matches.length);
      for (let i = 1; i < plan.options.length; i++) expect(plan.options[i].p).toBeLessThanOrEqual(plan.options[i - 1].p + 1e-12);
      expect(plan.options.every(t => t.stake === 100 && t.price >= 1.5 - 1e-9)).toBe(true);
    }
  });

  it('más opciones: primero las que no comparten partido y luego otras distintas que repiten alguno, todas llegando a la cuota', () => {
    const many = Array.from({ length: 6 }, (_, i) => pick({ id: `x${i}`, match: `xm${i}`, price: 1.3 + i * 0.05, p: 0.75 - i * 0.02 }));
    const five = buildPlan(many, 100, 50, NOW, { mode: 'combo', odds: 1.5 });
    expect(five.more).toBe(true);
    const plan = buildPlan(many, 100, 50, NOW, { mode: 'combo', odds: 1.5, max: 12 });
    expect(plan.distinct).toBe(3);
    expect(plan.options.length).toBeGreaterThanOrEqual(10);
    expect(plan.options.slice(0, 5).map(t => t.legs.map(l => l.id).sort().join())).toEqual(five.options.slice(0, 5).map(t => t.legs.map(l => l.id).sort().join()));
    const first = plan.options.slice(0, plan.distinct).flatMap(t => t.legs.map(l => l.match));
    expect(new Set(first).size).toBe(first.length);
    const keys = plan.options.map(t => t.legs.map(l => l.id).sort().join('+'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(plan.options.every(t => t.price >= 1.5 - 1e-9 && new Set(t.legs.map(l => l.match)).size === t.legs.length)).toBe(true);
    const extra = plan.options.slice(plan.distinct);
    for (let i = 1; i < extra.length; i++) expect(extra[i].p).toBeLessThanOrEqual(extra[i - 1].p + 1e-12);
    expect(buildPlan(many, 100, 50, NOW, { mode: 'combo', odds: 1.5, max: 999 }).options.length).toBeLessThanOrEqual(MAX_OPTIONS_ALL);
  });

  it('más opciones sencillas: otras líneas de los mismos partidos, sin repetir ninguna', () => {
    const pool2 = [pick({ id: 's1', match: 'sm', price: 2, p: 0.5 }), pick({ id: 's2', match: 'sm', price: 2.2, p: 0.45 }), pick({ id: 's3', match: 'sn', price: 2.1, p: 0.47 })];
    const plan = buildPlan(pool2, 100, 100, NOW, { mode: 'single', odds: 2, max: 10 });
    expect(plan.distinct).toBe(2);
    expect(plan.options.map(t => t.legs[0].id)).toEqual(['s1', 's3', 's2']);
    expect(plan.more).toBe(false);
  });

  it('personalizada: n selecciones de partidos distintos, todas en el rango de cuota y en una casa, las más probables', () => {
    const pool2 = [
      ...Array.from({ length: 6 }, (_, i) => pick({ id: `c${i}`, match: `cm${i}`, price: 1.2, p: 0.8 - i * 0.02 })),
      pick({ id: 'cara', match: 'cm0', price: 1.5, p: 0.9 }),
      pick({ id: 'otra', match: 'cx', price: 1.22, p: 0.85, book: 'Betway' }),
      pick({ id: 'floja', match: 'cy', price: 1.2, p: 0.95, rel: 50 })
    ];
    const plan = buildPlan(pool2, 10, 1, NOW, { mode: 'custom', legs: 3, legMin: 1.15, legMax: 1.25, minRel: 60, max: 5 });
    expect(plan.options[0].legs.map(l => l.id)).toEqual(['c0', 'c1', 'c2']);
    expect(plan.options.every(t => t.legs.length === 3 && t.legs.every(l => l.price >= 1.15 && l.price <= 1.25 && l.book === 'Winamax'))).toBe(true);
    expect(plan.distinct).toBe(2);
    expect(plan.options.length).toBe(5);
    expect(plan.tickets[0].price).toBeCloseTo(1.2 ** 3);
    expect(plan.risk.pReach).toBeCloseTo(plan.options[0].p);
    const few = buildPlan(pool2, 10, 1, NOW, { mode: 'custom', legs: 8, legMin: 1.15, legMax: 1.25 });
    expect(few.options.length).toBe(0);
    expect(few.warnings[0]).toMatch(/Sólo hay 7 partidos/);
    expect(buildPlan(pool2, 10, 1, NOW, { mode: 'custom', legs: 2, legMin: 3, legMax: 4 }).warnings[0]).toMatch(/No hay ninguna apuesta con cuota entre 3,00 y 4,00/);
  });

  it('bestOfN: la mejor línea de cada partido y los n mejores partidos', () => {
    const l = [pick({ id: 'a1', match: 'A', p: 0.6 }), pick({ id: 'a2', match: 'A', p: 0.7 }), pick({ id: 'b', match: 'B', p: 0.65 }), pick({ id: 'c', match: 'C', p: 0.5 })];
    expect(bestOfN(l, 2)?.map(x => x.id)).toEqual(['a2', 'b']);
    expect(bestOfN(l, 4)).toBeNull();
  });

  it('se paran cuando ya no quedan partidos con los que llegar a la cuota', () => {
    const plan = buildPlan(pool, 100, 100, NOW, { mode: 'single', odds: 2 });
    // b3 (b:1), t2 (t:1) y f2 (f:2): las únicas sencillas de 2 o más, de partidos distintos
    expect(plan.options.map(t => t.legs[0].id)).toEqual(['b3', 't2', 'f2']);
  });

  it('juntar: sólo con dos o más muy fiables, y la probabilidad es la de que salgan todas', () => {
    const rel = (r: number) => Array.from({ length: 4 }, (_, i) => pick({ id: `j${r}${i}`, match: `jm${r}${i}`, price: 2 + i * 0.1, p: 0.48 - i * 0.02, rel: i === 1 ? 60 : r }));
    const plan = buildPlan(rel(VERY_RELIABLE), 100, 100, NOW, { mode: 'single', odds: 2 });
    expect(plan.join?.of).toEqual([0, 2, 3]);
    const legs = [0, 2, 3].map(i => plan.options[i].legs[0]);
    expect(plan.join?.ticket.p).toBeCloseTo(legs.reduce((a, l) => a * l.p, 1));
    expect(plan.join?.ticket.price).toBeCloseTo(legs.reduce((a, l) => a * l.price, 1));
    expect(buildPlan(rel(VERY_RELIABLE - 1), 100, 100, NOW, { mode: 'single', odds: 2 }).join).toBeNull();
  });
});


describe('ventana de horas y competiciones', () => {
  const at = (h: number, over: Partial<PlanPick> = {}) => pick({ start: iso(NOW + h * H), price: 2.1, p: 0.5, ...over });

  it('isEligible respeta la ventana pedida y nunca pasa de 48 h', () => {
    expect(isEligible(at(1.5), NOW, 2)).toBe(true);
    expect(isEligible(at(3), NOW, 2)).toBe(false);
    expect(isEligible(at(9), NOW, 10)).toBe(true);
    expect(isEligible(at(30), NOW, 72)).toBe(true);
    expect(isEligible(at(50), NOW, 72)).toBe(false);
  });

  it('buildPlan sólo usa lo que empieza en las horas elegidas, y si no hay nada lo dice', () => {
    const pool = [at(1, { id: 'pronto', match: 'x1' }), at(8, { id: 'tarde', match: 'x2', p: 0.6 })];
    expect(buildPlan(pool, 10, 11, NOW, { mode: 'single', odds: 2.1, hours: 2 }).options.map(t => t.legs[0].id)).toEqual(['pronto']);
    expect(buildPlan(pool, 10, 11, NOW, { mode: 'single', odds: 2.1, hours: 10 }).options[0].legs[0].id).toBe('tarde');
    const empty = buildPlan([at(8, { match: 'x3' })], 10, 11, NOW, { mode: 'single', odds: 2.1, sports: ['tennis'], hours: 2 });
    expect(empty.tickets).toHaveLength(0);
    expect(empty.warnings[0]).toMatch(/2 horas.*Prueba con más horas/);
  });

  it('se pueden dejar fuera competiciones (baloncesto sólo NBA)', () => {
    const nba = at(3, { id: 'nba', sport: 'basket', league: 'NBA', match: 'b1', p: 0.5 });
    const euro = at(3, { id: 'euro', sport: 'basket', league: 'Euroliga', match: 'b2', p: 0.6 });
    const plan = buildPlan([nba, euro], 10, 11, NOW, { mode: 'single', odds: 2.1, skipLeagues: [leagueKey(euro)] });
    expect(plan.options.map(t => t.legs[0].id)).toEqual(['nba']);
  });

  it('leaguesOf lista las competiciones de cada deporte, de más a menos partidos (y cuántas líneas)', () => {
    const pool = [at(3, { sport: 'basket', league: 'Euroliga' }), at(3, { sport: 'basket', league: 'NBA' }), at(4, { sport: 'basket', league: 'NBA' }), at(30, { sport: 'basket', league: 'NBL' })];
    expect(leaguesOf(pool, NOW, 10).basket).toEqual([{ league: 'NBA', picks: 2, matches: 2 }, { league: 'Euroliga', picks: 1, matches: 1 }]);
    expect(leaguesOf(pool, NOW).basket.map(l => l.league)).toEqual(['NBA', 'Euroliga', 'NBL']);
  });
});

describe('combinada en una sola casa', () => {
  it('nunca junta patas de casas distintas: no se pueden jugar en el mismo boleto', () => {
    // Las dos más probables son de casas distintas; la combinada de verdad tiene que salir de una sola
    const pool = [
      pick({ id: 'w1', match: 'a', book: 'Winamax', price: 1.45, p: 0.68 }),
      pick({ id: 'b1', match: 'b', book: 'Betway', price: 1.45, p: 0.68 }),
      pick({ id: 'w2', match: 'c', book: 'Winamax', price: 1.42, p: 0.66 }),
      pick({ id: 'b2', match: 'd', book: 'Betway', price: 1.4, p: 0.64 })
    ];
    const plan = buildPlan(pool, 10, 10, NOW, { mode: 'combo', odds: 2 });
    expect(plan.options.length).toBeGreaterThan(0);
    for (const t of plan.options) expect(new Set(t.legs.map(l => l.book)).size).toBe(1);
    expect(plan.options[0].legs.map(l => l.id).sort()).toEqual(['w1', 'w2']);
    expect(plan.options[1].legs.map(l => l.id).sort()).toEqual(['b1', 'b2']);
  });

  it('las muy fiables sólo se juntan si son de la misma casa', () => {
    const pool = [
      pick({ id: 'w1', match: 'a', book: 'Winamax', price: 1.45, p: 0.68, rel: 80 }),
      pick({ id: 'w2', match: 'c', book: 'Winamax', price: 1.42, p: 0.66, rel: 80 }),
      pick({ id: 'b1', match: 'b', book: 'Betway', price: 1.45, p: 0.67, rel: 80 }),
      pick({ id: 'b2', match: 'd', book: 'Betway', price: 1.4, p: 0.64, rel: 80 })
    ];
    const plan = buildPlan(pool, 10, 10, NOW, { mode: 'combo', odds: 2 });
    expect(plan.options.length).toBe(2);
    expect(plan.join).toBeNull();
  });
});

describe('tu combinada (mixToggle, mixBooks)', () => {
  const mk = (id: string, match: string, book = 'Winamax'): PlanPick => ({ id, sport: 'basket', match, event: match, league: 'NBA', title: id, start: '2026-12-15T20:00:00Z', book, price: 1.5, p: 0.6, ev: 0, rel: 70 });
  it('añade, quita al pulsar otra vez y cambia la del mismo partido', () => {
    let r = mixToggle([], mk('a', 'm1'));
    r = mixToggle(r.mix, mk('b', 'm2'));
    expect(r.mix.map(l => l.id)).toEqual(['a', 'b']);
    r = mixToggle(r.mix, mk('c', 'm1'));
    expect(r.mix.map(l => l.id)).toEqual(['c', 'b']);
    expect(r.replaced?.id).toBe('a');
    r = mixToggle(r.mix, mk('b', 'm2'));
    expect(r.mix.map(l => l.id)).toEqual(['c']);
  });
  it('no pasa del máximo', () => {
    const full = Array.from({ length: MAX_MIX }, (_, i) => mk(`x${i}`, `m${i}`));
    const r = mixToggle(full, mk('y', 'otro'));
    expect(r.full).toBe(true);
    expect(r.mix).toHaveLength(MAX_MIX);
  });
  it('dice las casas, sin las de cuota justa', () => {
    expect(mixBooks([mk('a', 'm1'), mk('b', 'm2', 'Betway'), mk('c', 'm3', ''), mk('d', 'm4')])).toEqual(['Winamax', 'Betway']);
  });
});

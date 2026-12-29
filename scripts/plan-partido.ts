// Plan de un partido de fútbol: ¿acierta la probabilidad de juntar córners, tarjetas, remates, faltas y goles? Cada partido se calcula sólo
// con los anteriores (team-lines.js) y se mira si salieron las dos, frente a lo que decía combo-corr.ts y frente a multiplicar. El primer
// 60 % es el ajuste y el resto la comprobación. Los ficheros de <carpeta>, como en scripts/ligadas.ts (pst.jsonl y fhist.jsonl):
//   node --experimental-strip-types scripts/plan-partido.ts <carpeta>          las parejas
//   node --experimental-strip-types scripts/plan-partido.ts <carpeta> plan 3   lo que acierta el plan para esa cuota (un minuto cada una)
//   node --experimental-strip-types scripts/plan-partido.ts <carpeta> medir    cuánto van ligadas las estadísticas, en cada mitad
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { jointOf, normInv } from '../src/lib/combo-corr.ts';
import type { PlanPick } from '../src/lib/plan.ts';

const require = createRequire(import.meta.url);
const TL = require('../server/services/football/team-lines.js'), T = require('../server/services/football/totals.js');
const dir = process.argv[2], mode = process.argv[3], measure = mode === 'medir', target = Number(process.argv[4]) || 3;
if (!dir) { console.error('Falta la carpeta con los datos'); process.exit(1); }
const read = (f: string): any[] => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const F = new Map<string, any>(read('fhist.jsonl').flat().filter(g => g?.hg != null).map(g => [String(g.id), g]));
const STATS: Record<string, any> = { ...TL.STATS, goals: { of: (x: any) => x[9], k: 10, rivals: true, beta: 0, home: true, r: Infinity, rt: Infinity } };

const byLeague = new Map<string, any[]>();
for (const { k, v } of read('pst.jsonl')) {
  const [, lg, id] = String(k).split(':'), g = F.get(id);
  if (!g || v?.t?.length !== 2 || String(g.h) !== v.t[0][0]) continue;
  const t = [[...v.t[0]], [...v.t[1]]]; t[0][9] = g.hg; t[1][9] = g.ag;
  byLeague.set(lg, [...(byLeague.get(lg) ?? []), { date: g.date, t, p: v.p }]);
}
type Line = { usual: number;  key: string; out: string; p: number; y: boolean; stat: string; side: 'a' | 'b' | null };
type Game = { date: string; lines: Line[]; z: Record<string, number>; ex: Record<string, any>; real: Record<string, number[]> };
const games: Game[] = [];
for (const raw of byLeague.values()) {
  const rows = TL.usable(raw).sort((a: any, b: any) => a.date.localeCompare(b.date));
  rows.forEach((m: any, i: number) => {
    const g: Game = { date: m.date, lines: [], z: {}, ex: {}, real: {} };
    for (const [stat, S] of Object.entries(STATS)) {
      const ex = TL.expected(rows.slice(0, i), stat, m.t[0][0], m.t[1][0], false, S);
      if (!ex) return;
      const y = m.t.map(S.of);
      g.ex[stat] = ex; g.real[stat] = y;
      ([['a', ex.a, y[0], S.r], ['b', ex.b, y[1], S.r], [null, ex.a + ex.b, y[0] + y[1], S.rt]] as [any, number, number, number][]).forEach(([side, mu, v, r]) => {
        // Lo que se sale de lo esperado, en desviaciones (la mitad de la probabilidad de clavarlo, a cada lado)
        if (side) { const lo = v > 0 ? T.overUnder(mu, r, v - 0.5).under : 0, hi = T.overUnder(mu, r, v + 0.5).under; g.z[`${stat}:${side}`] = normInv(Math.min(0.999, Math.max(0.001, (lo + hi) / 2))); }
        const key = stat === 'goals' ? (side ? 'team_total' : 'total') : `${side ? 'team_' : ''}${stat}`;
        for (let line = 0.5; line < 60; line++) {
          const P = T.overUnder(mu, r, line), U = T.overUnder(side ? ex.avg : 2 * ex.avg, r, line);
          if (P.over < 0.1) break;
          for (const out of ['over', 'under']) if (P[out] >= 0.3 && P[out] <= 0.9) g.lines.push({ key: `${key}|0|${side ?? ''}|${line}`, out, p: P[out], usual: U[out], y: out === 'over' ? v > line : v < line, stat, side });
        }
      });
    }
    games.push(g);
  });
}
games.sort((a, b) => a.date.localeCompare(b.date));
const cut = Math.floor(games.length * 0.6), half = [games.slice(0, cut), games.slice(cut)];
console.log(`${games.length} partidos; comprobación desde ${games[cut].date.slice(0, 10)} (${half[1].length})`);
const names = Object.keys(STATS), pc = (v: number) => (v * 100).toFixed(1).padStart(5);

if (measure) {
  const corr = (gs: Game[], a: string, b: string) => {
    const x: number[] = [], y: number[] = [];
    for (const g of gs) for (const [p, q] of [[a, b], [a.replace(/.$/, c => (c === 'a' ? 'b' : 'a')), b.replace(/.$/, c => (c === 'a' ? 'b' : 'a'))]]) { x.push(g.z[p]); y.push(g.z[q]); }
    const m = (v: number[]) => v.reduce((s, k) => s + k, 0) / v.length, mx = m(x), my = m(y);
    return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / Math.sqrt(x.reduce((s, v) => s + (v - mx) ** 2, 0) * y.reduce((s, v) => s + (v - my) ** 2, 0));
  };
  for (const [i, a] of names.entries()) for (const b of names.slice(i)) {
    const own = half.map(h => corr(h, `${a}:a`, `${b}:a`).toFixed(2)), rival = half.map(h => corr(h, `${a}:a`, `${b}:b`).toFixed(2));
    console.log(`${a} × ${b}`.padEnd(18), a === b ? '' : `mismo equipo ${own.join(' / ')}`.padEnd(30), `rival ${rival.join(' / ')}`);
  }
} else if (mode !== 'plan') {
  // Una línea al azar (siempre la misma) de cada estadística y partido, por parejas de estadísticas
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const loss = (p: number, y: boolean) => -Math.log(Math.min(0.999, Math.max(0.001, y ? p : 1 - p)));
  const all = [0, 0, 0, 0, 0, 0];
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
    let n = 0, joint = 0, prod = 0, hit = 0, lj = 0, lp = 0;
    for (const g of half[1]) for (let k = 0; k < 4; k++) {
      const A = g.lines.filter(l => l.stat === a), B = g.lines.filter(l => l.stat === b);
      if (!A.length || !B.length) continue;
      const x = A[Math.floor(rnd() * A.length)], w = B[Math.floor(rnd() * B.length)], j = jointOf([x, w].map(l => ({ sport: 'football', key: l.key, out: l.out, p: l.p, side: l.side })), [], 3000).p, y = x.y && w.y;
      n++; joint += j; prod += x.p * w.p; hit += +y; lj += loss(j, y); lp += loss(x.p * w.p, y);
    }
    [n, joint, prod, hit, lj, lp].forEach((v, q) => { all[q] += v; });
    console.log(`${a} + ${b}`.padEnd(18), `n ${n}  dice ${pc(joint / n)}  multiplicando ${pc(prod / n)}  pasó ${pc(hit / n)}  log-loss ${(lj / n).toFixed(4)} / ${(lp / n).toFixed(4)}`);
  }
  const [n, joint, prod, hit, lj, lp] = all;
  console.log('TODAS'.padEnd(18), `n ${n}  dice ${pc(joint / n)}  multiplicando ${pc(prod / n)}  pasó ${pc(hit / n)}  log-loss ${(lj / n).toFixed(4)} / ${(lp / n).toFixed(4)}`);
}

// Lo que propone el plan (match-plan.ts) en cada partido para una cuota: lo que decía y lo que pasó, con las mismas reglas que en la app y las
// líneas del modelo solo. En la prueba, uno de cada dos partidos
async function plan() {
  const { matchCombos } = await require('../server/shared/modelo.js').modelo('match-plan');
  for (const [name, gs] of [['ajuste', half[0].filter((_, i) => i % 6 === 0)], ['prueba', half[1].filter((_, i) => i % 2 === 0)]] as const) {
    let n = 0, says = 0, hit = 0, mult = 0, ms = 0;
    for (const g of gs) {
      const y = new Map(g.lines.map(l => [`${l.key}#${l.out}`, l.y]));
      const pool = g.lines.map(l => ({ id: `${l.key}#${l.out}`, sport: 'football', match: 'm', event: '', league: '', title: '', start: '', book: 'Ticket', price: 0, p: l.p, pm: l.p, ev: 0, rel: l.stat === 'cards' ? 40 : 45, side: l.side, lean: l.p - l.usual, ref: { sport: 'football', match: 'm', start: '', key: l.key, out: l.out } })) as PlanPick[];
      const t = performance.now(), list = matchCombos(pool, target);
      ms += performance.now() - t;
      for (const c of list) { n++; says += c.p; mult += c.legs.reduce((a: number, l: PlanPick) => a * l.p, 1); hit += +c.legs.every((l: PlanPick) => y.get(l.id)); }
    }
    console.log(`cuota de ${target}, ${name}: ${n} combinadas de ${gs.length} partidos, decía ${pc(says / n)}, pasó ${pc(hit / n)} (± ${pc(1.96 * Math.sqrt((hit / n) * (1 - hit / n) / n))}); multiplicando, ${pc(mult / n)}. ${Math.round(ms / gs.length)} ms por partido`);
  }
}
if (mode === 'plan') await plan();

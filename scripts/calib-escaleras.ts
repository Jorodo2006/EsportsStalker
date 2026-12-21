// Calibración del modelo de jugador sin cuota de la casa, en escaleras («20+»), y si la racha (aciertos en los últimos 5/10 a esa
// línea) añade algo: la medida de «Pon tú la cuota» (src/lib/basket-ask.ts, docs/specs/08-baloncesto.md). Ajusta con la primera
// temporada de los registros y comprueba con la última, y al revés.
//
// Datos: los mismos que scripts/calib-basket.ts (registros de la caché del servicio basket):
//   docker compose exec -T db psql -U lolet -d lolet -At -c "SELECT json_object_agg(key, value) FROM basket.cache WHERE key LIKE 'log:nba:%'" > logs.json
//   npx esbuild scripts/calib-escaleras.ts --bundle --platform=node --outfile=<temporal>/esc.cjs && node <temporal>/esc.cjs logs.json [1 de cada N partidos, 2]
import { readFileSync } from 'node:fs';
import { BASKET_MARKETS, analyze, type BasketCtx, type BasketMarket } from '../src/lib/basket-model';
import { gameCtx } from '../src/lib/basket-context';
import type { BasketLogGame } from '../src/lib/types';

const raw = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^﻿/, '')) as Record<string, BasketLogGame[]>;
const EVERY = Number(process.argv[3]) || 2;
const byPlayer = new Map<string, BasketLogGame[]>();
for (const [key, games] of Object.entries(raw)) {
  const id = key.split(':')[2];
  const list = byPlayer.get(id) ?? [];
  for (const g of games) if (!list.some(x => x.id === g.id)) list.push(g);
  byPlayer.set(id, list);
}
const teamGames = new Map<string, { id: string; date: string }[]>();
for (const games of byPlayer.values()) for (const g of games) {
  if (!g.teamId || g.type === 'pre') continue;
  const list = teamGames.get(g.teamId) ?? [];
  if (!list.some(x => x.id === g.id)) list.push({ id: g.id, date: g.date });
  teamGames.set(g.teamId, list);
}
const LADDER: Partial<Record<BasketMarket, number[]>> = {
  pts: [10, 15, 20, 25, 30, 35, 40], reb: [4, 6, 8, 10, 12, 14], ast: [2, 4, 6, 8, 10, 12], fg3m: [1, 2, 3, 4, 5], pra: [15, 20, 25, 30, 35, 40, 45, 50]
};
type Row = { m: BasketMarket; season: number; y: number; p: number; h5: number; h10: number; rel: number; matchId: string };
const rows: Row[] = [];
for (const games of byPlayer.values()) {
  const asc = games.filter(g => g.type !== 'pre').sort((a, b) => +new Date(a.date) - +new Date(b.date));
  for (let i = 10; i < asc.length; i += EVERY) {
    const g = asc[i];
    if (g.min < 1) continue;
    const prior = games.filter(x => +new Date(x.date) < +new Date(g.date));
    const last = asc.slice(0, i).reverse();
    if (last.slice(0, 10).reduce((a, x) => a + x.min, 0) / Math.min(10, last.length) < 15) continue;
    const team = g.teamId ? teamGames.get(g.teamId) ?? [] : [];
    const ctx: BasketCtx = { currentSeason: g.season, home: g.home, opp: g.opp, injury: null, ...gameCtx(prior, team, g.date, g.teamId) };
    for (const [m, steps] of Object.entries(LADDER) as [BasketMarket, number[]][]) {
      const f = BASKET_MARKETS[m].f;
      for (const n of steps) {
        const line = n - 0.5;
        const A = analyze(prior, m, line, {}, ctx);
        if (!A || A.pOver < 0.08 || A.pOver > 0.92) continue; // lo que nunca se ofrecería
        const hit = (k: number) => last.slice(0, k).filter(x => f(x) > line).length / Math.min(k, last.length);
        rows.push({ m, season: g.season, y: f(g) > line ? 1 : 0, p: A.pOver, h5: hit(5), h10: hit(10), rel: A.rel.score, matchId: g.id });
      }
    }
  }
}
const logit = (p: number) => Math.log(p / (1 - p)), sig = (x: number) => 1 / (1 + Math.exp(-x));
const cl = (p: number) => Math.min(0.97, Math.max(0.03, p));
const ll = (p: number, y: number) => -Math.log(y ? cl(p) : 1 - cl(p));
type Feat = (r: Row) => number[];
// Regresión logística con Newton (pocas variables)
function fit(xs: Row[], feat: Feat) {
  const k = feat(xs[0]).length + 1; let w = new Array(k).fill(0); w[1] = 1;
  for (let it = 0; it < 30; it++) {
    const g = new Array(k).fill(0), H = Array.from({ length: k }, () => new Array(k).fill(0));
    for (const r of xs) {
      const x = [1, ...feat(r)], p = sig(x.reduce((a, v, j) => a + v * w[j], 0));
      for (let a = 0; a < k; a++) { g[a] += (r.y - p) * x[a]; for (let b = 0; b < k; b++) H[a][b] += p * (1 - p) * x[a] * x[b]; }
    }
    // resolver H d = g (Gauss)
    const M = H.map((row, i) => [...row, g[i]]);
    for (let c = 0; c < k; c++) {
      let piv = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = 0; r < k; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= k; j++) M[r][j] -= f * M[c][j]; }
    }
    w = w.map((v, i) => v + M[i][k] / M[i][i]);
  }
  return w;
}
const pred = (w: number[], feat: Feat) => (r: Row) => sig([1, ...feat(r)].reduce((a, v, j) => a + v * w[j], 0));
const L = (xs: Row[], pf: (r: Row) => number) => (xs.reduce((a, r) => a + ll(pf(r), r.y), 0) / xs.length).toFixed(4);
const seasons = [...new Set(rows.map(r => r.season))].sort();
const train = rows.filter(r => r.season === seasons[0]), test = rows.filter(r => r.season === seasons[seasons.length - 1]);
console.log(`líneas: ${rows.length} (ajuste ${seasons[0]}: ${train.length}, comprobación ${seasons.at(-1)}: ${test.length}, partidos ${new Set(test.map(r => r.matchId)).size})`);
const sm = (h: number, n: number, p: number) => (h * n + 2 * p) / (n + 2); // racha suavizada hacia el modelo
const F: Record<string, Feat> = {
  encoger: r => [logit(cl(r.p))],
  'encoger+racha10': r => [logit(cl(r.p)), logit(cl(sm(r.h10, 10, r.p))) - logit(cl(r.p))],
  'encoger+racha5': r => [logit(cl(r.p)), logit(cl(sm(r.h5, 5, r.p))) - logit(cl(r.p))]
};
console.log(`modelo tal cual: ajuste ${L(train, r => r.p)} · comprobación ${L(test, r => r.p)}`);
const W: Record<string, number[]> = {};
for (const [name, feat] of Object.entries(F)) {
  const w = fit(train, feat); W[name] = w;
  console.log(`${name.padEnd(16)} w ${w.map(v => v.toFixed(3)).join(' ')} · ajuste ${L(train, pred(w, feat))} · comprobación ${L(test, pred(w, feat))}`);
}
// Al revés, por si la temporada importa: ajusta con 26-27 y comprueba con 25-26
for (const [name, feat] of Object.entries(F)) {
  const w = fit(test, feat);
  console.log(`(al revés) ${name.padEnd(16)} w ${w.map(v => v.toFixed(3)).join(' ')} · comprobación ${L(train, pred(w, feat))}`);
}
const cal = (xs: Row[], pf: (r: Row) => number, title: string) => {
  console.log(`\n${title}`);
  for (let b = 0; b < 10; b++) {
    const x = xs.filter(r => pf(r) >= b / 10 && pf(r) < (b + 1) / 10);
    if (x.length < 50) continue;
    console.log(`  ${b * 10}-${b * 10 + 10} %: dice ${(x.reduce((a, r) => a + pf(r), 0) / x.length * 100).toFixed(1)} · pasa ${(x.reduce((a, r) => a + r.y, 0) / x.length * 100).toFixed(1)} · n ${x.length}`);
  }
};
cal(test, r => r.p, 'Comprobación, modelo tal cual');
cal(test, pred(W.encoger, F.encoger), 'Comprobación, encogido');
console.log('\nPor mercado (comprobación): tal cual / encogido');
for (const m of Object.keys(LADDER)) {
  const x = test.filter(r => r.m === m);
  console.log(`  ${m.padEnd(5)} ${L(x, r => r.p)} / ${L(x, pred(W.encoger, F.encoger))} n ${x.length}`);
}
// La fiabilidad: ¿calibra distinto con poca fiabilidad?
console.log('\nPor fiabilidad (comprobación): tal cual / encogido');
for (const [lo, hi] of [[0, 45], [45, 60], [60, 75], [75, 101]]) {
  const x = test.filter(r => r.rel >= lo && r.rel < hi);
  if (x.length) console.log(`  ${lo}-${hi}: ${L(x, r => r.p)} / ${L(x, pred(W.encoger, F.encoger))} n ${x.length}`);
}
console.log('\nDonde el modelo se separa de la racha de 10 (modelo − racha), comprobación: dice / pasa / racha decía');
for (const [lo, hi] of [[-1, -0.25], [-0.25, -0.1], [-0.1, 0.1], [0.1, 0.25], [0.25, 1]]) {
  for (const set of [test, train]) {
    const x = set.filter(r => r.p - r.h10 >= lo && r.p - r.h10 < hi);
    if (x.length) console.log(`  ${set === test ? 'comp ' : 'ajus '}${lo}…${hi}: ${(x.reduce((a, r) => a + r.p, 0) / x.length * 100).toFixed(1)} / ${(x.reduce((a, r) => a + r.y, 0) / x.length * 100).toFixed(1)} / ${(x.reduce((a, r) => a + r.h10, 0) / x.length * 100).toFixed(1)} n ${x.length}`);
  }
}

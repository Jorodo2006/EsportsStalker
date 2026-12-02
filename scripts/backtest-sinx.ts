// ¿Sirve «Sin X» para proyectar? Para cada partido de un jugador en el que faltaba un compañero importante (habitual de su equipo
// con 20 minutos o más), se mira lo que hizo esta temporada, antes de ese partido, en los que jugó sin él frente a con él (lo mismo
// que enseña la tarjeta de BasketWithout.tsx) y se prueba si corregir la proyección del modelo con esa diferencia acierta más.
// Se ajusta cuánto corregir con un periodo (25-26 hasta enero) y se comprueba con otro (febrero en adelante y 26-27), sin tocarlo.
//
// Datos: los mismos registros que scripts/backtest-basket.ts:
//   docker compose exec -T db psql -U lolet -d lolet -At -c "SELECT json_object_agg(key, value) FROM basket.cache WHERE key LIKE 'log:nba:%'" > logs.json
//   npx esbuild scripts/backtest-sinx.ts --bundle --platform=node --outfile=<temporal>/sx.cjs && node <temporal>/sx.cjs logs.json
// Sólo cuentan los compañeros de los que hay registro (la caché tiene los jugadores que se han mirado): los que faltan no se ven
import { readFileSync } from 'node:fs';
import { BASKET_MARKETS, analyze, project, type BasketCtx, type BasketMarket } from '../src/lib/basket-model';
import { cupKind, gameCtx } from '../src/lib/basket-context';
import type { BasketLogGame } from '../src/lib/types';

const file = process.argv[2];
if (!file) { console.error('Uso: node sx.cjs logs.json'); process.exit(1); }
const raw = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')) as Record<string, BasketLogGame[]>;

const byPlayer = new Map<string, BasketLogGame[]>();
for (const [key, games] of Object.entries(raw)) {
  const id = key.split(':')[2];
  const list = byPlayer.get(id) ?? [];
  for (const g of games) if (!list.some(x => x.id === g.id)) list.push(g);
  byPlayer.set(id, list);
}
// Quién jugó cada partido de cada equipo y cuántos minutos; y el calendario de cada equipo
const played = new Map<string, Map<string, number>>(); // `${partido}|${equipo}` → jugador → minutos
const teamGames = new Map<string, { id: string; date: string; season: number }[]>();
for (const [pid, games] of byPlayer) for (const g of games) {
  if (!g.teamId || g.type !== 'reg') continue;
  const k = `${g.id}|${g.teamId}`;
  if (!played.has(k)) played.set(k, new Map());
  played.get(k)!.set(pid, g.min);
  const list = teamGames.get(g.teamId) ?? [];
  if (!list.some(x => x.id === g.id)) list.push({ id: g.id, date: g.date, season: g.season });
  teamGames.set(g.teamId, list);
}
const playedIn = (gid: string, team: string, pid: string) => (played.get(`${gid}|${team}`)?.get(pid) ?? 0) > 0;

const MARKETS: BasketMarket[] = ['pts', 'reb', 'ast', 'fg3m', 'pra'];
const SPLIT = +new Date('2026-02-01');
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
// Por cada compañero importante que falta: lo que cambia el jugador sin él (cociente) y con cuántos partidos sin él
type Shift = { r: number; n: number; rMin: number };
type Row = { fit: boolean; m: BasketMarket; y: number; mu: number; line: number; pBase: number; pAt: (k: number) => number; shifts: Shift[]; fresh: boolean };
const rows: Row[] = [];

for (const [pid, games] of byPlayer) {
  const asc = games.filter(g => g.type !== 'pre').sort((a, b) => +new Date(a.date) - +new Date(b.date));
  for (let i = 0; i < asc.length; i++) {
    const g = asc[i];
    if (g.type !== 'reg' || !g.teamId || g.min <= 0) continue;
    const prior = asc.slice(0, i);
    if (prior.length < 10) continue;
    const T = g.teamId, t = +new Date(g.date);
    const teamPrior = (teamGames.get(T) ?? []).filter(x => x.season === g.season && +new Date(x.date) < t);
    if (teamPrior.length < 10) continue;
    // Compañeros importantes antes de este partido: juegan la mitad de los partidos del equipo y 20 minutos o más
    const mates = new Set<string>();
    for (const x of teamPrior) for (const q of played.get(`${x.id}|${T}`)?.keys() ?? []) if (q !== pid) mates.add(q);
    const absent: string[] = [];
    for (const q of mates) {
      const mins = teamPrior.map(x => played.get(`${x.id}|${T}`)?.get(q) ?? 0).filter(v => v > 0);
      if (mins.length < teamPrior.length * 0.5 || avg(mins) < 20) continue;
      if (playedIn(g.id, T, q)) continue;
      // Que siga en el equipo: su último partido antes de éste fue con él y no juega con otro después en la temporada
      const qg = (byPlayer.get(q) ?? []).filter(x => x.type === 'reg' && x.season === g.season);
      const before = qg.filter(x => +new Date(x.date) < t).sort((a, b) => +new Date(b.date) - +new Date(a.date))[0];
      if (!before || before.teamId !== T || qg.some(x => +new Date(x.date) > t && x.teamId !== T)) continue;
      absent.push(q);
    }
    if (!absent.length) continue;
    // Sus partidos de esta temporada con este equipo antes de hoy, con y sin cada uno de los que faltan
    const mine = prior.filter(x => x.type === 'reg' && x.season === g.season && x.teamId === T && x.min > 0);
    const cx = gameCtx(prior, teamGames.get(T) ?? [], g.date, T);
    const cupG = g.cup ?? cupKind(null);
    const ctx: BasketCtx = { currentSeason: g.season, home: g.home, opp: g.opp, injury: null, ...cx, ...(cupG ? { cup: cupG } : {}) };
    // ¿Baja reciente? (falta desde hace 3 partidos o menos del equipo): la casa tarda más en ajustarse
    const recent = teamPrior.slice().sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, 3);
    const fresh = absent.some(q => recent.some(x => playedIn(x.id, T, q)));
    for (const m of MARKETS) {
      const P = project(prior, m, ctx);
      if (!P || P.mu <= 0.3) continue;
      const line = Math.floor(P.mu) + 0.5;
      const A = analyze(prior, m, line, {}, ctx);
      if (!A) continue;
      const f = BASKET_MARKETS[m].f;
      const shifts: Shift[] = absent.map(q => {
        const w = mine.filter(x => playedIn(x.id, T, q)), wo = mine.filter(x => !playedIn(x.id, T, q));
        const a = avg(w.map(f)), b = avg(wo.map(f));
        return { r: wo.length && w.length ? (b + 0.5) / (a + 0.5) : 1, n: wo.length, rMin: wo.length && w.length ? (avg(wo.map(x => x.min)) + 1) / (avg(w.map(x => x.min)) + 1) : 1 };
      });
      const cache = new Map<number, number>();
      rows.push({
        fit: +new Date(g.date) < SPLIT && g.season === 2026, m, y: f(g), mu: P.mu, line, pBase: A.pOver, shifts, fresh,
        // Probabilidad de «Más» si la proyección se multiplica por k (se aproxima moviendo la línea: line / k)
        pAt: (k: number) => { const kk = Math.round(k * 100) / 100; if (kk === 1) return A.pOver; if (!cache.has(kk)) cache.set(kk, analyze(prior, m, line / kk, {}, ctx)?.pOver ?? A.pOver); return cache.get(kk)! }
      });
    }
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ll = (p: number, y: boolean) => -Math.log(clamp(y ? p : 1 - p, 1e-4, 1));
const loss = (rs: Row[], prob: (r: Row) => number) => avg(rs.map(r => ll(prob(r), r.y > r.line)));
// El factor de un jugador: el cociente sin él, encogido hacia 1 según los partidos sin él (k) y multiplicado por alpha
const factor = (r: Row, alpha: number, k: number, useMin = false) => clamp(r.shifts.reduce((acc, s) => acc * (1 + alpha * ((useMin ? s.rMin : s.r) - 1) * (s.n / (s.n + k))), 1), 0.7, 1.4);
const pct = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)} %`;

for (const [label, set] of [['AJUSTE (25-26 hasta enero)', rows.filter(r => r.fit)], ['COMPROBACIÓN (febrero en adelante y 26-27)', rows.filter(r => !r.fit)]] as const) {
  console.log(`\n===== ${label}: ${set.length} líneas con algún compañero importante de baja =====`);
  console.log('Lo que hizo frente a lo que proyectaba el modelo (real / proyectado − 1):');
  for (const m of MARKETS) {
    const xs = set.filter(r => r.m === m);
    const up = xs.filter(r => r.shifts.some(s => s.n >= 3 && s.r > 1.15)), dn = xs.filter(r => r.shifts.some(s => s.n >= 3 && s.r < 0.87));
    const b = (rs: Row[]) => (rs.length ? `${pct(avg(rs.map(r => r.y)) / avg(rs.map(r => r.mu)) - 1)} (n ${rs.length})` : '–');
    console.log(`  ${m.padEnd(5)} todas ${b(xs).padEnd(18)} · «Sin X» dice que sube ${b(up).padEnd(18)} · que baja ${b(dn)}`);
  }
}

// Ajuste: la mejor combinación con el periodo de ajuste, y se comprueba con el otro
const fit = rows.filter(r => r.fit), check = rows.filter(r => !r.fit);
const grid: { alpha: number; k: number; useMin: boolean }[] = [];
for (const useMin of [false, true]) for (const alpha of [0.25, 0.5, 0.75, 1]) for (const k of [2, 4, 8, 16]) grid.push({ alpha, k, useMin });
const score = (rs: Row[], g: { alpha: number; k: number; useMin: boolean }) => loss(rs, r => r.pAt(factor(r, g.alpha, g.k, g.useMin)));
const base = { fit: loss(fit, r => r.pBase), check: loss(check, r => r.pBase) };
const ranked = grid.map(g => ({ ...g, ll: score(fit, g) })).sort((a, b) => a.ll - b.ll);
const best = ranked[0];
console.log('\n===== ¿Mejora la probabilidad? (log-loss de «Más», más bajo es mejor) =====');
console.log(`  ajuste:       modelo ${base.fit.toFixed(5)} → con «Sin X» ${best.ll.toFixed(5)}   (mejor: ${best.useMin ? 'por minutos' : 'por la estadística'}, alpha ${best.alpha}, k ${best.k}; n ${fit.length})`);
const bc = score(check, best);
console.log(`  comprobación: modelo ${base.check.toFixed(5)} → con «Sin X» ${bc.toFixed(5)}   (${bc < base.check ? 'MEJORA' : 'EMPEORA'}; n ${check.length})`);
for (const [name, f] of [['bajas recientes', (r: Row) => r.fresh], ['bajas largas', (r: Row) => !r.fresh]] as const) {
  const rs = check.filter(f);
  console.log(`    ${name.padEnd(16)} ${loss(rs, r => r.pBase).toFixed(5)} → ${score(rs, best).toFixed(5)}  (n ${rs.length})`);
}
for (const m of MARKETS) {
  const rs = check.filter(r => r.m === m);
  console.log(`    ${m.padEnd(16)} ${loss(rs, r => r.pBase).toFixed(5)} → ${score(rs, best).toFixed(5)}  (n ${rs.length})`);
}
console.log('  Las 5 mejores del ajuste, en la comprobación:');
for (const g of ranked.slice(0, 5)) console.log(`    ${g.useMin ? 'minutos' : 'estadíst.'} alpha ${g.alpha} k ${String(g.k).padEnd(2)} ajuste ${g.ll.toFixed(5)} · comprobación ${score(check, g).toFixed(5)}`);

// Alternativas: subir lo mismo a todos por cada compañero importante que falta (beta), y eso más lo de «Sin X» de cada uno.
// Si la fija acierta igual, lo individual sobra; se elige con el ajuste y se mira en la comprobación
console.log('\n===== Alternativas (elegidas con el ajuste, miradas en la comprobación) =====');
const flat = (r: Row, beta: number) => clamp(Math.pow(1 + beta, r.shifts.length), 0.7, 1.4);
const betas = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1];
const bestFlat = betas.map(b => ({ b, ll: loss(fit, r => r.pAt(flat(r, b))) })).sort((a, b) => a.ll - b.ll)[0];
console.log(`  fija:            beta ${bestFlat.b} · ajuste ${base.fit.toFixed(5)} → ${bestFlat.ll.toFixed(5)} · comprobación ${base.check.toFixed(5)} → ${loss(check, r => r.pAt(flat(r, bestFlat.b))).toFixed(5)}`);
const combos: { b: number; alpha: number; k: number; useMin: boolean; ll: number }[] = [];
for (const b of [0.02, 0.03, 0.04, 0.05]) for (const g of grid) combos.push({ b, ...g, ll: loss(fit, r => r.pAt(flat(r, b) * factor(r, g.alpha, g.k, g.useMin))) });
const bc2 = combos.sort((a, b) => a.ll - b.ll)[0];
const comboCheck = (r: Row) => r.pAt(clamp(flat(r, bc2.b) * factor(r, bc2.alpha, bc2.k, bc2.useMin), 0.7, 1.4));
console.log(`  fija + «Sin X»:  beta ${bc2.b}, ${bc2.useMin ? 'minutos' : 'estadística'} alpha ${bc2.alpha} k ${bc2.k} · ajuste → ${bc2.ll.toFixed(5)} · comprobación → ${loss(check, comboCheck).toFixed(5)}`);
for (const m of MARKETS) {
  const rs = check.filter(r => r.m === m);
  console.log(`    ${m.padEnd(6)} modelo ${loss(rs, r => r.pBase).toFixed(5)} · fija ${loss(rs, r => r.pAt(flat(r, bestFlat.b))).toFixed(5)} · fija + «Sin X» ${loss(rs, comboCheck).toFixed(5)}  (n ${rs.length})`);
}
// Calibración en la comprobación: ¿dice X % y sale X %?
const cal = (prob: (r: Row) => number) => [[0, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 1]].map(([lo, hi]) => {
  const rs = check.filter(r => prob(r) >= lo && prob(r) < hi);
  return `${Math.round(lo * 100)}-${Math.round(hi * 100)} %: ${(avg(rs.map(prob)) * 100).toFixed(1)} → ${(avg(rs.map(r => (r.y > r.line ? 1 : 0))) * 100).toFixed(1)} (n ${rs.length})`;
}).join(' · ');
console.log(`  calibración modelo:          ${cal(r => r.pBase)}`);
console.log(`  calibración fija + «Sin X»:  ${cal(comboCheck)}`);

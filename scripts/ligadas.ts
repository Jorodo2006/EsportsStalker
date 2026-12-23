// Cuánto van ligadas las selecciones de un mismo partido (src/lib/combo-corr.ts): medir en un periodo y comprobar en otro.
//   docker compose exec -T db psql -U lolet -d lolet -At -c "select json_build_object('k',key,'v',value) from basket.cache where key like 'log:nba:%'" > <carpeta>/blog.jsonl
//   … -c "select json_build_object('k',key,'v',value) from football.cache where key like 'pst:%'" > <carpeta>/pst.jsonl
//   … -c "select value from football.cache where key like 'hist:%'" > <carpeta>/fhist.jsonl
//   node --experimental-strip-types scripts/ligadas.ts <carpeta>          comprueba el módulo con el periodo que no se usó para medir
//   node --experimental-strip-types scripts/ligadas.ts <carpeta> medir    las correlaciones del primer periodo (las del módulo) y del segundo
// Sólo partidos públicos: nada de usuarios. Las carpetas de datos no van al repo.
import fs from 'node:fs';
import path from 'node:path';
import { jointOf, normCdf, normInv, type CorrLeg } from '../src/lib/combo-corr.ts';

const dir = process.argv[2], measure = process.argv[3] === 'medir';
if (!dir) { console.error('Falta la carpeta con los datos'); process.exit(1); }
const read = (f: string): any[] => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const phi = (x: number) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);

type Obs = { id: string; late: boolean; sport: string; key: string; out: string; p: number; y: boolean; who: string; side: 'a' | 'b' | null; stat: string };
const byGame = new Map<string, Obs[]>();
const add = (o: Obs) => { if (o.p > 0.05 && o.p < 0.95) { const l = byGame.get(o.id) ?? []; l.push(o); byGame.set(o.id, l); } };
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const sdOf = (x: number[]) => { const m = mean(x); return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, x.length - 1)); };

// ---------- NBA: la probabilidad de cada línea sale sólo de los partidos anteriores de esa temporada ----------
const STAT: Record<string, (g: any) => number> = { Puntos: g => g.pts, Rebotes: g => g.reb, Asistencias: g => g.ast, 'Triples anotados': g => g.fg3m, 'Pts + Reb + Ast': g => g.pts + g.reb + g.ast, 'Pts + Reb': g => g.pts + g.reb, 'Reb + Ast': g => g.reb + g.ast };
const LATE = 2027; // temporada de la comprobación (2026-27)
const teams = new Map<string, Map<string, { pts: number; date: string; season: number; home: boolean }>>(); // equipo|temporada → partido → puntos
const logs = read('blog.jsonl').filter(x => Array.isArray(x.v));
for (const { k, v } of logs) {
  const who = String(k.split(':')[2]);
  const seasons = new Map<string, any[]>();
  for (const g of v) {
    if (!(g.min > 0)) continue;
    const sk = `${g.season}|${g.teamId}`;
    seasons.set(sk, [...(seasons.get(sk) ?? []), g]);
    const m = String(g.score ?? '').match(/\d+/g)?.map(Number);
    if (m && m.length >= 2) { const t = teams.get(`${g.teamId}|${g.season}`) ?? new Map(); t.set(g.id, { pts: g.result === 'W' ? Math.max(m[0], m[1]) : Math.min(m[0], m[1]), date: g.date, season: g.season, home: !!g.home }); teams.set(`${g.teamId}|${g.season}`, t); }
  }
  for (const gs of seasons.values()) {
    gs.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 10; i < gs.length; i++) {
      const prev = gs.slice(0, i), g = gs[i];
      if (mean(prev.map(x => x.min)) < 20) continue;
      for (const [label, f] of Object.entries(STAT)) {
        const x = prev.map(f), m = mean(x), s = sdOf(x), line = Math.floor(m) + 0.5;
        if (s > 0) add({ id: `b${g.id}`, late: g.season >= LATE, sport: 'basket', key: `player|${label}|${who}|${line}`, out: 'over', p: normCdf((m - line) / s), y: f(g) > line, who, side: g.home ? 'b' : 'a', stat: label });
      }
    }
  }
}
const teamP = new Map<string, any[]>();
for (const t of teams.values()) {
  const gs = [...t.entries()].sort((a, b) => a[1].date.localeCompare(b[1].date));
  for (let i = 10; i < gs.length; i++) {
    const x = gs.slice(0, i).map(g => g[1].pts), [id, g] = gs[i];
    teamP.set(id, [...(teamP.get(id) ?? []), { m: mean(x), s: sdOf(x), ...g }]);
  }
}
for (const [id, two] of teamP) {
  const mk = (key: string, p: number, y: boolean, side: 'a' | 'b' | null, stat: string) => add({ id: `b${id}`, late: two[0].season >= LATE, sport: 'basket', key, out: stat === 'Ganador' ? 'a' : 'over', p, y, who: '', side, stat });
  for (const t of two) { const s = t.home ? 'b' : 'a', l = Math.floor(t.m) + 0.5; mk(`team_total|0|${s}|${l}`, normCdf((t.m - l) / t.s), t.pts > l, s, 'Puntos equipo'); }
  if (two.length !== 2 || two[0].home === two[1].home) continue;
  const [h, a] = two[0].home ? two : [two[1], two[0]];
  const m = h.m + a.m, s = Math.sqrt((h.s ** 2 + a.s ** 2) * 1.22), l = Math.floor(m) + 0.5;
  mk(`total|0||${l}`, normCdf((m - l) / s), h.pts + a.pts > l, null, 'Total');
  mk('moneyline|0||', normCdf((a.m - h.m - 2) / 13), a.pts > h.pts, null, 'Ganador');
}

// ---------- fútbol: jugadores titulares, con lo que llevaban hecho antes de ese partido ----------
const F_LATE = '2026-11-01';
const F = new Map<string, any>(read('fhist.jsonl').flat().filter(g => g?.hg != null).map(g => [String(g.id), g]));
const F_STAT: [string, string, (x: any[]) => boolean][] = [['remates', 'Realiza 2 o más remates', x => x[4] >= 2], ['a puerta', 'Realiza 1 o más remates a puerta', x => x[5] >= 1], ['faltas', 'Comete 1 o más faltas', x => x[8] >= 1],
  ['recibidas', 'Recibe 1 o más faltas', x => x[9] >= 1], ['gol', 'Goleador', x => x[6] >= 1]];
const seen = new Map<string, number[]>(); // jugador → [partidos, veces de cada una]
const tm = new Map<string, number[]>(); // equipo → [partidos, marca, marca 2, gana, más de 2,5, ambos]
const rate = (k: number, n: number, base: number, w: number) => (k + base * w) / (n + w);
const BASE = [0.75, 0.42, 0.4, 0.53, 0.53], F_BASE = [0.27, 0.32, 0.55, 0.55, 0.12];
for (const { k, v } of read('pst.jsonl').map(x => ({ ...x, g: F.get(String(x.k).split(':').pop()!) })).filter(x => x.g && x.v?.p?.length).sort((a, b) => a.g.date.localeCompare(b.g.date))) {
  const g = F.get(String(k).split(':').pop()!), id = `f${g.id}`, late = g.date >= F_LATE;
  for (const x of v.p) {
    if (!x[3]) continue;
    const s = seen.get(x[0]) ?? [0, 0, 0, 0, 0, 0], side = String(g.h) === x[2] ? 'a' : 'b';
    F_STAT.forEach(([stat, title, f], i) => { if (s[0] >= 4) add({ id, late, sport: 'football', key: `wmx|${title}|`, out: 'yes', p: rate(s[i + 1], s[0], F_BASE[i], 4), y: f(x), who: `j${x[0]}`, side, stat }); s[i + 1] += Number(f(x)); });
    s[0]++; seen.set(x[0], s);
  }
  const H = tm.get(g.h) ?? [0, 0, 0, 0, 0, 0], A = tm.get(g.a) ?? [0, 0, 0, 0, 0, 0];
  const q = (t: number[], i: number) => rate(t[i + 1], t[0], BASE[i], 8);
  const mk = (key: string, out: string, p: number, y: boolean, side: 'a' | 'b' | null, stat: string) => add({ id, late, sport: 'football', key, out, p, y, who: '', side, stat });
  mk('moneyline|0||', 'a', Math.min(0.9, Math.max(0.08, (q(H, 2) + 0.8 - q(A, 2)) / 2 + 0.03)), g.hg > g.ag, 'a', 'Ganador');
  mk('total|0||2.5', 'over', (q(H, 3) + q(A, 3)) / 2, g.hg + g.ag > 2.5, null, 'Más de 2,5');
  mk('btts|0||', 'yes', (q(H, 4) + q(A, 4)) / 2, g.hg > 0 && g.ag > 0, null, 'Ambos marcan');
  mk('team_total|0|a|0.5', 'over', q(H, 0), g.hg > 0, 'a', 'Marca');
  mk('team_total|0|b|0.5', 'over', q(A, 0), g.ag > 0, 'b', 'Marca');
  for (const [t, gf, ga] of [[H, g.hg, g.ag], [A, g.ag, g.hg]] as [number[], number, number][]) { t[0]++; [gf > 0, gf > 1, gf > ga, gf + ga > 2.5, gf > 0 && ga > 0].forEach((b, i) => { t[i + 1] += Number(b); }); }
  tm.set(g.h, H); tm.set(g.a, A);
}

// ---------- los pares ----------
const kind = (x: Obs, y: Obs) => {
  const s = [x.stat, y.stat].sort().join(' + ');
  if (x.who && y.who) return x.who === y.who ? `${x.sport} · mismo jugador · ${s}` : `${x.sport} · ${x.side === y.side ? 'compañeros' : 'rivales'} · ${s}`;
  const p = x.who ? x : y.who ? y : null, t = p === x ? y : x;
  return p ? `${x.sport} · jugador y partido · ${p.stat} + ${t.stat}${t.side ? (t.side === p.side ? ' (el suyo)' : ' (el rival)') : ''}` : `${x.sport} · partido · ${s}`;
};
const cells = new Map<string, { early: [Obs, Obs][]; late: [Obs, Obs][] }>();
for (const l of byGame.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
  const c = cells.get(kind(l[i], l[j])) ?? { early: [], late: [] };
  (l[i].late ? c.late : c.early).push([l[i], l[j]]);
  cells.set(kind(l[i], l[j]), c);
}
const legOf = (o: Obs): CorrLeg => ({ sport: o.sport, key: o.key, out: o.out, p: o.p, who: o.who, side: o.side });
const rho = (l: [Obs, Obs][]) => { let a = 0, b = 0; for (const [x, y] of l) { a += (Number(x.y) - x.p) * (Number(y.y) - y.p); b += phi(normInv(x.p)) * phi(normInv(y.p)); } return a / b; };
const f2 = (v: number) => v.toFixed(2).padStart(6), f1 = (v: number) => `${(100 * v).toFixed(1)} %`.padStart(7);

if (measure) {
  for (const [k, c] of [...cells].sort((a, b) => a[0].localeCompare(b[0]))) if (c.early.length > 300) console.log(f2(rho(c.early)), c.late.length > 200 ? f2(rho(c.late)) : '     –', String(c.early.length).padStart(7), k);
} else {
  // Hasta 250 pares al azar (siempre los mismos) de cada clase, sólo del segundo periodo
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tot = new Map<string, number[]>();
  console.log('  salió  módulo  producto      n');
  for (const [k, c] of [...cells].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (c.late.length < 150) continue;
    const l = c.late.length <= 250 ? c.late : Array.from({ length: 250 }, () => c.late[Math.floor(rnd() * c.late.length)]);
    const s = [0, 0, 0, 0, 0, 0];
    for (const [x, y] of l) {
      const p = Math.min(0.999, Math.max(0.001, jointOf([legOf(x), legOf(y)], [], 4000).p)), q = x.p * y.p, hit = x.y && y.y;
      [Number(hit), p, q, -Math.log(hit ? p : 1 - p), -Math.log(hit ? q : 1 - q), 1].forEach((v, i) => { s[i] += v; });
    }
    const g = k.split(' · ').slice(0, 2).join(' · '), t = tot.get(g) ?? [0, 0, 0, 0, 0, 0];
    s.forEach((v, i) => { t[i] += v; }); tot.set(g, t);
    console.log(f1(s[0] / s[5]), f1(s[1] / s[5]), f1(s[2] / s[5]), String(s[5]).padStart(6), ' ', k);
  }
  console.log('\nPor clase: salió / módulo / producto · log-loss del módulo frente a la del producto');
  for (const [g, t] of tot) console.log(f1(t[0] / t[5]), f1(t[1] / t[5]), f1(t[2] / t[5]), ' ', (t[3] / t[5]).toFixed(4), (t[4] / t[5]).toFixed(4), String(t[5]).padStart(6), ' ', g);
}

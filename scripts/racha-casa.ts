// ¿Fallan las casas con la racha? Líneas de jugador de baloncesto resueltas (bets.predictions) cruzadas con los partidos de cada
// jugador de ESPN: la racha de 10 a esa línea y ese lado antes del partido, frente a lo que decían el modelo y la casa, con el peso
// óptimo del modelo y el beneficio a 1 unidad (error por partido). La medida de «Pon tú la cuota» (docs/specs/08-baloncesto.md).
//
// Datos, en una carpeta: el CSV de Administración → Acierto del modelo → «Descargar» (predicciones-basket-….csv, el de producción) o
// preds.json, y los partidos de los 30 equipos (tl_<id>.json). Sólo lectura:
//   docker compose exec -T db psql -U lolet -d lolet -At -c "SET default_transaction_read_only = on; SELECT json_agg(t) FROM (SELECT match, key, out, start, league, price, p, p_model, p_market, status, close_price FROM bets.predictions WHERE sport='basket' AND key LIKE 'player|%' AND status IN ('won','lost') AND p_market IS NOT NULL) t" | grep -v '^SET$' > <carpeta>/preds.json
//   for t in <ids de los equipos>; do curl -s http://127.0.0.1:47365/api/basket/team-logs/nba/$t > <carpeta>/tl_$t.json; done
//   npx esbuild scripts/racha-casa.ts --bundle --platform=node --outfile=<temporal>/rc.cjs && node <temporal>/rc.cjs <carpeta>
import { readFileSync, readdirSync } from 'node:fs';
import { readCsv } from './csv';
import { BASKET_MARKETS } from '../src/lib/basket-model';
const S = process.argv[2];
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+(jr|sr|ii|iii|iv)\.?$/, '').replace(/[^a-z ]/g, '').trim();
const games = new Map<string, any[]>();
for (const f of readdirSync(S).filter(f => /^tl_\d+\.json$/.test(f))) {
  const d = JSON.parse(readFileSync(`${S}/${f}`, 'utf8')).data;
  for (const p of d.players) games.set(norm(p.name), p.games.filter((g: any) => g.type === 'reg' || g.type === 'post'));
}
const byLabel = new Map(Object.values(BASKET_MARKETS).map(m => [m.label, m.f]));
const csv = readdirSync(S).filter(f => /^predicciones-basket-.*\.csv$/.test(f)).sort().at(-1);
const preds = (csv ? readCsv(readFileSync(`${S}/${csv}`, 'utf8')).filter(x => x.key.startsWith('player|') && x.status !== 'void' && x.p_market != null) : JSON.parse(readFileSync(`${S}/preds.json`, 'utf8'))) as any[];
type R = { d: number; y: number; pm: number; q: number; p: number; price: number; match: string; out: string; clv: number | null };
const rows: R[] = [];
let noName = 0, noMarket = 0;
for (const x of preds) {
  if (!/^NBA/.test(x.league)) continue;
  const [, label, name, raw] = x.key.split('|');
  const f = byLabel.get(label); if (!f) { noMarket++; continue; }
  const gs = games.get(norm(name)); if (!gs) { noName++; continue; }
  const line = Number(raw), start = +new Date(x.start);
  const prior = gs.filter(g => +new Date(g.date) < start - 3 * 3600e3 && g.min > 0).sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, 10);
  if (prior.length < 8) continue;
  const hit = prior.filter(g => (x.out === 'over' ? f(g) > line : f(g) < line)).length / prior.length;
  rows.push({ d: x.p_model - hit, y: x.status === 'won' ? 1 : 0, pm: x.p_model, q: x.p_market, p: x.p, price: x.price, match: x.match, out: x.out, clv: x.close_price ? x.price / x.close_price - 1 : null });
}
console.log(`${rows.length} líneas NBA con racha (sin nombre ${noName}, mercado ${noMarket}) · ${new Set(rows.map(r => r.match)).size} partidos`);
const lg = (p: number) => Math.log(p / (1 - p)), sg = (v: number) => 1 / (1 + Math.exp(-v)), cl = (p: number) => Math.min(0.98, Math.max(0.02, p));
const ll = (xs: R[], pf: (r: R) => number) => xs.reduce((a, r) => a - Math.log(r.y ? cl(pf(r)) : 1 - cl(pf(r))), 0) / xs.length;
const bestW = (xs: R[]) => { let b = 0, bl = Infinity; for (let w = 0; w <= 1.001; w += 0.05) { const l = ll(xs, r => sg(w * lg(cl(r.pm)) + (1 - w) * lg(cl(r.q)))); if (l < bl) { bl = l; b = w; } } return { w: b, l: bl }; };
// ROI a 1 unidad, con error por partido (las líneas de un partido van juntas)
const roi = (xs: R[]) => {
  const pl = (r: R) => (r.y ? r.price - 1 : -1);
  const m = xs.reduce((a, r) => a + pl(r), 0) / xs.length;
  const by = new Map<string, number[]>(); for (const r of xs) { const l = by.get(r.match) ?? []; l.push(pl(r) - m); by.set(r.match, l); }
  const v = [...by.values()].reduce((a, l) => a + l.reduce((s, z) => s + z, 0) ** 2, 0) / xs.length ** 2;
  return `${(m * 100).toFixed(1)} % ± ${(Math.sqrt(v) * 100).toFixed(1)}`;
};
const pc = (v: number) => (v * 100).toFixed(1);
const show = (name: string, xs: R[]) => {
  if (xs.length < 30) return console.log(`  ${name}: n ${xs.length}`);
  const W = bestW(xs);
  const clv = xs.filter(r => r.clv != null);
  console.log(`  ${name.padEnd(26)} n ${String(xs.length).padStart(5)} part ${String(new Set(xs.map(r => r.match)).size).padStart(3)} · modelo ${pc(xs.reduce((a, r) => a + r.pm, 0) / xs.length)} casa ${pc(xs.reduce((a, r) => a + r.q, 0) / xs.length)} pasa ${pc(xs.reduce((a, r) => a + r.y, 0) / xs.length)} · ll casa ${ll(xs, r => r.q).toFixed(4)} modelo ${ll(xs, r => r.pm).toFixed(4)} · peso óptimo ${W.w.toFixed(2)} · ROI todas ${roi(xs)}${clv.length > 30 ? ` · CLV ${pc(clv.reduce((a, r) => a + r.clv!, 0) / clv.length)} % (${clv.length})` : ''}`);
};
const bins: [string, (r: R) => boolean][] = [
  ['viene en racha (< −0,10)', r => r.d < -0.1], ['neutra', r => r.d >= -0.1 && r.d < 0.1], ['mala racha (≥ +0,10)', r => r.d >= 0.1], ['mala racha (≥ +0,20)', r => r.d >= 0.2]
];
for (const side of ['over', 'under', 'todas']) {
  console.log(`\n${side}`);
  const xs = rows.filter(r => side === 'todas' || r.out === side);
  for (const [n, f] of bins) show(n, xs.filter(f));
}
// Lo que haría «Pon tú la cuota»: mala racha, «más», modelo por encima de la casa
console.log('\nMala racha (≥ +0,10), «más», con el modelo por encima de la casa:');
const sel = rows.filter(r => r.d >= 0.1 && r.out === 'over' && r.pm > r.q);
show('modelo > casa', sel);
show('modelo > casa + 5 puntos', sel.filter(r => r.pm > r.q + 0.05));
show('lo mismo, fuera de racha', rows.filter(r => r.d >= -0.1 && r.d < 0.1 && r.out === 'over' && r.pm > r.q + 0.05));
console.log('\nLas que la app llamaba de valor (p·cuota − 1 ≥ 2 %), por racha:');
const val = rows.filter(r => r.p * r.price - 1 >= 0.02);
for (const [n, f] of bins) show(n, val.filter(f));
show('|racha| < 0,10 (todas)', val.filter(r => Math.abs(r.d) < 0.1));
show('|racha| ≥ 0,10 (todas)', val.filter(r => Math.abs(r.d) >= 0.1));
// Por fecha: primera y segunda mitad, para ver si se repite
const mid = '2026-11-22';
const half = (xs: R[], a: boolean) => xs.filter(r => (preds.find(p => p.match === r.match)!.start < mid) === a);
show('|racha| ≥ 0,10 hasta 21-11', half(val.filter(r => Math.abs(r.d) >= 0.1), true));
show('|racha| ≥ 0,10 desde 22-11', half(val.filter(r => Math.abs(r.d) >= 0.1), false));
show('|racha| < 0,10 hasta 21-11', half(val.filter(r => Math.abs(r.d) < 0.1), true));
show('|racha| < 0,10 desde 22-11', half(val.filter(r => Math.abs(r.d) < 0.1), false));

// Escaleras (sólo «más», una casa: p_market con el margen viejo de 1/cuota/1,035) con el margen de ahora (LADDER_POWER): ¿cuánto debe
// pesar el modelo? Por periodo, probabilidad y cuota
console.log('\nEscaleras, con el margen de LADDER_POWER: peso óptimo del modelo');
const lad = preds.filter(x => /^NBA/.test(x.league) && x.out === 'over' && Math.abs(x.p_market - 1 / x.price / 1.035) < 1e-4)
  .map(x => ({ d: 0, y: x.status === 'won' ? 1 : 0, pm: x.p_model, q: Math.pow(1 / x.price, 1.24), p: x.p, price: x.price, match: x.match, out: x.out, clv: null, day: x.start.slice(0, 10) }));
show('escaleras', lad);
show('  hasta 21-11', lad.filter(r => r.day < '2026-11-22'));
show('  desde 22-11', lad.filter(r => r.day >= '2026-11-22'));
for (const [lo, hi] of [[1, 1.4], [1.4, 2], [2, 3], [3, 99]]) show(`  cuota ${lo}-${hi}`, lad.filter(r => r.price >= lo && r.price < hi));
show('  modelo > casa + 10, cuota ≥ 1,40', lad.filter(r => r.pm > r.q + 0.1 && r.price >= 1.4));

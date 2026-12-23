'use strict';
// Medida de lo que sólo se calcula para «Valorar una combinada» (ticket-stats.js): cada partido, con lo que se sabía antes de jugarse.
//   docker compose exec football node services/football/backtest-tickets.js
// log-loss del modelo y de la media de la liga en la mitad de prueba (los parámetros se ajustaron con la primera), y por tramos lo que
// decía → lo que pasó. Cifras en docs/specs/11-futbol.md. Tarda en torno a un minuto
const H = require('./history');
const Season = require('./season');
const T = require('./totals');
const S = require('./ticket-stats');

const LINES = { shots: [7.5, 9.5, 11.5, 13.5, 15.5], sot: [2.5, 3.5, 4.5, 5.5, 6.5], fouls: [8.5, 10.5, 12.5, 14.5], corners: [2.5, 3.5, 4.5, 5.5, 6.5], saves: [1.5, 2.5, 3.5, 4.5] };
const TOTALS = { shots: [19.5, 22.5, 25.5, 28.5], sot: [6.5, 7.5, 8.5, 9.5], fouls: [20.5, 23.5, 26.5], corners: [8.5, 9.5, 10.5] };
const loss = (p, y) => -Math.log(Math.min(1, Math.max(1e-4, y ? p : 1 - p)));
const pct = v => (v * 100).toFixed(0);
function report(name, L) {
  if (!L.length) { console.log(name.padEnd(22), 'sin casos'); return; }
  const avg = f => L.reduce((s, x) => s + f(x), 0) / L.length, B = Array.from({ length: 5 }, () => [0, 0, 0]);
  for (const x of L) { const b = B[Math.min(4, Math.floor(x.p * 5))]; b[0] += x.p; b[1] += x.y; b[2]++; }
  console.log(name.padEnd(22), `${L.length} casos · modelo ${avg(x => loss(x.p, x.y)).toFixed(4)} · media de la liga ${avg(x => loss(x.base, x.y)).toFixed(4)} ·`, B.filter(b => b[2] > 20).map(b => `${pct(b[0] / b[2])}→${pct(b[1] / b[2])} (${b[2]})`).join('  '));
}

async function main() {
  const team = {}, total = {}, player = {};
  const all = [];
  for (const lg of [...H.POOLS.men, ...H.POOLS.aus]) {
    const rows = (await Season.history(lg).catch(() => [])).filter(m => m.t?.length === 2 && m.t[0][4] + m.t[1][4] > 0 && m.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (rows.length >= 40) all.push(rows);
  }
  const dates = all.flat().map(m => m.date).sort(), cut = dates[Math.floor(dates.length * 0.55)];
  console.log(`${dates.length} partidos de ${all.length} competiciones; prueba desde ${String(cut).slice(0, 10)}`);
  for (const rows of all) rows.forEach((m, i) => {
    if (m.date < cut) return;
    const before = rows.slice(0, i), [h, a] = m.t.map(t => t[0]);
    for (const st of Object.keys(LINES)) {
      const P = S.TEAM[st], mu = S.teamMu(before, st, h, a), y = [P.of(m.t[0], m.t[1], m), P.of(m.t[1], m.t[0], m)];
      if (!mu) continue;
      const avg = before.reduce((s, x) => s + P.of(x.t[0], x.t[1], x) + P.of(x.t[1], x.t[0], x), 0) / before.length / 2;
      for (const l of LINES[st]) [mu.a, mu.b].forEach((v, k) => (team[st] ??= []).push({ p: T.overUnder(v, P.r, l).over, base: T.overUnder(avg, P.r, l).over, y: y[k] > l ? 1 : 0 }));
      for (const l of TOTALS[st] || []) (total[st] ??= []).push({ p: T.overUnder(mu.a + mu.b, P.rt, l).over, base: T.overUnder(2 * avg, P.rt, l).over, y: y[0] + y[1] > l ? 1 : 0 });
    }
    const starters = before.flatMap(x => (x.p || []).filter(p => p[3]));
    for (const st of Object.keys(S.PLAYER)) {
      const base = starters.filter(p => S.PLAYER[st].of(p)).length / (starters.length || 1);
      for (const x of (m.p || []).filter(p => p[3])) {
        const r = S.playerP(before, st, x[0], x[2], x[2] === h ? a : h);
        if (r) (player[st] ??= []).push({ p: r.p, base, y: S.PLAYER[st].of(x) ? 1 : 0 });
      }
    }
  });
  for (const [k, L] of Object.entries(team)) report(`${k} de un equipo`, L);
  for (const [k, L] of Object.entries(total)) report(`${k} del partido`, L);
  for (const [k, L] of Object.entries(player)) report(`jugador: ${k}`, L);
}
if (require.main === module) main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });

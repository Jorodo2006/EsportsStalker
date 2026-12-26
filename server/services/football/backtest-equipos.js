// Prueba de team-lines.js (córners, remates, a puerta, faltas y tarjetas de cada equipo y del partido) con los partidos guardados de esta
// temporada: cada uno se predice sólo con los anteriores. El primer 60 % es el ajuste y el resto la comprobación. Log-loss del modelo y
// de la media de la liga, calibración (lo que dice → lo que pasa) y total real y esperado. Un par de segundos por estadística:
//   docker compose exec football node services/football/backtest-equipos.js [corners|shots|sot|fouls|cards]
const H = require('./history');
const Season = require('./season');
const T = require('./totals');
const TL = require('./team-lines');

const TEAM = { shots: [7.5, 9.5, 11.5, 13.5, 15.5], sot: [2.5, 3.5, 4.5, 5.5, 6.5], corners: [2.5, 3.5, 4.5, 5.5, 6.5], fouls: [8.5, 10.5, 12.5, 14.5], cards: [0.5, 1.5, 2.5, 3.5] };
const MATCH = { shots: [19.5, 22.5, 25.5, 28.5], sot: [6.5, 7.5, 8.5, 9.5], corners: [7.5, 8.5, 9.5, 10.5, 11.5], fouls: [20.5, 23.5, 26.5], cards: [2.5, 3.5, 4.5, 5.5] };
const loss = a => a.length ? (a.reduce((s, [p, y]) => s - Math.log(Math.min(1, Math.max(1e-4, y ? p : 1 - p))), 0) / a.length).toFixed(4) : '–';
const calib = a => [0, 1, 2, 3, 4].map(b => a.filter(([p]) => Math.min(4, Math.floor(p * 5)) === b)).filter(z => z.length > 30)
  .map(z => [0, 1].map(i => Math.round(100 * z.reduce((s, x) => s + x[i], 0) / z.length)).join('→')).join(' ');

(async () => {
  const leagues = [];
  for (const lg of [...H.POOLS.men, ...H.POOLS.aus]) {
    const rows = TL.usable(await Season.history(lg)).filter(m => m.date);
    if (rows.length >= 40) leagues.push(rows);
  }
  const days = leagues.flat().map(m => m.date).sort(), cut = days[Math.floor(days.length * 0.6)];
  for (const stat of process.argv[2] ? [process.argv[2]] : Object.keys(TL.STATS)) {
    const S = TL.STATS[stat], part = () => ({ team: [], match: [], teamAvg: [], matchAvg: [] }), Q = { ajuste: part(), prueba: part() };
    let real = 0, exp = 0, n = 0;
    for (const rows of leagues) rows.forEach((m, i) => {
      const x = TL.expected(rows.slice(0, i), stat, m.t[0][0], m.t[1][0]);
      if (!x) return;
      const test = m.date >= cut, q = Q[test ? 'prueba' : 'ajuste'], y = m.t.map(S.of), sum = y[0] + y[1];
      if (test) { real += sum; exp += x.a + x.b; n++; }
      for (const l of TEAM[stat]) [x.a, x.b].forEach((mu, k) => { q.team.push([T.overUnder(mu, S.r, l).over, +(y[k] > l)]); q.teamAvg.push([T.overUnder(x.avg, S.r, l).over, +(y[k] > l)]); });
      for (const l of MATCH[stat]) { q.match.push([T.overUnder(x.a + x.b, S.rt, l).over, +(sum > l)]); q.matchAvg.push([T.overUnder(2 * x.avg, S.rt, l).over, +(sum > l)]); }
    });
    console.log(`\n${stat}: desde ${cut.slice(0, 10)}, ${n} partidos de prueba; total real ${(real / n).toFixed(2)}, esperado ${(exp / n).toFixed(2)}`);
    for (const [name, q] of Object.entries(Q)) console.log(`  ${name}: equipo ${loss(q.team)} (media de la liga ${loss(q.teamAvg)}), partido ${loss(q.match)} (${loss(q.matchAvg)})`);
    console.log(`  calibración en la prueba: equipo ${calib(Q.prueba.team)} | partido ${calib(Q.prueba.match)}`);
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

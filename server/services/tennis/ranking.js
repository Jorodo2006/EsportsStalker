'use strict';
// Rankings de Tenis → Jugadores hasta el 1000, con la foto de cada uno (fotos.js).
// - ATP: del 1 al 150, el oficial de ESPN (lo que da; su web y la de la ATP no dan más: la de la ATP responde 403). Del 151 al 1000,
//   aproximado: el ranking que tenía cada jugador en su último partido ATP o Challenger del último año (TennisMyLife, dataset
//   'challenger' de tml.js, que ya se descarga para las fichas y el motor). Faltan los que sólo juegan torneos ITF, que TennisMyLife
//   no trae, y puede haber dos con el mismo puesto de semanas distintas (approx lleva el día del torneo).
// - WTA: el oficial de la WTA hasta el 1000 (api.wtatennis.com, la misma API que points.js y matchstats.js; su robots.txt lo permite).
//   Los del top 150 de ESPN llevan además su id de ESPN, para abrir su ficha y su retrato.
const tml = require('./tml');
const fotos = require('./fotos');
const { flagOf, countryOf } = require('./flags');
const { cachedJSON } = require('../../shared/cached');

const MAX = 1000;
const WTA_PAGE = 100;
const getJSON = cachedJSON({ table: 'tennis.cache', saveEvery: 6 * 3600e3, label: 'WTA' });
const norm = fotos.norm;
const ymd = t => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
const dia = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

// ---------- Puro (pruebas en server/test/fotos-tenis.test.js) ----------

// El último ranking conocido de cada jugador en los partidos de desde `since` (AAAAMMDD): el de su partido más reciente
function lastRanks(rows, since) {
  const last = new Map();
  for (const m of rows) {
    const d = String(m.tourney_date || '');
    if (d < since) continue;
    for (const side of ['winner', 'loser']) {
      const name = m[`${side}_name`], rank = parseInt(m[`${side}_rank`], 10);
      if (!name || !(rank > 0)) continue;
      const k = norm(name), prev = last.get(k), num = Number(m.match_num) || 0;
      if (prev && (d < prev.date || (d === prev.date && num <= prev.num))) continue;
      last.set(k, { name, rank, points: parseInt(m[`${side}_rank_points`], 10) || 0, ioc: m[`${side}_ioc`] || '', date: d, num });
    }
  }
  return last;
}

// ATP: los de ESPN y, detrás, los aproximados que no estén ya y tengan un puesto por debajo del último de ESPN
function atpList(espn, last) {
  const seen = new Set(espn.map(p => norm(p.name)));
  const from = Math.max(0, ...espn.map(p => p.rank || 0));
  const tail = [...last.values()].filter(x => !seen.has(norm(x.name)) && x.rank > from && x.rank <= MAX)
    .sort((a, b) => a.rank - b.rank || b.date.localeCompare(a.date))
    .map(x => ({ rank: x.rank, previous: null, points: x.points, trend: '', id: x.name, name: x.name, short: '', flag: flagOf(x.ioc), country: countryOf(x.ioc), approx: dia(x.date), profile: 'challenger' }));
  return [...espn.map(p => ({ ...p, profile: 'atp' })), ...tail];
}

// WTA: la lista oficial, con el id de ESPN de las que están en su top 150 (movement: puestos ganados, positivo = sube)
function wtaList(rows, espn) {
  const byName = new Map(espn.map(p => [norm(p.name), p]));
  return rows.filter(r => r.ranking > 0 && r.ranking <= MAX && r.player?.fullName).sort((a, b) => a.ranking - b.ranking).map(r => {
    const e = byName.get(norm(r.player.fullName));
    const move = Number(r.movement) || 0;
    return {
      rank: r.ranking, previous: move ? r.ranking + move : r.ranking, points: r.points || 0, trend: '', id: e?.id || String(r.player.id),
      name: e?.name || r.player.fullName, short: e?.short || '', flag: e?.flag || flagOf(r.player.countryCode), country: e?.country || countryOf(r.player.countryCode),
      profile: e ? 'wta' : null
    };
  });
}

// ---------- Con red ----------

async function wtaRows() {
  const pages = await Promise.all(Array.from({ length: MAX / WTA_PAGE }, (_, i) =>
    getJSON(`https://api.wtatennis.com/tennis/players/ranked?page=${i}&pageSize=${WTA_PAGE}&type=rankSingles&sort=asc&metric=SINGLES`, 6 * 3600e3).catch(() => [])));
  return pages.flat();
}

// espn: el ranking de ESPN de ese circuito (ranks de index.js). Si una fuente falla, se queda lo de ESPN. Sin fotos: la United Cup
// (index.js) sólo mira de qué circuito es cada uno y su id de ESPN
async function listOf(tour, espn) {
  if (tour === 'wta') {
    const rows = await wtaRows();
    return rows.length ? wtaList(rows, espn) : espn.map(p => ({ ...p, profile: 'wta' }));
  }
  const d = await tml.dataset('challenger').catch(() => null);
  return d ? atpList(espn, lastRanks(d.rows, ymd(Date.now() - 365 * 864e5))) : espn.map(p => ({ ...p, profile: 'atp' }));
}

async function fullRanking(tour, espn) {
  const list = await listOf(tour, espn);
  const f = await fotos.conFotos(list.map(p => ({ tour, name: p.name, espnId: p.profile === 'atp' || p.profile === 'wta' ? p.id : null })));
  return list.map((p, i) => ({ ...p, ...f[i] }));
}

module.exports = { fullRanking, listOf, lastRanks, atpList, wtaList };

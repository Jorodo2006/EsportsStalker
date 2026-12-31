'use strict';
// Historial de los jugadores en todos los niveles, para el modelo de la ATP y la WTA (desde el 31-12-2026). Con sólo el circuito principal, de
// uno que sube de los Challenger o de los ITF no se sabía casi nada. Contarlos bajó la log-loss de 2025-2026 de 0,6101 a 0,5944 en la ATP y
// de 0,6033 a 0,5930 en la WTA, con los pesos ajustados sólo con 2022-2024 (docs/specs/09-tenis.md).
//   · Archivo de Jeff Sackmann (la misma copia que usa el motor de los Challenger, CC BY-NC-SA 4.0): Challenger con su previa, previas de la
//     ATP, ITF y, en mujeres, previas, WTA 125 e ITF. Acaba en junio de 2026.
//   · TennisMyLife (uso personal y no comercial): circuito principal, Challenger y previas de la ATP, al día.
// Son unos 200.000 partidos: no se guardan. Se recorren una vez, año a año, y queda en tennis.cache cómo estaba cada jugador al acabar un mes
// (la foto). Luego sólo se añaden los partidos de después, y la foto avanza sola cuando pasa el mes.
const M = require('./model');

const ARCHIVE = 'https://raw.githubusercontent.com/roblotlot/tennis-sackmann-archive/main';
const TML = 'https://stats.tennismylife.org/data';
const FROM = 2019; // desde 2022 salía peor: el Elo necesita unos años para asentarse
const ARCHIVE_END = 2026; // último año del archivo
const VERSION = 1; // súbela si cambia el cálculo de la foto o el Elo de model.js: se vuelve a preparar entera
const HIST_DAYS = 1100; // con los partidos a la mitad de peso cada 200 días, lo de antes no llega al 3 %
const MONTHS_BACK = 2; // los últimos meses no entran en la foto: TennisMyLife aún los corrige

// Los ficheros de cada año, del que manda al que menos: si un partido está en dos, cuenta el primero
const SOURCES = {
  atp: y => [
    { url: `${TML}/${y}.csv` },
    { url: `${TML}/${y}_challenger.csv`, low: true },
    ...(y >= 2020 ? [{ url: `${TML}/atp_quali/${y}_atp_quali.csv`, low: true }] : []),
    ...(y <= ARCHIVE_END ? [{ url: `${ARCHIVE}/atp/atp_matches_qual_chall_${y}.csv`, low: true }, { url: `${ARCHIVE}/atp/atp_matches_futures_${y}.csv`, low: true }] : [])
  ],
  wta: y => [
    { url: `${TML}/${y}_wta.csv` },
    ...(y <= ARCHIVE_END ? [{ url: `${ARCHIVE}/wta/wta_matches_qual_itf_${y}.csv`, low: true }] : [])
  ]
};

// Sólo lo que mira el modelo: con todas las columnas, un año de ITF no cabe en la memoria del servicio
const KEEP = ['tourney_id', 'surface', 'indoor', 'tourney_date', 'match_num', 'round', 'score', 'best_of', 'winner_name', 'winner_rank', 'winner_rank_points', 'winner_age',
  'loser_name', 'loser_rank', 'loser_rank_points', 'loser_age', 'w_ace', 'w_svpt', 'w_1stWon', 'w_2ndWon', 'l_ace', 'l_svpt', 'l_1stWon', 'l_2ndWon'];

function rowsOf(text) {
  const nl = text.indexOf('\n'), head = text.slice(0, nl).replace(/\r$/, '').split(',');
  if (!head.includes('winner_name')) throw new Error('el CSV no tiene el formato esperado');
  const at = KEEP.map(k => head.indexOf(k)), out = [];
  for (const l of text.slice(nl + 1).split(/\r?\n/)) {
    if (!l) continue;
    let c;
    if (!l.includes('"')) c = l.split(',');
    else { c = []; let cur = '', q = false; for (const ch of `${l},`) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } }
    const o = {};
    KEEP.forEach((k, i) => { o[k] = c[at[i]] ?? ''; });
    out.push(o);
  }
  return out;
}

// El mismo cruce en el mismo mes es el mismo partido: cada fuente numera los torneos a su manera. En el circuito principal no se quita ninguno
// (dos pueden cruzarse dos veces en un mes) y mandan sobre los demás, que van detrás
function mergeLevels(lists) {
  const seen = new Set(), out = [];
  for (const { rows, low } of lists) {
    for (const r of rows) {
      const k = `${M.norm(r.winner_name)}|${M.norm(r.loser_name)}|${String(r.tourney_date).slice(0, 6)}`;
      if (low && seen.has(k)) continue;
      seen.add(k); out.push(r);
    }
  }
  return out;
}

const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
// Hasta dónde llega la foto: el primer día del mes, MONTHS_BACK meses atrás
const cutOf = now => { const d = new Date(now); return ymd(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - MONTHS_BACK, 1))); };

// El estado de replay como JSON, y al revés. Los números van con los decimales que hacen falta: son miles de jugadores
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
function pack({ players, totals }, cut) {
  const day = M.daysOf(cut), out = {};
  for (const [k, p] of players) {
    out[k] = {
      e: r1(p.elo), n: p.n, l: p.last, p: p.pts, a: p.age, d: p.ageDay, s: Object.fromEntries(Object.entries(p.surf).map(([s, x]) => [s, [r1(x.elo), x.n]])), t: p.log,
      h: p.hist.filter(h => day - h.day <= HIST_DAYS).map(h => [h.day, h.surface[0], h.st, h.rt, r3(h.sw), r3(h.rw), ...(h.ae == null ? [] : [h.ac, r3(h.ae), h.aa, r3(h.ar)])])
    };
  }
  return { v: VERSION, cut, totals, players: out };
}
const SURF = { H: 'Hard', C: 'Clay', G: 'Grass' };
function unpack(j) {
  const players = new Map();
  for (const [k, p] of Object.entries(j.players)) {
    players.set(k, {
      elo: p.e, n: p.n, last: p.l, pts: p.p, age: p.a, ageDay: p.d, log: p.t || [], surf: Object.fromEntries(Object.entries(p.s).map(([s, [elo, n]]) => [s, { elo, n }])),
      hist: p.h.map(([day, s, st, rt, sw, rw, ac, ae, aa, ar]) => ({ day, surface: SURF[s], st, rt, sw, rw, ...(ae == null ? {} : { ac, ae, aa, ar }) }))
    });
  }
  return { players, totals: j.totals };
}

const between = (rows, from, to) => rows.filter(r => String(r.tourney_date) >= from && String(r.tourney_date) < to);

// fetchText(url): el CSV; load(key) y save(key, value): tennis.cache; pause: entre peticiones y entre meses (cada mes es un rato de CPU)
function createLevels({ fetchText, load, save, now = Date.now, pause = ms => new Promise(r => setTimeout(r, ms)), log = console.log }) {
  const keyOf = tour => `niveles:${tour}`;
  const ready = new Map(); // circuito → la fecha de su foto
  const building = new Map();

  // Avanza el estado mes a mes hasta cut, dejando sitio entre medias a las peticiones
  async function advance(tour, state, from, cut) {
    for (let y = +from.slice(0, 4); y <= +cut.slice(0, 4); y++) {
      if (`${y}0101` >= cut) break;
      const lists = [];
      for (const s of SOURCES[tour](y)) {
        const rows = rowsOf(await fetchText(s.url));
        lists.push({ rows: between(rows, from, cut), low: s.low });
        await pause(500);
      }
      const rows = mergeLevels(lists), months = new Map();
      for (const r of rows) { const k = String(r.tourney_date).slice(0, 6); if (!months.has(k)) months.set(k, []); months.get(k).push(r); }
      for (const k of [...months.keys()].sort()) { state = M.replay(months.get(k), null, M.paramsOf(tour, true), state); await pause(5); }
      // Lo que ya no pesa se suelta: cada partido repasa todo lo guardado de los dos jugadores
      const end = M.daysOf(`${y}1231`);
      for (const p of state?.players.values() ?? []) p.hist = p.hist.filter(h => end - h.day <= HIST_DAYS);
    }
    return state;
  }

  async function build(tour) {
    const cut = cutOf(now()), saved = await load(keyOf(tour)), ok = saved?.v === VERSION;
    if (ok && saved.cut >= cut) { ready.set(tour, saved.cut); return; }
    if (ok) ready.set(tour, saved.cut); // mientras avanza, la de antes sirve
    const t = Date.now(), state = await advance(tour, ok ? unpack(saved) : undefined, ok ? saved.cut : `${FROM}0101`, cut);
    await save(keyOf(tour), pack(state, cut));
    ready.set(tour, cut);
    log(`[tennis] historial de todos los niveles (${tour.toUpperCase()}) hasta ${cut}: ${state.players.size} jugadores, ${Math.round((Date.now() - t) / 1000)} s`);
  }

  // Prepara la foto o la adelanta si toca. No espera nadie por ella: mientras tanto el modelo usa sólo el circuito principal
  function prepare(tour) {
    if (!building.has(tour)) building.set(tour, build(tour).catch(e => console.error(`[tennis] historial de todos los niveles (${tour}):`, e.message)).finally(() => building.delete(tour)));
    return building.get(tour);
  }

  // El estado del modelo hoy: la foto más los partidos de después (rows: los de TennisMyLife que ya están en memoria, y la previa). null si aún no hay foto
  async function stateOf(tour, lists) {
    const cut = ready.get(tour);
    if (!cut) return null;
    const saved = await load(keyOf(tour));
    if (saved?.v !== VERSION) return null;
    const rows = mergeLevels(lists.map(l => ({ ...l, rows: between(l.rows, saved.cut, '99999999') })));
    return M.replay(rows, null, M.paramsOf(tour, true), unpack(saved));
  }
  return { prepare, stateOf, readyTo: tour => ready.get(tour) || null };
}

module.exports = { createLevels, mergeLevels, rowsOf, cutOf, pack, unpack, SOURCES, VERSION };

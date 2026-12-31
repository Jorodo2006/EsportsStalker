// tennis-svc: tenis ATP y WTA (individuales) de la API pública de ESPN: partidos de los torneos en juego con su
// marcador por sets, días en hora de España y rankings. Caché en memoria y en tennis.cache (por si ESPN no responde). La United Cup,
// que ESPN no trae, de LiveScore (unitedCup, más abajo).
const path = require('path');
const { start, fail } = require('../../shared/service');
const { paraServir } = require('../../shared/recorte');
const { migrate, query } = require('../../shared/db');
const { cachedJSON, warmEvery } = require('../../shared/cached');
const { bookParam } = require('../../shared/books');
const client = require('../../shared/client');
const tml = require('./tml');
const { photoOf } = require('./photos');
const { picksFor, playerLines, prepareLevels, isPick, CHALLENGER_FAMILIES } = require('./picks');
const { recorder } = require('./record');
const { ticketLegs, byMatch } = require('../../shared/ticket-lines');
const { withPoints } = require('./points');
const { matchStats } = require('./matchstats');
const ls = require('./livescore');
const ptl = require('./protennislive');
const { espnDoubles } = require('./doubles');
const { hits, queryOf } = require('../../shared/search');
const { decided } = require('./cruces');
const internal = require('../../shared/internal');
const fotos = require('./fotos');
const sofascore = require('./sofascore');
const { fullRanking, listOf } = require('./ranking');
const { playersIndex, assignCup, espnFromSearch, isEspn } = require('./united-cup');
const { tennisNews, newsKeyOf, KEY: NEWS_KEY } = require('./news');

const TOURS = { atp: 'ATP', wta: 'WTA' };

// Un administrador (fotos de los tenistas). El gateway pasa el usuario con su firma (shared/internal.js); sin sesión ya da 401 allí
function adminOf(req) {
  const id = req.headers['x-user-id'];
  const admin = req.headers['x-user-admin'] === '1' ? '1' : '0';
  if (!id || !internal.verify(id, admin, req.headers['x-user-sig'])) throw fail('Inicia sesión', 401);
  if (admin !== '1') throw fail('Sólo para administradores', 403);
  return id;
}
const site = t => `https://site.api.espn.com/apis/site/v2/sports/tennis/${t}`;
const core = t => `https://sports.core.api.espn.com/v2/sports/tennis/leagues/${t}`;
const HISTORY_TOURNAMENTS = 12; // cada torneo del historial cuesta dos peticiones a ESPN

// ---------- caché ----------
// En memoria y en tennis.cache, sirviendo lo caducado hace poco mientras se renueva (shared/cached.js). En la tabla, como mucho
// cada minuto: es sólo una copia por si ESPN no responde, no hace falta guardarla cada 20 s
const getJSON = cachedJSON({ table: 'tennis.cache', saveEvery: 60e3 });

// ---------- días en hora de España (igual que en basket) ----------
function tzOffset(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t;
}
const dayStart = ymd => { const [y, m, d] = ymd.split('-').map(Number); const g = Date.UTC(y, m - 1, d); return g - tzOffset(g); };
const madridDay = t => new Date(t + tzOffset(t)).toISOString().slice(0, 10);
const addDays = (ymd, n) => new Date(Date.UTC(...ymd.split('-').map((v, i) => +v - (i === 1 ? 1 : 0))) + n * 864e5).toISOString().slice(0, 10);
const ymd = s => s.replace(/-/g, '');
const valid = d => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) throw fail('Fecha no válida (AAAA-MM-DD)'); return d; };

// "Round 1" → "1.ª ronda", "Quarterfinals" → "Cuartos de final"… La última ronda de la previa ESPN la llama "Qualifying Final": sin
// traducirla pasaba por un partido del cuadro (el interruptor Previa no la ocultaba y se leían sus cuotas como si lo fuera)
function roundEs(r) {
  const s = String(r || '');
  const m = s.match(/^(Qualifying )?(\d)(?:st|nd|rd|th)? Round$|^(Qualifying )?Round (\d)$/i);
  if (m) return `${m[1] || m[3] ? 'Previa, ' : ''}${m[2] || m[4]}.ª ronda`;
  if (/^Qualifying Final$/i.test(s)) return 'Previa, ronda final';
  if (/^Qualifying\b/i.test(s)) return 'Previa';
  // "Group Stage" / "Round Robin": la fase de grupos de las Finals (ATP Finals, WTA Finals)
  return ({ 'round of 16': 'Octavos de final', quarterfinals: 'Cuartos de final', quarterfinal: 'Cuartos de final', semifinals: 'Semifinales', semifinal: 'Semifinales', final: 'Final', 'group stage': 'Fase de grupos', 'round robin': 'Fase de grupos' })[s.toLowerCase()] || s;
}

// "2nd Set" → "2.º set", "Final" → "Final"
const statusEs = s => String(s || '').replace(/^(\d)(?:st|nd|rd|th) Set$/i, '$1.º set').replace(/^Final$/i, 'Final').replace(/^Retired$/i, 'Retirada').replace(/^Walkover$/i, 'W.O.');

const player = (x, rankById) => {
  const a = x.athlete || {};
  const id = String(x.id || '');
  const last = String(a.displayName || '').split(' ').slice(1).join(' ') || a.displayName || '';
  return {
    id, name: a.displayName || '', short: a.shortName || '', flag: a.flag?.href || '', country: a.flag?.alt || '',
    seed: x.curatedRank?.current ?? null, rank: rankById[id]?.rank ?? null,
    sets: (x.linescores || []).map(l => Number(l.value)), setWins: (x.linescores || []).map(l => !!l.winner),
    tiebreaks: (x.linescores || []).map(l => (l.tiebreak != null ? Number(l.tiebreak) : null)),
    winner: !!x.winner,
    // Cómo lo llaman las casas: "Sinner J.", "J. Sinner", "Sinner"
    alt: [...new Set([last, a.shortName, last && a.displayName ? `${last} ${a.displayName[0]}` : null].filter(Boolean))]
  };
};

async function ranks(tour) {
  const j = await getJSON(`${site(tour)}/rankings`, 6 * 3600e3);
  const list = (j.rankings?.[0]?.ranks || []).map(r => ({
    rank: r.current, previous: r.previous, points: r.points, trend: r.trend || '',
    id: String(r.athlete?.id || ''), name: r.athlete?.displayName || '', short: r.athlete?.shortname || '', flag: r.athlete?.flag?.href || (typeof r.athlete?.flag === 'string' ? r.athlete.flag : ''), country: r.athlete?.flagAltText || r.athlete?.flag?.alt || r.athlete?.citizenshipCountry || ''
  }));
  return list;
}

// Partidos individuales de los torneos que salen en el marcador de ESPN (trae el torneo entero). 20 s: los puntos del juego sólo se
// enseñan si los juegos cuadran con los de ESPN, y con más caché desaparecerían un buen rato al acabar cada juego
// Los marcadores de unos días: traen a la vez individuales y dobles, así que los dobles (doubles.js) no cuestan peticiones nuevas
const boardsOf = (tour, days, ttl = 20e3) => Promise.all(days.map(d => getJSON(`${site(tour)}/scoreboard?dates=${d}`, ttl)));
async function matches(tour, days, ttl = 20e3) {
  const [rk, boards] = await Promise.all([ranks(tour).catch(() => []), boardsOf(tour, days, ttl)]);
  const rankById = Object.fromEntries(rk.map(r => [r.id, r]));
  const seen = new Set(), out = [];
  for (const j of boards) {
    for (const e of j.events || []) {
      for (const g of e.groupings || []) {
        if (!/singles/i.test(g.grouping?.slug || g.grouping?.displayName || '')) continue;
        for (const c of g.competitions || []) {
          if (seen.has(c.id) || (c.competitors || []).length !== 2) continue;
          seen.add(c.id);
          const st = c.status?.type?.state;
          const [a, b] = c.competitors.slice().sort((x, y) => (x.order || 0) - (y.order || 0)).map(x => player(x, rankById));
          out.push({
            id: `${tour}:${c.id}`, tour, tournament: e.name || '', tournamentId: e.id, major: !!e.major, date: c.date,
            state: st === 'in' ? 'in' : st === 'post' ? 'post' : 'pre', status: st === 'pre' ? '' : statusEs(c.status?.type?.detail),
            round: roundEs(c.round?.displayName), court: c.venue?.court || '', city: c.venue?.fullName || '',
            // ESPN da 5 sets a todos los partidos de la ATP: sólo son a cinco los Grand Slam masculinos
            bestOf: tour === 'atp' && e.major ? 5 : 3, note: c.notes?.[0]?.text || '', a, b
          });
        }
      }
    }
  }
  return out;
}

// Los dobles de unos días (de from a to, en hora de España): ATP y WTA de ESPN y los Challenger y los mixtos de la United Cup de
// LiveScore, de los mismos
// marcadores y días que los individuales (ninguna petición más). Aparte de /api/tennis/games a propósito (doubles.js explica por
// qué). Si una fuente falla, salen los de la otra
async function doublesBetween(from, to) {
  const a = dayStart(from), b = dayStart(addDays(to, 1));
  const days = []; for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) days.push(d);
  const fmt = { roundEs, statusEs };
  const lists = await Promise.all([
    ...Object.keys(TOURS).map(t => boardsOf(t, days.map(ymd)).then(bs => espnDoubles(bs, t, fmt)).catch(e => { console.error(`[tennis] dobles ${t}:`, e.message); return []; })),
    ls.challengerDoubles(days.map(ymd)).catch(e => { console.error('[tennis] dobles Challenger:', e.message); return []; }),
    ls.unitedCupDoubles(days.map(ymd)).catch(e => { console.error('[tennis] mixtos United Cup:', e.message); return []; })
  ]);
  return decided(lists.flat()).filter(m => { const t = new Date(m.date).getTime(); return t >= a && t < b; }).sort((x, y) => new Date(x.date) - new Date(y.date));
}
const doublesOn = day => doublesBetween(day, day);

// Los jugadores de los Challenger no tienen ficha de ESPN: sus rutas (circuito 'challenger') llevan su nombre en vez del id
// En la ATP y la WTA, un id que no es un número es el nombre de alguien que no está en ESPN (algún jugador de la United Cup, que sale
// de LiveScore): lo suyo sale de TennisMyLife por el nombre, como lo de los Challenger
const byName = (tour, id) => !!TOURS[tour] && !/^\d+$/.test(String(id || ''));
function playerName(v) {
  const n = String(v || '').trim();
  if (!n || n.length > 80 || /[<>{}\\/|]/.test(n)) throw fail('Jugador desconocido');
  return n;
}

// El próximo partido de un jugador de ESPN (sin empezar o en juego) en los próximos 7 días: de los mismos marcadores que la lista
async function nextMatchOf(tour, id) {
  const t = madridDay(Date.now());
  const list = await between(t, addDays(t, 6));
  return list.filter(m => m.tour === tour && (m.state === 'pre' || m.state === 'in') && (m.a.id === id || m.b.id === id))
    .sort((x, y) => (x.state === 'in' ? -1 : 0) - (y.state === 'in' ? -1 : 0) || new Date(x.date) - new Date(y.date))[0] ?? null;
}

// Los rankings de los dos circuitos (hasta el 1000) para saber de cuál es cada individual de la United Cup y el id de ESPN de cada
// jugador (united-cup.js). Cada 6 h, como los de Jugadores; mientras se renueva, el de antes
let cupIdx = { t: 0, v: null, running: null };
function cupIndex() {
  if (cupIdx.v && Date.now() - cupIdx.t < 6 * 3600e3) return Promise.resolve(cupIdx.v);
  cupIdx.running ??= (async () => {
    const r = {};
    for (const tour of Object.keys(TOURS)) {
      const espn = await ranks(tour).catch(() => []);
      r[tour] = await listOf(tour, espn).catch(() => espn.map(p => ({ ...p, profile: tour })));
    }
    cupIdx = { t: Date.now(), v: playersIndex(r), running: null };
    return cupIdx.v;
  })().finally(() => { cupIdx.running = null; });
  return cupIdx.v ? Promise.resolve(cupIdx.v) : cupIdx.running;
}

// El id de ESPN de un jugador de la United Cup que no está en su ranking de ESPN (Rune, n.º 406 en 2027), de su buscador: una vez por
// jugador (la respuesta se guarda 7 días); si falla, se vuelve a probar a la media hora
const espnIds = new Map();
function espnIdOf(tour, name) {
  const k = `${tour}|${name}`, had = espnIds.get(k);
  if (had && (had.ok || Date.now() - had.t < 30 * 60e3)) return had.p;
  const e = { t: Date.now(), ok: false, p: null };
  e.p = getJSON(`https://site.web.api.espn.com/apis/search/v2?region=es&lang=es&limit=10&query=${encodeURIComponent(name)}`, 7 * 864e5)
    .then(j => { e.ok = true; return espnFromSearch(j, tour, name); }).catch(() => null);
  espnIds.set(k, e);
  return e.p;
}

// La United Cup (LiveScore, desde el 31-12-2026 por decisión de Hugo: ESPN no la trae). Va con el resto del circuito, así que la ven
// la lista, las lecturas programadas de cuotas, las recomendaciones, la ficha del jugador y la resolución de apuestas. Un individual
// del que no se sabe el circuito no sale, y se dice una vez en el registro
const cupTold = new Set();
async function unitedCup(days) {
  const raw = await ls.unitedCup(days).catch(e => { console.error('[tennis] United Cup:', e.message); return []; });
  if (!raw.length) return [];
  const { list, skipped } = assignCup(raw, await cupIndex());
  for (const m of skipped) {
    const k = `${m.a.name} - ${m.b.name}`;
    if (!cupTold.has(k)) { cupTold.add(k); console.log(`[tennis] United Cup: no sé si ${k} es de la ATP o de la WTA, no sale`); }
  }
  const withEspn = async (tour, p) => (isEspn(p) ? p : { ...p, id: (await espnIdOf(tour, p.name)) || p.id });
  return Promise.all(list.map(async m => ({ ...m, a: await withEspn(m.tour, m.a), b: await withEspn(m.tour, m.b) })));
}

async function between(from, to) {
  const a = dayStart(from), b = dayStart(addDays(to, 1));
  const days = []; for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) days.push(ymd(d));
  const [lists, cup] = await Promise.all([
    Promise.all(Object.keys(TOURS).map(t => matches(t, days).catch(e => { console.error(`[tennis] ${t}:`, e.message); return []; }))),
    unitedCup(days)
  ]);
  const all = [...lists.flat(), ...cup];
  const list = decided(all).filter(m => { const t = new Date(m.date).getTime(); return t >= a && t < b; }).sort((x, y) => new Date(x.date) - new Date(y.date));
  return checkRivals(list, all, days);
}

// ESPN a veces pone a la rival equivocada en un cruce (en las WTA Finals de 2026 dio a Shnaider, la reserva, en lugar de
// Muchova, mientras LiveScore y las casas seguían con Muchova). Con eso el partido se queda sin cuotas ni recomendaciones,
// porque las casas no lo tienen. Si LiveScore tiene el partido a la misma hora con uno de los dos y otro rival, se pone el de
// LiveScore, con su ficha de ESPN. Sólo si ESPN la tiene en ese torneo (sale en otro partido): si no, lo normal es que sea el
// mismo jugador escrito de otra forma ("Shnaider" y "Shnayder") y no se toca. Se avisa en `fixed`
const keyOf = n => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]+/g, ' ').trim().split(/\s+/).pop();
const told = new Set(); // cada corrección se apunta en el registro una vez, no en cada consulta
async function checkRivals(list, all, days) {
  if (!list.some(m => m.state !== 'post')) return list;
  const ev = await ls.mainTour(days).catch(e => { console.error('[tennis] LiveScore (cruces):', e.message); return []; });
  if (!ev.length) return list;
  const fresh = p => ({ ...p, sets: [], setWins: [], tiebreaks: [], winner: false });
  return list.map(m => {
    // Los de LiveScore (la United Cup) ya son los de LiveScore
    if (m.state === 'post' || m.source) return m;
    const t = new Date(m.date).getTime(), ka = keyOf(m.a.name), kb = keyOf(m.b.name);
    for (const e of ev) {
      if (Math.abs(e.at - t) > 30 * 60e3) continue;
      const ea = keyOf(e.a), eb = keyOf(e.b);
      const keep = [ka, kb].filter(k => k === ea || k === eb);
      if (keep.length !== 1) continue;
      const side = keep[0] === ka ? 'b' : 'a', wrong = m[side];
      if (/^(tbd|por determinar)$/i.test(wrong.name)) continue;
      const k = keyOf(keep[0] === ea ? e.b : e.a);
      const known = all.find(x => x.tournamentId === m.tournamentId && (keyOf(x.a.name) === k || keyOf(x.b.name) === k));
      if (!known) continue;
      const right = fresh(keyOf(known.a.name) === k ? known.a : known.b);
      const note = `${m.id}: ESPN da a ${wrong.name} y LiveScore a ${right.name}; se usa LiveScore`;
      if (!told.has(note)) { told.add(note); console.log(`[tennis] ${note}`); }
      return { ...m, [side]: right, fixed: `ESPN daba a ${wrong.name}; LiveScore y las casas, a ${right.name}` };
    }
    return m;
  });
}

// Los Challenger sólo entran en las pantallas de partidos: el modelo, las recomendaciones y las fichas de jugador no tienen sus datos
// (su motor va aparte, servicio challenger)
// La previa de los Challenger sale de ProTennisLive (protennislive.js), que se lee por su cuenta cada pocos minutos: aquí sólo se
// junta lo que ya tiene. Va al panel del torneo de LiveScore si es el mismo ("Sydney, Australia" en los dos)
async function withChallengers(list, from, to) {
  const a = dayStart(from), b = dayStart(addDays(to, 1));
  const days = []; for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) days.push(ymd(d));
  const extra = (await ls.challengers(days).catch(e => { console.error('[tennis] Challenger:', e.message); return []; }))
    .filter(m => { const t = new Date(m.date).getTime(); return t >= a && t < b; });
  // Por la ciudad: ProTennisLive pone "Champaign, IL, U.S.A." y LiveScore "Champaign, USA"
  const city = n => String(n || '').split(',')[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const panel = new Map(extra.map(m => [city(m.tournament), m]));
  ptl.hint(extra.map(m => ({ tournament: m.tournament, tournamentId: m.tournamentId })));
  // Cómo entró cada uno al cuadro final, del de ProTennisLive (PR: ranking protegido, para el motor de los Challenger)
  const entered = p => { const entry = ptl.entryOf(p.tournament, p.name); return entry ? { ...p.player, entry } : p.player; };
  for (let i = 0; i < extra.length; i++) {
    const m = extra[i];
    extra[i] = { ...m, a: entered({ tournament: m.tournament, name: m.a.name, player: m.a }), b: entered({ tournament: m.tournament, name: m.b.name, player: m.b }) };
  }
  const quali = ptl.games(a, b).filter(q => !extra.some(m => sameMatch(m, q))).map(q => {
    const ls = panel.get(city(q.tournament));
    return ls ? { ...q, tournament: ls.tournament, tournamentId: ls.tournamentId } : q;
  });
  return [...list, ...extra, ...quali].sort((x, y) => new Date(x.date) - new Date(y.date));
}

// La previa de la ATP y la WTA que ESPN no trae, de LiveScore (ls.qualifying). Si ESPN ya tiene el partido (los dos apellidos),
// se queda el de ESPN, que tiene ranking y ficha. Va al panel del torneo de ESPN con una palabra del nombre en común que no sea
// genérica ("Paris Masters" y "Rolex Paris Masters"); si ESPN aún no lo tiene (la previa es antes del cuadro), con el de LiveScore
const GENERIC = new Set(['open', 'masters', 'master', 'tennis', 'championships', 'championship', 'international', 'internationals', 'cup',
  'atp', 'wta', 'tour', 'classic', 'trophy', 'grand', 'prix', 'de', 'di', 'the', 'of', 'by', 'and', 'ladies', 'mens', 'womens', 'qualification']);
const wordsOf = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2 && !GENERIC.has(w));
// El mismo jugador escrito de otra forma: ESPN "Inaki Montes-De La Torre" y LiveScore "Inaki Montes". Basta un apellido en común
// (sin el nombre de pila, que comparten muchos)
const surnames = n => wordsOf(n).slice(1);
const samePlayer = (x, y) => { const s = new Set(surnames(x)); return keyOf(x) === keyOf(y) || surnames(y).some(w => s.has(w)); };
const sameMatch = (m, q) => (samePlayer(m.a.name, q.a.name) && samePlayer(m.b.name, q.b.name)) || (samePlayer(m.a.name, q.b.name) && samePlayer(m.b.name, q.a.name));
async function withQualifying(list, from, to) {
  const a = dayStart(from), b = dayStart(addDays(to, 1));
  const days = []; for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) days.push(ymd(d));
  const extra = (await ls.qualifying(days).catch(e => { console.error('[tennis] Previa (LiveScore):', e.message); return []; }))
    .filter(m => { const t = new Date(m.date).getTime(); return t >= a && t < b; });
  if (!extra.length) return list;
  // Todo lo de ESPN de esos días (sale de la caché de matches), también los torneos que no tienen partidos este día
  const espn = (await Promise.all(Object.keys(TOURS).map(t => matches(t, days).catch(() => [])))).flat();
  const have = [...espn, ...list].filter(m => !m.level && !m.source);
  const add = [];
  for (const q of extra) {
    if (have.some(m => m.tour === q.tour && sameMatch(m, q))) continue;
    const w = wordsOf(q.tournament);
    const t = espn.find(m => m.tour === q.tour && wordsOf(m.tournament).some(x => w.includes(x)));
    add.push(t ? { ...q, tournament: t.tournament, tournamentId: t.tournamentId, major: t.major } : q);
  }
  return add.length ? [...list, ...add].sort((x, y) => new Date(x.date) - new Date(y.date)) : list;
}

// ---------- Ficha de un jugador ----------
// Las referencias de la API core vienen con http://
const secure = u => String(u || '').replace(/^http:/, 'https:');
const statsOf = j => Object.fromEntries((j?.splits?.categories || []).flatMap(c => c.stats || []).map(s => [s.name, s.value]));
const record = st => (st.singlesWon == null ? null : { won: st.singlesWon, lost: st.singlesLost ?? 0, titles: st.singlesTitles ?? 0, doublesTitles: st.doublesTitles ?? 0, prize: st.prize ?? 0 });

// "6-3 7-6(5)": entre paréntesis, los puntos del que pierde el desempate
const scoreFor = (me, rival) => me.sets.map((v, i) => {
  const a = me.tiebreaks[i], b = rival.tiebreaks[i];
  return `${v}-${rival.sets[i] ?? ''}${a != null && b != null ? `(${Math.min(a, b)})` : ''}`;
}).join(' ');

// ESPN sólo da referencias a cada partido, y pedirlas una a una serían decenas de peticiones:
// se pide el cuadro de cada torneo (con caché) y se buscan ahí sus partidos
async function history(tour, id) {
  const log = await getJSON(`${core(tour)}/athletes/${id}/eventlog?limit=50`, 3600e3);
  const wanted = new Map(); // referencia del torneo → ids de sus partidos
  for (const it of log?.events?.items || []) {
    const ref = secure(it.event?.$ref), comp = String(it.competition?.$ref || '').match(/competitions\/(\d+)/)?.[1];
    if (!it.played || !ref || !comp) continue;
    if (!wanted.has(ref) && wanted.size >= HISTORY_TOURNAMENTS) continue;
    if (!wanted.has(ref)) wanted.set(ref, new Set());
    wanted.get(ref).add(`${tour}:${comp}`);
  }
  const lists = await Promise.allSettled([...wanted].map(async ([ref, comps]) => {
    const ev = await getJSON(ref, 12 * 3600e3);
    // Un torneo terminado ya no cambia; el que está en juego, sí
    const over = new Date(ev.endDate || 0).getTime() < Date.now();
    return (await matches(tour, [ymd(String(ev.date).slice(0, 10))], over ? 6 * 3600e3 : 5 * 60e3)).filter(m => comps.has(m.id));
  }));
  const list = lists.flatMap(r => (r.status === 'fulfilled' ? r.value : [])).flatMap(m => {
    const me = m.a.id === id ? m.a : m.b.id === id ? m.b : null, rival = me === m.a ? m.b : m.a;
    if (!me || m.state !== 'post' || !rival.name) return []; // dobles, byes y partidos sin jugar no están en el cuadro individual
    return [{
      id: m.id, date: m.date, tournament: m.tournament, major: m.major, round: m.round, city: m.city, win: me.winner, score: scoreFor(me, rival),
      note: /^final$/i.test(m.status) ? '' : m.status, sets: me.sets.length, games: me.sets.reduce((t, v, i) => t + v + (rival.sets[i] || 0), 0),
      opponent: { id: rival.id, name: rival.name, flag: rival.flag, rank: rival.rank }
    }];
  }).sort((a, b) => new Date(b.date) - new Date(a.date));
  // La superficie de cada torneo, de TennisMyLife como la de la lista (ESPN no la da): una vez por torneo, y sin ella si no se sabe
  const key = x => `${x.tournament}|${x.city}`;
  const surfaces = new Map(await Promise.all([...new Map(list.map(x => [key(x), x])).values()].map(async x =>
    [key(x), await tml.tournamentSurface(tour, x.tournament, x.city).catch(() => null)])));
  return list.map(x => ({ ...x, surface: surfaces.get(key(x)) ?? null }));
}

async function profile(tour, id) {
  const year = new Date().getFullYear();
  const [a, career, season, last, list, rk] = await Promise.all([
    getJSON(`${core(tour)}/athletes/${id}?lang=es&region=es`, 6 * 3600e3),
    getJSON(`${core(tour)}/athletes/${id}/statistics`, 6 * 3600e3).catch(() => null),
    getJSON(`${core(tour)}/seasons/${year}/types/2/athletes/${id}/statistics`, 3600e3).catch(() => null),
    // En enero la temporada acaba de empezar: la anterior sigue dando contexto
    getJSON(`${core(tour)}/seasons/${year - 1}/types/2/athletes/${id}/statistics`, 24 * 3600e3).catch(() => null),
    history(tour, id).catch(e => { console.error('[tennis] historial:', e.message); return []; }),
    ranks(tour).catch(() => [])
  ]);
  const r = rk.find(x => x.id === id);
  // La de Jugadores (la subida, la de SofaScore o la quitada a mano) manda; si allí no tiene, la de ESPN por su id
  const photo = (await fotos.deFicha(tour, a.displayName || '').catch(() => null))
    || await photoOf(id, a.displayName || '').then(x => ({ photo: x.url, photoFrom: x.from }));
  return {
    id, tour, name: a.displayName || '', photo: photo.photo, photoFrom: photo.photoFrom,
    flag: r?.flag || '', country: r?.country || '', rank: r?.rank ?? null, previous: r?.previous ?? null, points: r?.points ?? null,
    age: a.age ?? null, birthDate: a.dateOfBirth || null, birthPlace: a.birthPlace?.summary || '', height: a.displayHeight || '', weight: a.displayWeight || '',
    hand: ({ RIGHT: 'Diestro', LEFT: 'Zurdo' })[a.hand?.type] || '', years: a.experience?.years ?? null, debut: a.debutYear ?? null, active: a.active !== false,
    year, season: record(statsOf(season)), lastSeason: record(statsOf(last)), career: record(statsOf(career)), matches: list
  };
}

// Recomendaciones de todos los partidos sin empezar de un día de la ATP y la WTA. Sin la previa: casi nadie la apuesta y el lector no la mira.
// Mirar todo el día cuesta: se guarda un minuto, y las pantallas que lo piden a la vez esperan al mismo cálculo
const boards = new Map();
// book: sólo con las cuotas de esa casa (filtro «Casa» de la pantalla Recomendaciones); la caché va por día y casa
// Los Challenger de un día con cuotas, con los mercados que calcula este modelo (CHALLENGER_FAMILIES): el ganador lo recomienda su
// motor aparte. El modelo con los datos de los Challenger (circuito 'challenger' de tml.js y paramsOf), también la previa
function challengerBoardOf(date, book = '') {
  const ck = `ch|${date}|${book}`;
  const hit = boards.get(ck);
  if (hit && Date.now() - hit.t < 60e3) return hit.v;
  const v = (async () => {
    const known = p => p.name && !/^(tbd|por determinar)$/i.test(p.name);
    const all = await withChallengers(await withQualifying(await between(date, date), date, date), date, date);
    const list = all.filter(m => m.level === 'challenger' && m.state === 'pre' && !String(m.id).startsWith('dbl:') && known(m.a) && known(m.b));
    const matches = [], noOdds = [];
    for (const m of list) {
      const r = await picksFor({ ...m, tour: 'challenger' }, { book, families: CHALLENGER_FAMILIES }).catch(e => { console.error('[tennis] Challenger, mercados:', m.id, e.message); return null; });
      if (r?.ready && r.picks.length) matches.push({ m, day: date, ...r });
      else if (r?.reason === 'noodds') noOdds.push({ id: m.id, date: m.date, a: m.a.name, b: m.b.name });
    }
    return { matches, noOdds };
  })();
  if (boards.size > 30) boards.clear();
  boards.set(ck, { t: Date.now(), v });
  v.catch(() => boards.delete(ck));
  return v;
}

function boardOf(date, book = '', every = false) {
  const ck = `${date}|${book}|${every}`;
  const hit = boards.get(ck);
  if (hit && Date.now() - hit.t < 60e3) return hit.v;
  const v = (async () => {
    // Sin los cruces que aún no tienen rival ("TBD"): no pueden tener cuotas
    const known = p => p.name && !/^(tbd|por determinar)$/i.test(p.name);
    const list = (await between(date, date)).filter(m => m.state === 'pre' && !/^previa/i.test(m.round) && known(m.a) && known(m.b));
    const matches = [], noOdds = [];
    for (const m of list) {
      const r = await picksFor(m, { book, every }).catch(e => { console.error('[tennis] recomendaciones:', m.id, e.message); return null; });
      if (r?.ready) matches.push({ m, day: date, ...r });
      else if (r?.reason === 'noodds') noOdds.push({ id: m.id, date: m.date, a: m.a.name, b: m.b.name });
    }
    return { matches, noOdds };
  })();
  if (boards.size > 30) boards.clear();
  boards.set(ck, { t: Date.now(), v });
  v.catch(() => boards.delete(ck));
  return v;
}

// Buscador: partidos de ayer a dentro de una semana (sin los Challenger, que salen aparte) y torneos de esos días
async function search(raw) {
  const q = queryOf(raw);
  if (!q) return { matches: [], competitions: [] };
  const t = madridDay(Date.now());
  const list = await between(addDays(t, -1), addDays(t, 7));
  const who = p => [p.name, p.short, ...(p.alt || [])];
  const score = m => m.a.sets.map((x, i) => `${x}-${m.b.sets[i] ?? 0}`).join(' ') || null;
  const matches = list.filter(m => hits(q, [...who(m.a), ...who(m.b)]) || hits(q, [m.tournament, m.city])).map(m => ({
    sport: 'tennis', id: m.id, home: m.a.name, away: m.b.name, league: m.tournament, stage: m.round, date: m.date, state: m.state,
    status: m.status, score: m.state === 'pre' ? null : score(m), team: hits(q, [...who(m.a), ...who(m.b)])
  }));
  const tours = new Map();
  for (const m of list) if (!tours.has(m.tournament) && hits(q, [m.tournament, m.city])) tours.set(m.tournament, m);
  const competitions = [...tours.values()].map(m => ({
    sport: 'tennis', id: m.tournamentId || m.tournament, name: m.tournament, sub: [TOURS[m.tour], m.city].filter(Boolean).join(' · '),
    next: list.filter(x => x.tournament === m.tournament && x.state !== 'post')[0]?.date || null
  }));
  return { matches, competitions };
}

const routes = [
  // Cómo va la lectura de la previa de los Challenger (ProTennisLive): sólo por la red de Docker, para comprobarla
  ['GET', '/internal/tennis/previa', () => ({ torneos: ptl.status(), peticiones: ptl.requests() })],
  ['GET', '/api/tennis/search', ({ query: q }) => search(q.q)],
  // Estadísticas de un partido (matchstats.js): de la web de la WTA o, ya acabado, de TennisMyLife. null si aún no hay
  ['GET', '/api/tennis/match-stats', ({ query: q }) => {
    if (!TOURS[q.tour] && q.tour !== 'challenger') throw fail('Circuito desconocido');
    const name = v => String(v || '').trim().slice(0, 80);
    if (!name(q.a) || !name(q.b)) throw fail('Faltan los jugadores');
    return matchStats({ tour: q.tour, date: valid(q.date), state: ['pre', 'in', 'post'].includes(q.state) ? q.state : 'post', a: name(q.a), b: name(q.b) });
  }],
  // Saque, resto, juegos y superficie (TennisMyLife). El id es el de ESPN: su nombre sirve para buscarlo en esos datos
  // Su partido a partido en TennisMyLife (la pestaña Líneas de la ficha): pública, como las estadísticas
  ['GET', '/api/tennis/gamelog/:tour/:id', async ({ params }) => {
    if (params.tour === 'challenger' || byName(params.tour, params.id)) return tml.playerGamelog(params.tour, playerName(params.id));
    if (!TOURS[params.tour] || !/^\d+$/.test(params.id)) throw fail('Jugador desconocido');
    const a = await getJSON(`${core(params.tour)}/athletes/${params.id}?lang=es&region=es`, 6 * 3600e3);
    return tml.playerGamelog(params.tour, a.displayName);
  }],
  // Su próximo partido y lo que el modelo espera de él, con sus líneas de las casas. Bajo /picks: el gateway la cierra sin cuenta
  ['GET', '/api/tennis/picks/player/:tour/:id', async ({ params }) => {
    if (!TOURS[params.tour] || !/^\d+$/.test(params.id)) throw fail('Jugador desconocido');
    const m = await nextMatchOf(params.tour, params.id);
    if (!m) return { next: null };
    const side = m.a.id === params.id ? 'a' : 'b';
    if (m.state !== 'pre') return { next: m, side, ready: false, reason: 'started' };
    return { next: m, ...(await playerLines(m, side)) };
  }],
  ['GET', '/api/tennis/stats/:tour/:id', async ({ params }) => {
    if (params.tour === 'challenger' || byName(params.tour, params.id)) return tml.playerStats(params.tour, playerName(params.id));
    if (!TOURS[params.tour] || !/^\d+$/.test(params.id)) throw fail('Jugador desconocido');
    const a = await getJSON(`${core(params.tour)}/athletes/${params.id}?lang=es&region=es`, 6 * 3600e3);
    return tml.playerStats(params.tour, a.displayName);
  }],
  ['GET', '/api/tennis/surface/:tour', ({ params, query: q }) => {
    if (!TOURS[params.tour] && params.tour !== 'challenger') throw fail('Circuito desconocido');
    return tml.tournamentSurface(params.tour, q.name, q.city);
  }],
  // Cara a cara de los últimos años (TennisMyLife), por los nombres: lo usa la pestaña Forma de los jugadores con lo de ESPN
  ['GET', '/api/tennis/h2h/:tour', ({ params, query: q }) => {
    if (!TOURS[params.tour] && params.tour !== 'challenger') throw fail('Circuito desconocido');
    return tml.headToHead(params.tour, playerName(q.a), playerName(q.b));
  }],
  ['GET', '/api/tennis/profile/:tour/:id', async ({ params }) => {
    // Uno de la ATP que no está en ESPN, como los de los Challenger (sus datos de TennisMyLife también traen sus partidos de la ATP)
    if (params.tour === 'challenger' || (params.tour === 'atp' && byName(params.tour, params.id))) {
      const p = await tml.challengerProfile(playerName(params.id));
      if (!p) throw fail('Sin datos de este jugador en TennisMyLife');
      // Su foto, la de Jugadores (los de los Challenger están en la lista de la ATP)
      const propia = await fotos.deFicha('atp', p.name).catch(() => null);
      // El de la United Cup es de la ATP (la ficha lo dice), aunque sus datos salgan de TennisMyLife
      return { ...p, ...(propia || {}), ...(params.tour === 'atp' ? { tour: 'atp' } : {}) };
    }
    if (byName(params.tour, params.id)) throw fail('ESPN no tiene la ficha de esta jugadora');
    if (!TOURS[params.tour] || !/^\d+$/.test(params.id)) throw fail('Jugador desconocido');
    return profile(params.tour, params.id);
  }],
  // Recomendaciones de un partido, y las de todos los partidos de un día que tienen cuotas leídas (board)
  ['GET', '/api/tennis/picks', async ({ query: q }) => {
    const m = (await between(valid(q.date), valid(q.date))).find(x => x.id === q.id);
    if (!m) throw fail('Partido no encontrado');
    return picksFor(m);
  }],
  // Valorar una combinada: las selecciones de un ticket que no están en el tablero, calculadas con la cuota del ticket si no se ha leído
  // esa línea (shared/ticket-lines.js). Devuelve todas las líneas de esos partidos, en la forma del tablero
  ['POST', '/api/tennis/picks/price', async ({ body }) => {
    const matches = [];
    for (const g of byMatch(ticketLegs(body))) {
      const m = (await between(g.date, g.date)).find(x => x.id === g.match);
      if (!m) continue;
      const r = await picksFor(m, { every: true, extra: g.extra }).catch(e => { console.error('[tennis] ticket:', m.id, e.message); return null; });
      if (r?.ready) matches.push({ m, day: g.date, ...r });
    }
    return { matches, noOdds: [] };
  }],
  // tour=challenger: los Challenger, sólo sets, total de juegos y hándicap (challengerBoardOf)
  ['GET', '/api/tennis/picks/board', ({ query: q }) => (q.tour === 'challenger' ? challengerBoardOf(valid(q.date), bookParam(q.book)) : boardOf(valid(q.date), bookParam(q.book), q.all === '1'))],
  ['GET', '/api/tennis/games', async ({ query: q }) => withPoints(await withChallengers(await withQualifying(await between(valid(q.date), valid(q.date)), q.date, q.date), q.date, q.date))],
  // Noticias de unos tenistas (news.js), por su clave (id de ESPN o n:<nombre>): ?teams=3782,n:jesus-martinez (los dos de un partido o los de un día)
  ['GET', '/api/tennis/news', ({ query: q }) => news.newsFor(String(q.teams || '').split(',').filter(x => NEWS_KEY.test(x)).slice(0, 40))],
  // Los dobles del día (doubles.js): sólo para la lista, la ficha, las cuotas a mano y la resolución de sus apuestas
  ['GET', '/api/tennis/doubles', ({ query: q }) => doublesOn(valid(q.date))],
  ['GET', '/api/tennis/days', async ({ query: q }) => {
    const from = valid(q.from), n = Math.min(21, Math.max(1, Number(q.n) || 7));
    const to = addDays(from, n - 1);
    const [list, pairs] = await Promise.all([withChallengers(await withQualifying(await between(from, to), from, to), from, to), doublesBetween(from, to)]);
    const out = {};
    // Los dobles, aparte: la tira de días los suma sólo con su interruptor encendido, y el resto (el próximo día con partidos, el
    // deporte con más partidos de la primera visita) cuenta como antes
    for (let i = 0; i < n; i++) out[addDays(from, i)] = { total: 0, live: 0, doubles: 0, doublesLive: 0 };
    for (const m of list) { const d = out[madridDay(new Date(m.date).getTime())]; if (d) { d.total++; if (m.state === 'in') d.live++; } }
    for (const m of pairs) { const d = out[madridDay(new Date(m.date).getTime())]; if (d) { d.doubles++; if (m.state === 'in') d.doublesLive++; } }
    return out;
  }],
  ['GET', '/api/tennis/live', async () => { const t = madridDay(Date.now()), y = addDays(t, -1); return withPoints((await withChallengers(await withQualifying(await between(y, t), y, t), y, t)).filter(m => m.state === 'in')); }],
  // Hasta el 1000 y con la foto de cada uno (ranking.js, fotos.js)
  ['GET', '/api/tennis/rankings/:tour', async ({ params }) => {
    if (!TOURS[params.tour]) throw fail('Circuito desconocido');
    return fullRanking(params.tour, await ranks(params.tour).catch(() => []));
  }],
  // Fotos de los tenistas (fotos.js): la subida y la de SofaScore, sin su fondo blanco (shared/recorte.js); subirla o quitarla, sólo un administrador
  ['GET', '/api/tennis/foto/:clave', async ({ params, res }) => {
    const r = await fotos.imagen(params.clave);
    if (!r) throw fail('Sin foto', 404);
    const { buf, mime } = await paraServir(r.imagen, r.mime);
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=604800, immutable' });
    res.end(buf);
  }],
  // Las fotos de una lista de jugadores (los partidos del día, los Challenger, las apuestas): { 'atp|Nombre': url, '' si no hay o null si se está buscando }. Las que
  // aún no se conocen se buscan por detrás (fotos.js) y salen al volver a preguntar; con id de ESPN, la interfaz pone su retrato mientras
  ['POST', '/api/tennis/fotos', async ({ body }) => {
    const list = (Array.isArray(body && body.players) ? body.players : []).slice(0, 200)
      .map(p => ({ tour: p && p.tour === 'wta' ? 'wta' : 'atp', name: String((p && p.name) || '').trim().slice(0, 80), espnId: /^\d+$/.test(String((p && p.id) || '')) ? String(p.id) : '' }))
      .filter(p => p.name && !p.name.includes('/')); // los dobles no
    const r = await fotos.conFotos(list);
    return Object.fromEntries(r.map((x, i) => [`${list[i].tour}|${list[i].name}`, x.photo || (x.buscando ? null : '')]));
  }],
  ['GET', '/api/tennis/foto-de', ({ query: q }) => fotos.fotoDe(q.tour, String(q.name || '').slice(0, 80), q.id)],
  ['PUT', '/api/tennis/foto', ({ req, body }) => fotos.subir(body || {}, adminOf(req))],
  ['DELETE', '/api/tennis/foto', ({ req, body }) => fotos.quitar(body || {}, adminOf(req))],
  // Fotos de SofaScore (sofascore.js): lo que pega un administrador del marcador, o el enlace de un jugador suelto
  ['POST', '/api/tennis/fotos/sofascore', async ({ req, body }) => {
    const por = adminOf(req);
    const rankings = {};
    for (const tour of Object.keys(TOURS)) rankings[tour] = await fullRanking(tour, await ranks(tour).catch(() => []));
    return sofascore.importar(body?.texto, rankings, por);
  }],
  ['GET', '/api/tennis/fotos/sofascore', ({ req }) => { adminOf(req); return sofascore.estadoImportacion(); }],
  ['PUT', '/api/tennis/foto/sofascore', ({ req, body }) => sofascore.porEnlace(body || {}, adminOf(req))]
];

// Los tenistas de los partidos de ayer a dentro de 7 días, para unir a ellos las noticias (news.js): las bajas de un torneo se anuncian
// días antes. De ayer a mañana, con los Challenger y las previas (lo que ya está en caché); de pasado mañana en adelante, los
// marcadores de ESPN, guardados media hora, y la United Cup (de LiveScore), una vez cada 6 h: así casi no se pide más a LiveScore.
// Sin los dobles. Se guarda 10 min: los RSS se leen cada 2
let playersMemo = { t: 0, v: [] }, cupLater = { t: 0, v: [] };
async function upcomingPlayers() {
  if (Date.now() - playersMemo.t < 10 * 60e3) return playersMemo.v;
  const t = madridDay(Date.now()), y = addDays(t, -1), m = addDays(t, 1);
  const far = []; for (let d = addDays(t, 2); d <= addDays(t, 7); d = addDays(d, 1)) far.push(ymd(d));
  const [near, later] = await Promise.all([
    withChallengers(await withQualifying(await between(y, m), y, m), y, m),
    Promise.all(Object.keys(TOURS).map(tour => matches(tour, far, 30 * 60e3).catch(() => []))).then(l => l.flat())
  ]);
  if (Date.now() - cupLater.t > 6 * 3600e3) cupLater = { t: Date.now(), v: await unitedCup(far).catch(() => cupLater.v) };
  const seen = new Set(), v = [];
  for (const g of [...near, ...later, ...cupLater.v]) {
    if (g.state === 'post' || g.doubles) continue;
    for (const p of [g.a, g.b]) {
      const key = p?.name && !p.players ? newsKeyOf(p) : '';
      if (!key || seen.has(key)) continue;
      seen.add(key);
      v.push({ key, name: p.name, match: { id: g.id, date: g.date } });
    }
  }
  playersMemo = { t: Date.now(), v };
  return v;
}
const news = tennisNews({ upcoming: upcomingPlayers });

// Partidos de ayer a mañana (con los Challenger) y los puntos de los que están en juego, siempre preparados (shared/cached.js)
warmEvery('tennis', 4 * 60e3, async () => {
  const t = madridDay(Date.now());
  const list = await withChallengers(await between(addDays(t, -1), addDays(t, 1)), addDays(t, -1), addDays(t, 1));
  await withPoints(list.filter(m => m.state === 'in'));
});
// El historial de todos los niveles (niveles.js): se prepara la primera vez y avanza al pasar el mes
warmEvery('tennis-niveles', 12 * 3600e3, prepareLevels, 20e3);
// Las líneas de las próximas 48 h, para medir el modelo (record.js). La previa de la ATP y la WTA no, que no se recomienda
const lines = recorder({
  matches: async () => {
    const t = madridDay(Date.now()), to = addDays(t, 2), known = p => p?.name && !/^(tbd|por determinar)$/i.test(p.name);
    const list = await withChallengers(await withQualifying(await between(t, to), t, to), t, to);
    return list.filter(m => !String(m.id).startsWith('dbl:') && known(m.a) && known(m.b) && (m.level === 'challenger' || !/^previa/i.test(m.round)));
  },
  picks: m => (m.level === 'challenger' ? picksFor({ ...m, tour: 'challenger' }, { every: true, families: CHALLENGER_FAMILIES }) : picksFor(m, { every: true })),
  isPick,
  send: list => client.call('bets', 'POST', '/internal/predictions', { list })
});
// Los dos rankings, cada 6 h: así se buscan solas las fotos que falten aunque nadie abra Jugadores (fotos.js, poco a poco)
warmEvery('tennis-ranking', 6 * 3600e3, async () => {
  for (const tour of Object.keys(TOURS)) await fullRanking(tour, await ranks(tour).catch(() => []));
}, 90e3);

migrate('tennis', path.join(__dirname, 'migrations'))
  .then(() => query(`DELETE FROM tennis.cache WHERE t < now() - interval '7 days' AND key NOT LIKE 'niveles:%'`))
  .then(() => start({ name: 'tennis', port: Number(process.env.PORT) || 4005, routes, health: async () => (await query('SELECT 1'), true) }))
  .then(() => ptl.start())
  .then(() => news.start())
  .then(() => lines.start())
  .catch(e => { console.error(e); process.exit(1); });

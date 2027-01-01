// Lecturas de cuotas programadas: cada minuto mira qué partidos empiezan pronto y crea un trabajo para el lector
// de Docker si le toca según lo que falte para el partido (everyMinutes). El lector los hace de uno en uno.
const { tipOf } = require('../../shared/tip');
const { query } = require('../../shared/db');
const client = require('../../shared/client');
const bridge = require('./bridge');
const faltan = require('./faltan');
const { fill, lateness } = require('./cola');

const TICK = 60e3;
const FAR_HOURS = 48; // hasta dónde llegan las lecturas espaciadas
// El tenis, el fútbol y la MMA tienen decenas de partidos al día: de cerca sólo las últimas 3 horas. De lejos, hasta 48 h,
// para que se vean las cuotas de mañana (antes sólo 24 h, y se echaban en falta); lo que falta más de un día, cada 8 horas
const TENNIS_NEAR_HOURS = 3;
const TENNIS_FAR_HOURS = 48;
const CROWDED_DAY_AFTER_MINUTES = 8 * 60;
const CROWDED = ['tennis', 'football', 'mma'];
const clamp = (v, lo, hi, def) => Math.min(hi, Math.max(lo, Number(v) || def));
const TBD = /^(tbd|tba|por determinar)$/i;
// CS2, Valorant y Dota 2 (Liquipedia, servicio esports). Desde el 10-12-2026 se leen solos, pero sólo los partidos de los torneos
// principales (MAIN): la página de Liquipedia trae decenas al día y las casas pueden bloquear. El resto, a mano («Actualizar cuotas»)
const PEDIA_GAMES = ['cs2', 'valorant', 'dota2'];
const MAIN = {
  cs2: /\bmajor\b|\bblast\b|\biem\b|intel extreme|esl pro league|\bpgl\b|esports world cup|\bewc\b|starladder|fissure|thunderpick world|betboom dacha|perfect world/i,
  valorant: /\bvct\b|champions tour|\bmasters\b|\bchampions\b|esports world cup|\bewc\b/i,
  dota2: /the international|dreamleague|esports world cup|\bewc\b|riyadh|esl one|\bpgl\b|blast slam|fissure|betboom dacha/i
};
const isMain = (game, league) => !!MAIN[game] && MAIN[game].test(String(league || ''));

let last = { at: null, matches: [], far: 0, error: null };

// Reparte por turnos entre deportes (cada uno ya ordenado por inicio): si no, las decenas de partidos de tenis
// que empiezan antes llenan la cola y el baloncesto, que suele jugarse de noche, no llega a entrar. Los Challenger
// van en su propio turno (turn), aparte del resto del tenis
function byTurns(list) {
  const groups = new Map();
  for (const m of list) { const g = m.turn || m.sport || 'lol'; groups.set(g, [...(groups.get(g) || []), m]); }
  const out = [];
  for (let i = 0; out.length < list.length; i++) for (const g of groups.values()) if (g[i]) out.push(g[i]);
  return out;
}

const hoursLeft = m => (new Date(m.start).getTime() - Date.now()) / 3600e3;
// CS2, Valorant y Dota 2 también son decenas de partidos al día: se leen como el tenis, el fútbol y la MMA
const crowded = m => CROWDED.includes(m.sport) || PEDIA_GAMES.includes(m.game);
const isNear = (m, hours) => hoursLeft(m) <= (crowded(m) ? Math.min(hours, TENNIS_NEAR_HOURS) : hours);

// Cada cuántos minutos se lee un partido: lo cercano cada X min (ajuste), lo lejano cada hora o cada 3 horas.
// El tenis, el fútbol y la MMA lejanos, cada 3 horas en el último día y cada 8 a más de un día: con una hora, sus partidos solos
// llenarían las ~60 lecturas por hora del lector (una tarda casi un minuto), y leer mucho lo de pasado mañana no aporta
function everyMinutes(m, minutes, hours) {
  if (isNear(m, hours)) return minutes;
  if (crowded(m) && hoursLeft(m) > 24) return Math.max(minutes, CROWDED_DAY_AFTER_MINUTES);
  return Math.max(minutes, hoursLeft(m) <= 24 && !crowded(m) ? 60 : 180);
}

// Días de España entre ahora y `until`, los dos incluidos
const day = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
function daysUntil(until) {
  const days = new Set([day(until)]);
  for (let t = Date.now(); t < until; t += 864e5) days.add(day(t));
  return [...days];
}

// Partidos sin empezar con los dos equipos conocidos que empiezan antes de `hours` horas
async function upcoming(hours) {
  const until = Date.now() + hours * 3600e3;
  const events = [];
  let page = await client.call('esports', 'GET', '/api/esports/schedule');
  events.push(...page.events);
  // La primera página puede quedarse corta si hay muchos partidos: una más hacia delante
  const latest = Math.max(0, ...page.events.map(e => new Date(e.startTime).getTime()));
  if (latest < until && page.newer) {
    page = await client.call('esports', 'GET', `/api/esports/schedule?pageToken=${encodeURIComponent(page.newer)}`);
    events.push(...page.events);
  }
  const seen = new Set();
  return events.filter(e => {
    const t = new Date(e.startTime).getTime();
    const [a, b] = e.teams || [];
    if (e.state !== 'unstarted' || !(t >= Date.now() && t <= until) || !a?.name || !b?.name) return false;
    if (TBD.test(a.name) || TBD.test(b.name) || seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  }).map(e => ({ id: e.id, league: e.league, start: e.startTime, a: { name: e.teams[0].name, code: e.teams[0].code }, b: { name: e.teams[1].name, code: e.teams[1].code } }));
}

// CS2, Valorant y Dota 2: los partidos sin empezar de los torneos principales (all: todos, para emparejar los de Bet365 por OddsPapi,
// que no cuesta lecturas del lector). Llevan el juego (game), que va en la clave del partido (bridge.keyOf)
async function upcomingPedia(hours, all = false) {
  const until = Date.now() + hours * 3600e3;
  const lists = await Promise.all(PEDIA_GAMES.map(g => client.call('esports', 'GET', `/api/esports/schedule?game=${g}&lento=1`)
    .then(r => r.events || []).catch(e => { console.error(`Programador (${g}):`, e.message); return []; })));
  const seen = new Set();
  return lists.flat().filter(e => {
    const t = new Date(e.startTime).getTime();
    const [a, b] = e.teams || [];
    if (e.state !== 'unstarted' || !(t >= Date.now() && t <= until) || !a?.name || !b?.name) return false;
    if (TBD.test(a.name) || TBD.test(b.name) || seen.has(e.id) || !(all || isMain(e.game, e.league))) return false;
    seen.add(e.id);
    return true;
  }).map(e => ({ id: e.id, league: e.league, start: e.startTime, game: e.game, turn: e.game, a: { name: e.teams[0].name, code: e.teams[0].code }, b: { name: e.teams[1].name, code: e.teams[1].code } }));
}

// Los cuatro juegos de esports juntos, para Bet365 por OddsPapi (oddspapi-sync.js): LoL lleva game 'lol', que no va en la clave
async function upcomingEsports(hours) {
  const [lol, pedia] = await Promise.all([upcoming(hours).catch(() => []), upcomingPedia(hours, true).catch(() => [])]);
  return [...lol.map(m => ({ ...m, game: 'lol' })), ...pedia];
}

// Baloncesto: partidos sin empezar que empiezan antes de `hours` horas.
// El partido va como visitante (a) contra local (b), igual que en la app
async function upcomingBasket(hours) {
  const until = Date.now() + hours * 3600e3;
  const days = daysUntil(until);
  const games = (await Promise.all(days.map(d => client.call('basket', 'GET', `/api/basket/games?date=${d}`).catch(() => [])))).flat();
  const team = s => ({ name: s.name, code: s.abbr || '', alt: s.alt || [] });
  return games.filter(g => { const t = new Date(tipOf(g)).getTime(); return g.state === 'pre' && t >= Date.now() && t <= until && g.home?.name && g.away?.name; })
    .map(g => ({ id: g.id, league: g.league, start: tipOf(g), sport: 'basket', a: team(g.away), b: team(g.home) }));
}

// Partidos de tenis sin empezar con los dos jugadores conocidos que empiezan antes de `hours` horas o empezaban hace menos de
// `lateHours` (las horas de los Challenger, de LiveScore, son aproximadas)
async function tennisGames(hours, lateHours = 0) {
  const now = Date.now(), until = now + hours * 3600e3, from = now - lateHours * 3600e3;
  const days = [...new Set([...daysUntil(until), day(from)])];
  const games = (await Promise.all(days.map(d => client.call('tennis', 'GET', `/api/tennis/games?date=${d}`).catch(() => [])))).flat();
  const seen = new Set();
  return games.filter(g => {
    const t = new Date(g.date).getTime();
    if (g.state !== 'pre' || !(t >= from && t <= until) || !g.a?.name || !g.b?.name || TBD.test(g.a.name) || TBD.test(g.b.name) || seen.has(g.id)) return false;
    seen.add(g.id);
    return true;
  });
}
const tennisMatch = g => { const p = x => ({ name: x.name, code: '', alt: x.alt || [] }); return { id: g.id, league: g.tournament, start: g.date, sport: 'tennis', a: p(g.a), b: p(g.b) }; };

// Tenis: sólo los del cuadro final (no la previa) y sin los Challenger: son decenas al día, y leer de más puede hacer que las casas bloqueen
async function upcomingTennis(hours) {
  return (await tennisGames(hours)).filter(g => !/^previa/i.test(g.round) && g.level !== 'challenger').map(tennisMatch);
}

// Bet365 por OddsPapi (oddspapi-sync.js): todo el tenis individual (cuadro final, previa y Challenger), para emparejar todo lo que
// traen los torneos que lee. No cuesta lecturas del lector: es sólo con qué partido de la app va cada uno
async function upcomingTennisAll(hours) {
  return (await tennisGames(hours, CH_LATE_HOURS)).map(tennisMatch);
}

// Challenger: decenas al día, así que no se leen como el resto del tenis (cada pocos minutos), sino dos veces: una hasta
// 12 h antes (la cuota de la mañana, para buscar valor) y la de cierre, a 20 min de la hora prevista. Si a esa hora sigue
// sin empezar (las horas de LiveScore son aproximadas), otra cada 40 min, hasta 5 h después: la última antes de empezar
// es la de cierre. Unas 2 o 3 por partido, 50-75 al día de las ~2.400 que puede hacer el lector. Con ellas, el motor de
// los Challenger (servicio challenger, /api/challenger/comparar) mide si gana a la casa. Cuadro final y previa: hasta el 2-12-2026 sólo
// el cuadro final, y la previa, que entra en las recomendaciones desde el 23-11 y Winamax la da entera, salía siempre sin cuotas.
// Con ella, el fin de semana y el lunes son hasta el doble de lecturas, lejos todavía de lo que puede el lector
const CH_EARLY_HOURS = 12;
const CH_CLOSE_MINUTES = 20;
const CH_LATE_EVERY = 40;
const CH_LATE_HOURS = 5;
const challengerClose = m => hoursLeft(m) * 60 <= CH_CLOSE_MINUTES;
const challengerEvery = m => (challengerClose(m) ? CH_LATE_EVERY : 24 * 60);

async function upcomingChallenger() {
  const now = Date.now();
  const days = [...new Set([...daysUntil(now + CH_EARLY_HOURS * 3600e3), day(now - CH_LATE_HOURS * 3600e3)])];
  const games = (await Promise.all(days.map(d => client.call('tennis', 'GET', `/api/tennis/games?date=${d}`).catch(() => [])))).flat();
  const p = x => ({ name: x.name, code: '', alt: x.alt || [] });
  const seen = new Set();
  return games.filter(g => {
    const t = new Date(g.date).getTime();
    if (g.level !== 'challenger' || g.state !== 'pre' || !g.a?.name || !g.b?.name || TBD.test(g.a.name) || TBD.test(g.b.name) || seen.has(g.id)) return false;
    seen.add(g.id);
    return t <= now + CH_EARLY_HOURS * 3600e3 && t >= now - CH_LATE_HOURS * 3600e3;
  }).map(g => ({ id: g.id, league: g.tournament, start: g.date, sport: 'tennis', turn: 'challenger', a: p(g.a), b: p(g.b) }))
    .sort((x, y) => new Date(x.start) - new Date(y.start));
}

// Fútbol: local (a) contra visitante (b), como en la app. Sin los aplazados. Los otros nombres de ESPN ayudan a encontrarlo
// en las casas ("UE Tavernes"), pero no la abreviatura: "VAL" está dentro de "Valladolid". Los filiales de ESPN ("Real
// Sociedad II") en las casas son "Real Sociedad B"
const BIG_NATIONS = /^(españa|francia|inglaterra|alemania|italia|portugal|países bajos|bélgica|croacia|argentina|brasil|uruguay|colombia|méxico|estados unidos|marruecos|japón)$/i;

async function upcomingFootball(hours) {
  const until = Date.now() + hours * 3600e3;
  const days = daysUntil(until);
  const games = (await Promise.all(days.map(d => client.call('football', 'GET', `/api/football/games?date=${d}`).catch(() => [])))).flat();
  const team = s => ({
    name: s.name, code: '',
    alt: [...new Set([...(/\sII$/.test(s.name) ? [s.name.replace(/\sII$/, ' B')] : []), ...(s.alts || []).filter(x => x && x !== s.name && x !== s.abbr)])]
  });
  return games.filter(g => { const t = new Date(g.date).getTime(); return g.state === 'pre' && !g.off && t >= Date.now() && t <= until && g.home?.name && g.away?.name; })
    // En un parón hay decenas de amistosos (Fiyi, Islas Cook…) que las casas casi no tienen: sólo se leen solos los de
    // selecciones grandes; el resto, a mano desde su pestaña de cuotas
    .filter(g => g.league !== 'amistosos' || BIG_NATIONS.test(g.home.name) || BIG_NATIONS.test(g.away.name))
    .map(g => ({ id: g.id, league: g.league, start: g.date, sport: 'football', a: team(g.home), b: team(g.away) }));
}

// MMA: UFC, PFL y WOW. A es el luchador de la esquina roja (el primero del cartel). Los combates anulados no se leen
async function upcomingMma(hours) {
  const until = Date.now() + hours * 3600e3;
  const games = (await Promise.all(daysUntil(until).map(d => client.call('mma', 'GET', `/api/mma/games?date=${d}`).catch(() => [])))).flat();
  const fighter = x => ({ name: x.name, code: '', alt: x.alt || [] });
  return games.filter(g => { const t = new Date(g.date).getTime(); return g.state === 'pre' && !g.cancelled && t >= Date.now() && t <= until && g.a?.name && g.b?.name; })
    .map(g => ({ id: g.id, league: g.org, event: g.event, start: g.date, sport: 'mma', a: fighter(g.a), b: fighter(g.b) }));
}

async function tick() {
  try {
    await bridge.cleanup();
    const s = await client.settings();
    if (!s.oddsAutoEnabled) { last = { at: Date.now(), matches: [], far: 0, error: null }; return; }
    const minutes = clamp(s.oddsRefreshMinutes, 2, 240, 5);
    const hours = clamp(s.oddsAutoHours, 1, 48, 6);
    // Con las lecturas espaciadas apagadas sólo se miran los partidos cercanos
    const far = s.oddsFarEnabled !== false;
    // Si una de las fuentes falla, las otras siguen
    const crowdedHours = far ? TENNIS_FAR_HOURS : Math.min(hours, TENNIS_NEAR_HOURS);
    const [lol, basket, tennis, football, mma, chall, pedia] = await Promise.all([
      upcoming(far ? FAR_HOURS : hours).catch(e => { console.error('Programador (LoL):', e.message); return []; }),
      upcomingBasket(far ? FAR_HOURS : hours).catch(e => { console.error('Programador (baloncesto):', e.message); return []; }),
      upcomingTennis(crowdedHours).catch(e => { console.error('Programador (tenis):', e.message); return []; }),
      upcomingFootball(crowdedHours).catch(e => { console.error('Programador (fútbol):', e.message); return []; }),
      upcomingMma(crowdedHours).catch(e => { console.error('Programador (MMA):', e.message); return []; }),
      s.challengerOddsEnabled === false ? [] : upcomingChallenger().catch(e => { console.error('Programador (Challenger):', e.message); return []; }),
      upcomingPedia(crowdedHours).catch(e => { console.error('Programador (CS2, Valorant y Dota 2):', e.message); return []; })
    ]);
    const matches = [...lol, ...basket, ...tennis, ...football, ...mma, ...pedia].sort((x, y) => new Date(x.start) - new Date(y.start));
    const chClose = chall.filter(challengerClose), chEarly = chall.filter(m => !challengerClose(m));
    // Cómo va cada partido en odds.jobs (guarda 2 días): read, si el lector ha hecho alguna lectura; last, cuándo se pidió la última que
    // cogió; open, si tiene una sin acabar; waiting, si espera en la cola. Un trabajo que caducó sin que el lector lo cogiera no cuenta:
    // si no, un partido de mañana se quedaba 8 horas sin cuotas por una lectura que no se hizo
    const { rows } = await query(`SELECT match_key, bool_or(done_at IS NOT NULL AND picked_at IS NOT NULL) AS read, max(created) FILTER (WHERE picked_at IS NOT NULL) AS last,
      bool_or(done_at IS NULL) AS open, count(*) FILTER (WHERE done_at IS NULL AND picked_at IS NULL AND source = 'auto')::int AS waiting FROM odds.jobs GROUP BY match_key`);
    const jobs = new Map(rows.map(r => [r.match_key, r])), now = Date.now();
    const jobOf = m => jobs.get(bridge.keyOf(m)), fresh = m => !jobOf(m)?.read;
    const every = m => (m.turn === 'challenger' ? challengerEvery(m) : everyMinutes(m, minutes, hours));
    const late = m => (jobOf(m)?.last ? lateness(+new Date(jobOf(m).last), every(m), now) : Infinity);
    const due = m => !jobOf(m)?.open && late(m) >= 1;
    // Primero los partidos que todavía no se han leído nunca (cercanos y luego lejanos) y después volver a leer los que ya tienen
    // cuotas; en cada grupo, por turnos entre deportes. Si no, las relecturas cada pocos minutos de los cercanos (una noche de NBA)
    // llenaban la cola y los de mañana no entraban: en hora y media se leyeron 3 de 22 partidos de fútbol. La primera lectura
    // vale mucho más que la decimosexta. El cierre de un Challenger va siempre con lo primero (no puede esperar); su lectura de
    // la mañana, con los lejanos. Volver a leer los lejanos tiene sus sitios en la cola (cola.js)
    const near = matches.filter(m => isNear(m, hours)), later = matches.filter(m => !isNear(m, hours));
    const again = [...later, ...chEarly].filter(m => !fresh(m));
    const add = fill({
      first: [...byTurns([...near.filter(fresh), ...chClose]), ...byTurns([...later.filter(fresh), ...chEarly.filter(fresh)])].filter(due),
      near: byTurns(near.filter(m => !fresh(m))).filter(due),
      far: again.filter(due).map(m => ({ m, late: late(m) })),
      queued: rows.reduce((n, r) => n + r.waiting, 0),
      queuedFar: again.reduce((n, m) => n + (jobOf(m)?.waiting || 0), 0)
    });
    // Los mismos equipos dos veces en 48 h (la NBA) comparten clave: una sola lectura
    const asked = new Set();
    for (const m of add) {
      if (asked.has(bridge.keyOf(m))) continue;
      asked.add(bridge.keyOf(m));
      await bridge.noteMatch(m);
      await bridge.newJob(m, 'auto');
    }
    // Los que empiezan pronto y no tienen una casa que debería estar, apuntados con el motivo (faltan.js)
    await faltan.check(matches).catch(e => console.error('Casas que faltan:', e.message));
    last = { at: Date.now(), matches: [...near, ...chClose], far: matches.length - near.length + chEarly.length, challenger: chall.length, error: null };
  } catch (e) {
    console.error('Programador de cuotas:', e.message);
    last = { ...last, at: Date.now(), error: e.message };
  }
}

function start() {
  setTimeout(tick, 5e3);
  setInterval(tick, TICK);
}

// Para la pantalla de Ajustes
async function status() {
  const s = await client.settings().catch(() => ({}));
  const { rows } = await query(`SELECT count(*) FILTER (WHERE picked_at IS NULL) AS queued, count(*) FILTER (WHERE picked_at IS NOT NULL) AS running
    FROM odds.jobs WHERE done_at IS NULL`);
  return {
    enabled: s.oddsAutoEnabled !== false,
    challengerEnabled: s.challengerOddsEnabled !== false,
    challenger: last.challenger || 0,
    minutes: clamp(s.oddsRefreshMinutes, 2, 240, 5),
    hours: clamp(s.oddsAutoHours, 1, 48, 6),
    lastRun: last.at,
    error: last.error,
    matches: last.matches,
    far: last.far,
    queued: rows[0].queued,
    running: rows[0].running,
    lastPoll: bridge.lastPoll()
  };
}

// Los partidos próximos de cada deporte también los usa Bet365 por OddsPapi (oddspapi-sync.js)
module.exports = { start, status, tick, isMain, everyMinutes, upcoming: { basket: upcomingBasket, football: upcomingFootball, tennis: upcomingTennisAll, esports: upcomingEsports } };

// football-svc: fútbol de la API pública de ESPN (gratuita, sin clave): LaLiga, Segunda, las otras cuatro grandes ligas,
// las tres competiciones europeas, la Copa del Rey, las selecciones y el femenino (Champions, Liga F y WSL). Partidos por día en hora de España con el marcador en directo, ficha
// del partido (estadísticas, alineaciones, goles, tarjetas y cambios, forma y cara a cara) y clasificaciones.
// La ficha de ESPN también trae cuotas: no se usan, las cuotas sólo salen del lector de las casas.
// Caché en memoria y en football.cache (por si ESPN no responde).
const path = require('path');
const { start, fail } = require('../../shared/service');
const { paraServir } = require('../../shared/recorte');
const { recorder } = require('./record');
const client = require('../../shared/client');
const { migrate, query } = require('../../shared/db');
const { cachedJSON, warmEvery } = require('../../shared/cached');
const { bookParam } = require('../../shared/books');
const { photoOf, photosOf } = require('./photos');
const sofascore = require('./sofascore');
const { adminOf } = require('../../shared/admin');
const { keeperMu, teamsFor, planFor, picksFor, scannable, oddsOfMatch, COUNT_MARKETS, ticketPlayerPicks, ticketCardPicks, ticketStatPicks, samePlayer, weightsNow } = require('./picks');
const { rules } = require('../../shared/focus');
const { MENU, menuText } = require('./menu');
const { ticketLegs, byMatch } = require('../../shared/ticket-lines');
const Props = require('./props');
const { hits, playerIndex, queryOf } = require('../../shared/search');
const { footballNews, squadOf } = require('./news');
const season = require('./season');
const { crests } = require('../../shared/escudos');
const { stageOf, statusOf, incidents, firstLeg, ranksOf } = require('./marcador');

// En este orden salen en la lista de partidos
const LEAGUES = [
  { id: 'laliga', espn: 'esp.1', name: 'LaLiga', country: 'España' },
  { id: 'champions', espn: 'uefa.champions', name: 'Champions League', country: 'Europa' },
  { id: 'premier', espn: 'eng.1', name: 'Premier League', country: 'Inglaterra' },
  { id: 'seriea', espn: 'ita.1', name: 'Serie A', country: 'Italia' },
  { id: 'bundesliga', espn: 'ger.1', name: 'Bundesliga', country: 'Alemania' },
  { id: 'ligue1', espn: 'fra.1', name: 'Ligue 1', country: 'Francia' },
  { id: 'europa', espn: 'uefa.europa', name: 'Europa League', country: 'Europa' },
  { id: 'conference', espn: 'uefa.europa.conf', name: 'Conference League', country: 'Europa' },
  { id: 'segunda', espn: 'esp.2', name: 'Segunda División', country: 'España' },
  { id: 'copa', espn: 'esp.copa_del_rey', name: 'Copa del Rey', country: 'España' },
  { id: 'supercopait', espn: 'ita.super_cup', name: 'Supercopa de Italia', country: 'Italia' },
  // Australia: se juega de octubre a mayo, de madrugada en España. Su propio grupo en el modelo (history.js)
  { id: 'aleague', espn: 'aus.1', name: 'A-League', country: 'Australia' },
  // Selecciones (parones internacionales). national: ESPN da sus nombres en inglés; se piden en español (lang=es)
  { id: 'nations', espn: 'uefa.nations', name: 'Nations League', country: 'Selecciones', national: true },
  { id: 'amistosos', espn: 'fifa.friendly', name: 'Amistosos internacionales', country: 'Selecciones', national: true },
  // Fútbol femenino: su propio grupo en el modelo (history.js), no se mezcla con el masculino
  { id: 'wchampions', espn: 'uefa.wchampions', name: 'Champions League Femenina', country: 'Femenino', women: true },
  { id: 'ligaf', espn: 'esp.w.1', name: 'Liga F', country: 'Femenino', women: true },
  { id: 'wsl', espn: 'eng.w.1', name: "Women's Super League", country: 'Femenino', women: true }
];

// Las listas de las selecciones en español. La ficha del partido no: con lang=es también se traducen los tipos de jugada
// ("Gol", "Tiro de esquina") y dejarían de reconocerse los tiros; ahí se cambian sólo los nombres (spanishNames)
const lang = lg => (lg.national ? '&lang=es&region=es' : '');

// Selecciones que ESPN deja en inglés aunque se pida en español, y cómo las llaman las casas: el primero es el nombre que
// se enseña; los demás, otros nombres para emparejarlas con Winamax y Betway
const NATIONAL = {
  'North Macedonia': ['Macedonia del Norte', 'Macedonia'], 'Bolívia': ['Bolivia'], 'Sao Tome and Principe': ['Santo Tomé y Príncipe'],
  Comoros: ['Comoras'], Djibouti: ['Yibuti'], Maldives: ['Maldivas'], Niger: ['Níger'], Kenya: ['Kenia'], Rwanda: ['Ruanda'],
  Botswana: ['Botsuana'], Benin: ['Benín'], Suriname: ['Surinam'], Anguilla: ['Anguila'], Tahiti: ['Tahití'], Fiji: ['Fiyi'],
  Chequia: ['Chequia', 'República Checa'], 'Países Bajos': ['Países Bajos', 'Holanda'], 'Estados Unidos': ['Estados Unidos', 'EE. UU.', 'USA'],
  'Bosnia y Herzegovina': ['Bosnia y Herzegovina', 'Bosnia-Herzegovina', 'Bosnia'], Irlanda: ['Irlanda', 'República de Irlanda'],
  'Corea del Sur': ['Corea del Sur', 'República de Corea'], 'China Taipéi': ['China Taipéi', 'Taiwán'], 'Arabia Saudita': ['Arabia Saudita', 'Arabia Saudí'],
  'Emiratos Árabes Unidos': ['Emiratos Árabes Unidos', 'Emiratos Árabes'], Moldavia: ['Moldavia', 'Moldova'], Bielorrusia: ['Bielorrusia', 'Belarús'],
  Turquía: ['Turquía', 'Türkiye'], Irán: ['Irán', 'RI de Irán'], 'República Democrática del Congo': ['República Democrática del Congo', 'RD Congo'],
  'Islas Feroe': ['Islas Feroe', 'Feroe'], 'Costa de Marfil': ['Costa de Marfil'], Kosovo: ['Kosovo']
};
// Clubes que ESPN da en inglés o en su idioma y las casas en español ("Marseille" / "Marsella"): sin esto el lector no encuentra el
// partido en Winamax ni Betway y sus cuotas no se emparejan. Se busca por cualquiera de los nombres de ESPN y sólo se añade a alts:
// el nombre que se enseña no cambia. Los de diciembre de 2026 salen de la lista de la Europa League y la Conference de Winamax
const CLUBS = {
  Marseille: ['Marsella', 'Olympique de Marsella'], 'Celta Vigo': ['Celta de Vigo'], 'F.C. København': ['Copenhague', 'FC Copenhague'],
  'Red Star Belgrade': ['Estrella Roja', 'Estrella Roja Belgrado'], 'SC Freiburg': ['Friburgo'], 'Sint-Truidense': ['Saint-Trond', 'Sint-Truiden'],
  "Hapoel Be'er": ['Hapoel Beer Sheva', "Hapoel Be'er Sheva"], "Inter D'Escaldes": ['Inter Club de Escaldes', "Inter Club d'Escaldes"],
  'Union St.-Gilloise': ['Union Saint-Gilloise'], 'RB Salzburg': ['Red Bull Salzburgo', 'Salzburgo'], 'Sparta Prague': ['Sparta Praga'],
  'Slavia Prague': ['Slavia Praga'], 'Bayern Munich': ['Bayern Múnich', 'Bayern de Múnich'], Internazionale: ['Inter de Milán', 'Inter Milán'],
  Napoli: ['Nápoles'], 'Sporting CP': ['Sporting de Lisboa', 'Sporting Lisboa'], 'FC Porto': ['Oporto'], Porto: ['Oporto'],
  'Club Brugge': ['Brujas', 'Club Brujas'], 'FC Basel': ['Basilea'], Nice: ['Niza'], Strasbourg: ['Estrasburgo'], 'FC Cologne': ['Colonia'],
  'Hamburg SV': ['Hamburgo'], 'Dynamo Kyiv': ['Dinamo Kiev'], 'Paris Saint-Germain': ['París Saint-Germain', 'Paris SG'],
  // ESPN sólo da «Tottenham Hotspur» y «Spurs»: buscando esos dos en una lista que pone «Tottenham» no se encuentra (Betway, diciembre de 2026)
  'Tottenham Hotspur': ['Tottenham'],
  'Borussia Mönchengladbach': ["Borussia M'gladbach", 'Mönchengladbach'], 'OFI Crete': ['OFI Creta'], 'Atalanta': ['Atalanta Bérgamo']
};
const clubAlts = t => [t.displayName, t.shortDisplayName, t.name].flatMap(n => CLUBS[n] || []);
const BY_ID = Object.fromEntries(LEAGUES.map(l => [l.id, l]));
const ORDER = Object.fromEntries(LEAGUES.map((l, i) => [l.id, i]));
const site = espn => `https://site.api.espn.com/apis/site/v2/sports/soccer/${espn}`;
const standingsUrl = espn => `https://site.api.espn.com/apis/v2/sports/soccer/${espn}/standings`;
const league = id => { const l = BY_ID[id]; if (!l) throw fail('Competición desconocida'); return l; };

// ---------- caché ----------
// En memoria y en football.cache, sirviendo lo caducado hace poco mientras se renueva (shared/cached.js). Un mes entero de una
// liga pesa cientos de KB: en la tabla se guarda como mucho cada 5 minutos
const getJSON = cachedJSON({ table: 'football.cache', saveEvery: 5 * 60e3 });

// ---------- días en hora de España (igual que en basket y tennis) ----------
function tzOffset(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t;
}
const dayStart = ymd => { const [y, m, d] = ymd.split('-').map(Number); const g = Date.UTC(y, m - 1, d); return g - tzOffset(g); };
const madridDay = t => new Date(t + tzOffset(t)).toISOString().slice(0, 10);
const addDays = (ymd, n) => new Date(Date.UTC(...ymd.split('-').map((v, i) => +v - (i === 1 ? 1 : 0))) + n * 864e5).toISOString().slice(0, 10);
const compact = s => s.replace(/-/g, '');
const valid = d => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) throw fail('Fecha no válida (AAAA-MM-DD)'); return d; };

// ---------- partidos ----------
const hex = c => (/^[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : null);
const num = v => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

function teamOf(x, state, national = false) {
  const t = x.team || {};
  const nat = national ? NATIONAL[t.displayName] : null;
  return {
    id: String(t.id || ''), name: nat?.[0] || t.displayName || t.name || '', short: nat?.[0] || t.shortDisplayName || t.displayName || '', abbr: t.abbreviation || '',
    logo: t.logo || t.logos?.[0]?.href || '', color: hex(t.color), alt: hex(t.alternateColor),
    score: state === 'pre' ? null : num(x.score), winner: !!x.winner,
    pens: state === 'pre' ? null : num(x.shootoutScore), // los de la tanda, si la hay
    // form: últimos resultados, el más reciente al final (G, E o P); record: ganados-empatados-perdidos en la competición
    form: String(x.form || '').replace(/W/g, 'G').replace(/D/g, 'E').replace(/L/g, 'P'),
    record: (x.records || []).find(r => r.type === 'total')?.summary || '',
    // Cómo lo pueden llamar las casas ("Atlético Madrid", "Atlético", "ATM")
    alts: [...new Set([...(nat || []), t.displayName, t.shortDisplayName, t.name, t.location, t.abbreviation, ...(national ? [] : clubAlts(t))].filter(Boolean))]
  };
}

function matchOf(lg, e) {
  const c = e.competitions?.[0] || {};
  const status = c.status || e.status || {};
  const st = status.type || {};
  const state = st.state === 'in' ? 'in' : st.state === 'post' ? 'post' : 'pre';
  const comp = c.competitors || [];
  const home = comp.find(x => x.homeAway === 'home') || comp[0], away = comp.find(x => x.homeAway === 'away') || comp[1];
  if (!home || !away) return null;
  return {
    id: `${lg.id}:${e.id}`, league: lg.id, leagueName: lg.name, date: e.date || c.date, state, status: statusOf(status),
    // Aplazado o cancelado: ESPN lo da por terminado, pero no se jugó
    off: /POSTPONED|CANCEL|SUSPENDED|ABANDONED/.test(st.name || ''),
    stage: stageOf(e.season?.slug), venue: c.venue?.fullName || '', city: c.venue?.address?.city || '', neutral: !!c.neutralSite,
    home: teamOf(home, state, lg.national), away: teamOf(away, state, lg.national), incidents: incidents(c)
  };
}

// Cerca de hoy se pide el marcador de cada día, fresco para el directo; lejos, el mes entero de cada liga de una vez
// (dates=AAAAMM), que para la tira de días ahorra decenas de peticiones
async function between(from, to) {
  const a = dayStart(from), b = dayStart(addDays(to, 1));
  const today = madridDay(Date.now()), month = today.slice(0, 7);
  // Un día de España empieza la tarde anterior en la hora de ESPN: se pide también el día de antes
  const espnDays = []; for (let d = addDays(from, -1); d <= to; d = addDays(d, 1)) espnDays.push(d);
  const near = espnDays.filter(d => d >= addDays(today, -1) && d <= addDays(today, 1));
  const months = [...new Set(espnDays.filter(d => !near.includes(d)).map(d => d.slice(0, 7)))];
  const lists = await Promise.all(LEAGUES.map(async lg => {
    try {
      const boards = await Promise.all([
        ...near.map(d => getJSON(`${site(lg.espn)}/scoreboard?dates=${compact(d)}${lang(lg)}`, 30e3)),
        ...months.map(m => getJSON(`${site(lg.espn)}/scoreboard?dates=${compact(m)}${lang(lg)}`, m < month ? 6 * 3600e3 : 15 * 60e3))
      ]);
      return boards.flatMap(j => (j.events || []).map(e => matchOf(lg, e)).filter(Boolean));
    } catch (e) {
      console.error(`[football] ${lg.id}:`, e.message);
      return [];
    }
  }));
  // El mismo partido puede venir del día y del mes: manda el primero (el del día, más fresco)
  const seen = new Set();
  return lists.flat().filter(m => {
    const t = new Date(m.date).getTime();
    if (seen.has(m.id) || t < a || t >= b) return false;
    seen.add(m.id);
    return true;
  }).sort((x, y) => new Date(x.date) - new Date(y.date) || ORDER[x.league] - ORDER[y.league]);
}

async function live() {
  const today = madridDay(Date.now());
  const lists = await Promise.all(LEAGUES.map(lg => Promise.all([addDays(today, -1), today].map(d => getJSON(`${site(lg.espn)}/scoreboard?dates=${compact(d)}${lang(lg)}`, 30e3)))
    .then(bs => bs.flatMap(j => (j.events || []).map(e => matchOf(lg, e)).filter(m => m?.state === 'in')))
    .catch(() => [])));
  const seen = new Set();
  return lists.flat().filter(m => !seen.has(m.id) && seen.add(m.id));
}

// Nombre y escudo de cada competición (del marcador de hoy, que ya está en caché casi siempre)
async function leagues() {
  const today = compact(madridDay(Date.now()));
  return Promise.all(LEAGUES.map(async lg => {
    const j = await getJSON(`${site(lg.espn)}/scoreboard?dates=${today}${lang(lg)}`, 6 * 3600e3).catch(() => null);
    return { id: lg.id, name: lg.name, country: lg.country, logo: j?.leagues?.[0]?.logos?.[0]?.href || '' };
  }));
}

// ---------- ficha del partido ----------
// Tipos de keyEvents: goal, goal---header, penalty---scored, own-goal, yellow-card, red-card, substitution…
function kindOf(k) {
  const t = String(k.type?.type || ''), text = String(k.type?.text || '');
  if (/own-goal/.test(t) || /own goal/i.test(text)) return 'owngoal';
  if (/penalty/.test(t) && /miss|saved/.test(t)) return 'missed';
  if (/penalty/.test(t) || (/goal/.test(t) && /penalty/i.test(text))) return 'penalty';
  if (/^goal/.test(t)) return 'goal';
  if (t === 'red-card' || /yellow-red/.test(t)) return 'red';
  if (t === 'yellow-card') return 'yellow';
  if (t === 'substitution') return 'sub';
  return null;
}

const STAT_KEYS = ['possessionPct', 'totalShots', 'shotsOnTarget', 'blockedShots', 'wonCorners', 'offsides', 'foulsCommitted', 'yellowCards', 'redCards',
  'saves', 'totalPasses', 'accuratePasses', 'passPct', 'totalCrosses', 'accurateCrosses', 'totalLongBalls', 'interceptions', 'totalTackles', 'effectiveTackles', 'totalClearance'];

// Resultado de un partido anterior, desde el lado del equipo: G/E/P y el marcador con sus goles primero
// (ESPN da el marcador sin decir de quién es cada número)
function pastGame(v) {
  const res = ({ W: 'G', D: 'E', L: 'P' })[v.gameResult] || '';
  const [x, y] = String(v.score || '').split('-').map(Number);
  const hi = Math.max(x, y), lo = Math.min(x, y);
  return {
    id: String(v.id || ''), date: v.gameDate || '', result: res, score: Number.isFinite(hi) ? (res === 'P' ? `${lo}-${hi}` : `${hi}-${lo}`) : v.score || '',
    home: v.atVs === 'vs', league: v.leagueName || v.leagueAbbreviation || '',
    opponent: { id: String(v.opponent?.id || ''), name: v.opponent?.displayName || '', logo: v.opponentLogo || v.opponent?.logo || '' }
  };
}

async function detail(id) {
  const [lgId, ev] = String(id || '').split(':');
  const lg = league(lgId);
  if (!/^\d+$/.test(ev || '')) throw fail('Partido desconocido');
  const j = await getJSON(`${site(lg.espn)}/summary?event=${ev}`, 30e3);
  const h = j.header?.competitions?.[0];
  if (!h) throw fail('Partido no encontrado', 404);
  const match = matchOf(lg, { id: ev, date: h.date, season: j.header?.season, competitions: [{ ...h, venue: j.gameInfo?.venue }] });
  if (!match) throw fail('Partido no encontrado', 404);
  const timeline = (j.keyEvents || []).flatMap(k => {
    const kind = k.shootout ? null : kindOf(k); // la tanda no son goles del partido
    if (!kind) return [];
    const who = (k.participants || []).map(p => p.athlete?.displayName).filter(Boolean);
    // En los goles el segundo es quien da la asistencia; en los cambios, el que sale
    return [{ kind, minute: k.clock?.displayValue || '', team: String(k.team?.id || ''), player: who[0] || '', other: who[1] || '' }];
  });
  const stats = Object.fromEntries((j.boxscore?.teams || []).map(t => [String(t.team?.id || ''),
    Object.fromEntries((t.statistics || []).filter(s => STAT_KEYS.includes(s.name)).map(s => [s.name, num(s.displayValue)]))]));
  const lineups = (j.rosters || []).map(r => ({
    team: String(r.team?.id || ''), formation: r.formation || '',
    players: (r.roster || []).map(p => ({
      id: String(p.athlete?.id || ''), name: p.athlete?.displayName || '', number: p.jersey || '', pos: p.position?.abbreviation || '',
      starter: !!p.starter, subIn: !!p.subbedIn, subOut: !!p.subbedOut, place: num(p.formationPlace)
    }))
  })).filter(r => r.players.length);
  // Tiros con su sitio, del comentario de ESPN: x de 0 a 100 hacia la portería rival (100 es su línea de gol), y de 0 a 100
  // a lo ancho (lo bajo es la derecha del que tira), y x2/y2 hasta dónde llegó. Los goles en propia puerta no son tiros
  const teamByName = new Map((j.rosters || []).map(r => [r.team?.displayName, String(r.team?.id || '')]));
  const shots = (j.commentary || []).map(c => c.play).filter(p => p && p.fieldPositionX != null && p.fieldPositionY != null).flatMap(p => {
    const t = p.type?.text || '';
    const kind = /own goal/i.test(t) ? null : /^goal|penalty - scored/i.test(t) ? 'goal' : /on target|penalty - saved/i.test(t) ? 'saved'
      : /blocked/i.test(t) ? 'blocked' : /off target|woodwork|post|penalty - missed/i.test(t) ? 'off' : null;
    if (!kind) return [];
    return [{
      kind, team: teamByName.get(p.team?.displayName) || String(p.team?.id || ''), player: p.participants?.[0]?.athlete?.displayName || '',
      minute: p.clock?.displayValue || '', header: /header/i.test(`${t} ${p.text || ''}`), penalty: /penalty/i.test(t),
      x: Number(p.fieldPositionX), y: Number(p.fieldPositionY), x2: num(p.fieldPosition2X), y2: num(p.fieldPosition2Y)
    }];
  });
  const form = Object.fromEntries((j.lastFiveGames || []).map(x => [String(x.team?.id || ''), (x.events || []).map(pastGame).sort((p, q) => q.date.localeCompare(p.date))]));
  const h2h = (j.headToHeadGames || []).flatMap(x => (x.events || []).map(v => ({ ...pastGame(v), team: String(x.team?.id || '') })))
    .sort((p, q) => q.date.localeCompare(p.date)).slice(0, 10);
  const out = {
    match, timeline, stats, lineups, shots, form, h2h, attendance: num(j.gameInfo?.attendance) || null, hasStandings: !!j.standings?.groups?.length,
    firstLeg: firstLeg({ id: ev, ...h }, form), ranks: ranksOf(j.standings, [match.home.id, match.away.id])
  };
  return lg.national ? spanishNames(lg, h.date, out) : out;
}

// Selecciones: la ficha viene en inglés ("Spain"); los nombres se cambian por los del marcador en español de ese día (ya
// en caché casi siempre), en todo objeto con id y name de una de ellas (el partido, las alineaciones, la forma…)
async function spanishNames(lg, date, out) {
  const days = [0, -1].map(n => compact(new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10)));
  const boards = await Promise.all(days.map(d => getJSON(`${site(lg.espn)}/scoreboard?dates=${d}${lang(lg)}`, 6 * 3600e3).catch(() => ({ events: [] }))));
  const names = new Map();
  for (const e of boards.flatMap(b => b.events || [])) {
    for (const c of e.competitions?.[0]?.competitors || []) { const t = teamOf(c, 'pre', true); names.set(t.id, t); }
  }
  const walk = o => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    const t = o.id != null && names.get(String(o.id));
    if (t && typeof o.name === 'string') { o.name = t.name; if (typeof o.short === 'string') o.short = t.short; }
    Object.values(o).forEach(walk);
  };
  walk(out);
  return out;
}

// ---------- clasificaciones ----------
// Zonas de la tabla (las da ESPN en inglés, con su color)
function zoneEs(s) {
  const t = String(s || '').replace(/^Qualifies for (the )?/i, '');
  return t.replace(/Champions League Qualifiers?/i, 'Previa de la Champions').replace(/Europa League Qualifiers?/i, 'Previa de la Europa League')
    .replace(/Conference League Qualifiers?/i, 'Previa de la Conference').replace(/Promotion Playoffs?/i, 'Promoción de ascenso')
    .replace(/^Promotion$/i, 'Ascenso').replace(/Relegation Playoffs?/i, 'Promoción de descenso').replace(/^Relegation$/i, 'Descenso')
    .replace(/Knockout Round Playoffs?/i, 'Eliminatoria previa').replace(/Round of 16/i, 'Octavos de final').replace(/Qualifiers?/i, 'Previa');
}

async function standings(lgId) {
  const lg = league(lgId);
  if (['copa', 'amistosos', 'supercopait'].includes(lg.id)) return [];
  const j = await getJSON(standingsUrl(lg.espn) + (lg.national ? '?lang=es&region=es' : ''), 30 * 60e3);
  return (j.children?.length ? j.children : [j]).map(ch => ({
    name: /league phase/i.test(ch.name || '') ? 'Fase de liga' : String(ch.name || '').replace(/^Group/i, 'Grupo').replace(/^League/i, 'Liga'),
    rows: (ch.standings?.entries || []).map(e => {
      const s = Object.fromEntries((e.stats || []).map(x => [x.name, x.value]));
      return {
        rank: s.rank ?? null, team: { id: String(e.team?.id || ''), name: (lg.national && NATIONAL[e.team?.displayName]?.[0]) || e.team?.displayName || '', abbr: e.team?.abbreviation || '', logo: e.team?.logos?.[0]?.href || '' },
        played: s.gamesPlayed ?? 0, won: s.wins ?? 0, drawn: s.ties ?? 0, lost: s.losses ?? 0, gf: s.pointsFor ?? 0, ga: s.pointsAgainst ?? 0,
        gd: s.pointDifferential ?? 0, points: s.points ?? 0, zone: e.note?.description ? { color: e.note.color || '', text: zoneEs(e.note.description) } : null
      };
    }).sort((x, y) => (x.rank ?? 99) - (y.rank ?? 99))
  })).filter(g => g.rows.length);
}

// Últimos partidos acabados de un equipo, de todas las competiciones (para "cuántas veces se cumple"): esta temporada y la
// anterior (de ahí salen también los cara a cara cuando la ficha de ESPN no los trae). Del más reciente al más antiguo, con
// sus goles primero
async function teamGames(teamId) {
  if (!/^\d+$/.test(String(teamId || ''))) throw fail('Equipo desconocido');
  const url = season => `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${teamId}/schedule${season ? `?season=${season}` : ''}`;
  const parse = j => (j.events || []).flatMap(e => {
    const c = e.competitions?.[0];
    if (c?.status?.type?.state !== 'post') return [];
    const me = (c.competitors || []).find(x => String(x.team?.id) === String(teamId)), op = (c.competitors || []).find(x => x !== me);
    const sc = x => num(x?.score?.value ?? x?.score?.displayValue ?? x?.score);
    if (!me || !op || sc(me) == null || sc(op) == null) return [];
    return [{ id: String(e.id), date: e.date, home: me.homeAway === 'home', gf: sc(me), ga: sc(op), opp: { id: String(op.team?.id || ''), name: op.team?.displayName || '', logo: op.team?.logos?.[0]?.href || op.team?.logo || '' }, league: e.league?.name || e.league?.slug || '' }];
  });
  const now = await getJSON(url(), 30 * 60e3);
  let list = parse(now);
  const y = Number(now.requestedSeason?.year || now.season?.year);
  if (y) list = list.concat(parse(await getJSON(url(y - 1), 12 * 3600e3).catch(() => ({}))));
  const seen = new Set();
  return list.filter(g => !seen.has(g.id) && seen.add(g.id)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 80);
}

// Estadísticas de un jugador en un partido: la ficha (summary) sólo trae goles, tiros y tarjetas; la API "core" de ESPN, también
// pública y gratuita, trae el resto (entradas, intercepciones, regates, duelos, pases, xG, paradas…). Se devuelven tal cual,
// { nombre: valor }; la interfaz elige cuáles enseña. Un suplente que no jugó no tiene: ESPN responde 404
const coreStatsUrl = (espn, ev, team, player) =>
  `https://sports.core.api.espn.com/v2/sports/soccer/leagues/${espn}/events/${ev}/competitions/${ev}/competitors/${team}/roster/${player}/statistics/0`;
async function playerStats(q) {
  const [lgId, ev] = String(q.match || '').split(':');
  const lg = league(lgId);
  if (!/^\d+$/.test(ev || '') || !/^\d+$/.test(q.team || '') || !/^\d+$/.test(q.player || '')) throw fail('Jugador desconocido');
  let j;
  try { j = await getJSON(coreStatsUrl(lg.espn, ev, q.team, q.player), 25e3); } // en juego cambian cada poco: como mucho 25 s de retraso
  catch (e) { throw fail(/404/.test(e.message) ? 'ESPN no tiene estadísticas de este jugador en este partido (puede que no llegara a jugar).' : e.message, 404); }
  const out = {};
  for (const c of j.splits?.categories || []) for (const s of c.stats || []) if (typeof s.value === 'number' && isFinite(s.value)) out[s.name] = s.value;
  return out;
}

// Buscador: partidos de ayer a dentro de una semana y competiciones (shared/search.js)
async function search(raw) {
  const q = queryOf(raw);
  if (!q) return { matches: [], competitions: [] };
  const t = madridDay(Date.now());
  const list = (await between(addDays(t, -1), addDays(t, 7))).filter(m => !m.off);
  const side = x => [x.name, x.short, x.abbr, ...(x.alts || [])];
  // Los partidos, por los equipos y el nombre de la competición; el país ("España") sólo encuentra competiciones, o saldrían
  // todos los partidos de sus ligas por delante de los de la selección
  const comp = lg => [lg.name, ...(lg.women ? ['femenino', 'femenina'] : [])];
  const inTeams = m => hits(q, [...side(m.home), ...side(m.away)]);
  // Por un jugador sólo si no encaja el equipo
  const playerIn = m => (inTeams(m) ? '' : players.find(q, [String(m.home.id), String(m.away.id)]));
  const matches = list.map(m => ({ m, player: playerIn(m) })).filter(({ m, player }) => player || inTeams(m) || hits(q, comp(BY_ID[m.league]))).map(({ m, player }) => ({
    sport: 'football', id: m.id, home: m.home.name, away: m.away.name, league: m.leagueName, stage: m.stage, date: m.date, state: m.state,
    status: m.status, score: m.state === 'pre' ? null : `${m.home.score ?? 0}-${m.away.score ?? 0}`, team: inTeams(m), ...(player ? { player } : {})
  }));
  const competitions = LEAGUES.filter(l => hits(q, [...comp(l), l.country])).map(l => ({
    sport: 'football', id: l.id, name: l.name, sub: l.country, next: list.filter(m => m.league === l.id && m.state !== 'post')[0]?.date || null
  }));
  return { matches, competitions };
}

// Los escudos de los equipos de estos días (y los símbolos de LaLiga y la Bundesliga, que van en su cabecera), en nuestro servidor (shared/escudos.js): al arrancar y cada 30 min, lo que falte
const escudos = crests('football');
async function prepareCrests() {
  const t = madridDay(Date.now()), games = await between(addDays(t, -2), addDays(t, 4));
  const n = await escudos.prepare([15, 10].map(id => `https://a.espncdn.com/i/leaguelogos/soccer/500/${id}.png`).concat(games.flatMap(m => [m.home.logo, m.away.logo])));
  if (n) console.log(`[football] escudos nuevos: ${n}`);
}

const routes = [
  escudos.route,
  ['GET', '/api/football/search', ({ query: q }) => search(q.q)],
  ['GET', '/api/football/leagues', () => leagues()],
  // Noticias de unos equipos (news.js): ?teams=<id>,<id> (los dos de un partido, o hasta 40 de un día)
  ['GET', '/api/football/news', ({ query: q }) => news.newsFor(String(q.teams || '').split(',').filter(x => /^\d{1,10}$/.test(x)).slice(0, 40))],
  ['GET', '/api/football/games', ({ query: q }) => between(valid(q.date), valid(q.date))],
  ['GET', '/api/football/days', async ({ query: q }) => {
    const from = valid(q.from), n = Math.min(21, Math.max(1, Number(q.n) || 7));
    const list = await between(from, addDays(from, n - 1));
    const out = {};
    for (let i = 0; i < n; i++) out[addDays(from, i)] = { total: 0, live: 0 };
    for (const m of list) { const d = out[madridDay(new Date(m.date).getTime())]; if (d) { d.total++; if (m.state === 'in') d.live++; } }
    return out;
  }],
  ['GET', '/api/football/live', () => live()],
  ['GET', '/api/football/match', ({ query: q }) => detail(q.id)],
  ['GET', '/api/football/player-stats', ({ query: q }) => playerStats(q)],
  ['GET', '/api/football/team-games/:team', ({ params }) => teamGames(params.team)],
  ['GET', '/api/football/photo', ({ query: q }) => {
    const name = String(q.name || '').trim();
    if (!name || name.length > 80 || !/^\d*$/.test(String(q.id || ''))) throw fail('Jugador desconocido');
    return photoOf(String(q.id || ''), name);
  }],
  // Las fotos de SofaScore que trajo un administrador (sofascore.js): la imagen sin su fondo blanco (shared/recorte.js), y lo que pega del
  // marcador y cómo va la descarga
  ['GET', '/api/football/foto/:id', async ({ params, res }) => {
    if (!/^\d{1,12}$/.test(params.id)) throw fail('Jugador desconocido');
    const r = await sofascore.imagen(params.id);
    if (!r) throw fail('Sin foto', 404);
    const { buf, mime } = await paraServir(r.imagen, r.mime);
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=604800, immutable' });
    res.end(buf);
  }],
  ['POST', '/api/football/fotos/sofascore', ({ req, body }) => sofascore.importar(body?.texto, { equipos: todosLosEquipos, plantillaDe }, adminOf(req))],
  ['GET', '/api/football/fotos/sofascore', ({ req }) => { adminOf(req); return sofascore.estadoImportacion(); }],
  // Revisarlas y quitar la que esté mal (sólo administradores): vuelve la de ESPN, si tiene
  ['GET', '/api/football/fotos/lista', async ({ req, query: q }) => { adminOf(req); return sofascore.lista(String(q.q || '').slice(0, 60), await todosLosEquipos().catch(() => [])); }],
  ['DELETE', '/api/football/foto/:id', ({ req, params }) => {
    const por = adminOf(req);
    if (!/^\d{1,12}$/.test(params.id)) throw fail('Jugador desconocido');
    return sofascore.quitar(params.id, por);
  }],
  // Las de una alineación entera: { players: [{ id, name, team }] } → { id: { url, from } | null (aún buscándola) }
  ['POST', '/api/football/photos', ({ body }) => photosOf(body?.players)],
  ['GET', '/api/football/standings/:league', ({ params }) => standings(params.league)],
  // Estadísticas de la temporada por jugador y por equipo (season.js)
  ['GET', '/api/football/season-stats/:league', ({ params }) => season.seasonStats(league(params.league).espn)],
  // Recomendaciones de un partido (modelo de goles + cuotas), o las mejores de un día entre los partidos con cuotas leídas
  ['GET', '/api/football/picks', async ({ query: q }) => {
    const m = (await between(valid(q.date), valid(q.date))).find(x => x.id === q.id);
    if (!m) throw fail('Partido no encontrado');
    return picksFor(m, BY_ID[m.league].espn, { all: q.all === '1', players: true, news: await newsOf(m), lineups: await lineupsOf(m) });
  }],
  // «Jugadores: remates y faltas» de un partido (props.js): lo de cada jugador en sus últimos partidos y la probabilidad del modelo,
  // con o sin cuota de las casas. Va bajo /picks: como las recomendaciones, pide cuenta (gateway/public.js)
  ['GET', '/api/football/picks/players', async ({ query: q }) => {
    const m = (await between(valid(q.date), valid(q.date))).find(x => x.id === q.id);
    if (!m) throw fail('Partido no encontrado');
    if (m.state !== 'pre' || m.off) return { ready: false, reason: m.state === 'in' ? 'started' : 'finished', teams: [] };
    const { espn } = BY_ID[m.league];
    const [d, odds, saves] = await Promise.all([detail(m.id).catch(() => null), oddsOfMatch(m).catch(() => null), keeperMu(m, espn).catch(() => ({}))]);
    return Props.propsFor(m, espn, { lineups: d?.lineups, odds, countMarkets: COUNT_MARKETS, saves });
  }],
  // Córners, tarjetas, remates, a puerta y faltas de los dos equipos (team-lines.js): lo de cada uno, contra quién, lo que se espera, las
  // líneas de las casas con su valor y los picks. Bajo /picks: pide cuenta
  ['GET', '/api/football/picks/teams', async ({ query: q }) => {
    const m = (await between(valid(q.date), valid(q.date))).find(x => x.id === q.id);
    if (!m) throw fail('Partido no encontrado');
    return teamsFor(m, BY_ID[m.league].espn);
  }],
  // Las líneas de jugador de todos los partidos del día para las combinadas de jugadores (props.js: propsFor y comboLegs), con o sin
  // cuota de las casas. Bajo /picks: pide cuenta. Cada partido mira hasta 20 partidos de cada equipo (ya en la caché): 5 min de caché
  ['GET', '/api/football/picks/combos', async ({ query: q }) => {
    const date = valid(q.date), book = bookParam(q.book), ck = `${date}|${book}`;
    const hit = dayCombos.get(ck);
    if (hit && Date.now() - hit.t < 5 * 60e3) return hit.v;
    const list = (await between(date, date)).filter(m => m.state === 'pre' && !m.off);
    const out = [];
    for (const m of list) {
      try {
        const [d, odds] = await Promise.all([detail(m.id).catch(() => null), oddsOfMatch(m).catch(() => null)]);
        const r = await Props.propsFor(m, BY_ID[m.league].espn, { lineups: d?.lineups, odds, countMarkets: COUNT_MARKETS });
        if (r.ready) out.push(...Props.comboLegs(m, r, book || null));
      } catch (e) { console.error('[football] combinadas:', m.id, e.message); }
    }
    if (dayCombos.size > 30) dayCombos.clear();
    dayCombos.set(ck, { t: Date.now(), v: out });
    return out;
  }],
  // Plan de un partido (pestaña «Plan» de la ficha, src/lib/match-plan.ts): sus líneas para montar una combinada. rows: las leídas y, de los
  // mercados de siempre que no lo estén (MENU), lo que dice el modelo solo (casa «Ticket», con una cuota de relleno que la interfaz quita);
  // teams: lo que hace y concede cada equipo y todas las líneas de córners, tarjetas, remates y faltas, con cuota o sin ella (planOf).
  // players: las de jugador, con o sin cuota; van aparte (part=players) porque la primera vez miran hasta 20 partidos de cada equipo y
  // tardan: el plan no las espera. Las leídas se calculan aparte: con la de relleno en el ganador cambiaría su probabilidad
  ['GET', '/api/football/picks/match', async ({ query: q }) => {
    const day = valid(q.date), book = bookParam(q.book);
    const m = (await between(day, day)).find(x => x.id === q.id);
    if (!m) throw fail('Partido no encontrado');
    if (m.state !== 'pre' || m.off) return { rows: [], players: [], teams: null };
    const espn = BY_ID[m.league].espn, news = await newsOf(m), log = e => { console.error('[football] plan del partido:', m.id, e.message); return null; };
    if (q.part === 'players') {
      const lineups = await lineupsOf(m), odds = await oddsOfMatch(m, book).catch(() => null);
      const props = await Props.propsFor(m, espn, { lineups, odds, countMarkets: COUNT_MARKETS }).catch(log);
      // Sin los que no juegan según las noticias, como en las recomendaciones
      const gone = news.filter(s => s.status === 'out' || s.status === 'suspended');
      return { rows: [], teams: null, players: props?.ready ? Props.comboLegs(m, props, book || null).filter(l => !gone.some(s => samePlayer(s.name, l.player))) : [] };
    }
    const [read, menu, teams] = await Promise.all([
      picksFor(m, espn, { all: true, news, book }).catch(log),
      picksFor(m, espn, { all: true, news, book, extra: MENU }).catch(log),
      planFor(m, espn, book).catch(log)
    ]);
    const have = read?.ready ? read.all : [], ids = new Set(have.map(x => x.id));
    const rows = [...have, ...(menu?.ready ? menu.all.filter(x => x.book === 'Ticket' && !ids.has(x.id)).map(x => ({ ...x, ...menuText(x, m) })) : [])];
    return { teams, players: [], rows: rows.map(pick => ({ id: m.id, league: m.league, leagueName: m.leagueName, date: m.date, home: m.home, away: m.away, pick })) };
  }],
  // book: sólo con las cuotas de esa casa (filtro «Casa»); la caché va por día y casa
  ['GET', '/api/football/picks/day', async ({ query: q }) => {
    const date = valid(q.date), book = bookParam(q.book), ck = `${date}|${book}`;
    const hit = dayPicks.get(ck);
    if (hit && Date.now() - hit.t < 60e3) return hit.v;
    const list = (await between(date, date)).filter(m => m.state === 'pre' && !m.off);
    const out = [];
    for (const m of list) {
      const r = await picksFor(m, BY_ID[m.league].espn, { news: await newsOf(m), book }).catch(e => { console.error('[football] recomendaciones:', m.id, e.message); return null; });
      if (r?.ready && (r.top || r.value || r.mid.length)) out.push({ id: m.id, league: m.league, leagueName: m.leagueName, date: m.date, home: m.home, away: m.away, top: r.top, value: r.value, mid: r.mid[0] ?? null, hard: r.hard[0] ?? null });
    }
    // En el orden del foco de la semana (shared/focus.js): de más probable o, con «Más beneficio», de más valor
    const F = rules((await weightsNow()).focus);
    out.sort((x, y) => F.dayOrder(x.top ?? x.value ?? x.mid, y.top ?? y.value ?? y.mid));
    if (dayPicks.size > 30) dayPicks.clear();
    dayPicks.set(ck, { t: Date.now(), v: out });
    return out;
  }],
  // Valorar una combinada: las selecciones de un ticket que no están entre las líneas, calculadas con la cuota del ticket si no se ha
  // leído esa línea (shared/ticket-lines.js). Devuelve todas las líneas de esos partidos, en la forma de /picks/lines
  ['POST', '/api/football/picks/price', async ({ body }) => {
    const out = [];
    for (const g of byMatch(ticketLegs(body))) {
      const m = (await between(g.date, g.date)).find(x => x.id === g.match);
      if (!m || m.state !== 'pre' || m.off) continue;
      // Las de jugador («wmx|Realiza 2 o más remates|», con el jugador aparte) no van como cuota: las calcula ticketPlayerPicks
      const isPlayer = l => l.key.startsWith('wmx|');
      // Las tarjetas (del partido, de un equipo, de una mitad) no se recomiendan: sólo se calculan aquí (ticketCardPicks)
      const isCard = l => /^(team_cards|cards|cards_both)\|/.test(l.key), isStat = l => /^(team_(shots|sot|fouls|corners|saves)|shots|sot|fouls|saves)\|/.test(l.key);
      const lineups = await lineupsOf(m);
      const r = await picksFor(m, BY_ID[m.league].espn, { all: true, players: true, extra: g.extra.filter(l => !isPlayer(l) && !isCard(l) && !isStat(l)), news: await newsOf(m), lineups }).catch(e => { console.error('[football] ticket:', m.id, e.message); return null; });
      const have = r?.ready ? r.all : [];
      // Las de jugador que no están leídas (mismo mercado y mismo jugador)
      const title = k => k.split('|')[1]?.toLowerCase();
      const left = g.extra.filter(l => isPlayer(l) && !have.some(q => q.id.startsWith('wmx|') && title(q.id) === title(l.key) && samePlayer(q.selection, l.selection)));
      const mine = left.length ? await ticketPlayerPicks(m, BY_ID[m.league].espn, left, { lineups }).catch(e => { console.error('[football] ticket jugadores:', m.id, e.message); return []; }) : [];
      const cards = await ticketCardPicks(m, BY_ID[m.league].espn, g.extra.filter(isCard)).catch(e => { console.error('[football] ticket tarjetas:', m.id, e.message); return []; });
      // Lo que aún falta: remates, faltas y paradas de equipo, y de jugador, paradas, tarjeta, gol y asistencia (ticket-stats.js)
      const rest = g.extra.filter(l => isStat(l) || (/^corners\|0\|\|/.test(l.key) && !have.some(q => q.id === `${l.key}#${l.out}`)) || (isPlayer(l) && left.includes(l) && !mine.some(q => title(q.id) === title(l.key) && samePlayer(q.selection, l.selection))));
      const stats = await ticketStatPicks(m, BY_ID[m.league].espn, rest).catch(e => { console.error('[football] ticket estadísticas:', m.id, e.message); return []; });
      for (const pick of [...have, ...mine, ...cards, ...stats]) out.push({ id: m.id, league: m.league, leagueName: m.leagueName, date: m.date, home: m.home, away: m.away, pick });
    }
    return out;
  }],
  // Escáner de líneas: todas las líneas calculadas de los partidos del día con cuotas, de más a menos valor
  // all=1: todas las calculadas, también las que el escáner deja fuera (cuota muy baja, lejos de la casa…): las pide Valorar una
  // combinada, que tiene que encontrar cualquier selección de un ticket. El plan y el escáner siguen sin ellas
  ['GET', '/api/football/picks/lines', async ({ query: q }) => {
    const date = valid(q.date), book = bookParam(q.book), every = q.all === '1', ck = `${date}|${book}|${every}`;
    const hit = dayLines.get(ck);
    if (hit && Date.now() - hit.t < 60e3) return hit.v;
    const list = (await between(date, date)).filter(m => m.state === 'pre' && !m.off);
    const out = [];
    for (const m of list) {
      const r = await picksFor(m, BY_ID[m.league].espn, { all: true, players: true, news: await newsOf(m), book, lineups: await lineupsOf(m) }).catch(e => { console.error('[football] líneas:', m.id, e.message); return null; });
      for (const pick of r?.ready ? r.all.filter(x => every || scannable(x)) : []) out.push({ id: m.id, league: m.league, leagueName: m.leagueName, date: m.date, home: m.home, away: m.away, pick });
    }
    out.sort((x, y) => y.pick.ev - x.pick.ev);
    if (dayLines.size > 30) dayLines.clear();
    dayLines.set(ck, { t: Date.now(), v: out });
    return out;
  }]
];
const dayPicks = new Map(), dayLines = new Map(), dayCombos = new Map();
// La alineación de un partido para el modelo de jugadores: ESPN la publica una hora antes, así que sólo se pide la ficha en las 2 h
// previas (la de la lista no la trae y pedir la de todos los partidos del día sería una petición más por partido para nada)
const LINEUP_MS = 2 * 3600e3;
const lineupsOf = m => (+new Date(m.date) - Date.now() < LINEUP_MS ? detail(m.id).then(d => d?.lineups || null).catch(() => null) : Promise.resolve(null));
// Cómo están los jugadores de los dos equipos según las noticias de las últimas 48 h (news.js): las recomendaciones se basan en ellas
const newsOf = m => news.statusOfPlayers([String(m.home.id), String(m.away.id)], 48).catch(() => []);

// Los equipos de los partidos de ayer a dentro de 4 días, para unir a ellos las noticias de la prensa (news.js). women: del
// fútbol femenino (una noticia del Barcelona sin decir «femenino» es del masculino)
async function upcomingTeams() {
  const t = madridDay(Date.now());
  const seen = new Map();
  // Su liga (para pedir la plantilla) y su próximo partido sin terminar (al que lleva el aviso de una baja)
  const games = (await between(addDays(t, -1), addDays(t, 4)).catch(() => [])).slice().sort((a, b) => +new Date(a.date) - +new Date(b.date));
  for (const m of games) {
    for (const team of [m.home, m.away]) {
      if (!team?.id) continue;
      const cur = seen.get(team.id);
      if (!cur) seen.set(team.id, { ...team, women: !!BY_ID[m.league]?.women, league: m.league, match: m.state === 'post' ? null : { id: m.id, date: m.date } });
      else if (!cur.match && m.state !== 'post') cur.match = { id: m.id, date: m.date };
    }
  }
  return [...seen.values()];
}

// Los equipos de todas nuestras competiciones, con los nombres con los que pueden salir en una página de SofaScore (sofascore.js): los de
// ESPN, su slug («esp.atletico_madrid»), los otros de cada club (CLUBS) y, de las selecciones, en inglés y en español (SofaScore va en
// el idioma de quien la abre). Una petición por competición, un día en caché
async function todosLosEquipos() {
  const out = new Map();
  for (const lg of LEAGUES) {
    for (const extra of lg.national ? ['', '?lang=es&region=es'] : ['']) {
      const j = await getJSON(`${site(lg.espn)}/teams${extra}`, 24 * 3600e3).catch(() => null);
      for (const x of j?.sports?.[0]?.leagues?.[0]?.teams || []) {
        const t = x?.team;
        if (!t?.id) continue;
        const id = String(t.id), nat = lg.national ? NATIONAL[t.displayName] : null;
        const nombres = [...(nat || []), t.displayName, t.shortDisplayName, t.name, t.nickname, t.location, String(t.slug || '').replace(/^[^.]*\./, '').replace(/_/g, ' '), ...(lg.national ? [] : clubAlts(t))].filter(Boolean);
        // El femenino suele llamarse igual que el masculino («Real Madrid»): en los mensajes, con su apellido
        const name = (nat && nat[0]) || t.displayName || '', prev = out.get(id);
        if (prev) prev.nombres = [...new Set([...prev.nombres, ...nombres])];
        else out.set(id, { id, name: lg.women && !/femen|women|\bw$/i.test(name) ? `${name} (femenino)` : name, espn: lg.espn, nombres: [...new Set(nombres)] });
      }
    }
  }
  return [...out.values()];
}
// La plantilla de ESPN de un equipo, con el id de cada jugador (la de las fotos): un día en caché. Unas ligas la dan agrupada por puesto
async function plantillaDe(t) {
  const j = await getJSON(`${site(t.espn)}/teams/${encodeURIComponent(t.id)}/roster`, 24 * 3600e3);
  const lista = (j?.athletes || []).flatMap(a => (Array.isArray(a?.items) ? a.items : [a]));
  return lista.filter(a => a?.id && (a.displayName || a.fullName)).map(a => ({ id: String(a.id), name: a.displayName || a.fullName }));
}

// Los terminados de los últimos 5 días (lo que miran las noticias), sin los aplazados
async function finishedMatches() {
  const t = madridDay(Date.now());
  return (await between(addDays(t, -5), t)).filter(m => m.state === 'post' && !m.off).map(m => ({ date: m.date, keys: [m.home, m.away].filter(x => x?.id).map(x => String(x.id)) }));
}
const news = footballNews({ leagues: LEAGUES, upcoming: upcomingTeams, finished: finishedMatches });

// Los jugadores de los equipos con partido cercano, para el buscador (shared/search.js)
const players = playerIndex({ name: 'football', teams: async () => (await upcomingTeams()).map(t => ({ ...t, key: String(t.id) })), rosterOf: t => squadOf(BY_ID[t.league].espn, t.id) });

// Partidos de ayer a mañana y directos siempre preparados: el primero que entra no espera a ESPN (shared/cached.js)
warmEvery('football-escudos', 30 * 60e3, prepareCrests, 20e3);
warmEvery('football', 4 * 60e3, () => { const t = madridDay(Date.now()); return Promise.all([between(addDays(t, -1), addDays(t, 1)), live()]); });

// Las líneas de equipos y del partido se guardan solas para medir el modelo (record.js)
const lines = recorder({
  matches: (a, b) => between(madridDay(a), madridDay(b)), teams: m => teamsFor(m, BY_ID[m.league].espn),
  picks: m => picksFor(m, BY_ID[m.league].espn, { all: true }), send: list => client.call('bets', 'POST', '/internal/predictions', { list })
});

migrate('football', path.join(__dirname, 'migrations'))
  // Las fotos de jugadores (si ESPN tiene la suya) duran más: casi no cambian
  // y los resultados de meses pasados (hist:, para el modelo) y las estadísticas de los partidos terminados (pst:, season.js)
  // no cambian: se quedan
  .then(() => query(`DELETE FROM football.cache WHERE key NOT LIKE 'hist:%' AND key NOT LIKE 'pst:%' AND t < now() - CASE WHEN key LIKE 'photo:%' THEN interval '60 days' ELSE interval '7 days' END`))
  .then(() => { news.start(); players.start(); lines.start(); })
  .then(() => sofascore.cargarIndice().catch(e => console.error('[football] fotos de SofaScore:', e.message)))
  // Estadísticas de la temporada: lo que falte, en segundo plano, al arrancar y cada 30 min
  .then(() => { const go = () => season.fill(LEAGUES).catch(e => console.warn('[football] temporada:', e.message)); setTimeout(go, 60e3); setInterval(go, 30 * 60e3); })
  .then(() => start({ name: 'football', port: Number(process.env.PORT) || 4006, routes, health: async () => (await query('SELECT 1'), true) }))
  .catch(e => { console.error(e); process.exit(1); });

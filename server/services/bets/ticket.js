'use strict';
// Leer el ticket de una casa (Winamax, bet365…) a partir del texto de su captura (lo saca ocr.js) y convertirlo en una apuesta
// de la app enlazada a su partido (ref), como si se hubiera apuntado desde el cupón: así sale en «Tus apuestas» y se resuelve sola.
// Todo es puro: los partidos candidatos llegan de fuera (index.js los pide a cada servicio). Nada se guarda aquí: se devuelve un
// borrador que el usuario revisa. El OCR se equivoca a veces (un 8 por un 6, «19 cuarto» por «1º cuarto», «B05» por «BOS»), así
// que todo se compara de forma aproximada y lo que no se reconoce se deja sin enlazar en vez de adivinar.

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const { tipOf } = require('../../shared/tip');
const { num, plain, tokensOf, OU, COMMON, aliasesOf, mentions, periodOf, cleanName, playerTitle } = require('./ticket-text');
const learn = require('./learn');
const round2 = x => Math.round(x * 100) / 100;

// El día que pone bet365, con el mes corto y sin año («Mar 22 dic»): el año, el que lo deja más cerca de hoy
const SHORT_DAY = new RegExp(`\\b(\\d{1,2})\\s+(${MONTHS.map(x => x.slice(0, 3)).join('|')})\\b(?!\\w)`, 'i');
function shortDay(line, now) {
  const m = SHORT_DAY.exec(line);
  if (!m || !(Number(m[1]) >= 1 && Number(m[1]) <= 31)) return null;
  const mo = MONTHS.findIndex(x => x.startsWith(m[2].toLowerCase())), y = new Date(now).getUTCFullYear();
  return [y - 1, y, y + 1].map(v => new Date(Date.UTC(v, mo, Number(m[1]), 12))).sort((a, b) => Math.abs(+a - now) - Math.abs(+b - now))[0].toISOString().slice(0, 10);
}
const madridDay = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

// Cuota: dos decimales, que no sea dinero ni una línea ("Más de 214,5" lleva uno)
const ODDS = /(?:^|[\s[(|])(\d{1,3}[.,]\d{2})(?![\d€]|\s*€)/g;
const FOOTER = /^(importe|imp:|ganancias|cuota total|ref:|completar|cerrar apuesta|reutilizar|apuesta cerrada)/i;

// ¿Qué lado nombra un texto corto («I. Montes de la Torr», cortado por la casa)? Por las palabras de 4 letras o más del nombre,
// enteras o por su principio
function fuzzySide(text, G) {
  const toks = tokensOf(text).filter(t => t.length >= 4);
  const score = side => plain(side.name).split(' ').filter(w => w.length >= 4 && !COMMON.has(w) && toks.some(t => w === t || w.startsWith(t))).length;
  const a = score(G.a), b = score(G.b);
  return a && !b ? 'a' : b && !a ? 'b' : null;
}

// Un partido de un servicio, con a y b orientados como sus claves de mercado (baloncesto: visitante y local; fútbol: local y
// visitante; tenis y MMA: como vienen)
function gameOf(sport, g) {
  if (sport === 'basket') return { sport, id: g.id, start: tipOf(g), league: String(g.league || '').toUpperCase().replace('EUROLEAGUE', 'Euroliga').replace('EUROCUP', 'EuroCup'), a: g.away, b: g.home, event: `${g.away.abbr} @ ${g.home.abbr}` };
  if (sport === 'football') return { sport, id: g.id, start: g.date, league: g.leagueName || '', a: g.home, b: g.away, event: `${g.home.name} - ${g.away.name}` };
  if (sport === 'tennis') return { sport, id: g.id, start: g.date, league: g.tournament || '', a: g.a, b: g.b, event: `${g.a.name} - ${g.b.name}` };
  if (sport === 'mma') return { sport, id: g.id, start: g.date, league: g.orgName || '', a: g.a, b: g.b, event: `${g.a.name} vs ${g.b.name}` };
  return null;
}

// Los partidos que salen en el ticket (con los dos equipos) y la línea donde está cada uno
// more: buscar también los de un solo equipo aunque ya haya alguno entero (bet365, varias selecciones de partidos distintos)
// days: el día que pone el ticket en cada línea ({ línea: '2026-12-22' }): un partido de otro día no es
// En el cupón de Winamax el partido va entero en su línea («Aston Villa - Leeds United»): con un solo equipo reconocido, el otro tiene que
// parecerse, o es otro partido suyo (se enlazaba al Chelsea - Aston Villa)
const otherHalf = (line, f) => String(line || '').split(/\s-\s/).some(h => { const s = fuzzySide(h, f.G); return s && (s === 'a' ? f.G.a : f.G.b).name !== f.partial; });
function findGames(lines, games, placedAt, more = false, days = {}) {
  let found = [];
  const printed = Object.values(days);
  // Lejos de la línea del día (el equipo sale en la selección, «…para el Inter de Milán»), tiene que ser alguno de los que pone
  const otherDay = (G, i) => { const d = days[i] || days[i + 1] || days[i - 1], own = madridDay(G.start); return d ? d !== own : printed.length > 0 && !printed.includes(own); };
  for (const G of games) {
    const A = aliasesOf(G.a, G.sport), B = aliasesOf(G.b, G.sport);
    const la = [], lb = [];
    lines.forEach((l, i) => { if (mentions(A, l)) la.push(i); if (mentions(B, l)) lb.push(i); });
    if (!la.length || !lb.length) continue;
    // Los dos equipos, lo más juntos posible: en un ticket con dos partidos, el de uno con el del otro también «salen los dos»
    // («LA Lakers» de un bloque y «DEN Nuggets» del siguiente no son Lakers - Nuggets)
    const pairs = la.flatMap(i => lb.map(j => ({ i, j, gap: Math.abs(i - j) }))).sort((x, y) => x.gap - y.gap || x.i - y.i);
    const p = pairs[0];
    if (otherDay(G, Math.min(p.i, p.j))) continue;
    found.push({ G, A, B, at: p.gap <= 1 && Object.keys(days).length ? Math.min(p.i, p.j) : p.gap ? Math.min(la[0], lb[0]) : p.i, gap: p.gap, at2: [p.i, p.j] });
  }
  // Cada línea con un equipo es de un solo partido: el que lo tiene más junto
  const cross = f => [plain(f.G.a.name), plain(f.G.b.name)].sort().join('|');
  found = [...found].sort((x, y) => x.gap - y.gap).reduce((ok, f) => (ok.some(g => g.gap < f.gap && cross(g) !== cross(f) && g.at2.some(i => f.at2.includes(i))) ? ok : [...ok, f]), []);
  // Si el OCR se ha comido un equipo («BOS Celtics» leído como "BETA"), vale el partido de un solo equipo nombrado entero o por
  // su apodo (no por la abreviatura, que es corta y sale en cualquier sitio), y se avisa (partial)
  // Con un solo equipo, un apodo lo comparten varios («Kings»: Sacramento y Sydney): gana el que tiene más nombres suyos en el
  // ticket («SAC Kings»: la abreviatura y el apodo), y si empatan dos equipos distintos no se elige ninguno
  if (!found.length || more) {
    const all = lines.join(' ');
    const one = [];
    // Las líneas de los partidos ya encontrados no cuentan: «Inter de Milán» no es medio AC Milan - Frosinone
    const used = new Set();
    for (const f of found) lines.forEach((l, i) => { if (mentions(f.A, l) || mentions(f.B, l)) used.add(i); });
    for (const G of games) {
      if (found.some(f => f.G === G)) continue;
      const A = aliasesOf(G.a, G.sport), B = aliasesOf(G.b, G.sport);
      const strong = list => list.filter(a => a.length >= 4);
      const la = lines.findIndex((l, i) => !used.has(i) && mentions(strong(A), l)), lb = lines.findIndex((l, i) => !used.has(i) && mentions(strong(B), l));
      if ((la < 0) === (lb < 0) || otherDay(G, la >= 0 ? la : lb)) continue;
      const side = la >= 0 ? A : B;
      // Fuera del baloncesto, el nombre entero y largo («Málaga» con «Osasuna» leído «Osasma») vale por dos: no es un apodo
      const named = la >= 0 ? G.a : G.b, full = plain(named.name);
      const whole = G.sport !== 'basket' && full.length >= 6 && mentions([full], all) ? 1 : 0;
      one.push({ G, A, B, at: la >= 0 ? la : lb, partial: named.name, score: side.filter(a => mentions([a], all)).length + whole });
    }
    const top = Math.max(0, ...one.map(f => f.score));
    const best = one.filter(f => f.score === top);
    // Al menos dos nombres suyos (el entero o la abreviatura, más el apodo): un apodo suelto no basta
    if (top >= 2 && new Set(best.map(f => plain(f.partial))).size === 1) found.push(...best);
  }
  // El mismo cruce en dos días: el más cercano a cuando se hizo la apuesta
  const best = new Map();
  for (const f of found) {
    const k = f.partial ? `1|${plain(f.partial)}` : [plain(f.G.a.name), plain(f.G.b.name)].sort().join('|');
    const d = Math.abs(+new Date(f.G.start) - placedAt);
    if (!best.has(k) || d < best.get(k).d) best.set(k, { ...f, d });
  }
  return [...best.values()].sort((x, y) => x.at - y.at);
}

// ---------- Mercados ----------
const PERIOD_NAME = { 1: '1.ª mitad', 2: '2.ª mitad', 11: '1.er cuarto', 12: '2.º cuarto', 13: '3.er cuarto', 14: '4.º cuarto', 21: '1.er set', 22: '2.º set', 23: '3.er set', 24: '4.º set', 25: '5.º set' };

// Estadísticas de jugador: las palabras de las casas → el nombre de la app (PLAYER_STAT de settle.js)
const STAT_WORD = [[/puntos/, 'pts'], [/rebotes/, 'reb'], [/asistencias/, 'ast'], [/triples/, '3pm'], [/robos/, 'stl'], [/tapones/, 'blk'], [/p[eé]rdidas/, 'tov']];
const STAT_NAME = {
  pts: 'Puntos', reb: 'Rebotes', ast: 'Asistencias', '3pm': 'Triples anotados', stl: 'Robos', blk: 'Tapones', tov: 'Pérdidas',
  'ast+pts+reb': 'Pts + Reb + Ast', 'pts+reb': 'Pts + Reb', 'ast+pts': 'Pts + Ast', 'ast+reb': 'Reb + Ast', 'blk+stl': 'Robos + Tapones'
};
function statOf(words) {
  const got = STAT_WORD.filter(([re]) => re.test(words.toLowerCase())).map(([, k]) => k).sort();
  return STAT_NAME[got.join('+')] || null;
}
const fmtLine = l => String(l);
const signed = l => (l > 0 ? `+${l}` : `${l}`);

// Fútbol, jugador: lo que dice bet365 («Courtois - Más de 2.5» + «Paradas del portero»; «Iglesias - 1+ faltas cometidas») → el
// título de los mercados de Winamax que entiende la resolución (FOOTBALL_COUNT y evaluateFootballPlayer de settle.js), con el
// jugador como selección
function footballPlayer(t, sub) {
  let m = /^(.+?)\s+ser[aá] amonestad[oa]/i.exec(t);
  if (m) return { who: cleanName(m[1]), title: 'El jugador recibe una o más tarjetas' };
  // Sin número: «Lautaro Martínez» o «Lautaro Martínez - Marcará» con «Goleador en cualquier momento» debajo, «…marca o asiste»
  m = /^(.+?)(?:\s+-\s+|\s?:\s*|\s+)?(marcar[aá] o (?:dar[aá] una asistencia|asistir[aá])|marca o asiste|(?:marcar[aá]|dar[aá]|da) (?:una asistencia|en cualquier momento|un gol)|marcar[aá]|para (?:marcar|asistir|recibir tarjeta))?$/i.exec(t);
  const says = m ? plain(`${m[2] || ''} ${sub || ''}`) : '';
  if (m && !/\d/.test(m[1]) && !/\b(ambos|equipo|total|empate|resultado|partido|gana|si|no)\b/.test(plain(`${m[1]}`)) && cleanName(m[1]).split(' ').length <= 5 && cleanName(m[1]).length >= 4) {
    const title = /(marca\w*|gol\w*) o (da\w* (una )?)?asist/.test(says) ? 'Marca o asiste' : /asist/.test(says) ? 'Da 1 o más asistencias'
      : /tarjeta|amonestad/.test(says) && !/total|equipo|roja/.test(says) ? 'El jugador recibe una o más tarjetas'
        : /(primer|ultimo) gol|gol de cabeza|fuera del area/.test(says) ? null : /goleador|cualquier momento|marcar/.test(says) && !/equipo|ambos/.test(says) ? 'Goleador' : null;
    if (title) return { who: cleanName(m[1]), title };
  }
  m = /^(.+?)(?:\s+-|\s?:)\s*(?:(\d+)\s*\+\s*(.*)|m[aá]s de (\d+(?:[.,]\d+)?)\s*(.*))$/i.exec(t);
  if (!m) return null;
  const who = cleanName(m[1]);
  const n = m[2] ? Number(m[2]) : Math.floor(num(m[4])) + 1; // «Más de 2.5» = 3 o más
  const what = `${m[3] || m[5] || ''} ${sub || ''}`.toLowerCase();
  if (!(n >= 1) || who.length < 4 || /^jugador$/i.test(who)) return null;
  const title = playerTitle(n, what);
  return title ? { who, title } : null;
}
// Un mercado de jugador escrito a mano, sin el nombre (va en la selección): «Realiza 1 remate», «1+ remates a puerta», «Más de 0.5
// faltas cometidas», «Comete 1 o más faltas», «Goleador», «Tarjeta» → su título; si no es de jugador, null
function playerMarketOf(text) {
  const t = plain(text);
  if (!t || /\b(total|equipo|equipos|ambos|partido|handicap)\b/.test(t)) return null;
  if (/^(goleador|marca (en cualquier momento|un gol)|anytime)/.test(t)) return 'Goleador';
  if (/tarjeta|amonestad/.test(t)) return 'El jugador recibe una o más tarjetas';
  const over = /mas de (\d+(?: \d+)?)/.exec(t); // plain() deja «0.5» en «0 5»
  const n = over ? Math.floor(num(over[1].replace(' ', '.'))) + 1 : Number((/(\d+)/.exec(t) || [])[1] || 1);
  if (!(n >= 1 && n <= 20)) return null;
  return playerTitle(n, t);
}

// Fútbol, estadísticas de un equipo o del partido (bet365): «Lazio - Más de 11.5 remates» con «Equipo visitante - Remates» debajo, «Inter:
// 5+ remates a puerta», «Más de 24.5 remates», «Menos de 25 faltas». Claves team_shots|0|b|11.5, shots|0||24.5…; las tarjetas y los
// córneres del partido llevan las suyas de siempre
const TEAM_STAT = [[/(remates?|tiros?) a (puerta|porteria)/, 'sot', 'Remates a puerta'], [/remates?|tiros?|disparos?/, 'shots', 'Remates'], [/corners?|saques? de esquina/, 'corners', 'Córners'],
  [/faltas?/, 'fouls', 'Faltas'], [/tarjetas?/, 'cards', 'Tarjetas'], [/paradas?/, 'saves', 'Paradas']];
function teamStat(t, sub, G, A, B) {
  const m = /^(?:(.+?)(?:\s+-|\s?:|\s)\s*)?(?:(\d+)\s*(?:\+|o m[aá]s)|(m[aá]s|menos) de (\d+(?:[.,]\d+)?)|(\d+) o menos)\s*(.*)$/i.exec(t);
  if (!m) return null;
  const tail = plain(m[6]), role = /\bvisitante\b/i.test(sub) ? 'b' : /\blocal\b/i.test(sub) ? 'a' : null;
  const st = TEAM_STAT.find(([re]) => re.test(tail)) || TEAM_STAT.find(([re]) => re.test(plain(sub)));
  if (!st || /asistencia|gol|recibidas|jugador|cabeza|fuera del area|ambos|cada equipo/.test(`${tail} ${plain(sub)} ${plain(m[1] || '')}`)) return null;
  // El nombre de delante tiene que ser el del equipo, no parecerse: «Inter» sí, un jugador no
  const teamWords = (g, al) => new Set([...al, ...[g.name, g.short, ...(g.alts || [])].map(plain)].flatMap(x => x.split(' ')));
  const isTeam = (name, g, al) => { const w = plain(name).split(' ').filter(x => !/^(de|del|el|la|los|fc|cf|ac|as|ss|total|equipo|local|visitante)$/.test(x)); const all = teamWords(g, al); return w.length > 0 && w.every(x => all.has(x)) && mentions(al, name); };
  const lead = cleanName(m[1]), after = (/(?:de|del|para) (?:el |la )?(.+)$/i.exec(m[6]) || [])[1] || '';
  const named = n => (n && isTeam(n, G.a, A) ? 'a' : n && isTeam(n, G.b, B) ? 'b' : null);
  const side = named(lead) || role || named(after);
  if (lead && !named(lead) && !/^(total|n[uú]mero total|partido|encuentro|equipo (local|visitante))$/i.test(lead)) return null;
  const raw = num(m[2] || m[4] || m[5]), over = !!m[2] || /^m/i.test(m[3] || '') && !/^menos/i.test(m[3]);
  // «5+» y «5 o más» son más de 4,5; «Más de 5» en «Crear apuesta», 6 o más (sin nulas); «5 o menos», menos de 5,5
  const line = m[2] ? raw - 0.5 : m[5] ? raw + 0.5 : Number.isInteger(raw) ? raw + (over ? 0.5 : -0.5) : raw;
  if (!(line > 0) || line > 99) return null;
  const period = periodOf(t) || periodOf(sub), pre = PERIOD_NAME[period] ? `${PERIOD_NAME[period]} · ` : '';
  return { key: `${side ? 'team_' : ''}${st[1]}|${period}|${side || ''}|${line}`, out: over ? 'over' : 'under', market: `${pre}${side ? `${st[2]} de ${(side === 'a' ? G.a : G.b).name}` : `Total de ${st[2].toLowerCase()}`}`,
    selection: `${over ? 'Más' : 'Menos'} de ${fmtLine(line)}` };
}

// El texto de una selección → { key, out, market, selection } con las claves de odds.js, o null si no se reconoce.
// sub: la línea de debajo en bet365 («Paradas del portero - Otras opciones»), que dice de qué es
// Lo que no se sabe leer entero no se lee a medias: «gana ambas mitades» no es que gane el partido, ni «gana y más de 2,5 goles» es sólo
// una de las dos cosas. Mejor preguntarlo (learn.js)
const NOT_SIMPLE = /ambas (mitades|partes)|(cualquier|alguna|una de las|al menos una) (mitad|parte)|a cero|sin encajar|sin recibir|remont|primer(o|a)? (gol|equipo|en)|ultimo (gol|equipo)|clasifica|margen|exact|resultado correcto|marcador|por (mas|menos|\d)|descanso final|sin empate|empate no|goles? (de|en|entre) \d|(^| )y (mas|menos|ambos|gana|empate|total)|resultado (y|total|ambos)|oportunidad (y|total|ambos)|par impar|(^| )(im)?par( |$)|penalti|prorroga|carrera a|todos los cuartos|anotadores|intervalo|mayor puntuacion|doble doble|triple doble/;
// Los mercados con el título de Winamax («Título - Selección», como salen en su cupón) que las reglas de abajo leían como otro: córneres y
// tarjetas pasaban por goles, los sets por juegos, el primer set por el partido y «gana por KO» por el ganador. undefined: no es de
// estos; null: lo es, pero no hay clave para él (se pregunta)
const PLAYER_TITLE = /^((?:goleador|marca \d+ goles o m[aá]s|marca o asiste|realiza \d+ o m[aá]s (?:remates(?: a puerta)?|paradas)|comete \d+ o m[aá]s faltas|recibe \d+ o m[aá]s faltas|da \d+ o m[aá]s asistencias|el jugador recibe una o m[aá]s tarjetas))\s+-\s+(\p{L}[^\d]{3,})$/iu;
const setOf = t => { const m = /\b([1-5])\s?(?:er|[º°ª9o?*])?\.?\s?set\b|\bset ([1-5])\b/i.exec(t); return m ? 20 + Number(m[1] || m[2]) : 0; };
function titledMarket(t, G, A, B, sideIn) {
  const ou = OU.exec(t), over = ou ? /^m[aá]s$/i.test(ou[1]) : null, line = ou ? num(ou[2]) : null;
  const name = s => (s === 'a' ? G.a : G.b).name, ouSel = () => `${over ? 'Más' : 'Menos'} de ${fmtLine(line)}`;
  const yesNo = /(?:^|[\s:-])s[ií]$/i.test(t) ? 'yes' : /(?:^|[\s:-])no$/i.test(t) ? 'no' : null;
  if (G.sport === 'football') {
    const p = PLAYER_TITLE.exec(t);
    if (p) { const title = p[1][0].toUpperCase() + p[1].slice(1).toLowerCase(); return { key: `wmx|${title}|`, out: 'yes', market: title, selection: cleanName(p[2]) }; }
    const period = periodOf(t), pre = PERIOD_NAME[period] ? `${PERIOD_NAME[period]} · ` : '';
    if (/ganador sin empate|empate no v[aá]lid/i.test(t)) {
      const side = sideIn(t.replace(/^.*(?:sin empate|v[aá]lid[oa])/i, ''));
      return side ? { key: `dnb|${period}||`, out: side, market: `${pre}Empate no válido`, selection: name(side) } : null;
    }
    if (/h[aá]ndicap/i.test(t) && /c[oó]rner|tarjeta/i.test(t)) return null;
    // «Número total córneres - Más de 9,5», «Número total de tarjetas de Everton - Más de 1,5»
    const m = ou && /(?:n[uú]mero )?total (?:de )?((?:c[oó]rner|saques? de esquina|tarjeta|remate|tiro|falta|parada).*)$/i.exec(t.slice(0, ou.index));
    if (m) {
      const st = TEAM_STAT.find(([re]) => re.test(plain(m[1]))), side = sideIn(m[1]);
      if (!st || /jugador/i.test(m[1]) || !(line > 0)) return null;
      return { key: `${side ? 'team_' : ''}${st[1]}|${period}|${side || ''}|${line}`, out: over ? 'over' : 'under', market: `${pre}${side ? `${st[2]} de ${name(side)}` : `Total de ${st[2].toLowerCase()}`}`, selection: ouSel() };
    }
    return undefined;
  }
  if (G.sport === 'tennis') {
    let m = /^(gana al menos un set .+?)\s*[-:]?\s+(s[ií]|no)$/i.exec(t);
    if (m) return { key: `wmx|${m[1]}|`, out: yesNo, market: m[1], selection: yesNo === 'yes' ? 'Sí' : 'No' };
    if ((m = /^(doble resultado \(1º set y partido\))\s*[-:]?\s+(.+ y .+)$/i.exec(t))) return { key: `wmx|${m[1]}|`, out: 'yes', market: m[1], selection: m[2] };
    // De los sets del partido, los saques y las roturas no hay clave: antes salían como juegos
    if (/\bsets\b|doble resultado|al menos un set|\baces\b|dobles? faltas?|breaks?\b|roturas?|tie.?break|desempate/i.test(t)) return null;
    return undefined;
  }
  if (G.sport === 'mma') {
    if (/doble oportunidad|\by\b.*asalto|\bo (sumisi|decisi|ko\b)/i.test(t)) return null;
    if (/llegar[aá] al final|llega a la decisi/i.test(t)) return yesNo ? { key: 'distance|0||', out: yesNo, market: 'Llega a la decisión', selection: yesNo === 'yes' ? 'Sí' : 'No' } : null;
    if (/asaltos?|rounds?/i.test(t)) return ou && !sideIn(t) ? { key: `total_rounds|0||${line}`, out: over ? 'over' : 'under', market: 'Total de asaltos', selection: ouSel() } : null;
    const kind = /sumisi/i.test(t) ? 'sub' : /decisi|a los puntos/i.test(t) ? 'dec' : /\bt?ko\b/i.test(t) ? 'ko' : null, side = sideIn(t);
    if (kind) return side ? { key: `method|0|${kind}|`, out: side, market: `Gana por ${{ sub: 'sumisión', dec: 'decisión', ko: 'KO/TKO' }[kind]}`, selection: name(side) } : null;
    if (/m[eé]todo/i.test(t)) return null;
  }
  return undefined;
}

function marketOf(text, G, A, B, sub = '') {
  let t = cleanName(text);
  const known = !sub ? titledMarket(t, G, A, B, s => { const a = mentions(A, s), b = mentions(B, s); return a && !b ? 'a' : b && !a ? 'b' : fuzzySide(s, G); }) : undefined;
  if (known !== undefined) return known;
  if (NOT_SIMPLE.test(plain(t)) || NOT_SIMPLE.test(plain(sub))) return null;
  // bet365 a veces sólo pone «Más de 4.5» y debajo de qué («Total de goles», «1ª mitad - Total de tarjetas»): se le añade la
  // unidad (y el equipo, si el subtítulo nombra a uno) para que lo reconozcan las reglas de abajo
  if (sub && /^(m[aá]s|menos) de \d+(?:[.,]\d+)?$/i.test(t)) {
    const u = /tarjetas/i.test(sub) ? 'tarjetas' : /c[oó]rners|saques de esquina/i.test(sub) ? 'córners' : /goles/i.test(sub) ? 'goles'
      : /puntos/i.test(sub) ? 'puntos' : /juegos/i.test(sub) ? 'juegos' : '';
    // «Equipo visitante - Total de goles»: el lado según el deporte (fútbol: a es el local; baloncesto: a es el visitante)
    const role = /\bvisitante\b/i.test(sub) ? 'away' : /\blocal\b/i.test(sub) ? 'home' : null;
    const bySide = role && G.sport === 'football' ? (role === 'home' ? 'a' : 'b') : role && G.sport === 'basket' ? (role === 'home' ? 'b' : 'a') : null;
    const a = bySide ? bySide === 'a' : mentions(A, sub), b = bySide ? bySide === 'b' : mentions(B, sub);
    if (u) t = `${t} ${u}${a !== b ? ` de ${(a ? G.a : G.b).name}` : ''}`;
  }
  const period = periodOf(t) || periodOf(sub) || (G.sport === 'tennis' ? setOf(t) || setOf(sub) : 0);
  const pre = PERIOD_NAME[period] ? `${PERIOD_NAME[period]} · ` : '';
  const ou = OU.exec(t);
  const over = ou ? /^m[aá]s$/i.test(ou[1]) : null, line = ou ? num(ou[2]) : null;
  const sideIn = s => { const a = mentions(A, s), b = mentions(B, s); return a && !b ? 'a' : b && !a ? 'b' : fuzzySide(s, G); };

  if (G.sport === 'football') {
    const ts = teamStat(t, sub, G, A, B);
    if (ts) return ts;
    const p = footballPlayer(t, sub);
    if (p && !A.includes(plain(p.who)) && !B.includes(plain(p.who))) return { key: `wmx|${p.title}|`, out: 'yes', market: p.title, selection: p.who };
    // «Ambos equipos recibirán 2 tarjetas o más» (bet365): cards_both, que resuelve settle.js con las tarjetas de cada uno
    const both = /^ambos equipos recibir[aá]n (\d+) (?:tarjetas o m[aá]s|o m[aá]s tarjetas)/i.exec(t);
    if (both) return { key: `cards_both|0||${both[1]}`, out: 'yes', market: `Ambos equipos con ${both[1]} tarjetas o más`, selection: 'Sí' };
    // «Más de 5 tarjetas» (bet365, «Crear apuesta»): sin medio punto es 6 o más, que ahí no hay nulas
    const c = /^(m[aá]s|menos) de (\d+(?:[.,]\d+)?)\s+(tarjetas|c[oó]rners|saques de esquina)/i.exec(t);
    // «Más de 1 tarjetas en la 2ª mitad para el Lazio» («Equipo visitante - 2ª mitad - Tarjetas»): las de un equipo, no las del partido
    const mine = /\bequipo visitante\b/i.test(sub) ? 'b' : /\bequipo local\b/i.test(sub) ? 'a' : c ? sideIn(t.slice(c[0].length)) : null;
    if (c && (mine || period)) {
      const ov = /^m[aá]s/i.test(c[1]), raw = num(c[2]), l = Number.isInteger(raw) ? raw + (ov ? 0.5 : -0.5) : raw, cards = /tarjetas/i.test(c[3]);
      const what = cards ? 'tarjetas' : 'córners', who = mine === 'a' ? G.a.name : mine === 'b' ? G.b.name : '';
      return { key: `${mine ? 'team_' : ''}${cards ? 'cards' : 'corners'}|${period}|${mine || ''}|${l}`, out: ov ? 'over' : 'under',
        market: `${pre}${who ? `${cards ? 'Tarjetas' : 'Córners'} de ${who}` : `Total de ${what}`}`, selection: `${ov ? 'Más' : 'Menos'} de ${fmtLine(l)}` };
    }
    // «Empate o Lazio» + «Doble oportunidad»
    if (/doble oportunidad/i.test(`${t} ${sub}`) && !period) {
      const opts = t.replace(/doble oportunidad/i, ' ').replace(ODDS, ' ');
      const x = /\bempate\b/i.test(opts), a = mentions(A, opts), b = mentions(B, opts) || (!a && fuzzySide(opts, G) === 'b'), a2 = a || (!b && fuzzySide(opts, G) === 'a');
      const out = x && a2 && !b ? '1x' : x && b && !a2 ? 'x2' : !x && a2 && b ? '12' : null;
      const nm = { '1x': `${G.a.name} o empate`, x2: `Empate o ${G.b.name}`, 12: `${G.a.name} o ${G.b.name}` };
      return out ? { key: 'double|0||', out, market: 'Doble oportunidad', selection: nm[out] } : null;
    }
    if (c) {
      const ov = /^m[aá]s/i.test(c[1]), raw = num(c[2]), l = Number.isInteger(raw) ? raw + (ov ? 0.5 : -0.5) : raw;
      const type = /tarjetas/i.test(c[3]) ? 'cards' : 'corners';
      return { key: `${type}|0||${l}`, out: ov ? 'over' : 'under', market: type === 'cards' ? 'Total de tarjetas' : 'Total de córners', selection: `${ov ? 'Más' : 'Menos'} de ${fmtLine(l)}` };
    }
  }
  const label = x => x.abbr || x.short || x.name;
  const unit = G.sport === 'football' ? 'goles' : G.sport === 'tennis' ? 'juegos' : 'puntos';

  if (G.sport === 'basket') {
    // bet365: "Domantas Sabonis - 17+ rebotes" (17 o más: más de 16,5)
    let m = /^(.+?)(?:\s+-|\s?:)\s+(\d+)\s*\+\s*([a-záéíóúñ ]+?)(?:\s+\d|$)/i.exec(t);
    if (m && statOf(m[3]) && !/h[aá]ndicap|cuarto|mitad/i.test(m[1])) {
      const stat = statOf(m[3]), who = cleanName(m[1]), l = Number(m[2]) - 0.5;
      return { key: `player|${stat}|${who.toLowerCase()}|${l}`, out: 'over', market: `${stat} · ${who}`, selection: `Más de ${fmtLine(l)}` };
    }
    // «Elijah Bryant - Más de 14,5 puntos»: con un nombre que no es de los equipos ni del partido, es del jugador. Sin esto pasaba por
    // el total del partido
    m = /^(.+?)\s*[-:]?\s+(m[aá]s|menos) de (\d+(?:[.,]\d+)?)\s+([a-záéíóúñ+ ]+)$/i.exec(t);
    if (m && statOf(m[4]) && !period && !/total|puntos|n[uú]mero|equipo|partido|h[aá]ndicap|cuarto|mitad|jugador|\(/i.test(m[1]) && !sideIn(m[1])) {
      const stat = statOf(m[4]), who = cleanName(m[1].replace(/\s*[-:]\s*$/, '')), l = num(m[3]), ov = /^m[aá]s$/i.test(m[2]);
      if (who.length >= 4) return { key: `player|${stat}|${who.toLowerCase()}|${l}`, out: ov ? 'over' : 'under', market: `${stat} · ${who}`, selection: `${ov ? 'Más' : 'Menos'} de ${fmtLine(l)}` };
    }
    // Winamax: «Número de puntos del jugador (logros) - Anthony Davis - Más de 19,5», «Total del jugador (asistencias + rebotes) - Danny
    // Wolf Más de 5,5», «Total de triples del jugador - …». Si es de un jugador y no se entiende, nada: nunca el total del partido
    m = /(?:total|n[uú]mero)\s+(?:de\s+(.+?)\s+)?del\s+jugador\s*(?:\(([^)]*)\))?/i.exec(t);
    if (m && ou) {
      const stat = statOf(m[1] || m[2] || '');
      const who = cleanName(t.slice(m.index + m[0].length).replace(/\(?\s*logros\s*\)?/i, ' ').replace(OU, ' ').replace(/\s\d{1,3}[.,]\d{2}(?!\d)/g, ' ').replace(/^[\s-]+|[\s-]+$/g, ''));
      if (stat && who.length >= 4 && !/\d/.test(who)) return { key: `player|${stat}|${who.toLowerCase()}|${line}`, out: over ? 'over' : 'under', market: `${stat} · ${who}`, selection: `${over ? 'Más' : 'Menos'} de ${fmtLine(line)}` };
    }
    if (/\bjugador\b|\blogros\b/i.test(t)) return null;
    // Winamax, «Resultado - Real Madrid»: sin la prórroga y con empate, no es «Ganador». Y los triples de un equipo no son sus puntos
    if (/^(?:.{0,14}(?:mitad|cuarto)\s*-\s*)?resultado\s+-\s/i.test(t) || /triples|rebotes|asistencias|robos|tapones|p[eé]rdidas/i.test(t)) return null;
  }
  if (/h[aá]ndicap/i.test(t)) {
    const rest = t.replace(/^.*h[aá]ndicap(?:\s*\([^)]*\))?\s*-?\s*/i, '');
    const side = sideIn(rest), l = /([+-]\s?\d+(?:[.,]\d+)?)/.exec(rest);
    if (side && l) {
      const v = num(l[1]), lineA = side === 'a' ? v : -v;
      return { key: `spread|${period}||${lineA}`, out: side, market: `${pre}Hándicap`, selection: `${label(side === 'a' ? G.a : G.b)} ${signed(v)}` };
    }
    return null;
  }
  // «Ambos marcan: Sí», y en bet365 «Ambos equipos anotarán» (sin Sí ni No: es que sí). «Ambos equipos recibirán 2 tarjetas» no es esto
  if (/ambos (?:equipos )?(marcan|anotar[aá]n|marcar[aá]n)/i.test(t)) {
    const rest = t.replace(/.*(marcan|anotar[aá]n|marcar[aá]n)/i, '');
    const no = /\bno\b/i.test(rest) || /\bno (anotar|marcar)/i.test(t), yes = /(?<!\p{L})s[ií](?!\p{L})/iu.test(rest) || (!no && /anotar[aá]n|marcar[aá]n/i.test(t));
    return yes !== no ? { key: `btts|${period}||`, out: yes ? 'yes' : 'no', market: `${pre}Ambos marcan`, selection: yes ? 'Sí' : 'No' } : null;
  }
  if (/ambos equipos/i.test(t)) return null;
  if (ou && /total|n[uú]mero|puntos|goles|juegos/i.test(t)) {
    // «Número total de saques de banda»: si no son goles, no hay clave, y no son goles
    if (G.sport === 'football' && !/gol/i.test(`${t} ${sub}`) && /total (?:de )?(?!de |del |m[aá]s |menos |partido|encuentro)\p{L}{4}/iu.test(t)) return null;
    const side = sideIn(t.replace(OU, ''));
    if (side) return { key: `team_total|${period}|${side}|${line}`, out: over ? 'over' : 'under', market: `${pre}${unit[0].toUpperCase() + unit.slice(1)} de ${label(side === 'a' ? G.a : G.b)}`, selection: `${over ? 'Más' : 'Menos'} de ${fmtLine(line)}` };
    return { key: `total|${period}||${line}`, out: over ? 'over' : 'under', market: `${pre}Total de ${unit}`, selection: `${over ? 'Más' : 'Menos'} de ${fmtLine(line)}` };
  }
  // bet365 pone sólo el equipo («Barcelona 2.00») y el mercado debajo («Resultado final»): se mira con el subtítulo. Lo de
  // descanso/final o empate no válido, no: es otro mercado
  const ctx = sub ? `${t} ${sub}` : t;
  if (/descanso\s*\/\s*final|sin empate|doble oportunidad/i.test(ctx)) return null;
  if (/ganador|resultado|1x2|gana el partido/i.test(ctx) || sideIn(t)) {
    if (G.sport === 'football' && /\bempate\b/i.test(t.replace(/sin empate/i, ''))) return { key: `moneyline|${period}||`, out: 'x', market: `${pre}Resultado`, selection: 'Empate' };
    const side = sideIn(t.replace(/^.*(ganador|resultado)[^a-z]*/i, '')) || sideIn(t);
    if (side) return { key: `moneyline|${period}||`, out: side, market: G.sport === 'football' && !period ? 'Resultado' : `${pre}Ganador`, selection: label(side === 'a' ? G.a : G.b) };
  }
  return null;
}

// ---------- Leer el ticket ----------
function bookOf(text) {
  if (/reutilizar selecciones|crear apuesta|\bimp:/i.test(text)) return 'bet365';
  if (/ganancias potenciales|ref:\s*\w+\s*\/\s*\d+|\bimporte\b/i.test(text)) return 'Winamax';
  if (/betway/i.test(text)) return 'Betway';
  return '';
}

// "22:03 - 21 noviembre 2026" (Winamax) → fecha; sin ella, null
function placedOf(text) {
  const m = new RegExp(`(?:(\\d{1,2}):?(\\d{2})\\s*-\\s*)?(\\d{1,2})\\s+(?:de\\s+)?(${MONTHS.join('|')})\\s+(?:de\\s+)?(\\d{4})`, 'i').exec(text);
  if (!m) return null;
  const mo = MONTHS.indexOf(m[4].toLowerCase()) + 1;
  const hh = m[1] ? Number(m[1]) : 12, mi = m[2] ? Number(m[2]) : 0;
  if (hh > 23 || mi > 59) return null;
  // Hora de España (sin afinar el cambio de hora: sólo sirve para elegir el día y el partido)
  const iso = `${m[5]}-${String(mo).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00+01:00`;
  const d = new Date(iso);
  return isNaN(+d) ? null : +d;
}

const money = s => { const v = num(String(s).replace(/\.(?=\d{3}\b)/g, '')); return isFinite(v) ? v : null; };

// Las líneas útiles: sin las de rayas y marcas (las barras de progreso salen como "———]]—"), ni las de sólo cifras sueltas
function linesOf(text) {
  return String(text || '').split(/\r?\n/).map(l => l.replace(/[—–_]{2,}.*$/, '').replace(/[|[\]]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(l => l && (l.match(/\p{L}/gu) || []).length >= 3);
}

// ---------- Cupón de bet365 antes de apostar ----------
// La captura del cupón («Selecciones», «Mostrar opciones», «Doble 2.63», «Apostar 0,00€») y no la de la apuesta hecha. Cada
// selección es «Jugador - 3+ asistencias 1.86» (la estadística baja a veces a la línea de abajo), debajo el mercado y el partido
// («DEN Nuggets @ POR Trail Blazers», con la @ leída como «(0)»), y al final «Doble», «Triple»… con la cuota total y el importe.
// Delante de cada selección va la ✕ de quitarla («x», «Xx», «»x») y, en las de «Crear apuesta», un círculo («x o»); la de «Crear
// apuesta» va en un bloque con el partido y su cuota arriba, y puede ir en una doble con otra selección (Nuggets + Ajax)
// La apuesta ya hecha también dice «4 selecciones» encima de «Crear apuesta», pero lleva «Reutilizar» o cuándo se hizo junto a «bet365»
const PLACED = /\breutilizar\b|\bimp:|\b\d{1,2}\s+\p{L}{3}\s+\d{1,2}:\d{2}\s+bet365/iu;
const isSlipText = text => SLIP.test(String(text || '')) && !PLACED.test(String(text || ''));
const SLIP = /mostrar opc|m[aá]s combinadas|\bselecciones\b[^\n]*\bsaldo\b|^\S{0,3}\s*selecciones\b[\s\S]*crear apuesta|^\W*crear apuesta\W*$[\s\S]*^\W{0,3}[xX×]\s+\p{Lu}[^\n]*\s\d{1,3}[.,]\d{2}\b/imu;
const MULTI = /^(doble|triple|cu[aá]druple|qu[ií]ntuple|s[eé]xtuple|s[eé]ptuple|[oó]ctuple|combinada(?:\s*\(\d+\))?)\s+(\d{1,3}[.,]\d{2})(?:\s+(\d[\d.,]*))?/i;
const SLIP_NOISE = /^(?:\S{1,3}\s+)?selecciones\b|mostrar opc|^pciones$|m[aá]s combinadas|^sencillas\b|puntos de ventaja|^\S{0,2}\s*saldo\b|^(doble|triple|cu[aá]druple|qu[ií]ntuple)$/i;
const RING = '◦';
// «Inter de Milán v Lazio», «DEN Nuggets @ POR Trail Blazers»: el partido, nunca una selección
const VERSUS = /^\p{L}[^:+]*\s(?:v|vs\.?|@)\s+\p{Lu}[^:+]*$/u;
// La @ del partido de la NBA sale como «Q», «E», «6», «O», «(0)»…: entre dos equipos con su abreviatura delante («DAL Mavericks Q GS Warriors»)
const AT = /^((?:\S{1,2}\s+)?\p{Lu}{2,3}\s(?:\p{Lu}|76)[\p{L}\d. ]*?)\s(?:[^\p{Ll}\s]{1,3}|a|e)\s(?=\p{Lu}{2,3}\s(?:\p{Lu}|76))/u;
// De qué es la selección, en pequeño debajo de su título
const SLIP_SUB = /^(ganador|resultado|h[aá]ndicap|total|puntos|rebotes|asistencias|triples|robos|tapones|doble)/i;
function fromSlip(text) {
  const src = String(text || '').split(/\r?\n/)
    .map(l => l.replace(/^[\s\u2013\u2014]+/, '').replace(/\bcantidad\b/gi, ' ').replace(/^(\s*[»«>xX×%*]{1,3}\s+)[\u2013\u2014]\s+(?=\p{Lu})/u, '$1').replace(/\s*(?:[\u2013\u2014]+|_{2,}).*$/, '').replace(/[|[\]]/g, ' ').replace(/\s+/g, ' ').trim())
    // Una ✕ o un círculo solos en su línea no son nada, y partían los títulos de dos líneas
    .filter(l => l && !/^[^\p{L}\d€]*(?:[xXoO]{1,3}[^\p{L}\d€]*){0,3}$/u.test(l)).map(l => l.replace(/^(?:\S{1,2}\s+){1,2}(?=(?:encuentro\s*-|apostar\s+\d))/i, ''));
  const lines = [];
  let total = null, stake = null, boxStake = null, payout = null, inBuilder = false, open = null, m;
  // Los bloques de «Crear apuesta», cada uno con su partido y su cuota; open, el que se está leyendo. Pueden ser varios, y detrás ir
  // selecciones sueltas (un triple de Pistons - Thunder, Mavericks - Warriors y una de Raptors - Wizards)
  const builders = [];
  for (let i = 0; i < src.length; i++) {
    let l = src[i];
    if (SLIP_NOISE.test(l)) continue;
    if ((m = MULTI.exec(l))) { total = num(m[2]); if (m[3] && money(m[3]) > 0) stake = money(m[3]); continue; }
    if ((m = /^apostar\s+(\d[\d.,]*)\s*€/i.exec(l))) { if (money(m[1]) > 0) stake = stake ?? money(m[1]); continue; }
    if (/^ganancias pot/i.test(l)) { const v = /(\d[\d.,]*)\s*€/.exec(l) || /^(\d[\d.,]*)\s*€/.exec(src[i + 1] || ''); if (v) { payout = money(v[1]); if (!/€/.test(l)) i++; } continue; }
    if (/^crear apuesta$/i.test(l)) { inBuilder = true; open = null; lines.push('CREAR APUESTA'); continue; }
    // Una cuota con el importe escrito detrás («9.75 | 5,00 |», la casilla «Cantidad» rellena): el importe aparte
    if ((m = /\s(\d{1,3}[.,]\d{2})\s+(\d{1,4},\d{2})$/.exec(l))) { if (money(m[2]) > 0) boxStake = boxStake ?? money(m[2]); l = l.slice(0, m.index + 1 + m[1].length); }
    // Con la ✕ delante, el círculo sale también como «6», «5», «Q»…
    const pre = /^(?:([»«>xX×%*]{1,3})\s+(?:([oO0°Q©\d]{1,3}|[\p{Ll}Y]|[^\p{L}\d\s])\s+)?|([oO0°])\s+)(?=[\p{Lu}\d])/u.exec(l);
    let ring = !!(pre?.[2] || pre?.[3]);
    l = l.slice(pre ? pre[0].length : 0).replace(/\s\(\s?\d\)?\s(?=\p{Lu})/u, ' @ ').replace(AT, '$1 @ ');
    // El partido de «Crear apuesta», con la cuota de todo el bloque: la primera línea con cuota («DEN Nuggets @ POR…», «Inter de Milán v
    // Lazio»). Si la cuota no se lee, por los dos equipos
    if (inBuilder && !open && !ring) {
      m = /\s(\d{1,3}[.,]\d{2})(?:\s+(?:\d{1,5}(?:[.,]\d{2})?|[^\d\s]{1,3}))?$/.exec(l); // detrás, el importe o la casilla «Cantidad» vacía («No)»)
      const name = m ? l.slice(0, m.index) : l;
      // Del segundo en adelante, tiene que ser un partido con su ✕ o su cuota: sin ellas es el de la selección suelta de encima
      if (builders.length ? VERSUS.test(name) && (m || pre?.[1]) : (m && !/\d\s*\+|\bde \d/.test(l)) || VERSUS.test(l)) {
        const line = (m ? l.slice(0, m.index) : l.replace(/\s+\S{0,3}\d\S{0,3}(?:\s+\S{1,3})?$/, '')).trim();
        open = { odds: m ? num(m[1]) : null, at: lines.push(line) - 1 }; builders.push(open); continue;
      }
    }
    // Con un bloque abierto, otro partido lo cierra: con su ✕ o su cuota empieza el siguiente; sin ellas es el de la selección de encima,
    // que era una suelta con la cuota sin leer
    if (open && !ring) {
      m = /\s(\d{1,3}[.,]\d{2})(?:\s+(?:\d{1,5}(?:[.,]\d{2})?|[^\d\s]{1,3}))?$/.exec(l);
      const name = (m ? l.slice(0, m.index) : l).trim();
      if (VERSUS.test(name) && !/\s-\s/.test(name)) {
        if (m || pre?.[1]) { open = { odds: m ? num(m[1]) : null, at: lines.push(name) - 1 }; builders.push(open); continue; }
        const last = lines.findLastIndex(x => x.startsWith(RING));
        if (last > open.at) lines[last] = lines[last].slice(RING.length).trim();
        open = null; lines.push(name); continue;
      }
    }
    // En el bloque, todo lo que lleva la ✕ y no trae cuota es una selección, se entienda o no: así ninguna se pierde
    const priced = /\s\d{1,3}[.,]\d{2}(?:\s+[^\d\s]{1,3})?$/.test(l);
    if (open && !priced && (pre?.[1] || /^(?:\S{1,2}\s+)?encuentro\s*-|\s-\s*\d+\s*\+/i.test(l))) ring = true;
    // Una con su cuota ya no es del bloque: es una selección suelta
    else if (open && !ring && priced) open = null;
    const next = src[i + 1];
    // El equipo partido en dos líneas («Encuentro - Resultado - DAL» / «Mavericks» / «Ganador»)
    if (ring && /\s-\s/.test(l) && !/\d/.test(`${l.replace(/^\S{1,2}\s/, '')}${next || ''}`) && next && !SLIP_SUB.test(next) && /^\W{0,2}\p{Lu}/u.test(next) && SLIP_SUB.test((src[i + 2] || '').replace(/^\W+/, ''))) { l += ` ${next.replace(/^\W+/, '')}`; i++; }
    if (/\s-\s*\d+\s*\+/.test(l) && next && /^\p{Ll}[\p{Ll}\s]*$/u.test(next)) {
      const o = /\s(\d{1,3}[.,]\d{2})$/.exec(l);
      l = o ? `${l.slice(0, o.index)} ${next} ${o[1]}` : `${l} ${next}`;
      i++;
    }
    // Al final de la línea, el dibujo de sustituir al jugador («3+ paradas +]», «$)»)
    lines.push(ring ? `${RING} ${l.replace(/\s+[^\p{L}\d\s]{1,2}$/u, '')}` : l);
  }
  return { text: lines.join('\n'), total, stake: stake ?? boxStake, payout, builders };
}

// ---------- Cupón de Winamax antes de apostar ----------
// «2 selecciones», «Simple | Combinada (2)» y una tarjeta por selección: el partido con su ✕ («Washington Wizards - Toronto Raptors X», a
// veces en dos líneas) y debajo el mercado y la selección seguidos, con la cuota a la derecha de la primera línea («Número de puntos del
// jugador 1,33» / «(logros) - Anthony Davis - Más de» / «19,5»). Al final el importe, la cuota total en un recuadro que casi nunca se lee,
// los botones «2 € 5 € 10 €», las ganancias y «Apostar 3,00 €». El ticket ya hecho no dice nada de esto
const WMX_SLIP = /combo booster|\ball-?in\b|\bsimple\b[^\n]{0,12}\bcombinada\b|\b2\s?€\s+5\s?€\s+10\s?€/i;
// «MyMatch», la «Crear apuesta» de Winamax: arriba su nombre con la cuota de todas («MYMATCH 2,05»), el partido y las selecciones, cada una con su
// ✕ y sin cuota propia. Se suele recortar sólo la tarjeta, sin «Apostar» ni nada más: se reconoce por esa cabecera o por el «(logros)» de sus títulos
const MYMATCH = /^\W*(?:\p{L}{1,2}\s?)?(?:my\s?)?match\b\W*(?:(\d{1,3}[.,]\d{2})\W*)?$/iu;
const isWinamaxSlip = text => { const s = String(text || ''); return (WMX_SLIP.test(s) || /jugador[^\n]*\n?[^\n]*\(logros\)/i.test(s) && !/ganancias|cuota total/i.test(s) || s.split(/\r?\n/).some(l => MYMATCH.test(l))) && !/\bref:|\bimporte\b|crear apuesta|mostrar opc/i.test(s); };
// Dónde empieza otra selección de una MyMatch
const MM_TITLE = /^(?:n[uú]mero|total|resultado|ganador|vencedor|h[aá]ndicap|ambos|goleador|marca|realiza|comete|recibe|da \d|el jugador|doble oportunidad|gana|\d\S{0,3} (?:mitad|parte|cuarto|set)|primera|segunda)(?!\p{L})/iu;
const OU_END = /\b(?:m[aá]s|menos) de \d{1,3}(?:[.,]\d)?$/i;
const WMX_MARKET = /n[uú]mero|total|resultado|ganador|vencedor|h[aá]ndicap|jugador|ambos|goleador|marca|doble oportunidad|logros|\b(m[aá]s|menos) de\b|puntos|goles|mitad|parte|cuarto|\bset\b|juegos|c[oó]rner|tarjeta|remate|\bequipo\b|\bs[ií]\b|\bno\b|empate|\bgana\b|combate|asalto|m[eé]todo/i;
const WMX_NOISE = /combo booster|^\W*\d+ selecci|^\W*simple\b|\bcombinada\b|^\W*sistema\b|\d\s?€\s+\d+\s?€|all-?in|cuotas? (han|ha) cambiado|aceptar/i;
// La ✕ de quitar la selección, como la lee el OCR
const CROSS = /\s+(?:[xX×][^\s\d]?|pi|rF|De)\s*$/;
function fromWinamaxSlip(text) {
  const src = String(text || '').split(/\r?\n/).map(l => l.replace(/[—–_]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(l => /[\p{L}\d]/u.test(l));
  const flat = src.join(' '), cards = [];
  let card = null, m;
  const count = Number((/(\d+)\s+selecci/i.exec(flat) || /combinada\s*\((\d+)\)/i.exec(flat) || [])[1]) || null;
  const stake = (m = /\bapostar\s+(\d[\d.,]*)\s*€/i.exec(flat)) && money(m[1]) > 0 ? money(m[1]) : null;
  const payout = (m = /ganancias potenciales\D{0,20}(\d[\d.,]*)\s*€/i.exec(flat)) && money(m[1]) > 0 ? money(m[1]) : null;
  // Suelta, sin nada del cupón alrededor, una tarjeta con selecciones sin cuota es una MyMatch aunque su cabecera no se lea
  const alone = !WMX_SLIP.test(flat);
  let head = null;
  for (const [i, line] of src.entries()) {
    let l = line;
    // La cabecera, aunque su nombre salga mal («Mare 2,05»), si es lo primero y debajo va el partido
    if ((m = MYMATCH.exec(l)) || (!card && (m = /^\W*\S{1,8}\s+(\d{1,3}[.,]\d{2})\W*$/.exec(l)) && /\p{L}{3}.*\s-\s+\p{Lu}/u.test(src[i + 1] || ''))) { head = { odds: m[1] ? num(m[1]) : null }; card = null; continue; }
    if (WMX_NOISE.test(l)) continue;
    if (/^\W*ganan|\bapostar\b/i.test(l) || (card?.odds && /^\W*\d[\d.,]*\s*€/.test(l))) { if (cards.length) break; continue; }
    // Delante, el balón o el escudo del jugador («7)», «[5]», «(5]», «_.»); detrás, la ✕
    l = l.replace(/^(?:[^\p{L}\d+-]*[\[({|]?\s?[\dOoZzE£]{1,2}\s?[\])}|]\s*|[^\p{L}\d(+-]+\s*|[\dZ£][;:.,]?\s+(?=\p{Lu}|\p{L}{3}[^-]*\s-\s+\p{Lu}))+/u, '');
    // Un resto del escudo solo en su línea («pa») no es nada
    if (/^\W*\p{L}{1,2}\W*$/u.test(l) && !/^\W*(s[ií]|no)\W*$/i.test(l)) continue;
    const cross = CROSS.test(l), bare = l.replace(CROSS, '').replace(/^-\s+(?=\p{Lu})/u, '').replace(/[\s-]+$/, '').trim();
    const versus = /^\p{L}.*\s-\s+\p{Lu}/u.test(bare) && !/\d{1,3}[.,]\d|\(|\s-$/.test(bare) && !WMX_MARKET.test(bare);
    if (versus && (cross || !card || card.body.length)) { card = { game: bare, body: [], odds: head?.odds ?? null, mm: head || alone ? [] : null }; head = null; cards.push(card); continue; }
    if (!card) continue;
    // El partido sigue en la línea de debajo («Oklahoma City Thunder - Detroit» / «Pistons»)
    if (!card.body.length && !WMX_MARKET.test(bare) && !/\d[.,]\d{2}\b/.test(bare) && /^\p{L}/u.test(bare)) { card.game += ` ${bare}`; continue; }
    if (card.mm) {
      // Lo que queda de la ✕ y del círculo que une las selecciones, fuera. La última ya entera: lo de detrás («Apuesta Freebets») no es de ella
      const x = l.replace(CROSS, '').replace(/^[oO0©°]\s+(?=\p{Lu})/u, '').trim(), last = card.mm.at(-1);
      if (MM_TITLE.test(x) && (!last || OU_END.test(last) || cross || /\s-\s+\S/.test(last))) card.mm.push(x);
      else if (last && !OU_END.test(last) && !/apuesta|freebet/i.test(x) && (/\p{L}{2}/u.test(x) || /(\bde|[-+])$/i.test(last))) card.mm[card.mm.length - 1] = `${last} ${x}`;
      card.body = card.mm;
      continue;
    }
    if (!card.odds && (m = /(?:^|\s)[\[(|]?(\d{1,3}[.,]\d{2})[\])|]?\s*$/.exec(l))) { card.odds = num(m[1]); l = l.slice(0, m.index).trim(); }
    // La cuota sin la coma («117») o a medias («33», «1»): en la primera línea del mercado nunca hay una cifra suelta al final
    if (!card.odds && !card.body.length && (m = /^(.*\p{L}{3}\S*)\s+(\d{1,3})(?:\s*[\[(]\s?\d{0,2}[\])]?)?\s*$/u.exec(l)) && !/\s(?:de|a|en)$/i.test(m[1])) {
      if (/^[1-9]\d\d$/.test(m[2])) card.odds = Number(m[2]) / 100;
      l = m[1];
    }
    // Una cifra suelta con la selección ya entera es la cuota total del recuadro («[156]»), no parte de ella
    if (!/\p{L}{2}/u.test(l) && card.body.length && card.odds && !/(\bde|[-(+])$/i.test(card.body.at(-1))) continue;
    if (/[\p{L}\d]/u.test(l)) card.body.push(l);
  }
  const lines = [], legs = [], builders = [];
  for (const c of cards) {
    if (c.mm) {
      if (!c.mm.length) continue;
      const at = lines.push(c.game) - 1, one = c.mm.length === 1;
      for (const x of c.mm) {
        // «OG Anunoby» sale como «06 Anunoby», y a «Más de 25» le falta la coma en las de jugador
        const body = x.replace(/\s+/g, ' ').replace(/ 0[6G] (?=\p{Lu}\p{Ll})/u, ' OG ').replace(/(\p{L})- (?=\p{Lu})/gu, '$1-').replace(/(jugador.*\b(?:m[aá]s|menos) de \d{1,2})5$/i, '$1,5');
        legs.push({ text: body, sub: '', odds: one ? c.odds : null, at: lines.push(body) - 1, ...(one ? {} : { builder: true, builderAt: at }) });
      }
      if (!one) builders.push({ odds: c.odds, legs: c.mm.length, at });
      continue;
    }
    // «Más de 195»: el OCR se ha comido la coma, que en las líneas de jugador siempre es medio punto
    const body = c.body.join(' ').replace(/\s+/g, ' ')
      // Restos de la cuota o del dorsal en medio, el guion partido entre dos líneas («Gilgeous- Alexander»), «2 0 más» y la I leída como l («lliman»)
      .replace(/(jugador)(?: \S{1,4})+ (?=\(logros)/i, '$1 ').replace(/(\p{L})- (?=\p{Lu})/gu, '$1-').replace(/(\d) 0 (?=m[aá]s\b)/i, '$1 o ').replace(/(?<!\p{L})l(?=l\p{Ll})/gu, 'I').replace(/\bc[oó]mer(?=(?:e?s)?\b)/gi, 'córner')
.replace(/(jugador.*\b(?:m[aá]s|menos) de \d{1,2})5(?![\d.,])/i, (x, a) => (/\d{2}$/.test(a) ? `${a},5` : x))
      // «Más de 24,5» es siempre lo último: lo de detrás («15», «Be [156») es del recuadro de la total
      .replace(/^(.*\b(?:m[aá]s|menos) de \d{1,3}[.,]\d)(?!\d)(?!.*\p{L}{4}).*$/iu, '$1').trim();
    if (!body) continue;
    lines.push(c.game); lines.push(body);
    legs.push({ text: body, sub: '', odds: c.odds, at: lines.length - 1 });
  }
  // Si falta la cuota de una sola, sale de la total y de las demás
  const all = stake && payout ? payout / stake : null, own = legs.filter(l => !l.builder), blank = own.filter(l => !l.odds);
  if (all && builders.length === 1 && !builders[0].odds && !own.length) builders[0].odds = round2(all);
  if (all && !builders.length && blank.length === 1 && legs.length === count) { const o = round2(all / legs.reduce((p, l) => p * (l.odds || 1), 1)); if (o > 1) blank[0].odds = o; }
  const priced = [...own, ...builders];
  const prod = priced.length && priced.every(l => l.odds) ? priced.reduce((p, l) => p * l.odds, 1) : null;
  // La total: lo que se gana entre lo que se apuesta (con el Combo Booster es más que multiplicar) o, sin el importe, el producto
  const paid = all;
  const odds = paid && (!prod || Math.abs(paid - prod) / prod > 0.02) ? paid : prod ?? paid;
  return { lines, legs, builders, count, prod, paid, stake: stake ?? (payout && prod ? round2(payout / prod) : null), payout, odds: odds ? round2(odds) : null };
}

// Texto del OCR → lo que dice el ticket (sin enlazar). legs: { text, odds, at } con la línea donde empieza cada selección
// slip: es el cupón de bet365 aunque este texto no lo diga (scan.js lo lee dos veces y en una puede faltar la cabecera)
function parseTicket(text, { slip: isSlip = false, now = Date.now() } = {}) {
  text = String(text || '').replace(/(?<!\p{L})M(?:e|ce)(?=\p{Lu}\p{Ll})/gu, 'Mc'); // «MeCain», «MceCain»
  const wmx = !isSlip && isWinamaxSlip(text) ? fromWinamaxSlip(text) : null;
  if (wmx) return { book: 'Winamax', kind: wmx.builders.length === 1 && wmx.legs.every(l => l.builder) ? 'builder' : wmx.legs.length > 1 ? 'combo' : 'single', stake: wmx.stake, payout: wmx.payout, odds: wmx.odds, placedAt: null, cashout: null, legs: wmx.legs, lines: wmx.lines, days: {}, warnings: [], ...(wmx.builders.length ? { builders: wmx.builders } : {}),
    winamaxSlip: { count: wmx.count, prod: wmx.prod, paid: wmx.paid } };
  const slip = isSlip || isSlipText(text) ? fromSlip(text) : null;
  // «Menosde5», «Másde0.5»: el OCR a veces se come los espacios
  const raw = (slip ? slip.text : String(text || '')).replace(/(?<!\p{L})(m[aá]s|menos)\s*de\s*(?=\d)/giu, '$1 de ');
  const lines = linesOf(raw);
  const book = slip ? 'bet365' : bookOf(raw);
  const out = { book, kind: 'single', stake: null, payout: null, odds: null, placedAt: placedOf(raw), cashout: null, legs: [], lines };
  const flat = raw.replace(/\s+/g, ' ');
  let m;
  // bet365: arriba, cuándo se hizo («mar 22 dic 02:51 bet365»); junto a los equipos, el día del partido
  out.days = {};
  if (book === 'bet365') lines.forEach((l, i) => {
    const d = shortDay(l, now), h = /\b(\d{1,2}):(\d{2})\b/.exec(l);
    if (!d) return;
    if (i < 2 && h && /^\W*(lun|mar|mi[eé]|jue|vie|s[aá]b|dom)\b/i.test(l)) out.placedAt = out.placedAt ?? +new Date(`${d}T${h[1].padStart(2, '0')}:${h[2]}:00+01:00`);
    else out.days[i] = d;
  });
  if ((m = /importe\D{0,80}?(\d[\d.,]*)\s*€/i.exec(flat))) out.stake = money(m[1]);
  if ((m = /cuota total\D{0,40}?(\d{1,3}[.,]\d{2})/i.exec(flat))) out.odds = num(m[1]);
  if ((m = /(\d[\d.,]*)\s*€\s*apuesta cerrada/i.exec(flat))) out.cashout = money(m[1]);
  // bet365: arriba "10,00€ Simple" / "8,27€ Crear apuesta"; abajo "Imp: … 10,00€ 50,00€"
  // (si los dos dicen lo mismo, el importe está confirmado y no se corrige con las ganancias)
  let header = null, imp = null;
  if ((m = /^\s*(\d[\d.,]*)\s*€\s*(simple|crear apuesta|combinada|doble|triple|cu[aá]druple)/im.exec(raw))) { header = money(m[1]); out.stake = out.stake ?? header; }
  if ((m = /imp:\s*(?:ganancias\s*)?(\d[\d.,]*)\s*€\s*(\d[\d.,]*)\s*€/i.exec(flat))) { imp = money(m[1]); out.stake = out.stake ?? imp; out.payout = out.payout ?? money(m[2]); }
  // Con las ganancias cortadas en la captura («Imp: Ganancias», «20,00€»), la única cifra es el importe
  else if ((m = /imp:\s*(?:gan\p{L}*\W*)?(\d[\d.,]*)\s*€/iu.exec(flat))) { imp = money(m[1]); out.stake = out.stake ?? imp; }
  // Winamax: «Ganancias (potenciales) … 20,88 €» («Gananciss» también, que el OCR se come letras); después de lo de bet365, que pone
  // «Imp: Ganancias» y debajo el importe y luego las ganancias
  if (out.payout == null && imp == null && (m = /ganan\w*(?: potenciales)?\D{0,80}?(\d[\d.,]*)\s*€/i.exec(flat))) out.payout = money(m[1]);
  // Winamax, cerrada antes de tiempo: la etiqueta «Cashout» y en «Ganancias» lo cobrado (las abiertas dicen «Ganancias potenciales»)
  if (out.cashout == null && /\bcash ?out\b/i.test(raw) && out.payout != null && !/ganancias potenciales/i.test(flat)) out.cashout = out.payout;
  if ((m = /crear apuesta\s+(\d{1,3}[.,]\d{2})/i.exec(flat))) { out.kind = 'builder'; out.odds = num(m[1]); }
  // Varias «Crear apuesta» en la misma, cada una con su partido debajo: una combinada de todas. La cuota total no sale: el producto
  const blocks = slip ? [] : lines.map((l, at) => ({ at, m: /crear apuesta(?:\s+(\d{1,3}[.,]\d{2}))?/i.exec(l), l })).filter(b => b.m && !/€/.test(b.l)).map(b => ({ at: b.at, odds: b.m[1] ? num(b.m[1]) : null }));
  if (blocks.length > 1) { out.kind = 'combo'; out.blocks = blocks; out.odds = blocks.every(b => b.odds) ? round2(blocks.reduce((p, b) => p * b.odds, 1)) : null; }
  if (out.kind === 'single' && /combinada/i.test(raw)) out.kind = 'combo';

  // Las selecciones: bet365 las pone una por línea ("Jugador - 10+ rebotes", "1º cuarto - Hándicap - SAC Kings +4.5 puntos");
  // Winamax, el mercado y debajo la selección, a veces partidos en varias líneas: se juntan hasta tener cuota y selección
  // bet365: cada selección es un título y debajo, más pequeño, de qué es («Paradas del portero - Otras opciones», «Rebotes»)
  // «Equipo visitante - Total de goles - 3 opciones» es el subtítulo de «Más de 0», no otra selección
  const isLeg365 = l => l.startsWith(RING) || !/^(?:\S{1,2}\s+)?jugador\b/i.test(l) && !/^(?:\S{1,2}\s+)?equipo (local|visitante)\b/i.test(l) && (
    // «Gustav Isaksen: 2+ remates a puerta»: bet365 también lo pone con dos puntos
    /(?:\s-|\p{L}\s?:)\s*\d+\s*\+\s*\p{L}/u.test(l) || /\s-\s*h[aá]ndicap\s*-|\s-\s*total[^-]*-|\s-\s*ganador[^-]*-/i.test(l) ||
    /\s-\s*(m[aá]s|menos) de \d/i.test(l) || /^(?:\S{1,2}\s+)?ambos equipos (anotar|marcar|recibir)/i.test(l) || /^(?:\S{1,2}\s+)?encuentro\s*-\s*resultado\s*-/i.test(l) ||
    /^(?:\S{1,2}\s+)?(m[aá]s|menos) de \d+(?:[.,]\d+)? (tarjetas|c[oó]rners|goles|puntos|juegos|remates|tiros|faltas|paradas|saques|asistencias|rebotes|triples)/i.test(l) || /\sser[aá] amonestad/i.test(l));
  const isMarket = l => !FOOTER.test(l) && !/crear apuesta|reutilizar|simple|combinada/i.test(l) &&
    /total|h[aá]ndicap|ganador|resultado|jugador|n[uú]mero|ambos|doble oportunidad|1x2/i.test(l);
  // La viñeta de bet365 sale como "9", "o", "S%"…: un carácter, o dos con un símbolo (no «TJ McConnell» ni «J. Smith»)
  const stripBullet = l => l.replace(RING, '').trim().replace(/^(?:\S|[^\p{L}\s.']\S|\S[^\p{L}\s.'])\s+(?=\p{Lu})/u, '');
  // bet365 también pone sólo «Más de 4.5» y el mercado debajo («Total de goles»). Winamax tiene líneas así (la selección bajo el
  // mercado), así que eso sólo cuenta en los de bet365
  // …y también sólo el equipo y la cuota («Barcelona 2.00», con «Resultado final» debajo). El marcador de abajo («Barcelona 3»)
  // no lleva decimales, y el importe, el €
  const endsInOdds = l => book === 'bet365' && /\s\d{1,3}[.,]\d{2}$/.test(l) && !/€|crear apuesta/i.test(l);
  const bareOu = l => book === 'bet365' && /^(?:\S{1,2}\s+)?(m[aá]s|menos) de \d+(?:[.,]\d+)?(?:\s+\d{1,3}[.,]\d{2})?$/i.test(l);
  if (book === 'bet365' || lines.some(isLeg365)) {
    // El subtítulo puede repetir el título con otras palabras («Ambos equipos recibirán 2 o más tarjetas»): se reconoce porque
    // empieza igual, y no cuenta como otra selección
    const first3 = l => plain(stripBullet(l)).split(' ').slice(0, 3).join(' ');
    for (let i = 0; i < lines.length; i++) {
      // «Empate o Lazio» no lleva nada que lo distinga: lo dice la línea de debajo («Doble oportunidad»)
      const bySub = book === 'bet365' && /^doble oportunidad\b|^resultado final\b/i.test(lines[i + 1] || '') && !/crear apuesta|€/i.test(lines[i]) && !FOOTER.test(lines[i]);
      const title = l => isLeg365(l) || bareOu(l) || (endsInOdds(l) && !VERSUS.test(l.replace(/\s\d{1,3}[.,]\d{2}$/, '')));
      if (!title(lines[i]) && !bySub) continue;
      const at = i;
      let t = stripBullet(lines[i]);
      // Un título largo sigue en la línea de debajo («…en la 2ª mitad para el Inter de» / «Milán»)
      if (book === 'bet365' && /\s(de|del|el|la|los|las|para)$/i.test(t) && lines[i + 1] && !title(lines[i + 1]) && !FOOTER.test(lines[i + 1])) { t += ` ${lines[i + 1]}`; i++; }
      // Y en el cupón, un título partido sigue en minúscula («…2 tarjetas» / «o más»)
      else if (lines[at].startsWith(RING) && /^\p{Ll}/u.test(lines[i + 1] || '') && !title(lines[i + 1])) { t += ` ${lines[i + 1]}`; i++; }
      const next = lines[i + 1];
      let sub = '';
      if (next && !FOOTER.test(next) && (!title(next) || first3(next) === first3(lines[i]))) { sub = next; i++; }
      const o = [...t.matchAll(ODDS)].at(-1);
      out.legs.push({ text: o ? t.slice(0, o.index).trim() : t, sub, odds: o ? num(o[1]) : null, at });
    }
  } else {
    for (let i = 0; i < lines.length; i++) {
      if (!isMarket(lines[i])) continue;
      let block = lines[i], at = i;
      for (let j = i + 1; j < lines.length && j <= i + 3; j++) {
        const hasOdds = [...block.matchAll(ODDS)].length > 0, hasSel = OU.test(block) || !/jugador|total|n[uú]mero/i.test(block);
        if (hasOdds && hasSel) break;
        if (FOOTER.test(lines[j]) || isMarket(lines[j])) break;
        block += ` ${lines[j]}`; i = j;
      }
      const o = [...block.matchAll(ODDS)].at(-1);
      out.legs.push({ text: o ? `${block.slice(0, o.index)} ${block.slice(o.index + o[0].length)}`.replace(/\s+/g, ' ').trim() : block, odds: o ? num(o[1]) : null, at });
    }
  }
  // Una «selección» sin cuota ni «Más/Menos de» es ruido del OCR («Cuota total» mal leído sale como "Gtatotal E")
  if (book !== 'bet365') out.legs = out.legs.filter(l => l.odds || OU.test(l.text));
  if (out.legs.length > 1 && out.kind === 'single') out.kind = 'combo';
  if (slip) {
    // Las de «Crear apuesta» (con el círculo) van con su partido de arriba y sin cuota propia: la del bloque
    // (linesOf quita líneas: su sitio se busca por el texto, en orden)
    const texts = slip.text.split('\n');
    let from = 0;
    const blocks = slip.builders.map(b => { const at = lines.indexOf(linesOf(texts[b.at])[0], from); if (at >= 0) from = at + 1; return { ...b, at }; });
    for (const l of out.legs) if (blocks.length && lines[l.at]?.startsWith(RING)) { l.builder = true; l.odds = null; l.builderAt = blocks.filter(b => b.at >= 0 && b.at < l.at).at(-1)?.at ?? -1; }
    out.builders = blocks.map(b => ({ odds: b.odds, legs: out.legs.filter(l => l.builderAt === b.at).length }));
    const own = out.legs.filter(l => !l.builder);
    out.slipTotal = slip.total != null;
    out.stakeSeen = !!slip.stake;
    out.kind = blocks.length === 1 && !own.length ? 'builder' : out.legs.length > 1 ? 'combo' : 'single';
    // La cuota del bloque que no se ha leído, de lo que se gana entre lo que se apuesta
    if (blocks.length === 1 && !blocks[0].odds && !own.length && slip.stake > 0 && slip.payout > slip.stake) blocks[0].odds = round2(slip.payout / slip.stake);
    // La de todos los bloques juntos: sólo si se ha leído la de cada uno
    out.builderOdds = blocks.length && blocks.every(b => b.odds) ? blocks.reduce((p, b) => p * b.odds, 1) : null;
    out.odds = slip.total ?? (out.builderOdds ? (own.every(l => l.odds) ? round2(own.reduce((p, l) => p * l.odds, out.builderOdds)) : null) : blocks.length ? null : out.odds);
    // Sin la total («Triple 6.00» no se ha leído), lo que se gana entre lo que se apuesta, si cuadra con el producto: es la buena (bet365
    // redondea cada una) y confirma que no falta ninguna. Sin el importe tampoco, el entero que sale («60,00€» a 5,98 son 10 €)
    if (!slip.total && blocks.length && own.length + blocks.length > 1 && out.odds && slip.payout) {
      const st = slip.stake || Math.round(slip.payout / out.odds), all = st > 0 ? slip.payout / st : 0;
      if (Math.abs(all - out.odds) / out.odds < (slip.stake ? 0.03 : 0.006)) { out.odds = round2(all); if (slip.stake) out.slipTotal = true; else slip.stake = st; }
    }
    // Sin el importe escrito, de lo que dice que se gana
    out.stake = slip.stake || (slip.payout && out.odds ? round2(slip.payout / out.odds) : out.stake);
  }
  if (out.odds == null) out.odds = out.legs.length === 1 ? out.legs[0].odds : out.legs.every(l => l.odds) && out.legs.length ? round2(out.legs.reduce((p, l) => p * l.odds, 1)) : null;
  // El importe se comprueba con las ganancias: importe × cuota = ganancias (el OCR confunde 8 y 6)
  out.warnings = [];
  // No se toca si bet365 lo dice dos veces igual, ni con un «aumento de ganancias» (las ganancias llevan el premio)
  const confirmed = header != null && imp != null && Math.abs(header - imp) < 0.01;
  if (out.odds && out.payout && out.payout > 0 && !out.cashout && !confirmed && !/aumento|boost/i.test(raw)) {
    const fromPayout = round2(out.payout / out.odds);
    // Sólo si se parece a lo leído (una cifra mal leída): una perdida dice «Ganancias 0,00 €», y un 0 mal leído no es el importe
    const near = !out.stake || (fromPayout > out.stake / 2 && fromPayout < out.stake * 2);
    if (near && (!out.stake || Math.abs(out.stake * out.odds - out.payout) > 0.06)) {
      if (out.stake) out.warnings.push(`El importe se leyó como ${String(out.stake).replace('.', ',')} €; por las ganancias, son ${String(fromPayout).replace('.', ',')} €.`);
      out.stake = fromPayout;
    }
  }
  return out;
}

// Lo leído + los partidos candidatos → borrador de apuesta (como lo guarda store.saveBet) y qué se ha enlazado
// rules: lo que se le ha enseñado (learn.js), que manda sobre las reglas de aquí
function linkTicket(t, all, now = Date.now(), rules = []) {
  const games = learn.withTeams(all, rules);
  const placedAt = t.placedAt ?? now;
  const found = findGames(t.lines, games, placedAt, t.book === 'bet365' && t.kind !== 'builder' && t.legs.length > 1, t.days).filter(f => !t.winamaxSlip || !f.partial || otherHalf(t.lines[f.at], f));
  const legs = t.legs.map((l, n) => {
    // Su partido: el que está justo encima en el ticket (Winamax) o, si no hay, el de debajo (bet365 lo pone al final)
    const above = found.filter(f => f.at <= l.at).at(-1), below = found.find(f => f.at > l.at);
    // bet365 lo pone debajo de cada selección, antes de la siguiente: si en su hueco no hay ninguno reconocido, no se le da el de
    // otra selección (una doble de dos partidos se enlazaba entera al único que se reconocía)
    const next = t.legs[n + 1]?.at ?? Infinity;
    const own = found.find(f => f.at > l.at && f.at < next);
    const perLeg = t.book === 'bet365' && t.kind !== 'builder' && t.legs.length > 1 && found.some(f => f.at > t.legs[0].at);
    const block = l.builder ? found.find(x => x.at === l.builderAt) || null : null;
    // Con varias «Crear apuesta», el partido de debajo de la suya, sin pasar a la siguiente
    const end = t.blocks?.find(b => b.at > l.at)?.at ?? Infinity;
    const f = t.blocks ? found.find(x => x.at > l.at && x.at < end) || null : l.builder && (block || t.builders?.length > 1) ? block : (perLeg ? own || null : above || below || (found.length === 1 ? found[0] : null));
    // «Crear apuesta»: una cuota para todas, la de la apuesta (las selecciones, sin cuota: 0). Una que no se ha leído, también 0
    const odds = t.kind === 'builder' ? 0 : l.odds || (t.legs.length === 1 ? t.odds : null) || 0;
    // El partido como sale en el ticket, para aprender cómo llama la casa a los equipos cuando se elija cuál es
    const near = f ? null : (l.builder && l.builderAt >= 0 ? t.lines[l.builderAt] : t.lines.slice(l.at, Math.min(next, l.at + 5)).find(x => VERSUS.test(x)) || t.lines.find(x => VERSUS.test(x))) || null;
    const said = { sub: l.sub || '', near };
    if (!f) return { said, leg: { event: '', league: '', market: l.text, selection: '', odds, status: 'pending' }, linked: false, text: l.text, why: 'No encuentro el partido entre los de esos días' };
    const mk = learn.recall(rules, l.text, l.sub, f.G) || marketOf(l.text, f.G, f.A, f.B, l.sub);
    const base = { event: f.G.event, league: f.G.league, odds, status: 'pending', sport: f.G.sport };
    if (!mk) return { said, match: f.G.id, none: learn.isNone(rules, l.text, l.sub, f.G), leg: { ...base, market: l.text, selection: '' }, linked: false, text: l.text, game: f.G.event, why: 'No reconozco el mercado: complétalo a mano' };
    const ref = { sport: f.G.sport, match: f.G.id, key: mk.key, out: mk.out, start: f.G.start };
    return { said, match: f.G.id, leg: { ...base, market: mk.market, selection: mk.selection, ref }, linked: true, text: l.text, game: f.G.event };
  });
  // El día de la apuesta: el del ticket (Winamax lo pone) o, si no lo trae (bet365), el de su partido, no el de hoy: la captura
  // se puede subir días después
  const start = legs.map(x => x.leg.ref?.start).find(Boolean);
  const date = new Date(t.placedAt ?? (start ? +new Date(start) : now)).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  const notes = t.kind === 'builder' || t.blocks || t.builders?.length ? `Crear apuesta de ${t.book || 'la casa'}` : '';
  const common = { date, bookmaker: t.book, stake: t.stake ?? 0, notes, ...(t.cashout ? { status: 'cashout', cashout: t.cashout } : { status: 'pending', cashout: 0 }) };
  let draft;
  if (legs.length === 1 && t.kind !== 'builder') {
    const { leg } = legs[0];
    draft = { ...common, ...(leg.sport ? { sport: leg.sport } : {}), league: leg.league, event: leg.event, market: leg.market, selection: leg.selection, odds: t.odds || leg.odds, ...(leg.ref ? { ref: leg.ref } : {}) };
  } else {
    draft = { ...common, odds: t.odds, legs: legs.map(x => x.leg) };
  }
  const partial = [...new Set(found.filter(f => f.partial).map(f => `${f.G.event} (sólo se lee ${f.partial})`))];
  const warnings = [...(t.warnings || []), ...partial.map(p => `El partido se ha reconocido por un solo equipo: ${p}. Comprueba que es el tuyo.`)];
  if (!t.stake) warnings.push('No se ha podido leer el importe: ponlo en el formulario («Revisar en el formulario»).');
  return { book: t.book, kind: t.kind, draft, legs: legs.map(({ linked, text, game, why, said, match, none }) => ({ ...(none ? { none } : {}), linked, text, game: game || null, why: why || null, sub: said.sub, near: said.near, match: match || null })), warnings };
}

// Una apuesta guardada sin partido (apuntada a mano, o desde un sitio que no lo guardaba) → su ref, si el texto lo dice sin dudas:
// los dos equipos de un solo partido en «evento» y un mercado que se reconoce en «mercado + selección». Lo usa la resolución
// (settle.js) para seguirla y resolverla; ante la duda, null. date: el día de la apuesta (para elegir entre dos cruces iguales)
// aliases: lo que el usuario enseñó que significa un mercado que no se reconocía ({ texto: mercado de la app }, aliasOf)
function guessRef(item, games, date, aliases) {
  const at = date ? +new Date(`${date}T12:00:00Z`) : Date.now();
  const found = findGames([String(item.event || '')], games, at).filter(f => !f.partial);
  if (found.length !== 1) return null;
  const f = found[0];
  const mk = readMarket(item, f.G, f.A, f.B, aliases);
  return mk ? { sport: f.G.sport, match: f.G.id, key: mk.key, out: mk.out, start: f.G.start, guessed: true } : null;
}

// Una selección escrita a mano al corregir un ticket («Florian Wirtz - 2 o más remates», «Más de 2,5 goles») → su ref en ese partido,
// con las reglas del lector de tickets y, si no, las del formulario. id: el partido elegido; sin él, el que diga el evento
function linkText(text, { id, event }, games, date, aliases, sub = '') {
  const G = (id && games.find(g => String(g.id) === String(id))) || null;
  const found = G ? [] : findGames([String(event || '')], games, date ? +new Date(date) : Date.now()).filter(f => !f.partial);
  const f = G ? { G, A: aliasesOf(G.a, G.sport), B: aliasesOf(G.b, G.sport) } : found.length === 1 ? found[0] : null;
  if (!f) return null;
  const mk = marketOf(String(text), f.G, f.A, f.B, sub) || readMarket({ market: text, selection: '' }, f.G, f.A, f.B, aliases);
  return mk ? { event: f.G.event, league: f.G.league, market: mk.market, selection: mk.selection || '', ref: { sport: f.G.sport, match: f.G.id, key: mk.key, out: mk.out, start: f.G.start } } : null;
}

// La clave con la que se guarda un mercado enseñado: sin acentos ni mayúsculas
const aliasKey = s => plain(s).slice(0, 80);
const aliasOf = (market, aliases) => (aliases && aliases[aliasKey(market)]) || market;
// Mercado y selección escritos a mano → { key, out }, o null si no se entiende. Primero lo que el usuario enseñó (aliases)
function readMarket(item, G, A, B, aliases) {
  const market = aliasOf(String(item.market || ''), aliases), sel = cleanName(item.selection);
  // Fútbol, de jugador: el mercado sin el nombre y el jugador en la selección («Comete 1 o más faltas» + «Florian Wirtz»)
  if (G.sport === 'football') {
    const p = playerMarketOf(market);
    if (p && sel.length >= 4 && !/^(s[ií]|no|m[aá]s de|menos de)(?!\p{L})/iu.test(sel) && !mentions(A, sel) && !mentions(B, sel)) return { key: `wmx|${p}|`, out: 'yes', market: p };
  }
  // Como lo escribe la app: «Córners de Hull City» o «Total de tarjetas» + «Más de 3.5». Sin esto, «Córners de Hull City» pasaba por «gana Hull»
  const st = G.sport === 'football' && /^(?:total de )?(c[oó]rners|tarjetas|remates a puerta|remates|faltas|paradas)(?: de (.+))?$/i.exec(market.trim()), ou = st && /^(m[aá]s|menos) de (\d+[.,]5)$/i.exec(sel);
  if (ou) {
    const type = TEAM_STAT.find(([re]) => re.test(plain(st[1])))[1], a = !!st[2] && mentions(A, st[2]), b = !!st[2] && mentions(B, st[2]);
    if (st[2] && a === b) return null; // ni uno ni otro, o los dos: no se adivina
    return { key: `${st[2] ? 'team_' : ''}${type}|0|${st[2] ? (a ? 'a' : 'b') : ''}|${num(ou[2])}`, out: /^m[aá]s/i.test(ou[1]) ? 'over' : 'under', market };
  }
  const mk = marketOf(`${market} ${sel}`.trim(), G, A, B);
  return mk && !mk.key.startsWith('wmx|') ? mk : null; // los de jugador miran la selección, que aquí es otra cosa
}

// ¿Se entiende lo que se ha escrito en el formulario? Con un partido hecho del propio texto del evento («Liverpool - Manchester
// United»): sirve para avisar mientras se escribe, no para enlazar. null si aún no hay partido o mercado que mirar
function understands(sport, item, aliases) {
  const parts = String(item.event || '').split(/\s+(?:-|vs\.?|@|–)\s+/i).map(s => s.trim()).filter(Boolean);
  if (parts.length !== 2 || !String(item.market || '').trim() || !['football', 'tennis', 'mma'].includes(sport)) return null;
  const side = name => ({ name, alt: [] });
  const G = { sport, id: '', a: side(parts[0]), b: side(parts[1]) };
  const mk = readMarket(item, G, aliasesOf(G.a, sport), aliasesOf(G.b, sport), aliases);
  return { known: !!mk, market: mk ? mk.market : null };
}

// ¿Cuadra la lectura del cupón? Las cuotas leídas (y la del bloque de «Crear apuesta») multiplicadas dan la total de «Doble»,
// «Triple»… (bet365 redondea: 3 % de margen). Sin total (una «Crear apuesta» sola), que tenga su cuota, dos selecciones o más y
// el importe escrito (no sacado de las ganancias, que con una selección comida sale cualquier cosa). Y ninguna línea de jugador sin
// su estadística («Scoot Henderson - 3+» a secas no se puede reconocer). Es lo que dice que no se ha comido ninguna línea
function slipOk(t) {
  const own = t.legs.filter(l => !l.builder);
  if (t.legs.some(l => /\d\s*\+$/.test(l.text))) return false;
  // Un bloque sin ninguna selección, o con una sola: falta alguna
  if (t.builders?.some(b => b.legs < 2)) return false;
  if (!t.slipTotal) return t.kind === 'builder' && !!t.builderOdds && t.legs.length > 1 && !!t.stakeSeen;
  if (own.some(l => !l.odds) || t.legs.length < 2) return false;
  const prod = own.reduce((p, l) => p * l.odds, t.builderOdds || 1);
  return Math.abs(prod - t.odds) / t.odds < 0.03;
}
// ¿Está entera cualquier otra captura? Con su cuota, su importe y, en una combinada, la cuota de cada selección. Si no, se lee de más maneras
// El cupón de Winamax: tantas selecciones como dice arriba, todas con cuota y su «Más de 19,5» entero, y el producto cuadra con lo que se gana
const wmxOk = t => { const w = t.winamaxSlip; return t.legs.length > 0 && (!w.count || w.count === t.legs.length || w.count === t.legs.filter(l => !l.builder).length + (t.builders?.length ?? 0)) && !t.builders?.some(b => !b.odds) && t.legs.every(l => (l.odds || l.builder) && !/\b(m[aá]s|menos)( de)?$/i.test(l.text) && !/h[aá]ndicap.*[^+\d.,-]\d{1,2}(?:[.,]\d)?$/i.test(l.text) && !/-$/.test(l.text)) && (!w.paid || w.paid > w.prod * 0.98); };
const readOk = t => t.winamaxSlip ? wmxOk(t) : t.legs.length > 0 && !!t.odds && !!t.stake && t.legs.every(l => l.odds || l.builder || t.legs.length === 1 || t.kind === 'builder') && !t.legs.some(l => /\d\s*\+$/.test(l.text));
// Cuánto se ha sacado de una lectura: el cupón de bet365 se lee de varias maneras (scan.js) y se queda la mejor
const ticketScore = t => ((t.winamaxSlip ? wmxOk(t) : slipOk(t)) ? 100 : 0) + t.legs.length * 10 + t.legs.filter(l => l.odds || l.builder).length * 2 + (t.odds ? 3 : 0) + (t.slipTotal ? 1 : 0) + (t.stake ? 1 : 0);

module.exports = { isSlipText, slipOk, readOk, ticketScore, understands, aliasKey, playerMarketOf, guessRef, linkText, parseTicket, linkTicket, marketOf, gameOf, findGames, aliasesOf, mentions, periodOf };

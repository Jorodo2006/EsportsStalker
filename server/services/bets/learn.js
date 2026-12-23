'use strict';
// Lo que aprende el lector de tickets. Cuando no entiende un mercado o no reconoce un partido, «Valorar una combinada» lo pregunta; con la
// respuesta se guarda la forma del texto, sin el jugador, el equipo ni el número («{j} {n} paradas del portero» → paradas de un jugador), y
// la próxima captura que diga lo mismo de otro jugador ya se lee sola. De los equipos, el nombre que les da la casa.
// Sólo enseñan los administradores (index.js), porque vale para todos. Lo de arriba es puro (pruebas en server/test/aprender.test.js)
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');
const { plain, cleanName, periodOf, playerTitle, aliasesOf, mentions, OU } = require('./ticket-text');

const signless = v => String(v);
const ouText = c => `${c.over ? 'Más' : 'Menos'} de ${signless(c.line)}`;
const player = (label, word) => ({ label, needs: ['who'], make: c => { const t = c.over === false ? null : playerTitle(Math.ceil(c.line ?? 0.5), word); return t ? { key: `wmx|${t}|`, out: 'yes', market: t, selection: c.who } : null; } });
const teamCount = (label, type, name) => ({ label, needs: ['line'], make: (c, G) => ({ key: `${c.side ? 'team_' : ''}${type}|${c.period}|${c.side || ''}|${c.line}`, out: c.over ? 'over' : 'under', market: c.side ? `${name} de ${nameOf(G, c.side)}` : `Total de ${name.toLowerCase()}`, selection: ouText(c) }) });
const nameOf = (G, side) => (side === 'a' ? G.a : G.b).name;
const labelOf = (G, side) => { const x = side === 'a' ? G.a : G.b; return x.abbr || x.short || x.name; };
const win = { label: 'Quién gana', needs: ['side'], make: (c, G) => ({ key: `moneyline|${c.period}||`, out: c.side, market: 'Ganador', selection: labelOf(G, c.side) }) };
const total = (label, name) => ({ label, needs: ['line'], make: (c, G) => ({ key: `${c.side ? 'team_total' : 'total'}|${c.period}|${c.side || ''}|${c.line}`, out: c.over ? 'over' : 'under', market: c.side ? `${name} de ${labelOf(G, c.side)}` : `Total de ${name.toLowerCase()}`, selection: ouText(c) }) });
const hoop = stat => ({ label: `${stat} de un jugador`, needs: ['who', 'line'], make: c => ({ key: `player|${stat}|${c.who.toLowerCase()}|${c.line}`, out: c.over ? 'over' : 'under', market: `${stat} · ${c.who}`, selection: ouText(c) }) });

// Lo que puede ser un mercado, por deporte: es la lista que sale al preguntar
const MEANINGS = {
  football: {
    p_shots: player('Remates de un jugador', 'remates'), p_sot: player('Remates a puerta de un jugador', 'remates a puerta'), p_goal: player('Un jugador marca', 'goles'), p_assist: player('Un jugador asiste', 'asistencias'),
    p_ga: player('Un jugador marca o asiste', 'gol o asistencia'), p_card: player('Tarjeta a un jugador', 'tarjetas'), p_fouls: player('Faltas hechas por un jugador', 'faltas cometidas'),
    p_suffered: player('Faltas recibidas por un jugador', 'faltas recibidas'), p_saves: player('Paradas de un portero', 'paradas'),
    goals: total('Goles (de un equipo o del partido)', 'Goles'), shots: teamCount('Remates (de un equipo o del partido)', 'shots', 'Remates'), sot: teamCount('Remates a puerta (de un equipo o del partido)', 'sot', 'Remates a puerta'),
    corners: teamCount('Córners (de un equipo o del partido)', 'corners', 'Córners'), cards: teamCount('Tarjetas (de un equipo o del partido)', 'cards', 'Tarjetas'), fouls: teamCount('Faltas (de un equipo o del partido)', 'fouls', 'Faltas'),
    win, btts: { label: 'Marcan los dos equipos', needs: [], make: c => ({ key: 'btts|0||', out: c.no ? 'no' : 'yes', market: 'Ambos marcan', selection: c.no ? 'No' : 'Sí' }) },
    not_lose: { label: 'Un equipo gana o empata', needs: ['side'], make: (c, G) => ({ key: 'double|0||', out: c.side === 'a' ? '1x' : 'x2', market: 'Doble oportunidad', selection: c.side === 'a' ? `${G.a.name} o empate` : `Empate o ${G.b.name}` }) }
  },
  basket: {
    ...Object.fromEntries(['Puntos', 'Rebotes', 'Asistencias', 'Triples anotados', 'Pts + Reb + Ast', 'Pts + Reb', 'Pts + Ast', 'Reb + Ast', 'Robos', 'Tapones', 'Robos + Tapones', 'Pérdidas'].map(s => [s, hoop(s)])),
    points: total('Puntos (de un equipo o del partido)', 'Puntos'), win
  },
  tennis: { win, games: total('Juegos (de un jugador o del partido)', 'Juegos') },
  mma: { win }
};
const ASK = { who: 'el nombre del jugador', line: 'el número', side: 'de qué equipo es' };

// Lo que se ve en el texto: jugador, equipo, número, más o menos y periodo; y su forma, sin nada de eso
function lookAt(text, sub, G) {
  const A = aliasesOf(G.a, G.sport), B = aliasesOf(G.b, G.sport);
  const t = cleanName(text), all = `${t} ${sub || ''}`;
  const inA = mentions(A, all), inB = mentions(B, all), role = /\bvisitante\b/i.test(sub) ? 'away' : /\blocal\b/i.test(sub) ? 'home' : null;
  const home = G.sport === 'basket' ? 'b' : 'a', away = home === 'a' ? 'b' : 'a';
  const side = role ? (role === 'home' ? home : away) : inA !== inB ? (inA ? 'a' : 'b') : null;
  const ou = OU.exec(t), n = /(\d+)\s*(?:\+|o m[aá]s)/i.exec(t), less = /(\d+) o menos/i.exec(t), any = /(\d+(?:[.,]\d+)?)/.exec(t);
  const val = s => Number(String(s).replace(',', '.'));
  let line = null, over = true;
  if (ou) { over = /^m[aá]s$/i.test(ou[1]); const v = val(ou[2]); line = Number.isInteger(v) && G.sport === 'football' ? v + (over ? 0.5 : -0.5) : v; } else if (n) line = val(n[1]) - 0.5;
  else if (less) { over = false; line = val(less[1]) + 0.5; } else if (any) line = Number.isInteger(val(any[1])) ? val(any[1]) - 0.5 : val(any[1]);
  // El jugador: lo de delante de «-» o «:», o las palabras con mayúscula del principio, si no es un equipo
  const lead = (/^([^:\d]+?)(?:\s+-|\s?:)\s/.exec(t) || /^((?:\p{Lu}[\p{L}'.-]*\s+){1,3}\p{Lu}[\p{L}'.-]*)(?=\s|$)/u.exec(t) || [])[1];
  const who = lead && cleanName(lead).length >= 4 && !mentions(A, lead) && !mentions(B, lead) && !/\b(total|equipo|encuentro|partido|ambos|resultado|mitad|tiempo|cuarto|jugador)\b/i.test(lead) ? cleanName(lead) : null;
  let p = ` ${plain(who ? t.replace(lead, ' zzj ') : t)} ${plain(sub)} `;
  for (const a of [...A, ...B].sort((x, y) => y.length - x.length)) p = p.split(` ${a} `).join(' zze ');
  p = p.replace(/(\d+(?: \d+)?)\s*(\+?)/g, ' zzn$2 ').replace(/\b(mas|menos) de\b/g, 'zzo').replace(/(zze ?)+/g, 'zze ').replace(/\s+/g, ' ').trim()
    .replace(/zzj/g, '{j}').replace(/zze/g, '{e}').replace(/zzn/g, '{n}').replace(/zzo/g, '{más/menos}');
  return { who, side, line, over, period: periodOf(t) || periodOf(sub), no: /(^|\s)no(\s|$)/i.test(plain(text)), pattern: p.slice(0, 160) };
}
// Un texto que sólo lleva marcas no dice de qué es: enseñarlo valdría para cualquier cosa
const teachable = pattern => (pattern.replace(/\{[^}]*\}\+?/g, ' ').match(/[a-z]{4,}/g) || []).length > 0;

// Una selección con lo que se dijo que era → como marketOf, o { missing } con lo que no se encuentra en el texto
function readAs(meaning, seen, G) {
  const M = MEANINGS[G.sport]?.[meaning];
  if (!M) return null;
  const lack = M.needs.find(k => seen[k] == null);
  if (lack) return { missing: ASK[lack] };
  return M.make(seen, G);
}
// «El modelo no la calcula» también se aprende: la próxima vez se pide su cuota sin preguntar qué es
const NONE = 'none', NONE_LABEL = 'algo que el modelo no calcula';
const isNone = (rules, text, sub, G) => { const p = lookAt(text, sub, G).pattern; return (rules || []).some(r => r.kind === 'market' && r.means === NONE && r.sport === G.sport && r.pattern === p); };
// La regla aprendida para ese texto, si la hay: la usa linkTicket
function recall(rules, text, sub, G) {
  const mine = (rules || []).filter(r => r.kind === 'market' && r.sport === G.sport);
  if (!mine.length) return null;
  const seen = lookAt(text, sub, G), hit = mine.find(r => r.pattern === seen.pattern);
  const out = hit ? readAs(hit.means, seen, G) : null;
  return out?.key ? out : null;
}
// Qué significado da lo mismo que la selección ya corregida (ref): así se aprende también de lo que se corrige escribiendo o eligiendo
const same = (a, b) => a && b && a.key.toLowerCase() === b.key.toLowerCase() && String(a.out) === String(b.out);
function meaningOf(seen, G, target) {
  return Object.keys(MEANINGS[G.sport] || {}).find(k => { const r = readAs(k, seen, G); return r?.key && same(r, target) && (!r.key.startsWith('wmx|') || plain(r.selection) === plain(target.selection)); }) || null;
}

// Los nombres de los equipos que pone la casa: el partido como salía en el ticket («Inter de Milán v Lazio») y el que ha elegido
function teamsOf(near, G) {
  const m = /^\W*(.+?)\s+(v|vs\.?|@|-)\s+(.+?)$/i.exec(cleanName(near).replace(/\s\d{1,3}[.,]\d{2}$/, ''));
  if (!m) return [];
  const [x, y] = [m[1], m[3]].map(cleanName), A = aliasesOf(G.a, G.sport), B = aliasesOf(G.b, G.sport);
  const straight = mentions(A, x) || mentions(B, y), swapped = mentions(A, y) || mentions(B, x);
  // Sin ninguno reconocido: el local va delante, menos con @ (y en baloncesto «a» es el visitante)
  const xIsA = straight !== swapped ? straight : (G.sport === 'basket') === (m[2] === '@');
  return [[x, xIsA ? G.a : G.b, xIsA ? A : B], [y, xIsA ? G.b : G.a, xIsA ? B : A]]
    .filter(([n, , al]) => plain(n).length >= 4 && plain(n).length <= 60 && !mentions(al, n)).map(([n, side]) => ({ pattern: plain(n), means: side.name }));
}
// Los partidos con los nombres aprendidos como otro nombre más de cada equipo
function withTeams(games, rules) {
  const by = new Map();
  for (const r of (rules || []).filter(x => x.kind === 'team')) { const k = `${r.sport}|${plain(r.means)}`; by.set(k, [...(by.get(k) || []), r.pattern]); }
  if (!by.size) return games;
  const side = (s, sport) => { const more = by.get(`${sport}|${plain(s.name)}`); return more ? { ...s, alts: [...(s.alts || []), ...more] } : s; };
  return games.map(g => ({ ...g, a: side(g.a, g.sport), b: side(g.b, g.sport) }));
}

// ---------- guardar ----------
const rules = async () => (await query('SELECT id::int, kind, sport, pattern, means, example FROM bets.ticket_learned ORDER BY id DESC LIMIT 1000')).rows;
const put = (kind, sport, pattern, means, example = '') => query(`INSERT INTO bets.ticket_learned (kind, sport, pattern, means, example) VALUES ($1, $2, $3, $4, $5)
  ON CONFLICT (kind, sport, pattern) DO UPDATE SET means = excluded.means, example = excluded.example, created_at = now()`, [kind, sport, pattern, means, example]);
const labels = Object.fromEntries(Object.entries(MEANINGS).map(([s, m]) => [s, Object.entries(m).map(([id, x]) => ({ id, label: x.label }))]));
async function list() {
  return (await rules()).map(r => ({ id: r.id, sport: r.sport, kind: r.kind, says: r.pattern, means: r.kind === 'market' ? (r.means === NONE ? NONE_LABEL : MEANINGS[r.sport]?.[r.means]?.label || r.means) : r.means }));
}
async function forget(id) {
  if (!/^\d+$/.test(String(id))) throw fail('No existe', 404);
  await query('DELETE FROM bets.ticket_learned WHERE id = $1', [id]);
  return { ok: true };
}

module.exports = { NONE, NONE_LABEL, isNone, MEANINGS, labels, lookAt, teachable, readAs, recall, meaningOf, teamsOf, withTeams, rules, put, list, forget };

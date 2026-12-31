'use strict';
const { withTicketLines } = require('../../shared/ticket-lines');
// Recomendaciones de un partido: cruza el modelo (model.js) con las cuotas de las casas. Para cada mercado que el modelo sabe
// calcular estima la probabilidad y la mezcla con la de la casa sin margen. La interfaz (src/lib/tennis-picks.ts) elige la más fiable y
// separa las demás por riesgo, como en el baloncesto. Es una estimación: no hay cuotas históricas gratuitas con las que comprobar si a la larga se gana dinero.
const client = require('../../shared/client');
const { query } = require('../../shared/db');
const M = require('./model');
const tml = require('./tml');
const { createLevels } = require('./niveles');

const { clamp, logit, sigmoid, norm } = M;
const W_MODEL = 0.25; // las casas aciertan más que cualquier modelo público: el modelo matiza, no manda
const W_THIN = 0.1; // con poca muestra de alguno de los dos, todavía menos
// En los Challenger la casa sabe mucho más: en 454 partidos, log-loss 0,545 la casa y 0,571 el modelo, y lo mejor era darle un 10 %
const W_CHALLENGER = 0.1;
const THIN_POINTS = 2500; // puntos ponderados, unos 20-25 partidos recientes
const ASSUMED_MARGIN = 0.07; // margen supuesto cuando la casa sólo da un lado de la línea
const STALE_MS = 6 * 3600e3;
const MAX_DISAGREE = 0.2; // tanta diferencia con la casa suele ser que falta algo (lesión, retirada) o un mercado mal leído
const MIN_PRICE = 1.15; // por debajo se arriesga mucho para ganar casi nada
const MIN_PICK = 1.5; // cuota mínima de lo que se recomienda (decisión de Hugo, 31-12-2026); igual que MIN_PRICE de src/lib/tennis-picks.ts. Las demás se calculan para el plan
const MAX_PRICE = 15;
const MIN_P = 0.15, MIN_EV = -0.12, MIN_REL = 35;

// ---------- Estado del modelo por circuito: se recalcula sólo cuando cambian los CSV ----------
// El historial de todos los niveles (niveles.js). Se prepara por detrás la primera vez (unos minutos); hasta entonces, sólo el circuito principal
const levels = createLevels({
  fetchText: async url => {
    const res = await fetch(url, { headers: { 'User-Agent': 'Sharpex/0.3 (uso personal)' }, signal: AbortSignal.timeout(90e3) });
    if (!res.ok) throw new Error(`${url} respondió ${res.status}`);
    return res.text();
  },
  load: async key => (await query('SELECT value FROM tennis.cache WHERE key = $1', [key])).rows[0]?.value,
  save: (key, value) => query('INSERT INTO tennis.cache (key, value, t) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t', [key, JSON.stringify(value)])
});
const prepareLevels = async () => { for (const tour of ['atp', 'wta']) await levels.prepare(tour); };

// Los jugadores de la ATP y de los Challenger son los mismos: comparten estado, y cada circuito tiene sus pesos
const shared = new Map();
async function levelState(base) {
  const cut = levels.readyTo(base);
  if (!cut) return null;
  const { parts, lists } = await tml.recent(base, +cut.slice(0, 4));
  const cur = shared.get(base);
  if (cur?.cut === cut && cur.parts.length === parts.length && cur.parts.every((p, i) => p === parts[i])) return cur.v;
  const v = levels.stateOf(base, lists).catch(e => { console.error('[tennis] historial de todos los niveles:', e.message); shared.delete(base); return null; });
  shared.set(base, { cut, parts, v });
  return v;
}

// tour: 'atp', 'wta' o 'challenger' (sólo sets, juegos y hándicap: el ganador es del motor de los Challenger, servicio challenger)
const states = new Map();
async function stateOf(tour) {
  const data = await tml.dataset(tour), all = await levelState(tour === 'wta' ? 'wta' : 'atp');
  const cur = states.get(tour);
  if (cur?.data === data && cur.all === all) return cur;
  const next = { data, all, levels: !!all, ...(all ?? M.replay(data.rows, null, M.paramsOf(tour))) };
  states.set(tour, next);
  return next;
}

// ---------- Qué dice cada selección ----------
const lastWord = n => norm(n).split(' ').pop();
// A quién se refiere un texto de la casa: "T. Paul", "Daniel Merida Aguilar"…
function whoIn(text, m) {
  const t = ` ${norm(text)} `;
  const has = p => [p.name, ...(p.alt || [])].some(n => t.includes(` ${lastWord(n)} `));
  const a = has(m.a), b = has(m.b);
  return a === b ? null : a ? 'a' : 'b';
}
const isOver = s => /^(m[aá]s|over)/i.test(s), isUnder = s => /^(menos|under)/i.test(s);
const yes = s => /^s[ií]$/i.test(s);
const numIn = s => { const x = String(s).match(/[-+]?\d+(?:[.,]\d+)?/); return x ? Number(x[0].replace(',', '.')) : null; };

// Lo que necesita saber la selección de un resultado: x, y (sets), ga, gb (juegos), tb, s1
const setsOf = (o, who) => (who === 'a' ? o.x - o.y : o.y - o.x);
const wins = (o, who) => (who === 'a' ? o.x > o.y : o.y > o.x);
const gamesOf = (o, who) => (who === 'a' ? o.ga : o.gb);
const SET_FAMILY = { 21: '1.er set', 22: '2.º set' };

// Devuelve { test, scope, family, side } o null si el modelo no sabe calcular ese mercado. Los que no salen del marcador final (el
// primer juego al saque, los primeros juegos, el primer break y los aces) traen la probabilidad hecha en prob. x: cálculos del partido
function rule(line, outcome, m, x) {
  const [type, , whoKey] = line.key.split('|');
  const scope = line.period === 0 ? 'match' : SET_FAMILY[line.period] ? 'set' : line.period === 50 ? 'match' : null;
  if (!scope) return null;
  const inSet = SET_FAMILY[line.period];
  const prefix = inSet ? `${inSet} · ` : '';
  const L = line.line;
  const half = L == null || !Number.isInteger(L); // las líneas enteras pueden ser nulas: se dejan fuera
  const g = norm(line.group), label = outcome.label;
  // norm quita las cifras, y para "1er juego" o "después de 4 juegos" hacen falta
  const gd = String(line.group).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const side = outcome.id === 'a' ? 'a' : outcome.id === 'b' ? 'b' : null;
  // Winamax da los marcadores ("6-3", "2 - 0") con sus jugadores en su orden, que puede ser el contrario al nuestro
  const score = t => { const r = String(t).match(/(\d+)\s*-\s*(\d+)\s*$/); return r ? (line.swapped ? [+r[2], +r[1]] : [+r[1], +r[2]]) : null; };
  const lead = sc => (sc[0] > sc[1] ? 'a' : sc[1] > sc[0] ? 'b' : null);
  // Betway lo pone en el primer set, pero es del partido
  if (/pierde el 1er set y gana/.test(gd)) { const who = whoIn(label, m); return who && { scope: 'match', side: who, family: 'Remontada', test: o => o.s1 !== who && wins(o, who) }; }
  if (/^1er juego de saque de/.test(gd)) {
    const server = whoIn(line.group.replace(/\s+-\s+[^-]*$/, ''), m);
    if (!server) return null;
    if (/ganador$/.test(g)) { const w = whoIn(label, m); return w && { scope: 'match', side: w, server, family: '1.er juego al saque', prob: w === server ? x.hold(server) : 1 - x.hold(server) }; }
    if (!/marcador exacto$/.test(g)) return null;
    const [winner, rest] = label.split(/\s+gana,?\s*/i), w = whoIn(winner, m), pts = numIn(rest), i = { 0: 0, 15: 1, 30: 2, 40: 3 }[pts];
    return w && i != null ? { scope: 'match', side: w, server, pts, family: '1.er juego al saque · Marcador', prob: x.game(server, i, w === server) } : null;
  }
  const after = gd.match(/^(resultado|marcador exacto) despues de (\d+) juegos$/);
  if (after) {
    const n = +after[2];
    if (n > 6) return null; // hasta 6 juegos se sigue en el primer set, y el cálculo no tiene en cuenta el cambio de set
    if (after[1] === 'resultado') {
      if (/^empate$/i.test(label.trim())) return { scope: 'match', side: null, n, family: `Tras ${n} juegos`, prob: x.after(n, o => o.a === o.b) };
      const w = whoIn(label, m);
      return w && { scope: 'match', side: w, n, family: `Tras ${n} juegos`, prob: x.after(n, o => (w === 'a' ? o.a > o.b : o.b > o.a)) };
    }
    const sc = score(label);
    return sc && sc[0] + sc[1] === n ? { scope: 'match', side: lead(sc), n, sc, family: `Tras ${n} juegos · Marcador`, prob: x.after(n, o => o.a === sc[0] && o.b === sc[1]) } : null;
  }
  if (/^primer jugador en convertir un break/.test(g)) { const w = whoIn(label, m); return w && { scope: 'match', side: w, family: 'Primer break', prob: w === 'a' ? x.breakA() : 1 - x.breakA() }; }
  // Los "aces (logros)" de Winamax no son del partido: dan a quien saca 4 o 5 de media un 58 % de llegar a 10. Parecen del torneo
  if (/^total de aces/.test(g) && !/logros/.test(g)) {
    const who = whoIn(line.group, m) || 'both', k = numIn(label) ?? L, milestone = /o m[aá]s/i.test(label);
    // Las líneas enteras de más o menos pueden ser nulas: se dejan fuera
    if (k == null || (!milestone && Number.isInteger(k)) || (!milestone && !isOver(label) && !isUnder(label))) return null;
    const t = x.aces(who), at = v => t[Math.min(t.length - 1, Math.max(0, v))];
    const over = milestone || isOver(label);
    const prob = milestone ? at(Math.ceil(k)) : over ? at(Math.floor(k) + 1) : 1 - at(Math.ceil(k));
    // "10 o más" va suelto, sin su contrario: no se le puede quitar el margen con el otro lado
    return { open: milestone, scope: 'match', side: over && who !== 'both' ? who : null, aceWho: who, aceK: k, over, family: who === 'both' ? 'Total de aces' : `Aces de ${m[who].name}`, prob };
  }
  if (/par impar$/.test(g)) {
    const t = label.trim().toLowerCase();
    if (t !== 'par' && t !== 'impar') return null;
    return { scope, side: null, even: t === 'par', family: `${prefix}Juegos par o impar`, test: o => ((o.ga + o.gb) % 2 === 0) === (t === 'par') };
  }
  if (/^cualquier set a cero$/.test(g)) { const y = yes(label); return { scope: 'match', side: null, family: 'Set a cero', test: o => (o.z === 1) === y }; }
  if (/^numero (total )?de sets$/.test(g) && /^\d$/.test(label.trim())) { const n = +label.trim(); return { scope: 'match', side: null, n, family: 'Número de sets', test: o => o.x + o.y === n }; }
  if (line.period === 50 && /^resultado exacto$/.test(g)) { const sc = score(label); return sc && { scope: 'match', side: lead(sc), sc, family: 'Resultado en sets', test: o => o.x === sc[0] && o.y === sc[1] }; }
  if (line.period === 21 && /marcador exacto$/.test(g)) { const sc = score(label); return sc && { scope: 'set', side: lead(sc), sc, family: '1.er set · Resultado', test: o => o.ga === sc[0] && o.gb === sc[1] }; }
  if (/^no ganar un set/.test(g)) { const who = whoIn(label, m); return who && { open: true, scope: 'match', side: who === 'a' ? 'b' : 'a', noSet: who, family: 'Gana un set', test: o => (who === 'a' ? o.x : o.y) === 0 }; }
  if (type === 'moneyline') return { scope, side, family: inSet ? `${prefix}Ganador` : 'Ganador', test: o => wins(o, side) };
  if (type === 'spread' && half) {
    const h = side === 'a' ? L : -L;
    return { scope, side, family: `${prefix}Hándicap de juegos`, test: o => (side === 'a' ? o.ga - o.gb : o.gb - o.ga) + h > 0 };
  }
  if (type === 'total' && half) return { scope, side: null, family: `${prefix}Total de juegos`, test: o => (outcome.id === 'over' ? o.ga + o.gb > L : o.ga + o.gb < L) };
  if (type === 'team_total' && half) return { scope, side: outcome.id === 'over' ? whoKey : null, family: `${prefix}Juegos de ${m[whoKey].name}`, test: o => (outcome.id === 'over' ? gamesOf(o, whoKey) > L : gamesOf(o, whoKey) < L) };
  if (inSet && /total partidos/.test(g) && half) return { scope, side: null, family: `${prefix}Total de juegos`, test: o => (isOver(label) ? o.ga + o.gb > L : o.ga + o.gb < L) };
  if (line.period === 21 && /resultado exacto$/.test(g)) {
    const who = whoIn(label, m), s = label.match(/(\d)-(\d)\s*$/);
    if (!who || !s) return null;
    return { scope, side: who, family: '1.er set · Resultado', test: o => gamesOf(o, who) === +s[1] && gamesOf(o, who === 'a' ? 'b' : 'a') === +s[2] };
  }
  if (line.period !== 50 && line.period !== 0) return null;
  if (/^numero de sets \d|^total sets/.test(g) && L != null) return { scope: 'match', side: null, family: 'Número de sets', test: o => (isOver(label) ? o.x + o.y > L : o.x + o.y < L) };
  if (/^handicap de sets?/.test(g)) {
    const who = whoIn(label, m), h = numIn(label.replace(/^.*?([-+]\d)/, '$1'));
    if (!who || h == null) return null;
    return { scope: 'match', side: who, family: 'Hándicap de sets', test: o => setsOf(o, who) + h > 0 };
  }
  if (/^gana al menos un set/.test(g)) {
    const who = whoIn(line.group, m);
    if (!who) return null;
    const w = yes(label);
    return { scope: 'match', side: w ? who : null, family: 'Gana un set', test: o => ((who === 'a' ? o.x : o.y) >= 1) === w };
  }
  // Los dos pueden ganar un set: las cuotas no suman 100 % entre ellas y no se les puede quitar el margen juntas
  if (/^ganara un set/.test(g)) { const who = whoIn(label, m); return who && { open: true, scope: 'match', side: who, family: 'Gana un set', test: o => (who === 'a' ? o.x : o.y) >= 1 }; }
  if (/^tiebreak$/.test(g)) { const w = yes(label); return { scope: 'match', side: null, family: 'Tie-break', test: o => (o.tb === 1) === w }; }
  if (/^apuesta de set/.test(g)) {
    const who = whoIn(label, m), s = label.match(/(\d)-(\d)\s*$/);
    if (!who || !s) return null;
    return { scope: 'match', side: who, family: 'Resultado en sets', test: o => wins(o, who) && (who === 'a' ? o.y : o.x) === +s[2] };
  }
  if (/^ganador y numero de juegos/.test(g)) {
    const who = whoIn(label, m), over = /m[aá]s/i.test(label), T = numIn(label);
    if (!who || T == null || Number.isInteger(T)) return null;
    return { scope: 'match', side: who, family: 'Ganador y juegos', test: o => wins(o, who) && (over ? o.ga + o.gb > T : o.ga + o.gb < T) };
  }
  if (/victoria y total de juegos/.test(g) && half && L != null) {
    const who = whoIn(line.group, m);
    if (!who) return null;
    // Sólo cubre las victorias de uno: abierto como el anterior
    return { open: true, scope: 'match', side: who, family: 'Ganador y juegos', test: o => wins(o, who) && (isOver(label) ? o.ga + o.gb > L : o.ga + o.gb < L) };
  }
  if (/^doble resultado/.test(g)) {
    const parts = label.split(/\s+y\s+/);
    if (parts.length !== 2) return null;
    const s1 = whoIn(parts[0], m), w = whoIn(parts[1], m);
    return s1 && w ? { scope: 'match', side: w, family: 'Primer set y partido', test: o => o.s1 === s1 && wins(o, w) } : null;
  }
  return null;
}

// Cómo se lee la apuesta: "Sí" o "Más de 20.5" sueltos no dicen nada fuera de su mercado
function titleOf(line, o, r, m) {
  const sur = w => m[w].name.split(' ').slice(1).join(' ') || m[w].name;
  const dec = v => String(v).replace('.', ',');
  const inSet = SET_FAMILY[line.period];
  const pre = inSet ? `${inSet}: ` : '';
  const [type, , who] = line.key.split('|');
  const low = /^m[aá]s|over/i.test(o.label) || o.id === 'over' ? 'más' : 'menos';
  const other = w => (w === 'a' ? 'b' : 'a');
  if (r.family === 'Remontada') return `${sur(r.side)} pierde el 1.er set y gana el partido`;
  if (r.family === '1.er juego al saque') return r.side === r.server ? `${sur(r.server)} gana su 1.er juego al saque` : `${sur(r.side)} rompe el 1.er saque de ${sur(r.server)}`;
  if (r.family === '1.er juego al saque · Marcador') return `1.er saque de ${sur(r.server)}: gana ${sur(r.side)}, ${sur(other(r.side))} a ${r.pts}`;
  if (r.sc && r.n) return `Tras ${r.n} juegos: ${sur('a')} ${r.sc[0]}-${r.sc[1]} ${sur('b')}`;
  if (r.n && /^Tras/.test(r.family)) return r.side ? `${sur(r.side)} por delante tras ${r.n} juegos` : `Empate tras ${r.n} juegos`;
  if (r.family === 'Primer break') return `${sur(r.side)} rompe primero`;
  if (r.aceWho) {
    const words = /o m[aá]s/i.test(o.label) ? `${dec(r.aceK)} aces o más` : `${r.over ? 'más' : 'menos'} de ${dec(r.aceK)} aces`;
    return r.aceWho === 'both' ? `${words[0].toUpperCase()}${words.slice(1)} entre los dos` : `${sur(r.aceWho)}: ${words}`;
  }
  if (/Juegos par o impar$/.test(r.family)) return `${pre}Total de juegos ${r.even ? 'par' : 'impar'}`;
  if (r.family === 'Set a cero') return yes(o.label) ? 'Algún set acaba 6-0' : 'Ningún set acaba 6-0';
  if (r.family === 'Número de sets' && r.n) return `Se juegan ${r.n} sets`;
  if (r.family === 'Resultado en sets' && r.sc) return `Gana ${sur(r.side)} ${Math.max(...r.sc)}-${Math.min(...r.sc)} en sets`;
  if (r.family === '1.er set · Resultado' && r.sc) return `1.er set: ${sur(r.side)} gana ${Math.max(...r.sc)}-${Math.min(...r.sc)}`;
  if (r.noSet) return `${sur(r.noSet)} no gana ningún set`;
  if (type === 'moneyline') return `${inSet ? `${inSet}: gana` : 'Gana'} ${m[o.id].name}`;
  if (type === 'spread') return `${pre}${m[o.id].name} ${o.id === 'a' ? (line.line > 0 ? '+' : '') : (line.line < 0 ? '+' : '')}${dec(o.id === 'a' ? line.line : -line.line)} juegos`;
  if (type === 'total' || /total partidos/i.test(line.group)) return `${pre}${low === 'más' ? 'Más' : 'Menos'} de ${dec(line.line)} juegos`;
  if (type === 'team_total') return `${inSet ? `${inSet}, ` : ''}${sur(who)}: ${low} de ${dec(line.line)} juegos`;
  if (r.family === 'Número de sets') return `${low === 'más' ? 'Más' : 'Menos'} de ${dec(line.line)} sets`;
  if (r.family === 'Tie-break') return yes(o.label) ? 'Habrá tie-break' : 'Sin tie-break';
  if (/^gana al menos un set/i.test(line.group)) { const w = whoIn(line.group, m); return `${sur(w)} ${yes(o.label) ? 'gana' : 'no gana'} un set`; }
  if (/^ganar[aá] un set/i.test(line.group)) return `${sur(r.side)} gana un set`;
  if (r.family === 'Hándicap de sets') return `${o.label.replace(/(-|\+)?\d.*$/, '').trim()} ${(o.label.match(/[-+]\d(?:[.,]\d)?/) || [''])[0].replace('.', ',')} sets`;
  if (r.family === 'Resultado en sets') return `Gana ${o.label}`;
  if (r.family === '1.er set · Resultado') return `1.er set: ${o.label}`;
  if (/victoria y total de juegos/i.test(line.group)) return `Gana ${sur(r.side)} y ${low} de ${dec(line.line)} juegos`;
  if (r.family === 'Ganador y juegos') return `Gana ${o.label.replace(',', ',')} juegos`;
  if (r.family === 'Primer set y partido') { const [x, y] = o.label.split(/\s+y\s+/); return x === y ? `${x} gana el 1.er set y el partido` : `${x} gana el 1.er set y ${y} el partido`; }
  return o.label;
}

// Quitar el margen. La casa cobra más en las cuotas altas: en 507 partidos, apostar siempre por debajo de 1,50 perdía un 0,3 % y por encima de
// 3,00, un 38 %. Elevar cada probabilidad a una potencia hasta que sumen 1 lo corrige y acertó más que repartirlo por igual en el ganador, los
// sets, el tie-break y los juegos de un jugador (t entre 1,3 y 3,4). En las escaleras de total y hándicap y en el set a cero, no
const evenMargin = line => /^(total|spread)\|/.test(line.key) || /set a cero|par.impar/.test(norm(line.group));
function fairOf(prices, i, even) {
  const inv = prices.map(p => 1 / p), sum = inv.reduce((t, x) => t + x, 0);
  if (even || sum <= 1) return inv[i] / sum;
  let lo = 1, hi = 4;
  for (let n = 0; n < 40; n++) { const k = (lo + hi) / 2; if (inv.reduce((t, x) => t + x ** k, 0) > 1) lo = k; else hi = k; }
  return inv[i] ** ((lo + hi) / 2);
}

// Probabilidad de la casa sin margen, con todas las que dan la línea. Winamax afina más que Betway: en las 1.360 líneas de 157 partidos que
// tenían las dos, darle peso a Betway sólo empeoraba (log-loss 0,6451 Winamax, 0,6483 Betway). Así, cuando Betway se queda por encima de lo que
// dice Winamax, sale como valor en vez de compensarse. Es poca muestra (t 1,5): por eso cuenta algo y no nada
const BOOK_WEIGHT = { betway: 0.25 };
function marketProb(line, outcome, open) {
  const i = line.outcomes.indexOf(outcome), even = evenMargin(line);
  let sum = 0, w = 0;
  for (const bk of Object.keys(outcome.prices)) {
    const prices = line.outcomes.map(o => o.prices[bk]), k = BOOK_WEIGHT[bk] ?? 1;
    sum += k * (!open && prices.every(Boolean) ? fairOf(prices, i, even) : 1 / outcome.prices[bk] / (1 + ASSUMED_MARGIN)); w += k;
  }
  return sum / w;
}

const blend = (model, market, w) => sigmoid(w * logit(clamp(model, 0.002, 0.998)) + (1 - w) * logit(clamp(market, 0.002, 0.998)));

// Lo calibrado que salió cada mercado en la comprobación con partidos pasados
// Los aces y el set a cero también se comprobaron (docs/specs/09-tenis.md). El primer juego al saque, los primeros juegos y el primer
// break no se pueden comprobar con el marcador final: cuentan menos
const FAMILY_TRUST = { Ganador: 1, 'Hándicap de sets': 0.85, 'Gana un set': 0.85, 'Número de sets': 0.85, 'Tie-break': 0.6, 'Set a cero': 0.75, 'Resultado en sets': 0.7, Remontada: 0.7 };
const trustOf = f => FAMILY_TRUST[f] ?? (/aces/i.test(f) ? 0.8 : /saque|^Tras|break/.test(f) ? 0.55 : /par o impar/.test(f) ? 0.5
  : /Hándicap|Total|Juegos de/.test(f) ? 0.75 : /Ganador/.test(f) ? 0.75 : 0.5);

function reliabilityOf({ family, pModel, pMarket, gap, minPoints, books, age, sameSurface }) {
  const factors = [
    { label: 'Datos de los jugadores', max: 30, score: 30 * clamp(minPoints / 7000, 0, 1), note: `${Math.round(minPoints / 130)} partidos recientes el que menos` },
    // gap: la discrepancia sobre quién gana, que el modelo calcula sin mirar a la casa. Si ahí no coinciden, nada de lo demás es fiable
    { label: 'Modelo y casa de acuerdo', max: 35, score: 35 * clamp(1 - (Math.max(gap, Math.abs(pModel - pMarket)) - 0.03) / 0.15, 0, 1), note: `modelo ${Math.round(pModel * 100)} %, casa ${Math.round(pMarket * 100)} %` },
    { label: 'Mercado', max: 20, score: 20 * trustOf(family), note: 'qué tal se calcula este mercado' },
    { label: 'Cuotas', max: 15, score: 15 * (books > 1 ? 1 : 0.6) * (age > STALE_MS ? 0.4 : 1), note: `${books} ${books > 1 ? 'casas' : 'casa'}` }
  ];
  let score = factors.reduce((t, f) => t + f.score, 0);
  const warnings = [];
  if (sameSurface === false) { score -= 8; warnings.push('Superficie del torneo sin confirmar'); }
  score = Math.round(clamp(score, 0, 100));
  return { score, label: score >= 70 ? 'Alta' : score >= 50 ? 'Media' : 'Baja', factors, warnings };
}

// ---------- Cómo llegan los dos: forma, horas en pista, superficie y cara a cara (TennisMyLife) ----------
// Las horas del torneo anterior (de menos de 14 días) no cansan: el que más jugó rinde unos 3 puntos por encima del modelo, porque
// haber llegado lejos es estar en forma (backtest-contexto.js, docs/specs/09-tenis.md). Sumar β·(diferencia de horas / 3) al logit
// mejoró el log-loss en las dos mitades y los dos circuitos (β 0,12-0,15): se usa el más bajo. Las del mismo torneo no tienen efecto. Con el
// historial de todos los niveles ya no se suma: lo recoge la actividad (activity de model.js), que mejora más
const FORM_BETA = 0.12;
const DAY_MS = 864e5;
function formOf(log, surface, current, now) {
  const ago = g => (now - Date.parse(`${g.date}T12:00:00Z`)) / DAY_MS;
  const rec = list => ({ won: list.filter(g => g.win).length, lost: list.filter(g => !g.win).length });
  let streak = 0;
  for (const g of log) { if (g.win !== log[0].win) break; streak++; }
  // La fecha es el lunes del torneo: los de las dos últimas semanas son los de torneos que empezaron hace menos de 20 días
  const two = log.filter(g => ago(g) < 20), hours = list => Math.round(list.reduce((t, g) => t + (g.minutes || 0), 0) / 6) / 10;
  const year = log.filter(g => ago(g) < 365);
  const recent = log.slice(0, 10), withAces = recent.filter(g => g.aces != null);
  return {
    last10: rec(recent), streak: log.length ? { win: log[0].win, n: streak } : null, weeks4: rec(log.filter(g => ago(g) < 34)),
    matches14: two.length, hours14: hours(two), prevHours: hours(two.filter(g => norm(g.tournament) !== norm(current))),
    surface: surface ? rec(year.filter(g => g.surface === surface)) : null,
    gamesAvg: recent.length ? recent.reduce((t, g) => t + g.gamesWon + g.gamesLost, 0) / recent.length : null,
    acesAvg: withAces.length ? withAces.reduce((t, g) => t + g.aces, 0) / withAces.length : null,
    last: log[0] ? { date: log[0].date, tournament: log[0].tournament, round: log[0].round, win: log[0].win, opp: log[0].opp, score: log[0].score } : null
  };
}
function formContext(data, ka, kb, tour, surface, current, now) {
  const logA = ka ? tml.gamelogOf(data, ka, tour) : [], logB = kb ? tml.gamelogOf(data, kb, tour) : [];
  const a = formOf(logA, surface, current, now), b = formOf(logB, surface, current, now);
  const vs = kb ? logA.filter(g => norm(g.opp) === kb) : [];
  const x = ka && kb ? clamp((a.prevHours - b.prevHours) / 3, -1.5, 1.5) : 0;
  return { a, b, h2h: { a: vs.filter(g => g.win).length, b: vs.filter(g => !g.win).length }, surface, x };
}
const publicForm = f => ({ a: f.a, b: f.b, h2h: f.h2h, surface: f.surface });

// La explicación larga de una recomendación, en palabras: cómo llegan, la superficie, el cara a cara y lo que dice el modelo, según
// lo que sea la apuesta (ganador o hándicap, juegos de uno, total, aces)
const SURFACE_ES = { Hard: 'pista dura', Clay: 'tierra', Grass: 'hierba' };
function storyOf(p, c, r) {
  const { m, f, form, exp, expA, expB, hold, x } = c;
  if (!form) return '';
  const nm = w => m[w].name.split(' ').slice(1).join(' ') || m[w].name;
  const es = v => v.toFixed(1).replace('.', ',');
  const pc = v => `${Math.round(v * 100)} %`;
  const fo = w => form[w], other = w => (w === 'a' ? 'b' : 'a');
  const bal = w => {
    const L = fo(w).last10, st = fo(w).streak;
    if (!(L.won + L.lost)) return 'sin partidos recientes en el histórico';
    return `${L.won}-${L.lost} en sus últimos ${L.won + L.lost}${st && st.n >= 3 ? ` (${st.n} ${st.win ? 'victorias' : 'derrotas'} seguidas)` : ''}`;
  };
  const prob = `Probabilidad: ${pc(p.p)} (el modelo solo, ${pc(p.pModel)}; la casa, ${pc(p.pMarket)}).`;
  const out = [];
  if (r.aceWho) {
    const who = r.aceWho, mean = x.aceMean(who);
    out.push(who === 'both' ? `Se esperan ${es(mean)} aces entre los dos.` : `Se esperan ${es(mean)} aces de ${nm(who)}: hace un ${es(f.aces[who] * 100)} % de sus puntos al saque.`);
    for (const w of who === 'both' ? ['a', 'b'] : [who]) if (fo(w).acesAvg != null) out.push(`${nm(w)} lleva ${es(fo(w).acesAvg)} aces de media en sus últimos partidos.`);
    out.push(prob);
    return out.join(' ');
  }
  const side = p.side || (p.who === 'a' || p.who === 'b' ? p.who : null);
  if (side) {
    const ot = other(side);
    out.push(`${nm(side)} llega con ${bal(side)}; ${nm(ot)}, con ${bal(ot)}.`);
    const sf = form.surface, A = fo(side).surface, B = fo(ot).surface;
    if (sf && A && B && A.won + A.lost >= 5 && B.won + B.lost >= 5) out.push(`En ${SURFACE_ES[sf]}, este año, ${nm(side)} va ${A.won}-${A.lost} y ${nm(ot)} ${B.won}-${B.lost}.`);
    const hs = fo(side).prevHours, ho = fo(ot).prevHours;
    if (Math.abs(hs - ho) >= 1.5) {
      const more = hs > ho ? side : ot;
      out.push(`${nm(more)} viene de jugar ${es(Math.max(hs, ho))} h en su torneo anterior (${nm(other(more))}, ${es(Math.min(hs, ho))} h): en el histórico eso es estar en forma, no cansancio.`);
    }
    if (form.h2h.a + form.h2h.b) out.push(`Cara a cara: ${nm('a')} ${form.h2h.a}-${form.h2h.b} ${nm('b')}.`);
    if (/^Juegos de/.test(p.family)) out.push(`El modelo espera ${es(side === 'a' ? expA : expB)} juegos de ${nm(side)}.`);
    else if (/Hándicap de juegos/.test(p.family)) out.push(`El modelo espera ${es(Math.abs(expA - expB))} juegos de diferencia a favor de ${nm(expA >= expB ? 'a' : 'b')}.`);
    out.push(prob);
    return out.join(' ');
  }
  if (/Total de juegos/.test(p.family)) {
    out.push(`Se esperan ${es(exp)} juegos: ${nm('a')} gana el ${pc(hold.a)} de sus juegos al saque y ${nm('b')} el ${pc(hold.b)}.`);
    const ga = fo('a').gamesAvg, gb = fo('b').gamesAvg;
    if (ga != null && gb != null) out.push(`En sus últimos partidos, los de ${nm('a')} tuvieron ${es(ga)} juegos de media y los de ${nm('b')}, ${es(gb)}.`);
  }
  out.push(prob);
  return out.join(' ');
}

// Una frase con el motivo, a partir de los datos del partido
function reason(p, c, r) {
  const { m, exp, expA, expB, expSet, f, hold, x } = c;
  const nameOf = w => m[w].name.split(' ').slice(1).join(' ') || m[w].name;
  const es = v => v.toFixed(1).replace('.', ',');
  const pc = v => Math.round(v * 100);
  if (r.aceWho) {
    const mean = x.aceMean(r.aceWho);
    return r.aceWho === 'both' ? `Se esperan ${es(mean)} aces entre los dos` : `Se esperan ${es(mean)} aces de ${nameOf(r.aceWho)}: ${es(f.aces[r.aceWho] * 100)} % de sus puntos al saque`;
  }
  if (r.server) return `${nameOf(r.server)} gana su saque un ${pc(x.hold(r.server))} % de las veces`;
  if (/^Tras|^Primer break/.test(p.family)) return `Mantienen el saque un ${pc(x.hold('a'))} % y un ${pc(x.hold('b'))} %`;
  if (/set · Total de juegos/.test(p.family)) return `Se esperan ${es(expSet)} juegos en el set`;
  if (/Total de juegos/.test(p.family)) return `Se esperan ${es(exp)} juegos con ${Math.round(hold.a * 100)} % y ${Math.round(hold.b * 100)} % al saque`;
  if (/^Juegos de/.test(p.family)) return `Se esperan ${es(p.who === 'a' ? expA : expB)} juegos de ${nameOf(p.who)}`;
  if (/Tie-break/.test(p.family)) return `Saque al ${Math.round(hold.a * 100)} % y al ${Math.round(hold.b * 100)} %: ${hold.a + hold.b > 1.62 ? 'pocos breaks' : 'bastantes breaks'}`;
  if (p.side) {
    const me = p.side === 'a' ? f.ra : f.rb, ot = p.side === 'a' ? f.rb : f.ra;
    const sv = (me.sv - ot.sv) * 100, ret = (me.ret - ot.ret) * 100;
    const part = (v, t) => (Math.abs(v) < 0.3 ? null : `${v > 0 ? '+' : '−'}${es(Math.abs(v))} pts ${t}`);
    const elo = p.side === 'a' ? f.pElo : 1 - f.pElo;
    return [`Elo le da ${Math.round(elo * 100)} %`, part(sv, 'al saque'), part(ret, 'al resto')].filter(Boolean).join(' · ');
  }
  return `Se esperan ${es(exp)} juegos`;
}

// Las cuotas del partido, sólo leyendo lo guardado (quiet: no pide una lectura nueva)
// book: sólo las cuotas de esa casa (filtro «Casa» de la pantalla Recomendaciones)
const oddsOf = (m, book = '') => client.call('odds', 'POST', '/api/odds/match', { match: { a: { name: m.a.name, code: '', alt: m.a.alt }, b: { name: m.b.name, code: '', alt: m.b.alt }, start: m.date, sport: 'tennis', league: m.tournament }, quiet: true, fresh: true, ...(book ? { book } : {}) });

// El partido según el modelo: la probabilidad de cada uno (mezclada con la casa si hay cuotas del ganador), el marcador final de
// todos los resultados posibles y lo que no sale de él (saque, aces). Lo usan las recomendaciones (picksFor) y las líneas del
// perfil del jugador (playerLines), para que las dos den las mismas cifras. odds: las de oddsOf, o null sin cuotas
async function matchContext(match, odds) {
  const m = { ...match, league: match.tournament };
  const tour = m.tour, st = await stateOf(tour), P = M.paramsOf(tour, st.levels);
  // El que no ha jugado en el circuito puede tener historial en los otros niveles
  const key = n => [st.data, ...(st.levels ? [{ byName: st.players }] : [])].map(d => tml.resolve(d, n)).find(k => k && st.players.has(k)) ?? null;
  const edition = await tml.tournamentEdition(tour, m.tournament, m.city).catch(() => null);
  const surfaceName = edition?.surface || null;
  const surface = surfaceName || 'Hard';
  const day = Date.now() / 864e5;
  const empty = rank => ({ elo: rank ? 2400 - 190 * Math.log(rank) : 1300, n: 0, surf: {}, hist: [] });
  const ka = key(m.a.name), kb = key(m.b.name);
  const pa = ka ? st.players.get(ka) : empty(m.a.rank), pb = kb ? st.players.get(kb) : empty(m.b.rank);
  const avg = st.avgOf(M.conditionOf(surface, edition?.indoor));
  // La actividad se mide hasta el lunes de la semana del partido, que es la fecha que llevan los torneos en el historial
  const on = Math.floor(Math.max(day, Date.parse(m.date) / 864e5 || 0)), monday = on - ((on - 4) % 7);
  const f0 = M.predict(pa, pb, surface, day, avg, m.bestOf, P, monday);
  // Cómo llegan (forma, horas en pista, superficie, cara a cara) y el efecto medido de las horas del torneo anterior en el modelo
  const form = formContext(st.data, ka, kb, tour, surfaceName, edition?.tourney_name, Date.now());
  const f = { ...f0, pModelBase: f0.pModel, pModel: st.levels ? f0.pModel : sigmoid(logit(clamp(f0.pModel, 0.005, 0.995)) + FORM_BETA * form.x) };

  const ml = odds?.markets?.find(l => l.key === 'moneyline|0||');
  const oa = ml?.outcomes.find(o => o.id === 'a');
  const mlMarket = oa && Object.keys(oa.prices).length ? marketProb(ml, oa) : null;
  const minPoints = Math.min(f.ra.points, f.rb.points);
  // Cuanto más se aleja el modelo de la casa, más probable es que le falte algo (una lesión, por ejemplo): pesa menos
  const gap = mlMarket == null ? 0.1 : Math.abs(f.pModel - mlMarket);
  const w = (tour === 'challenger' ? W_CHALLENGER : minPoints < THIN_POINTS ? W_THIN : W_MODEL) * clamp(1 - (gap - 0.05) / 0.2, 0.2, 1);
  const pFinal = mlMarket == null ? f.pModel : blend(f.pModel, mlMarket, w);
  // El partido se recalcula con la probabilidad final: el estilo sigue siendo el de las estadísticas
  const [sa, sb] = M.anchor(f.sa, f.sb, pFinal, m.bestOf);
  const dist = M.matchDistMix(sa, sb, m.bestOf);
  const setDist = M.firstSetDist(sa, sb).map(o => ({ x: o.a > o.b ? 1 : 0, y: o.b > o.a ? 1 : 0, ga: o.a, gb: o.b, tb: o.tb ? 1 : 0, s1: o.a > o.b ? 'a' : 'b', p: o.p }));
  const exp = dist.reduce((t, o) => t + o.p * (o.ga + o.gb), 0), expA = dist.reduce((t, o) => t + o.p * o.ga, 0), expB = exp - expA;
  const hold = { a: M.holdProb(sa), b: M.holdProb(sb) };
  const expSet = setDist.reduce((t, o) => t + o.p * (o.ga + o.gb), 0);
  // Lo que no sale del marcador final, promediando sobre la forma del día como el resto del modelo. Sólo se calcula si hay mercado
  const mix = fn => M.forms(sa, sb, P).reduce((t, [u, v, wf]) => t + wf * fn(u, v), 0);
  const memo = new Map(), once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };
  const x = {
    hold: who => once(`h${who}`, () => mix((u, v) => M.holdProb(who === 'a' ? u : v))),
    game: (server, i, held) => once(`g${server}${i}${held}`, () => mix((u, v) => M.gameScores(server === 'a' ? u : v)[held ? 'hold' : 'brk'][i])),
    after: (n, test) => mix((u, v) => M.afterGames(u, v, n).reduce((t, o) => t + (test(o) ? o.p : 0), 0)),
    breakA: () => once('b', () => mix((u, v) => M.firstBreakA(u, v))),
    aces: who => once(`a${who}`, () => M.acesTail(dist, sa, sb, f.aces.a, f.aces.b, who, P)),
    aceMean: who => x.aces(who).slice(1).reduce((t, v) => t + v, 0)
  };
  const ctx = { m, exp, expA, expB, expSet, f, hold, x };
  const age = odds ? Math.max(0, Date.now() - Math.max(...Object.values(odds.sources || {}).map(s => s.ts || 0))) : null;
  ctx.form = form;
  return { m, P, f, w, gap, minPoints, pFinal, mlMarket, sa, sb, dist, setDist, exp, expA, expB, hold, x, ctx, age, surfaceName, edition, ka, kb, form };
}

const sane = x => Math.abs(x.pModel - x.pMarket) <= MAX_DISAGREE && x.price >= MIN_PRICE && x.price <= MAX_PRICE && x.p >= MIN_P && x.ev >= MIN_EV && x.rel.score >= MIN_REL;
// Las que salen con valor en Recomendaciones (hasValue de src/lib/tennis-picks.ts): las que cuentan al medir si se gana dinero (record.js)
const isPick = x => sane(x) && x.price >= MIN_PICK && x.ev >= 0.02 && x.rel.score >= 55;

// Todas las líneas de las casas que el modelo sabe calcular, con su probabilidad, su valor y su fiabilidad, menos las que no se
// recomiendan nunca (sane). c: matchContext del partido con esas cuotas
function picksOf(c, odds, every = false) {
  const { m, x, dist, setDist, f, w, gap, minPoints, age, surfaceName, ctx } = c;
  const picks = [];
  for (const line of odds.markets) {
    for (const o of line.outcomes) {
      const books = Object.entries(o.prices).filter(([, v]) => v > 1);
      if (!books.length) continue;
      const r = rule(line, o, m, x);
      if (!r) continue;
      const pool = r.scope === 'set' ? setDist : dist;
      // En el ganador, el modelo sin mezclar: el partido ya está ajustado a la probabilidad final y no diría nada
      const pModel = line.key === 'moneyline|0||' ? (r.side === 'a' ? f.pModel : 1 - f.pModel) : r.prob ?? pool.reduce((t, d) => t + (r.test(d) ? d.p : 0), 0);
      if (pModel <= 0.001) continue;
      const pMarket = marketProb(line, o, r.open);
      const p = blend(pModel, pMarket, w);
      const [book, price] = books.sort((x, y) => y[1] - x[1])[0];
      const who = line.key.split('|')[2];
      const pick = {
        id: `${line.key}#${o.id}`, title: titleOf(line, o, r, m), market: line.group, selection: o.label, family: r.family, side: r.side, who: who === 'a' || who === 'b' ? who : r.side,
        book, price, prices: o.prices, p, pModel, pMarket, fair: 1 / p, ev: p * price - 1,
        rel: reliabilityOf({ family: r.family, pModel, pMarket, gap, minPoints, books: books.length, age, sameSurface: surfaceName ? undefined : false }), _r: r
      };
      picks.push(pick);
    }
  }

  // Lo que no se recomienda nunca: tanta diferencia con la casa suele ser un error, una cuota que regala el margen entero o algo
  // casi imposible. El resto va a la interfaz, que lo filtra y lo separa por riesgo (src/lib/tennis-picks.ts)
  const shown = (every ? picks : picks.filter(sane)).map(({ _r, ...pick }) => ({ ...pick, why: reason(pick, ctx, _r), story: storyOf(pick, ctx, _r) }));
  return { shown, considered: picks.length };
}

const warningsOf = c => {
  const warnings = [];
  for (const [k, pl] of [[c.ka, c.m.a], [c.kb, c.m.b]]) if (!k) warnings.push(`Sin histórico de ${pl.name} en el circuito: pesa casi todo la casa`);
  if (!c.surfaceName) warnings.push('Superficie del torneo sin confirmar: se usa pista dura');
  if (c.age > STALE_MS) warnings.push(`Cuotas de hace ${Math.round(c.age / 3600e3)} h: actualízalas antes de apostar`);
  return warnings;
};
const summaryOf = c => ({ pModel: c.f.pModel, pElo: c.f.pElo, pStats: c.f.pStats, pMarket: c.mlMarket, pFinal: c.pFinal, expectedGames: c.exp, holdA: c.hold.a, holdB: c.hold.b, weight: c.w });

// Los mercados de los Challenger que calcula este modelo (el ganador es del motor de los Challenger): sets, total de juegos y
// hándicap de juegos, del partido entero. Sin más submercados, por decisión de Hugo (2-12-2026)
const CHALLENGER_FAMILIES = ['Hándicap de juegos', 'Total de juegos', 'Resultado en sets', 'Gana un set', 'Número de sets', 'Hándicap de sets'];

// families: sólo esos tipos de apuesta, del partido entero (los Challenger)
// every: todas las calculadas, sin quitar las que no se recomiendan nunca (las pide Valorar una combinada, por el tablero con all=1)
// extra: selecciones de un ticket (Valorar una combinada) que faltan en lo leído, con su cuota (shared/ticket-lines.js)
async function picksFor(match, { book = '', families = null, every = false, extra = null } = {}) {
  if (match.state !== 'pre') return { ready: false, reason: match.state === 'in' ? 'started' : 'finished' };
  const odds = withTicketLines(await oddsOf({ ...match, league: match.tournament }, book), extra);
  if (!odds?.markets?.length) return { ready: false, reason: 'noodds' };
  const c = await matchContext(match, odds);
  const all = picksOf(c, odds, every);
  // Los de un set suelto llevan el set en su familia («1.er set · …»), así que con ella basta. Antes miraba también x.scope, que las
  // recomendaciones no llevan, y los mercados de los Challenger no salieron nunca (del 2 al 31-12-2026)
  const shown = families ? all.shown.filter(x => families.includes(x.family)) : all.shown;
  const considered = all.considered;
  const classic = classicOf(shown, c.pFinal);
  return {
    ready: true, surface: c.surfaceName, indoor: String(c.edition?.indoor).toUpperCase() === 'I', bestOf: c.m.bestOf, oddsAge: c.age,
    summary: summaryOf(c), context: publicForm(c.form), picks: shown, ...classic, considered, warnings: warningsOf(c)
  };
}

// ---------- Las líneas de un jugador en su próximo partido (perfil del tenista, src/components/TennisLines.tsx) ----------
const halfLines = (from, to) => { const out = []; for (let l = from; l <= to + 1e-9; l += 1) out.push(l); return out; };
const share = (dist, test) => dist.reduce((t, o) => t + (test(o) ? o.p : 0), 0);
// Las del partido que no son de ninguno de los dos, pero que también se miran desde un jugador
const MATCH_FAMILIES = /^(Total de juegos|Total de aces)$/;

// side: 'a' o 'b', el jugador del perfil. Sin cuotas también calcula (con la probabilidad del modelo sin mezclar con la casa): lo
// esperado y la escalera de cada mercado, con la probabilidad de superar cada línea de medio punto. Con cuotas, además, las
// recomendaciones de ese partido que son de este jugador o del total del partido: las mismas cifras que su pestaña Recomendaciones
async function playerLines(match, side) {
  const odds = await oddsOf({ ...match, league: match.tournament });
  const withOdds = !!odds?.markets?.length;
  const c = await matchContext(match, withOdds ? odds : null);
  const { dist, x, m } = c, five = m.bestOf === 5;
  const mine = o => (side === 'a' ? o.ga : o.gb), theirs = o => (side === 'a' ? o.gb : o.ga), sets = o => (side === 'a' ? o.x : o.y);
  const aces = x.aces(side);
  const ladders = {
    games: halfLines(4.5, five ? 30.5 : 20.5).map(line => ({ line, p: share(dist, o => mine(o) > line) })),
    total: halfLines(five ? 25.5 : 16.5, five ? 55.5 : 40.5).map(line => ({ line, p: share(dist, o => o.ga + o.gb > line) })),
    // El hándicap del jugador: con +3,5 se gana si pierde por 3 juegos o menos, o si gana
    spread: halfLines(-8.5, 8.5).map(line => ({ line, p: share(dist, o => mine(o) - theirs(o) + line > 0) })),
    aces: halfLines(0.5, 25.5).map(line => ({ line, p: aces[Math.ceil(line)] ?? 0 })),
    sets: halfLines(0.5, five ? 2.5 : 1.5).map(line => ({ line, p: share(dist, o => sets(o) > line) }))
  };
  const expected = {
    games: side === 'a' ? c.expA : c.expB, total: c.exp, spread: side === 'a' ? c.expA - c.expB : c.expB - c.expA,
    aces: x.aceMean(side), sets: dist.reduce((t, o) => t + o.p * sets(o), 0)
  };
  const name = m[side].name;
  const picks = withOdds ? picksOf(c, odds).shown.filter(p => p.who === side || p.family.includes(name) || MATCH_FAMILIES.test(p.family)) : [];
  return {
    ready: true, side, surface: c.surfaceName, bestOf: m.bestOf, withOdds, oddsAge: c.age, known: !!(side === 'a' ? c.ka : c.kb),
    pWin: side === 'a' ? c.pFinal : 1 - c.pFinal, weight: c.w, expected, ladders, picks, context: publicForm(c.form), warnings: warningsOf(c)
  };
}

// La selección de siempre: la más fiable, tres fáciles y tres complicadas, de familias distintas. No es lo que enseña el tablero
// (que lo separa con filtros en src/lib/tennis-picks.ts), sino un resumen del partido
function classicOf(all, pFinal) {
  const list = all.filter(x => x.price >= MIN_PICK);
  const fav = pFinal >= 0.5 ? 'a' : 'b';
  const distinct = (pool, n, used = new Set()) => {
    const out = [];
    for (const x of pool) { if (out.length >= n) break; if (used.has(x.family)) continue; used.add(x.family); out.push(x); }
    return out;
  };
  // Un set suelto cuenta menos que el partido: tiene más azar y la casa cobra más margen
  const score = x => x.p + x.ev + 0.05 * (x.rel.score / 100) - (/set ·/.test(x.family) ? 0.03 : 0);
  const easyPool = list.filter(x => x.p >= 0.6 && x.ev >= -0.1 && x.rel.score >= 40).sort((x, y) => score(y) - score(x));
  const top = easyPool.find(x => x.rel.score >= 50 && x.ev >= -0.07) ?? null;
  const easy = distinct(easyPool.filter(x => x !== top).sort((x, y) => y.ev - x.ev), 3, new Set(top ? [top.family] : []));
  const hard = distinct(list.filter(x => x.p <= 0.45 && x.price >= 2.2 && (!x.side || x.side === fav || x.ev >= 0.03)).sort((x, y) => y.ev - x.ev), 3);
  return { top, easy, hard };
}

module.exports = { picksFor, playerLines, prepareLevels, isPick, fairOf, marketProb, CHALLENGER_FAMILIES, MIN_PICK };

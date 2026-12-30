'use strict';
// Córners, tarjetas, remates, remates a puerta y faltas de cada equipo y del partido (pestaña «Remates y faltas»): cuánto se espera de
// cada uno, contra qué rivales suele hacer y recibir más o menos, y las líneas de las casas con su valor. Con los partidos guardados de la
// temporada (season.js), sin pedir nada nuevo a ESPN. Puro: pruebas en server/test/futbol-equipos.test.js; medido con backtest-equipos.js
// (cifras en docs/specs/11-futbol.md)
const T = require('./totals');
const { teamScore } = require('../odds/equipos');

// at: posición en la fila de season.js; k: partidos de media de la liga que se suman a cada equipo; rivals: lo de cada partido se compara
// con lo que suele conceder (o hacer) ese rival; beta: cuánto mueve la diferencia de goles por partido de los dos; r y rt: dispersión de
// un equipo y del total; trust: cuánto se fía la fiabilidad de este mercado (las tarjetas las decide sobre todo el árbitro, que no tenemos)
const STATS = {
  corners: { of: x => x[3], k: 14, rivals: true, beta: 0.1, home: true, r: 10, rt: 25, trust: 0.6, name: 'Córners', what: 'córners', one: 'córner' },
  shots: { of: x => x[4], k: 8, rivals: true, beta: 0.1, home: true, r: 15, rt: 50, trust: 0.7, name: 'Remates', what: 'remates', one: 'remate' },
  sot: { of: x => x[5], k: 12, rivals: true, beta: 0.1, home: true, r: 15, rt: 15, trust: 0.6, name: 'Remates a puerta', what: 'remates a puerta', one: 'remate a puerta' },
  fouls: { of: x => x[8], k: 8, rivals: true, beta: 0, home: false, r: Infinity, rt: Infinity, trust: 0.6, name: 'Faltas', what: 'faltas', one: 'falta' },
  cards: { of: x => x[6] + x[7], k: 25, rivals: false, beta: 0, home: true, r: Infinity, rt: Infinity, trust: 0.3, name: 'Tarjetas', what: 'tarjetas', one: 'tarjeta' }
};
const MIN_LEAGUE = 20, RIVAL_K = 8, LEVEL_K = 8;

const usable = rows => rows.filter(m => m.t?.length === 2 && m.t[0][4] + m.t[1][4] > 0);
// Los partidos de cada equipo, del más antiguo al último: lo suyo (f), lo del rival (c), el rival, si jugó en casa y la diferencia de goles
function byTeam(rows, of) {
  const G = new Map();
  for (const m of rows) {
    const v = m.t.map(of), g = m.t.map(t => (m.p || []).reduce((s, p) => s + (p[2] === t[0] ? p[6] : 0), 0));
    m.t.forEach((t, i) => (G.get(t[0]) || G.set(t[0], []).get(t[0])).push({ date: m.date, f: v[i], c: v[1 - i], o: m.t[1 - i][0], name: m.t[1 - i][1], logo: m.t[1 - i][2], home: i === 0, gd: g[i] - g[1 - i] }));
  }
  return G;
}

// Lo esperado de cada equipo: { a (local), b, avg (media de un equipo en la liga), games (del que menos tiene) } o null si faltan datos.
// Lo suyo × lo que concede el rival / la media, con la ventaja de campo y el nivel de los dos
const RECENT = 60;
function expected(rows, stat, home, away, neutral = false, S = STATS[stat]) {
  const list = usable(rows);
  if (list.length < MIN_LEAGUE) return null;
  const G = byTeam(list, S.of), A = G.get(String(home)), B = G.get(String(away));
  if (!A || !B || Math.min(A.length, B.length) < T.MIN_GAMES) return null;
  const [sh, sa] = list.reduce((s, m) => [s[0] + S.of(m.t[0]), s[1] + S.of(m.t[1])], [0, 0]), avg = (sh + sa) / list.length / 2;
  if (!(avg > 0)) return null;
  // Cómo viene la liga: la mitad de lo que se apartan sus últimos partidos de la media de la temporada (medido: mejora un poco en todas
  // las estadísticas, y sin ello el modelo se quedaba corto y casi todo lo que veía eran «menos»)
  const last = list.slice(-RECENT), now = 1 + (last.reduce((s, m) => s + S.of(m.t[0]) + S.of(m.t[1]), 0) / last.length / 2 / avg - 1) / 2;
  const hf = S.home ? sh / list.length / avg : 1, field = isHome => (isHome ? hf : 2 - hf);
  // Lo que un rival suele hacer (f) o conceder (c) frente a la media, tirado hacia ella
  const usual = (id, w) => { const L = G.get(id) || []; return (L.reduce((s, x) => s + x[w], 0) + RIVAL_K * avg) / (L.length + RIVAL_K) / avg; };
  const rate = (L, w) => {
    let s = S.k * avg, n = S.k;
    for (const x of L) { s += x[w]; n += field(x.home === (w === 'f')) * (S.rivals ? usual(x.o, w === 'f' ? 'c' : 'f') : 1); }
    return s / n;
  };
  const level = L => L.reduce((s, x) => s + x.gd, 0) / (L.length + LEVEL_K);
  const d = S.beta * (level(A) - level(B)), ha = neutral ? 1 : field(true), hb = neutral ? 1 : field(false);
  return { a: rate(A, 'f') * rate(B, 'c') / avg * ha * Math.exp(d) * now, b: rate(B, 'f') * rate(A, 'c') / avg * hb * Math.exp(-d) * now, avg, games: Math.min(A.length, B.length) };
}

// ---------- Las líneas de las casas ----------
// Cada casa escribe estos mercados a su manera (algunos, sin clave común en el comparador): aquí pasan a la clave que resuelve settle.js
// (team_shots|0|b|11.5, fouls|0||24.5). Sólo del partido entero: las mitades no se saben resolver
const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const TITLES = [
  [/^numero de tiros a puerta(?: por (.+))?$/, 'sot'], [/^numero de tiros(?: por (.+))?$/, 'shots'], [/^numero de faltas cometidas(?: por (.+))?$/, 'fouls'],
  [/^numero total (?:de )?corner(?:e)?s (.+)$/, 'corners'], [/^numero total (?:de )?tarjetas (.+)$/, 'cards'],
  [/^(.+) corners en total$/, 'corners'], [/^(.+) total de tarjetas$/, 'cards']
];
// Las escaleras de Betway: «Everton 14+», «27+». Los «Tiros libres» no son las faltas hechas: fuera
const LADDERS = [[/^tiros a puerta del (equipo|partido)$/, 'sot'], [/^tiros del (equipo|partido)$/, 'shots']];
const PERIOD_WORDS = /mitad|parte|minuto|tiempo/;

function sideOf(name, m) {
  const of = t => Math.max(...[t.name, t.short, ...(t.alts || [])].filter(Boolean).map(n => (plain(n) === plain(name) ? 9 : teamScore({ name: n, code: '', alt: [] }, name))));
  const a = of(m.home), b = of(m.away);
  return a > b && a > 0.5 ? 'a' : b > a && b > 0.5 ? 'b' : null; // ante la duda, ninguno: una línea en el equipo cambiado se resolvería mal
}

function bookLines(odds, m) {
  const out = new Map();
  const put = (stat, side, line, dir, prices, src) => {
    if (!(line > 0) || Math.abs(line * 2 % 2) !== 1) return;
    const key = `${side ? 'team_' : ''}${stat}|0|${side || ''}|${line}`;
    const l = out.get(key) || out.set(key, { key, stat, side, line, over: {}, under: {}, src: { over: {}, under: {} } }).get(key);
    for (const [bk, v] of Object.entries(prices || {})) if (v > 1 && !(l[dir][bk] >= v)) { l[dir][bk] = v; l.src[dir][bk] = src; }
  };
  for (const l of odds?.markets || []) {
    const [type, second, third] = l.key.split('|');
    if ((type === 'corners' || type === 'cards') && second === '0' && !third) {
      for (const o of l.outcomes) if (o.id === 'over' || o.id === 'under') put(type, null, l.line, o.id, o.prices, { key: l.key, out: o.id });
      continue;
    }
    if (type !== 'wmx' && type !== 'betway') continue;
    const title = plain(second);
    if (PERIOD_WORDS.test(title)) continue;
    const ladder = LADDERS.find(([re]) => re.test(title));
    if (ladder) {
      for (const o of l.outcomes) {
        const x = /^(.*?)\s*(\d+)\+$/.exec(String(o.label).trim());
        if (!x) continue;
        const team = /equipo$/.test(title), side = team ? sideOf(x[1], m) : null;
        if (team ? side : !x[1]) put(ladder[1], side, Number(x[2]) - 0.5, 'over', o.prices, { key: l.key, out: String(o.id) });
      }
      continue;
    }
    for (const [re, stat] of TITLES) {
      const x = re.exec(title);
      if (!x) continue;
      const side = x[1] ? sideOf(x[1], m) : null;
      if (x[1] && !side) break;
      for (const o of l.outcomes) {
        const dir = /^mas de/.test(plain(o.label)) ? 'over' : /^menos de/.test(plain(o.label)) ? 'under' : null;
        if (dir) put(stat, side, l.line, dir, o.prices, { key: l.key, out: String(o.id) });
      }
      break;
    }
  }
  return [...out.values()];
}

// La probabilidad de la casa sin margen: la media de las que dan los dos lados. Con un solo lado (las escaleras), su cuota con el margen
// supuesto, y sólo si nadie da los dos
const LADDER_MARGIN = 0.08;
function marketP(l, dir) {
  const both = Object.keys(l.over).filter(bk => l.under[bk] > 1);
  const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
  if (both.length) { const p = mean(both.map(bk => (1 / l.over[bk]) / (1 / l.over[bk] + 1 / l.under[bk]))); return { p: dir === 'over' ? p : 1 - p, twoWay: true }; }
  const v = Object.values(l[dir]);
  return v.length ? { p: mean(v.map(x => 1 / x / (1 + LADDER_MARGIN))), twoWay: false } : null;
}

const probOf = (ex, l) => { const S = STATS[l.stat], mu = l.side ? ex[l.side] : ex.a + ex.b; return T.overUnder(mu, l.side ? S.r : S.rt, l.line); };

// ---------- Lo que ha hecho cada equipo y contra quién ----------
const mean = (L, w) => (L.length ? L.reduce((s, x) => s + x[w], 0) / L.length : null);
// f: lo suyo; c: lo que le hacen. venue: sólo en casa (el local) o fuera (el visitante). split: lo mismo contra los rivales que más y menos
// conceden (o hacen) de los que se ha encontrado, a mitades; top y low, los partidos concretos en que más y menos
function profile(G, id, isHome) {
  const L = G.get(String(id)) || [];
  const usual = (o, w) => mean(G.get(o) || [], w) ?? 0;
  const half = w => {
    const other = w === 'f' ? 'c' : 'f', S = [...L].sort((x, y) => usual(y.o, other) - usual(x.o, other)), k = Math.floor(S.length / 2);
    return k >= 3 ? { high: mean(S.slice(0, k), w), low: mean(S.slice(-k), w), n: k } : null;
  };
  const game = x => ({ date: x.date, name: x.name, logo: x.logo, home: x.home, f: x.f, c: x.c });
  const venue = L.filter(x => x.home === isHome);
  return {
    games: L.length, f: mean(L, 'f'), c: mean(L, 'c'), venue: { n: venue.length, f: mean(venue, 'f'), c: mean(venue, 'c') }, split: { f: half('f'), c: half('c') },
    last: L.slice(-5).reverse().map(game), topC: [...L].sort((x, y) => y.c - x.c).slice(0, 3).map(game), lowC: [...L].sort((x, y) => x.c - y.c).slice(0, 3).map(game)
  };
}

// ---------- Las líneas con su probabilidad y su valor ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const logit = p => Math.log(p / (1 - p)), sigmoid = x => 1 / (1 + Math.exp(-x));
const blend = (m, h, w) => sigmoid(w * logit(clamp(m, 0.002, 0.998)) + (1 - w) * logit(clamp(h, 0.002, 0.998)));
const es = (v, d = 1) => v.toFixed(d).replace('.', ',');
const STALE_MS = 6 * 3600e3, MAX_DISAGREE = 0.15, MIN_PRICE = 1.25, MAX_PRICE = 4;
// Las tarjetas nunca llegan a «con valor» (55 de fiabilidad): sin el árbitro, el modelo mejora poco a la media de la liga
const CARDS_MAX = 50;

function reliability({ stat, games, pModel, pMarket, books, age }) {
  const S = STATS[stat];
  const factors = [
    { label: 'Datos de los equipos', max: 30, score: 30 * clamp(games / 12, 0, 1), note: `${games} partidos de esta temporada el que menos` },
    { label: 'Modelo y casa de acuerdo', max: 35, score: 35 * clamp(1 - (Math.abs(pModel - pMarket) - 0.03) / 0.12, 0, 1), note: `modelo ${Math.round(pModel * 100)} %, casa ${Math.round(pMarket * 100)} %` },
    { label: 'Mercado', max: 20, score: 20 * S.trust, note: stat === 'cards' ? 'las tarjetas dependen mucho del árbitro, que no tenemos' : 'qué tal se calcula este mercado' },
    { label: 'Cuotas', max: 15, score: 15 * (books > 1 ? 1 : 0.6) * (age > STALE_MS ? 0.4 : 1), note: `${books} ${books > 1 ? 'casas' : 'casa'}` }
  ];
  const score = Math.round(Math.min(stat === 'cards' ? CARDS_MAX : 100, clamp(factors.reduce((t, f) => t + f.score, 0), 0, 100)));
  return { score, label: score >= 70 ? 'Alta' : score >= 50 ? 'Media' : 'Baja', factors, warnings: [] };
}

const nameOf = (m, side) => (side === 'a' ? m.home : m.away).name;
function wordsOf(m, l, dir) {
  const S = STATS[l.stat], who = l.side ? nameOf(m, l.side) : '', side = `${dir === 'over' ? 'más' : 'menos'} de ${es(l.line)} ${S.what}`;
  return { title: who ? `${who}: ${side}` : side[0].toUpperCase() + side.slice(1), market: who ? `${S.name} de ${who}` : `Total de ${S.what}`, selection: `${dir === 'over' ? 'Más' : 'Menos'} de ${l.line}` };
}
// Por qué: lo que hace el equipo, lo que concede el rival y lo que se espera, con lo que da a entender la casa
function whyOf(m, l, ex, prof) {
  const S = STATS[l.stat], total = ex.a + ex.b;
  if (!l.side) return `Se esperan ${es(total)}: ${es(ex.a)} de ${m.home.short || m.home.name} y ${es(ex.b)} de ${m.away.short || m.away.name}. Un partido normal de esta liga tiene ${es(2 * ex.avg)}`;
  const mine = prof[l.side], other = prof[l.side === 'a' ? 'b' : 'a'], rival = l.side === 'a' ? m.away : m.home;
  return `Hace ${es(mine.f)} por partido y a ${rival.short || rival.name} le hacen ${es(other.c)} (media de la liga, ${es(ex.avg)}): se esperan ${es(ex[l.side])}${S === STATS.cards ? '. Sin contar al árbitro' : ''}`;
}

const bare = (stat, side, line) => ({ key: `${side ? 'team_' : ''}${stat}|0|${side || ''}|${line}`, stat, side, line, over: {}, under: {}, src: { over: {}, under: {} } });
// Las líneas que faltan en medio (Bet365 suspende una un rato y llegan 8,5 y 10,5 sin la 9,5): salen sin cuota, con lo que dice el modelo.
// Sólo si la casa va de una en una; las escaleras a saltos (10+, 14+, 18+) se quedan como son
function gapsOf(mine) {
  const L = [...new Set(mine.map(l => l.line))].sort((x, y) => x - y), steps = L.slice(1).map((x, i) => x - L[i]);
  if (steps.filter(d => d === 1).length * 2 < steps.length) return [];
  return steps.flatMap((d, i) => (d > 1 && d <= 3 ? Array.from({ length: d - 1 }, (_, k) => L[i] + k + 1) : []));
}

// Todo lo de un partido para la pestaña: por estadística, lo de cada equipo, lo esperado y las líneas (las de las casas; si no hay, tres
// típicas alrededor de lo esperado con lo que dice el modelo solo), y los picks. leagues: los partidos de cada liga, la suya primero (en
// una copa vale la que comparten). w: lo que pesa el modelo frente a la casa
// ladder: además, todas las líneas que no son casi seguras ni casi imposibles, tengan cuota o no (planOf)
function teamBoard(m, leagues, odds, w, { ladder = false } = {}) {
  const age = Math.max(0, Date.now() - Math.max(0, ...Object.values(odds?.sources || {}).map(s => s.ts || 0)));
  const all = bookLines(odds, m), stats = [];
  for (const stat of Object.keys(STATS)) {
    const S = STATS[stat];
    let ex = null, rows = null;
    for (const r of leagues) { ex = expected(r, stat, m.home.id, m.away.id, !!m.neutral); if (ex) { rows = usable(r); break; } }
    if (!ex) continue;
    const G = byTeam(rows, S.of), prof = { a: profile(G, m.home.id, true), b: profile(G, m.away.id, false) };
    const lines = [];
    for (const side of [null, 'a', 'b']) {
      let mine = all.filter(l => l.stat === stat && l.side === side);
      if (!mine.length) {
        const mu = side ? ex[side] : ex.a + ex.b, mid = Math.max(0, Math.round(mu) - 1) + 0.5, step = mu > 15 ? 2 : 1;
        mine = [mid - step, mid, mid + step].filter(x => x > 0).map(line => bare(stat, side, line));
      } else mine = [...mine, ...gapsOf(mine).map(line => bare(stat, side, line))];
      if (ladder) {
        const have = new Set(mine.map(l => l.line));
        for (let line = 0.5; line < 80; line++) {
          const { over } = probOf(ex, { stat, side, line });
          if (over < LADDER_P) break;
          if (over <= 1 - LADDER_P && !have.has(line)) mine.push(bare(stat, side, line));
        }
      }
      for (const l of mine.sort((x, y) => x.line - y.line)) {
        const P = probOf(ex, l);
        for (const dir of ['over', 'under']) {
          const best = Object.entries(l[dir]).sort((x, y) => y[1] - x[1])[0], house = marketP(l, dir), pModel = P[dir];
          const p = house ? blend(pModel, clamp(house.p, 0.01, 0.99), w) : pModel, src = best ? l.src[dir][best[0]] : null;
          lines.push({
            id: `${l.key}#${dir}`, key: l.key, stat, side, who: side, line: l.line, dir, ...wordsOf(m, l, dir), family: `${S.name}${side ? ` de ${nameOf(m, side)}` : ' del partido'}`,
            book: best?.[0] ?? '', price: best?.[1] ?? null, prices: l[dir], p, pModel, pMarket: house?.p ?? null, fair: 1 / p, ev: best ? p * best[1] - 1 : null,
            rel: house ? reliability({ stat, games: ex.games, pModel, pMarket: house.p, books: Object.keys(l[dir]).length, age }) : null,
            twoWay: !!house?.twoWay, why: whyOf(m, l, ex, prof), ...(src ? { src } : {})
          });
        }
      }
    }
    stats.push({ stat, name: S.name, what: S.what, avg: ex.avg, a: ex.a, b: ex.b, games: ex.games, prof, lines, ...(ladder ? { rows } : {}) });
  }
  return { ready: stats.length > 0, oddsAge: Object.keys(odds?.sources || {}).length ? age : null, stats, picks: picksOf(stats.flatMap(s => s.lines)) };
}

// Plan de un partido (/picks/match): lo que hace y lo que le hacen a cada equipo, lo que se espera y todas las líneas con su probabilidad,
// tengan cuota o no. usual: la que tendría esa línea en un partido normal de la liga; lo que se separa de ella es lo propio de este partido.
// Los goles sólo llevan las medias: sus líneas salen del modelo de goles
const LADDER_P = 0.05;
function planOf(m, leagues, odds, w) {
  const d = teamBoard(m, leagues, odds, w, { ladder: true });
  const short = p => ({ games: p.games, f: p.f, c: p.c, venue: p.venue });
  const stats = d.stats.map(s => ({
    stat: s.stat, name: s.name, what: s.what, avg: s.avg, a: s.a, b: s.b, games: s.games, prof: { a: short(s.prof.a), b: short(s.prof.b) },
    lines: s.lines.map(l => ({ key: l.key, out: l.dir, side: l.side, line: l.line, title: l.title, market: l.market, selection: l.selection, p: l.p, pModel: l.pModel,
      usual: probOf({ a: s.avg, b: s.avg }, l)[l.dir], ...(l.price ? { price: l.price, book: l.book, rel: l.rel.score } : {}) }))
  }));
  const rows = d.stats[0]?.rows.filter(x => x.t.every(t => x.goals?.[t[0]] != null));
  if (!rows?.length) return { stats, goals: null };
  // Con los goles puestos en cada equipo, para usar las mismas cuentas que las demás estadísticas
  const G = byTeam(rows.map(x => ({ ...x, t: x.t.map(t => Object.assign([...t], { goals: x.goals[t[0]] })) })), t => t.goals);
  const a = profile(G, m.home.id, true), b = profile(G, m.away.id, false);
  return { stats, goals: a.games && b.games ? { avg: rows.reduce((s, x) => s + x.t.reduce((q, t) => q + x.goals[t[0]], 0), 0) / rows.length / 2, prof: { a: short(a), b: short(b) } } : null };
}

// Los picks: una por estadística y equipo (o partido), con cuota normal, sin alejarse mucho de la casa ni perder más de un 5 % de media.
// Primero las que tienen valor (2 % o más y 55 de fiabilidad, como en el resto de la app); luego, donde el modelo ve más que la casa.
// Por valor a secas ganaban siempre las cuotas largas
const isValue = x => x.ev >= 0.02 && x.rel.score >= 55;
function picksOf(lines, max = 6) {
  const seen = new Set();
  return lines.filter(x => x.price >= MIN_PRICE && x.price <= MAX_PRICE && x.rel && Math.abs(x.pModel - x.pMarket) <= MAX_DISAGREE && x.rel.score >= 40 && x.ev >= -0.05 && x.pModel > x.pMarket)
    .sort((x, y) => isValue(y) - isValue(x) || (isValue(x) ? y.ev - x.ev : (y.pModel - y.pMarket) - (x.pModel - x.pMarket)))
    .filter(x => { const k = `${x.stat}|${x.side}`; return !seen.has(k) && seen.add(k); }).slice(0, max).map(x => x.id);
}

module.exports = { teamBoard, planOf, reliability, picksOf, profile, STATS, expected, bookLines, marketP, probOf, byTeam, usable, sideOf };

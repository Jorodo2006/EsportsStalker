// Avisos de cuotas: la app vigila sola y avisa (campana de la app, aviso en vivo y notificación con la app cerrada) de
//  - caídas y subidas fuertes (odds/moves.js, 10 % o más entre dos lecturas) en lo de cada usuario: sus favoritos (el ganador),
//    sus apuestas pendientes (su mercado) y su cupón (oddsWatch, lo manda la interfaz);
//  - recomendaciones nuevas con valor: las de tenis, fútbol y MMA se piden a sus servicios cada 10 minutos; las de baloncesto
//    se calculan en el navegador, así que salen de bets.predictions cuando alguien las ha visto;
//  - surebets entre Winamax y Betway (las manda odds/surebets.js al encontrarlas: tras cada lectura y cada 15 minutos).
// Para saber de quién es una apuesta afectada se leen las apuestas pendientes de todos (como el resolvedor, settle.js): sólo para
// avisar a su dueño. Nunca se expone en una ruta.
const { query, notify } = require('../../shared/db');
const client = require('../../shared/client');
const push = require('./push');
const { BARRED_SQL, FAR_SQL } = require('./predictions');
const { norm, mentionsTeam } = require('../../shared/mentions');

const PREF_KEYS = ['drop', 'rise', 'value', 'news', 'sure', 'lines', 'chat', 'settled'];
const DEFAULT_PREFS = { drop: true, rise: true, value: true, news: true, sure: true, lines: true, chat: true, settled: true };
const REPEAT_MS = 3 * 3600e3; // lo mismo (partido, mercado, selección, sentido) no se repite antes de 3 h
const KEEP_DAYS = 14;
// Notificaciones con la app cerrada por usuario en 24 h, de cada tipo; el resto queda en la campana. Sólo cuentan las que se mandaron
// (pushed_at). Hasta el 1-1-2027 era un tope de 20 para todos los tipos que contaba también las no mandadas: con más de 20 avisos al día no
// salía ninguna, y sólo se veían al abrir la app
const PUSH_MAX = { value: 12, sure: 8, lines: 6 }, PUSH_MAX_OTHER = 20;
const pushMax = kind => PUSH_MAX[kind] ?? PUSH_MAX_OTHER;
const VALUE_PER_SCAN = 5;
const SURE_PER_SCAN = 5; // surebets por usuario en cada envío (las de más beneficio)
const SURE_REPEAT_MS = 6 * 3600e3; // el mismo mercado del mismo partido no se repite antes de 6 h aunque cambie un poco la cuota // recomendaciones con valor por usuario en cada pasada (las de más valor)
const MAX_WATCH = 40;
// Recomendación con valor: la regla de «apostar» de la app (BET_EV y BET_REL en src/lib/value.ts). En baloncesto se guardan
// todas las líneas, así que sólo las fuertes (la regla de «Recomendaciones fuertes» de los avisos de la app)
const VALUE = { ev: 0.02, rel: 55 }, VALUE_BASKET = { ev: 0.08, rel: 65 };

const odd = v => Number(v).toFixed(2).replace('.', ',');
const pctOf = c => `${c > 0 ? '+' : '−'}${Math.round(Math.abs(c) * 100)} %`;
const madridDay = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const SPORT_NAME = { lol: 'LoL', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };

// La dirección a la que lleva la notificación: la del partido (la misma forma que hrefOf de src/lib/route.ts), o la lista de su
// día si no tiene partido o es de LoL (su ficha necesita el partido entero). Con ?aviso=<id> para que la app lo marque como leído.
// Antes era siempre /?aviso=<id> y la app tenía que buscar el aviso al arrancar para saltar al partido: si la sesión o la lista
// tardaban, se quedaba en la portada
const SPORT_SLUG = { lol: 'lol', basket: 'baloncesto', tennis: 'tenis', football: 'futbol', mma: 'mma' };
function urlOf(id, open) {
  if (open?.admin === 'fuentes' || open?.admin === 'modelo') return `/admin/${open.admin}?${new URLSearchParams({ aviso: String(id) })}`;
  if (open?.bets) return `/${SPORT_SLUG[open.sport] || 'futbol'}/apuestas?${new URLSearchParams({ aviso: String(id) })}`;
  if (open?.surebets) return `/${open.tab === 'lineas' ? 'lineas-raras' : 'surebets'}?${new URLSearchParams({ aviso: String(id) })}`;
  const slug = SPORT_SLUG[open?.sport];
  if (!slug) return `/?aviso=${id}`;
  const day = open.date && !isNaN(Date.parse(open.date)) ? madridDay(new Date(open.date)) : null;
  // La línea en la que se vio valor (open.pick): la ficha del partido abre su análisis (src/lib/alert-focus.ts)
  const q = new URLSearchParams({ ...(day ? { dia: day } : {}), aviso: String(id), ...(open.pick?.key ? { linea: String(open.pick.key), lado: String(open.pick.out || '') } : {}) });
  const path = open.id && open.sport !== 'lol' ? `/${slug}/partido/${encodeURIComponent(String(open.id)).replace(/%3A/gi, ':')}` : `/${slug}`;
  return `${path}?${q}`;
}

// ---------- Quién tiene que enterarse (funciones puras, con pruebas en server/test/avisos.test.js) ----------

const sameStart = (a, b) => !a || !b || Math.abs(+new Date(a) - +new Date(b)) <= 6 * 3600e3;

// A quién le importa cada movimiento de un partido. Devuelve [{ userId, move, why, open }] (why: 'bet' | 'watch' | 'fav')
function targetsOf(match, moves, { bets = [], watch = [], favorites = [] }) {
  const out = [];
  const sport = match.sport || 'lol';
  const byKey = new Map(moves.map(m => [`${m.market_key}\u0000${m.outcome_id}`, m]));
  // Apuestas pendientes: su mercado y su selección, en este partido
  for (const b of bets) {
    const r = b.ref;
    if (!r || (r.sport || 'lol') !== sport || !sameStart(r.start, match.start)) continue;
    if (!mentionsTeam(b.event, match.a) || !mentionsTeam(b.event, match.b)) continue;
    const m = byKey.get(`${r.key}\u0000${r.out}`);
    if (m) out.push({ userId: String(b.user_id), move: m, why: 'bet', open: { sport, id: r.match, date: r.start || match.start } });
  }
  // El cupón: lo mismo, con los nombres del comparador (exactos)
  for (const w of watch) {
    if ((w.sport || 'lol') !== sport || norm(w.a) !== norm(match.a?.name) || norm(w.b) !== norm(match.b?.name)) continue;
    const m = byKey.get(`${w.key}\u0000${w.out}`);
    if (m) out.push({ userId: String(w.user_id), move: m, why: 'watch', open: w.id ? { sport, id: w.id, date: w.date || match.start } : { sport, date: match.start } });
  }
  // Favoritos: el ganador del partido de su equipo, jugador o luchador
  for (const f of favorites) {
    if (f.sport !== sport) continue;
    const fav = norm(f.name);
    if (fav !== norm(match.a?.name) && fav !== norm(match.b?.name)) continue;
    for (const m of moves) if (/^moneyline\|0\|/.test(m.market_key)) out.push({ userId: String(f.user_id), move: m, why: 'fav', fav: f.name, open: { sport, date: match.start } });
  }
  // Una vez por usuario y selección: si es de su apuesta y además está en su cupón, cuenta la apuesta
  const seen = new Set();
  return out.filter(t => { const k = `${t.userId}|${t.move.market_key}|${t.move.outcome_id}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// Lo que dice el aviso de un movimiento
function moveText(match, book, t) {
  const m = t.move, kind = m.change < 0 ? 'drop' : 'rise';
  const what = String(m.outcome || '').trim() || m.outcome_id;
  const why = t.why === 'bet' ? 'Tienes una apuesta' : t.why === 'watch' ? 'Está en tu cupón' : `Sigues a ${t.fav}`;
  return {
    kind,
    title: `${kind === 'drop' ? 'Cae' : 'Sube'} ${what}: ${odd(m.from)} → ${odd(m.to)}`,
    body: `${match.a?.name} - ${match.b?.name} · ${m.market} · ${book}, ${pctOf(m.change)}. ${why}${kind === 'rise' && t.why === 'bet' ? ': el mercado va en contra' : ''}.`
  };
}

// ¿Es una recomendación con valor?
// En tenis, nada que pague menos de 1,50, como en sus recomendaciones (MIN_PICK de tennis/picks.js y MIN_PRICE de src/lib/tennis-picks.ts)
const MIN_PRICE = { tennis: 1.5 };
const isValue = (p, sport) => { const t = sport === 'basket' ? VALUE_BASKET : VALUE; return p && p.ev >= t.ev && (p.rel?.score ?? p.rel ?? 0) >= t.rel && p.price > 1 && p.price >= (MIN_PRICE[sport] ?? 1); };

// ---------- Preferencias y cupón de cada usuario ----------
const cleanPrefs = v => Object.fromEntries(PREF_KEYS.map(k => [k, v?.[k] === undefined ? DEFAULT_PREFS[k] : !!v[k]]));
async function getPrefs(userId) {
  const r = (await query("SELECT value FROM bets.user_settings WHERE user_id = $1 AND key = 'alertPrefs'", [userId])).rows[0];
  return cleanPrefs(r?.value);
}
async function setPrefs(userId, v) {
  const p = cleanPrefs(v);
  await query(`INSERT INTO bets.user_settings (user_id, key, value) VALUES ($1, 'alertPrefs', $2::jsonb)
    ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [userId, JSON.stringify(p)]);
  return p;
}

// El cupón lo manda el navegador: se limpia (sólo lo que hace falta para reconocer la selección)
const str = (v, n) => String(v ?? '').trim().slice(0, n);
function cleanWatch(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const x of list.slice(0, MAX_WATCH)) {
    const w = { sport: str(x?.sport, 10) || 'lol', a: str(x?.a, 80), b: str(x?.b, 80), key: str(x?.key, 160), out: str(x?.out, 20) };
    if (!w.a || !w.b || !w.key || !w.out || !['lol', 'basket', 'tennis', 'football', 'mma'].includes(w.sport)) continue;
    if (x?.id) w.id = str(x.id, 60);
    if (x?.date && !isNaN(Date.parse(x.date))) w.date = new Date(x.date).toISOString();
    out.push(w);
  }
  return out;
}
async function setWatch(userId, list) {
  const w = cleanWatch(list);
  await query(`INSERT INTO bets.user_settings (user_id, key, value) VALUES ($1, 'oddsWatch', $2::jsonb)
    ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [userId, JSON.stringify(w)]);
  return { n: w.length };
}

// ---------- Guardar y entregar ----------
async function prefsOf(userIds) {
  if (!userIds.length) return new Map();
  const { rows } = await query("SELECT user_id, value FROM bets.user_settings WHERE key = 'alertPrefs' AND user_id = ANY($1::bigint[])", [userIds]);
  const m = new Map(rows.map(r => [String(r.user_id), cleanPrefs(r.value)]));
  return new Map(userIds.map(id => [String(id), m.get(String(id)) || cleanPrefs()]));
}

// Guarda el aviso (si no se avisó ya de lo mismo hace poco), lo manda a la campana en vivo y, con la app cerrada, al móvil
// La imagen de la notificación (a.icon): la de ESPN, pequeña (la original es de 500 px y el móvil la descarga entera); sólo https
function iconOf(url) {
  const u = String(url || '');
  const m = /^https:\/\/a\.espncdn\.com(\/i\/[^?#]+\.(?:png|jpe?g))$/i.exec(u);
  return m ? `https://a.espncdn.com/combiner/i?img=${m[1]}&w=192` : /^https:\/\/[^\s]{1,400}$/.test(u) ? u : null;
}

async function deliver(userId, a, { repeatMs = REPEAT_MS } = {}) {
  const dup = (await query(`SELECT 1 FROM bets.alerts WHERE user_id = $1 AND dedupe = $2 AND created_at > now() - ($3::bigint * interval '1 millisecond') LIMIT 1`,
    [userId, a.dedupe, repeatMs])).rows.length;
  if (dup) return false;
  const { rows } = await query(`INSERT INTO bets.alerts (user_id, kind, dedupe, sport, title, body, open) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) RETURNING id`,
    [userId, a.kind, a.dedupe, a.sport || '', a.title.slice(0, 200), String(a.body || '').slice(0, 500), a.open ? JSON.stringify(a.open) : null]);
  // Sólo el aviso de que hay algo nuevo, sin el texto: el gateway se lo manda sólo a ese usuario (data.to)
  notify('alerts:new', { to: String(userId) });
  // Se apunta antes de mandarla (en una tanda, la siguiente ya la cuenta) y se quita si no ha llegado a ningún dispositivo
  const { rows: [go] } = await query(`UPDATE bets.alerts SET pushed_at = now() WHERE id = $1 AND (SELECT count(*) FROM bets.alerts
    WHERE user_id = $2 AND kind = $3 AND pushed_at > now() - interval '1 day') < $4 RETURNING id`, [rows[0].id, userId, a.kind, pushMax(a.kind)]);
  const icon = iconOf(a.icon);
  if (go) push.send(userId, { title: a.title, body: a.body, tag: a.dedupe, url: urlOf(rows[0].id, a.open), ...(icon ? { icon } : {}) }).catch(() => 0)
    .then(n => (n ? null : query('UPDATE bets.alerts SET pushed_at = NULL WHERE id = $1', [rows[0].id]))).catch(() => {});
  return true;
}

// ---------- Movimientos de cuotas (los manda odds tras cada lectura) ----------
async function fromOdds(body) {
  const match = body?.match, moves = Array.isArray(body?.moves) ? body.moves : [];
  if (!match?.a?.name || !match?.b?.name || !moves.length) return { sent: 0 };
  const sport = match.sport || 'lol';
  const keys = [...new Set(moves.map(m => String(m.market_key)))];
  const [bets, watch, favorites] = await Promise.all([
    query(`SELECT b.user_id, b.event, b.ref FROM bets.bets b WHERE b.status = 'pending' AND b.ref->>'key' = ANY($1) AND coalesce(b.ref->>'sport', 'lol') = $2
      UNION ALL
      SELECT b.user_id, l.event, l.ref FROM bets.bet_legs l JOIN bets.bets b ON b.id = l.bet_id
      WHERE b.status = 'pending' AND l.status = 'pending' AND l.ref->>'key' = ANY($1) AND coalesce(l.ref->>'sport', 'lol') = $2`, [keys, sport]),
    query("SELECT user_id, value FROM bets.user_settings WHERE key = 'oddsWatch' AND jsonb_array_length(value) > 0"),
    query("SELECT user_id, value FROM bets.user_settings WHERE key = 'favorites' AND jsonb_array_length(value) > 0")
  ]);
  const targets = targetsOf(match, moves, {
    bets: bets.rows,
    watch: watch.rows.flatMap(r => (r.value || []).map(w => ({ ...w, user_id: r.user_id }))),
    favorites: favorites.rows.flatMap(r => (r.value || []).map(f => ({ ...f, user_id: r.user_id })))
  });
  const prefs = await prefsOf([...new Set(targets.map(t => t.userId))]);
  let sent = 0;
  for (const t of targets) {
    const txt = moveText(match, body.book || '', t);
    if (!prefs.get(t.userId)?.[txt.kind]) continue;
    const dedupe = `${txt.kind}|${sport}|${match.a.name}|${match.b.name}|${t.move.market_key}|${t.move.outcome_id}`;
    if (await deliver(t.userId, { ...txt, dedupe, sport, open: t.open })) sent++;
  }
  return { sent };
}

// ---------- Noticias: un jugador no juega, duda, está lesionado, sancionado o vuelve ----------
// Las manda football o basket en cuanto ven la noticia por primera vez (shared/news.js, onNew), para avisar antes de que se
// mueva la cuota. A quién: a quien tiene una apuesta pendiente con ese jugador (su nombre en la selección o el mercado, de ese
// deporte y con su equipo en el partido) y a quien lo sigue (favorito el jugador; o su equipo, si no juega o está sancionado)
const NEWS_STATUS = { out: 'no juega', suspended: 'sancionado', doubt: 'en duda', injured: 'lesionado', back: 'vuelve' };
const namedIn = (text, name) => {
  const t = ` ${norm(text)} `, n = norm(name), last = n.split(' ').filter(w => w.length >= 4).at(-1);
  return (!!n && t.includes(` ${n} `)) || (!!last && t.includes(` ${last} `));
};
function newsTargets(sport, o, { bets = [], favorites = [] }) {
  const out = [];
  for (const b of bets) {
    if ((b.sport || 'lol') !== sport) continue;
    // En MMA y en tenis, si uno se cae, cambia toda apuesta del combate o del partido, también la de su rival
    if (sport === 'mma' || sport === 'tennis') { if (namedIn(`${b.event} ${b.selection} ${b.market}`, o.name)) out.push({ userId: String(b.user_id), why: 'bet' }); continue; }
    if (!namedIn(`${b.selection} ${b.market}`, o.name)) continue;
    if (o.teamName && !mentionsTeam(b.event, { name: o.teamName }) && !namedIn(b.event, o.name)) continue;
    out.push({ userId: String(b.user_id), why: 'bet' });
  }
  for (const f of favorites) {
    if (f.sport !== sport) continue;
    if (norm(f.name) === norm(o.name)) out.push({ userId: String(f.user_id), why: 'fav', fav: f.name });
    else if (o.teamName && norm(f.name) === norm(o.teamName) && (o.status === 'out' || o.status === 'suspended')) out.push({ userId: String(f.user_id), why: 'fav', fav: f.name });
  }
  const seen = new Set();
  return out.filter(t => (seen.has(t.userId) ? false : (seen.add(t.userId), true)));
}
function newsText(o, item, t) {
  const why = t.why === 'bet' ? 'Tienes una apuesta con él' : `Sigues a ${t.fav}`;
  return {
    title: `${o.name}: ${NEWS_STATUS[o.status] || o.status}${o.teamName ? ` (${o.teamName})` : ''}`,
    body: `${item.title} · ${item.source}. ${why}: mira la cuota antes de que se mueva.`
  };
}
async function fromNews(body) {
  const sport = String(body?.sport || ''), items = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];
  if (!['football', 'basket', 'mma', 'tennis'].includes(sport) || !items.length) return { sent: 0 };
  const [bets, favorites] = await Promise.all([
    query(`SELECT b.user_id, b.event, b.market, b.selection, coalesce(b.sport, 'lol') AS sport FROM bets.bets b WHERE b.status = 'pending' AND coalesce(b.sport, 'lol') = $1 AND b.market <> 'Combinada'
      UNION ALL
      SELECT b.user_id, l.event, l.market, l.selection, coalesce(l.sport, b.sport, 'lol') AS sport FROM bets.bet_legs l JOIN bets.bets b ON b.id = l.bet_id
      WHERE b.status = 'pending' AND l.status = 'pending' AND coalesce(l.sport, b.sport, 'lol') = $1`, [sport]),
    query("SELECT user_id, value FROM bets.user_settings WHERE key = 'favorites' AND jsonb_array_length(value) > 0")
  ]);
  const favs = favorites.rows.flatMap(r => (r.value || []).map(f => ({ ...f, user_id: r.user_id })));
  let sent = 0;
  for (const item of items) {
    for (const o of Array.isArray(item.outs) ? item.outs.slice(0, 10) : []) {
      if (!NEWS_STATUS[o?.status] || !o?.name) continue;
      const targets = newsTargets(sport, o, { bets: bets.rows, favorites: favs });
      const prefs = await prefsOf([...new Set(targets.map(t => t.userId))]);
      for (const t of targets) {
        if (!prefs.get(t.userId)?.news) continue;
        const txt = newsText(o, item, t);
        const open = o.match?.id ? { sport, id: o.match.id, date: o.match.date } : { sport };
        if (await deliver(t.userId, { kind: 'news', sport, dedupe: `news|${sport}|${norm(o.name)}|${o.status}`, ...txt, open }, { repeatMs: 12 * 3600e3 })) sent++;
      }
    }
  }
  return { sent };
}

// ---------- Recomendaciones nuevas con valor ----------
// La cara de la apuesta en la notificación: el tenista o el luchador de la selección, o el escudo de su equipo en fútbol (a: local).
// Las del total del partido no son de nadie y llevan el icono de Sharpex. Las de baloncesto la traen guardada (predictions.photo)
const espnTennis = id => (/^\d+$/.test(String(id || '')) ? `https://a.espncdn.com/i/headshots/tennis/players/full/${id}.png` : null);
function photoOf(sport, d, pick) {
  const s = pick?.who === 'a' || pick?.who === 'b' ? pick.who : pick?.side === 'a' || pick?.side === 'b' ? pick.side : null;
  if (!s || !d) return null;
  if (sport === 'tennis') return espnTennis(d[s]?.id);
  if (sport === 'mma') {
    // la de SofaScore (mma/sofascore.js) llega con su camino en nuestra web: la notificación necesita la dirección entera
    const p = d[s]?.photo || '', base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
    if (p.startsWith('/')) return /^https:\/\//.test(base) ? base + p : /^\d+$/.test(String(d[s]?.id || '')) ? `https://a.espncdn.com/i/headshots/mma/players/full/${d[s].id}.png` : d[s]?.flag || null;
    return p || d[s]?.flag || null;
  }
  if (sport === 'football') return (s === 'a' ? d.home : d.away)?.logo || null;
  return null;
}
// Las del día y del siguiente de tenis, fútbol y MMA (las calcula cada servicio con las cuotas de ahora). De todas las líneas, no
// de las de la portada: la «más fiable» de cada partido suele pagar poco y casi nunca tiene valor
async function valuePicks() {
  const days = [madridDay(), madridDay(new Date(Date.now() + 864e5))];
  const out = [];
  const take = (sport, d, pick, event, league) => {
    if (!d || !isValue(pick, sport) || +new Date(d.date) < Date.now()) return;
    out.push({ sport, id: d.id, date: d.date, event, league, photo: photoOf(sport, d, pick), pick: { key: String(pick.id).split('#')[0], out: String(pick.id).split('#')[1], title: pick.title || pick.selection, market: pick.market, price: pick.price, book: pick.book, ev: pick.ev, p: pick.p } });
  };
  const get = (svc, path) => client.call(svc, 'GET', path, undefined, 90e3).catch(e => { console.warn(`avisos de valor (${svc}):`, e.message); return null; });
  for (const date of days) {
    const [tennis, football, mma] = await Promise.all([
      get('tennis', `/api/tennis/picks/board?date=${date}`),
      get('football', `/api/football/picks/lines?date=${date}`),
      get('mma', `/api/mma/picks/lines?date=${date}`)
    ]);
    for (const x of tennis?.matches || []) for (const p of x.picks || []) take('tennis', x.m, p, `${x.m?.a?.name} - ${x.m?.b?.name}`, x.m?.tournament);
    for (const r of football || []) take('football', r, r.pick, `${r.home?.name} - ${r.away?.name}`, r.leagueName);
    for (const r of mma || []) take('mma', r, r.pick, `${r.a?.name} - ${r.b?.name}`, r.orgName);
  }
  return [...out, ...await basketValue()];
}
// Baloncesto: las líneas calculadas en las últimas 2 horas, de partidos que no han empezado (cada una se avisa una vez). Con match y
// since, sólo las de ese partido calculadas desde entonces
async function basketValue({ match = null, since = null } = {}) {
  const out = [];
  const { rows } = await query(`SELECT match, key, out, start, grp, title, event, league, book, price, p, ev, rel, photo FROM bets.predictions
    WHERE sport = 'basket' AND last_at > now() - interval '2 hours' AND start > now() AND ev >= $1 AND rel >= $2 AND NOT ${BARRED_SQL} AND NOT coalesce(${FAR_SQL}, false)
      AND ($3::text IS NULL OR match = $3) AND ($4::timestamptz IS NULL OR last_at >= $4)`, [VALUE_BASKET.ev, VALUE_BASKET.rel, match, since]);
  for (const r of rows) out.push({ sport: 'basket', id: r.match, date: r.start, event: r.event, league: r.league, photo: r.photo, pick: { key: r.key, out: r.out, title: r.title, market: r.grp, price: Number(r.price), book: r.book, ev: Number(r.ev), p: Number(r.p) } });
  return out;
}

const pct0 = v => `${Math.round(v * 100)} %`;
const scanValue = async () => tellValue(await valuePicks());
// Tras una baja no se espera a la pasada de cada 10 min. why: «Luka Doncic no juega»
async function valueAfter(body) {
  if (!body?.match || !(Number(body.since) > 0)) return { sent: 0 };
  return tellValue(await basketValue({ match: String(body.match), since: new Date(Number(body.since)) }), String(body.why || '').slice(0, 120));
}
async function tellValue(all, why = '') {
  const picks = all.sort((x, y) => y.pick.ev - x.pick.ev);
  if (!picks.length) return { sent: 0 };
  const { rows } = await query('SELECT id FROM bets.users');
  const prefs = await prefsOf(rows.map(r => String(r.id)));
  let sent = 0;
  for (const [userId, p] of prefs) {
    if (!p.value) continue;
    let n = 0;
    for (const v of picks) {
      if (n >= VALUE_PER_SCAN) break;
      const ok = await deliver(userId, {
        kind: 'value', sport: v.sport, dedupe: `value|${v.sport}|${v.id}|${v.pick.key}|${v.pick.out}`,
        title: `Con valor: ${v.pick.title} a ${odd(v.pick.price)}`,
        body: `${SPORT_NAME[v.sport]} · ${v.event}${v.league ? ` (${v.league})` : ''} · ${v.pick.market}. Probabilidad ${pct0(v.pick.p)}, valor ${pctOf(v.pick.ev)} en ${v.pick.book}.${why ? ` ${why}: comprueba que la cuota sigue ahí.` : ''}`,
        icon: v.photo, open: { sport: v.sport, id: v.id, date: v.date, pick: { key: v.pick.key, out: v.pick.out } }
      }, { repeatMs: 4 * 864e5 }); // una recomendación, una vez
      if (ok) { n++; sent++; }
    }
  }
  return { sent };
}

// ---------- Surebets (las manda odds/surebets.js) ----------
// Las líneas llegan con punto ("Más de 2.5"): en el aviso, con coma, como en la app
const decEs = t => String(t ?? '').replace(/(\d)\.(\d)/g, '$1,$2');
// Las de una tanda, de más a menos beneficio, con lo que dice el aviso. Pura (pruebas en server/test/avisos.test.js)
function sureItems(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list.slice(0, 200) : []) {
    const m = x?.match;
    if (!m?.a?.name || !m?.b?.name || !SPORT_NAME[m.sport]) continue;
    for (const a of Array.isArray(x.arbs) ? x.arbs : []) {
      const legs = Array.isArray(a?.legs) ? a.legs.filter(l => l?.label && l.book && l.price > 1) : [];
      if (!(a?.edge > 0) || legs.length < 2) continue;
      const pct = `+${(a.edge * 100).toFixed(1).replace('.', ',')} %`;
      out.push({
        edge: a.edge, sport: m.sport,
        dedupe: `sure|${m.sport}|${norm(m.a.name)}|${norm(m.b.name)}|${a.key}`,
        title: `Surebet ${pct}: ${m.a.name} - ${m.b.name}`,
        body: `${SPORT_NAME[m.sport]}${m.league ? ` · ${m.league}` : ''} · ${decEs(a.market)}: ${legs.map(l => `${decEs(l.label)} a ${odd(l.price)} en ${l.book}`).join(', ')}.`
          + ` ${a.check ? 'Es mucho: comprueba las dos cuotas antes de apostar.' : 'Comprueba las cuotas antes de apostar: duran poco.'}`,
        open: { sport: m.sport, surebets: true, date: m.start }
      });
    }
  }
  return out.sort((x, y) => y.edge - x.edge);
}
async function fromSurebets(body) {
  const items = sureItems(body?.list);
  if (!items.length) return { sent: 0 };
  const { rows } = await query('SELECT id FROM bets.users');
  const prefs = await prefsOf(rows.map(r => String(r.id)));
  let sent = 0;
  for (const [userId, p] of prefs) {
    if (!p.sure) continue;
    let n = 0;
    for (const it of items) {
      if (n >= SURE_PER_SCAN) break;
      if (await deliver(userId, { kind: 'sure', sport: it.sport, dedupe: it.dedupe, title: it.title, body: it.body, open: it.open }, { repeatMs: SURE_REPEAT_MS })) { n++; sent++; }
    }
  }
  return { sent };
}

// ---------- Una apuesta resuelta sola (settle.js) ----------
// Antes sólo lo decía el navegador con la app abierta. Sin el dinero: se lee en la pantalla bloqueada
const SETTLED = { won: 'ganada', lost: 'perdida', void: 'nula' };
function settledItem(bet) {
  if (!SETTLED[bet?.status]) return null;
  const combo = bet.legs?.length > 1;
  return {
    kind: 'settled', sport: SPORT_NAME[bet.sport] ? bet.sport : '', dedupe: `settled|${bet.id}|${bet.status}`,
    title: `Apuesta ${SETTLED[bet.status]}: ${combo ? `combinada de ${bet.legs.length}` : decEs(bet.selection)}`,
    body: combo ? bet.legs.map(l => decEs(l.selection)).join(' · ') : [decEs(bet.market), bet.event].filter(Boolean).join(' · '),
    open: { sport: SPORT_NAME[bet.sport] ? bet.sport : 'football', bets: true }
  };
}
async function fromSettled(userId, bet) {
  const it = settledItem(bet);
  return it && (await getPrefs(userId)).settled ? deliver(userId, it, { repeatMs: 30 * 864e5 }) : false;
}

// ---------- Lo que ve cada usuario ----------
async function list(userId) {
  const { rows } = await query(`SELECT id, kind, sport, title, body, open, created_at, read_at FROM bets.alerts WHERE user_id = $1
    ORDER BY created_at DESC LIMIT 60`, [userId]);
  return {
    list: rows.map(r => ({ id: String(r.id), kind: r.kind, sport: r.sport, title: r.title, body: r.body, open: r.open, created: r.created_at, read: !!r.read_at })),
    unread: rows.filter(r => !r.read_at).length,
    push: { key: await push.publicKey().catch(() => null), devices: await push.count(userId) }
  };
}
async function markRead(userId, ids) {
  if (Array.isArray(ids) && ids.length) await query('UPDATE bets.alerts SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND id = ANY($2::bigint[])', [userId, ids.map(String).filter(x => /^\d{1,18}$/.test(x))]);
  else await query('UPDATE bets.alerts SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
  return { ok: true };
}

// Cada 10 minutos, las recomendaciones con valor; cada día, se borra lo viejo
function startAlerts() {
  const run = () => scanValue().catch(e => console.warn('avisos de valor:', e.message));
  setTimeout(run, 60e3);
  setInterval(run, 10 * 60e3);
  setInterval(() => query(`DELETE FROM bets.alerts WHERE created_at < now() - interval '${KEEP_DAYS} days'`).catch(() => {}), 6 * 3600e3);
}

// Mensajes de amigos (friends.js): con la app cerrada, quién escribe y el principio del mensaje. Va cifrado como el resto (push.js) y
// sólo al destinatario. No va a la campana, que es de cuotas, ni cuenta en PUSH_MAX: el chat ya frena a PER_MINUTE mensajes
// por minuto. El tag es por amigo: varios mensajes seguidos de uno se sustituyen en vez de amontonarse
async function fromChat(toId, fromId, body) {
  if (!(await getPrefs(toId)).chat) return 0;
  const { rows: [u] } = await query('SELECT username FROM bets.users WHERE id = $1', [fromId]);
  const who = u?.username || 'Un amigo';
  return push.send(toId, { title: `${who} te ha escrito`, body: String(body || '').slice(0, 140), tag: `chat|${fromId}`, url: `/amigos?${new URLSearchParams({ con: String(fromId) })}` });
}

// Solicitudes de amistad (friends.js): con la app cerrada, quién te la manda. Con la misma preferencia que los mensajes (chat)
async function fromFriendRequest(toId, fromId) {
  if (!(await getPrefs(toId)).chat) return 0;
  const { rows: [u] } = await query('SELECT username FROM bets.users WHERE id = $1', [fromId]);
  return push.send(toId, { title: `${u?.username || 'Alguien'} quiere ser tu amigo`, body: 'Entra en Amigos para aceptar la solicitud.', tag: `friend|${fromId}`, url: '/amigos' });
}

// ---------- Han salido líneas (las manda el vigía, odds/vigia.js) ----------
// Un aviso por tanda y deporte. Pura (pruebas en server/test/avisos.test.js)
function linesItems(body) {
  const by = new Map();
  for (const x of Array.isArray(body?.list) ? body.list.slice(0, 300) : []) if (x?.a && x.b && SPORT_NAME[x.sport]) by.set(x.sport, [...(by.get(x.sport) || []), x]);
  const book = body?.book === 'Betway' ? 'Betway' : 'Winamax';
  return [...by].map(([sport, l]) => ({
    sport, title: `${book} ha sacado líneas: ${l[0].a} - ${l[0].b}${l.length > 1 ? ` y ${l.length - 1} más` : ''}`,
    body: `${SPORT_NAME[sport]} · ${l.slice(0, 6).map(x => `${x.a} - ${x.b}`).join(', ')}. Acaban de salir: se están leyendo. Compruébalas en la casa antes de apostar.`,
    dedupe: `lines|${book}|${sport}|${l.map(x => `${norm(x.a)}-${norm(x.b)}-${String(x.start || '').slice(0, 10)}`).sort().join('|')}`.slice(0, 300),
    open: { sport, date: l[0].start, ...(l.length === 1 && l[0].id ? { id: l[0].id } : {}) }
  }));
}
// Líneas raras (odds/odd-lines.js): una casa muy distinta de las otras. Las 3 más claras de cada partido. Pura (pruebas en avisos.test.js)
function oddLineItems(body) {
  const m = body?.match;
  if (!m?.a?.name || !m?.b?.name || !SPORT_NAME[m.sport]) return [];
  const rank = x => (x.kind === 'line' ? 1 : 0);
  return (Array.isArray(body.lines) ? body.lines : []).filter(x => x?.id && x.market && (Array.isArray(x.lines) || Array.isArray(x.prices)))
    .sort((x, y) => rank(y) - rank(x) || y.gap - x.gap).slice(0, 3).map(x => ({
      sport: m.sport, dedupe: `odd|${m.sport}|${norm(m.a.name)}|${norm(m.b.name)}|${String(m.start || '').slice(0, 10)}|${x.id}`.slice(0, 300),
      title: `Línea rara: ${decEs(x.market)}`,
      body: `${m.a.name} - ${m.b.name} · ${x.kind === 'line' ? x.lines.map(l => `${l.book} ${decEs(l.line)}`).join(', ') : `${decEs(x.label)}: ${x.prices.map(p => `${p.book} ${odd(p.price)}`).join(', ')}`}. Puede ser un error de la casa, una noticia o una lectura mal hecha: compruébala.`,
      open: { sport: m.sport, surebets: true, tab: 'lineas', date: m.start }
    }));
}
const fromLines = body => toAdmins(linesItems(body));
const fromOddLines = body => toAdmins(oddLineItems(body), { repeatMs: SURE_REPEAT_MS });
// De momento los dos, sólo a los administradores (preferencia «Líneas»)
async function toAdmins(items, opts) {
  if (!items.length) return { sent: 0 };
  const { rows } = await query('SELECT id FROM bets.users WHERE is_admin AND suspended_at IS NULL');
  let sent = 0;
  for (const [userId, p] of await prefsOf(rows.map(r => String(r.id)))) {
    if (p.lines) for (const it of items) if (await deliver(userId, { kind: 'lines', ...it }, opts)) sent++;
  }
  return { sent };
}

// ---------- Una fuente de datos ha dejado de funcionar (health.js) ----------
// A todos los administradores activos, sin preferencia: es para arreglarlo. Cada problema, como mucho una vez cada 6 h. Lo usa
// también la vigilancia del modelo (model-watch.js), que abre Acierto del modelo y repite como mucho una vez al día
const HEALTH_REPEAT_MS = 6 * 3600e3;
async function fromHealth(list, { admin = 'fuentes', prefix = 'health', repeatMs = HEALTH_REPEAT_MS } = {}) {
  const { rows } = await query('SELECT id FROM bets.users WHERE is_admin AND suspended_at IS NULL');
  let sent = 0;
  for (const r of rows) for (const x of list) {
    if (await deliver(String(r.id), { kind: 'health', dedupe: `${prefix}|${x.id}`.slice(0, 300), title: x.title, body: x.body, open: { admin } }, { repeatMs })) sent++;
  }
  return { sent };
}

module.exports = { fromSettled, settledItem, pushMax, fromHealth, oddLineItems, fromOddLines, linesItems, fromLines, fromFriendRequest, photoOf, iconOf, fromChat, fromSurebets, sureItems, fromNews, newsTargets, newsText, fromOdds, scanValue, valueAfter, list, markRead, getPrefs, setPrefs, setWatch, startAlerts, targetsOf, moveText, mentionsTeam, urlOf, cleanWatch, cleanPrefs, isValue };

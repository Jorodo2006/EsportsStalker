// Bajas de la NBA al momento: enterarse de que un jugador no juega (o vuelve) antes de que la casa mueva las líneas de sus compañeros.
//  · RotoWire NBA en Bluesky (API pública y gratuita, que admite programas: public.api.bsky.app/robots.txt). Publica cada baja como
//    «Jugador: Ruled out Friday». De ahí salen también los textos del parte de ESPN.
//  · El parte de ESPN, que es el completo: RotoWire no publica en Bluesky todas las bajas.
// Cada baja o vuelta nueva de un habitual: se apunta la hora, se dejan de usar las cuotas leídas antes (picks.since: con ellas los
// compañeros parecen tener un valor que quizá ya no existe), se pide volver a leer ese partido y, con las cuotas nuevas, se recalcula y
// se avisa de lo que tenga valor. Medido en 66 avisos de marzo de 2026: RotoWire va unos 5 min por detrás de Underdog NBA en X, que es de
// pago (AGENTS.md, regla 1)
const { tipOf } = require('../../shared/tip');
const FEED = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=rotowirenba.bsky.social&filter=posts_no_replies&limit=';
const MIN = 60e3, HOUR = 3600e3;
const TICK = 20e3;
const WATCH_HOURS = 24; // partidos que se vigilan
const ASK_FOR = 15 * MIN; // cuánto se insiste en que se vuelva a leer un partido
const FOLLOW = 30 * MIN; // cuánto se recalcula con cada lectura nueva tras una baja

// ---------- puro (pruebas en server/test/bajas.test.js) ----------
const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').replace(/ (jr|sr|ii|iii|iv)$/, '').trim();
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// El día de la semana del partido en EE. UU., que es el que dice el titular
const usWeekday = iso => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long' }).toLowerCase();
const usDate = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// Lo que no dice nada seguro del próximo partido: dudas, el que se retira a mitad, entrenamientos, otras ligas
const UNSURE = /\b(questionable|doubtful|probable|likely|unlikely|could|might|may|iffy|trending|expected to (?:sit|rest|play|return|be)|hopeful|hopes|eyeing|nearing|targeting|ramping|in line|uncertain|unclear|game-time|practice|shootaround|preseason|summer league|sl|training camp|g league|second half|restriction|limited|starting lineup|start|starting (?:five|role)|bench|activit\w+|facility|on-court|in style|defensively|fiba|back-to-backs|brief exit|summer|camp|missing from|play through)\b|with ?\d+ points|^return\w* to (?!action|lineup|the lineup|\w+day)|(?:won't|doesn't|does not|will not|not ready to|did not|didn't) return|before fouling/;
const OUT = /^(?:officially |now |also |confirmed |listed )*(?:out\b(?!-)|ruled out|won't (?:play|go|suit up|be available)|will not play|doesn't play|not (?:playing|available|going)|unavailable|inactive|(?:still|remains?|remaining|downgraded to) out|remains sidelined|sidelined|late scratch|(?:will )?(?:sit|sits|sitting)(?: out)?\b|will rest|resting|(?:set |expected )?to miss|will miss|missing|done for (?:the )?season)/;
const PLAYS = /^(?:officially |now |also |listed )*(?:good to go|will (?:play|suit up|return)|available|cleared (?:to|for|from injury report)|set to (?:play|return)|upgraded to available|playing|returns|returning|full go|active)\b/;

// «Josh Giddey: Won't play Friday» → { name, status: 'out' | 'play', day: 'friday' | null }, o null si no dice nada seguro
function readPost(text) {
  const line = String(text || '').split('\n')[0].replace(/\s*https?:\S+.*$/, '').replace(/[’‘]/g, "'").trim();
  const m = line.match(/^([^:]{3,40}):\s*(.+)$/);
  if (!m) return null;
  const h = m[2].toLowerCase(), days = DAYS.filter(d => new RegExp(`\\b${d}\\b`).test(h));
  // Dos días («Out Tuesday, will play Wednesday») o dos cosas a la vez: no se adivina
  if (days.length > 1 || UNSURE.test(h)) return null;
  const status = OUT.test(h) ? 'out' : PLAYS.test(h) ? 'play' : null;
  return status && { name: m[1].trim(), status, day: days[0] || null, head: m[2] };
}

// Lo último que se sabe de cada jugador para su próximo partido. posts: [{ text, at (ms), url }]; teams: los de los partidos que se
// vigilan, [{ id, game: { id, date }, players: [{ id, name }] }]. Un nombre que llevan dos no cuenta
function statusOf(posts, teams) {
  const who = new Map();
  for (const t of teams) for (const p of t.players) { const k = plain(p.name); who.set(k, who.has(k) ? null : { p, t }); }
  const out = new Map();
  for (const x of [...posts].sort((a, b) => a.at - b.at)) {
    const r = readPost(x.text), w = r && who.get(plain(r.name));
    if (!w || !(x.at < +new Date(tipOf(w.t.game))) || +new Date(w.t.game.date) - x.at > 36 * HOUR) continue;
    // Sin día («Downgraded to out»), sólo vale para un partido de ese mismo día: el de ayer no dice nada del de hoy
    if (r.day ? r.day !== usWeekday(w.t.game.date) : usDate(x.at) !== usDate(w.t.game.date)) continue;
    out.set(w.p.id, { playerId: w.p.id, name: w.p.name, teamId: w.t.id, team: w.t.abbr || '', status: r.status, at: x.at, url: x.url, head: r.head, source: 'RotoWire' });
  }
  return out;
}

const isOut = s => /out|suspen/i.test(s || '');
// El parte de ESPN con lo de RotoWire encima, si es más nuevo que lo que dice ESPN de ese jugador
function mergeInjuries(list, fast) {
  const out = [], used = new Set();
  for (const i of list) {
    const f = i.playerId && fast.get(i.playerId);
    if (f && f.teamId === i.teamId && f.at > (i.date ? +new Date(i.date) : 0) && (f.status === 'out') !== isOut(i.status)) {
      used.add(f.playerId);
      if (f.status === 'out') out.push({ ...i, status: 'Out', detail: i.detail || 'No juega según RotoWire', news: newsOf(f) });
      continue; // dice que juega: fuera del parte
    }
    if (f) used.add(f.playerId);
    out.push(i);
  }
  for (const f of fast.values()) if (f.status === 'out' && !used.has(f.playerId)) out.push({ playerId: f.playerId, name: f.name, teamId: f.teamId, team: f.team, status: 'Out', detail: 'No juega según RotoWire', returnDate: null, date: new Date(f.at).toISOString(), news: newsOf(f) });
  return out;
}
const newsOf = f => ({ title: `${f.name}: ${f.head}`, url: f.url, source: f.source, published: new Date(f.at).toISOString() });

// Qué ha cambiado entre dos miradas al mismo partido. prev null: es la primera, y entonces nada es nuevo
function changes(prev, now) {
  if (!prev) return [];
  return [...[...now.values()].filter(i => !prev.has(i.playerId)).map(i => ({ kind: 'out', i })), ...[...prev.values()].filter(i => !now.has(i.playerId)).map(i => ({ kind: 'back', i }))];
}

// Cada cuánto se mira cada fuente según lo que falta para el primer partido por empezar: en las 3 horas de antes salen casi todas
function paces(left) {
  if (!(left < WATCH_HOURS * HOUR)) return null;
  return left < 3 * HOUR ? { feed: TICK, espn: MIN } : { feed: MIN, espn: 5 * MIN };
}

// ---------- con red y base de datos ----------
// games(): partidos de la NBA de las próximas horas; rosterOf(equipo); refresh(ms): pide el parte de ESPN si tiene más de ms;
// injuries(): el parte con lo de aquí; logsOf(equipo); picks (picks.js); call, query: las del servicio (o de prueba)
function absenceWatch({ games, rosterOf, refresh, injuries, logsOf, lib, picks, call, query, now = Date.now, fetcher = (...a) => fetch(...a) }) {
  let posts = new Map(), fast = new Map(), first = true;
  const seen = new Map(); // partido → Map de bajas de la última mirada
  const open = new Map(); // partido → { g, at, names, asked, read } mientras se sigue
  const last = { feed: 0, espn: 0 };

  async function readFeed() {
    const res = await fetcher(FEED + (first ? 100 : 30), { headers: { Accept: 'application/json', 'User-Agent': 'Sharpex/1.0' }, signal: AbortSignal.timeout(10e3) });
    if (!res.ok) throw new Error(`Bluesky respondió ${res.status}`);
    for (const { post, reason } of (await res.json()).feed || []) {
      if (reason || posts.has(post.uri)) continue;
      // La hora la pone quien publica: si dice una del futuro, la de Bluesky
      const at = Math.min(+new Date(post.record?.createdAt) || Infinity, +new Date(post.indexedAt) || now());
      posts.set(post.uri, { text: post.record?.text || '', at, url: `https://bsky.app/profile/${post.author?.handle}/post/${post.uri.split('/').at(-1)}` });
    }
    first = false;
    for (const [k, x] of posts) if (now() - x.at > 40 * HOUR) posts.delete(k);
  }

  // Un habitual: si falta, la misma regla que «Sin X» (keyAbsentee); si vuelve, puede llevar medio curso fuera y basta con sus minutos
  async function matters(kind, i, g) {
    const data = await logsOf(i.teamId).catch(() => null);
    if (kind === 'out') return !!(await lib()).keyAbsentee(data, i.playerId, g.date);
    const played = (data?.players.find(p => p.id === i.playerId)?.games || []).filter(x => x.min > 0 && x.season === data.currentSeason);
    return played.length >= 3 && played.reduce((s, x) => s + x.min, 0) / played.length >= 20;
  }

  async function happened(g, { kind, i }) {
    const big = await matters(kind, i, g), f = fast.get(i.playerId);
    const src = f && (f.status === 'out') === (kind === 'out') ? { source: f.source, at: f.at, url: f.url, head: f.head } : { source: i.news?.source || 'ESPN', at: i.date ? +new Date(i.date) : null, url: i.news?.url || '', head: '' };
    await query(`INSERT INTO basket.absence_events (game, start, player_id, name, team_id, kind, source, said_at, seen_at, big) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [g.id, tipOf(g), i.playerId, i.name, i.teamId, kind, src.source, kind === 'back' && src.source === 'ESPN' || !src.at ? null : new Date(src.at), new Date(now()), big]);
    console.log(`[basket] ${kind === 'out' ? 'baja' : 'vuelve'}: ${i.name} (${g.away.name} - ${g.home.name}), ${src.source}${big ? '' : ', no es habitual'}`);
    if (kind === 'out') {
      const team = g.home.id === i.teamId ? g.home : g.away;
      call('bets', 'POST', '/internal/alerts/news', { sport: 'basket', items: [{ title: src.head ? `${i.name}: ${src.head}` : `${i.name} no juega`, url: src.url, source: src.source, outs: [{ name: i.name, status: 'out', team: `nba:${i.teamId}`, teamName: team.name, match: { id: g.id, date: g.date } }] }] })
        .catch(e => console.warn('[basket] aviso de baja:', e.message));
    }
    if (!big) return;
    const o = open.get(g.id);
    open.set(g.id, { g, at: now(), names: [...new Set([...(o?.names || []), `${i.name} ${kind === 'out' ? 'no juega' : 'vuelve'}`])], asked: false, read: 0 });
    picks.since(g.id, now(), `${i.name} ${kind === 'out' ? 'no juega' : 'vuelve'}`);
  }

  // Los partidos con una baja reciente: pedir la lectura y, con cada casa que llega, recalcular y avisar
  async function follow() {
    for (const [id, o] of open) {
      if (now() - o.at > FOLLOW || +new Date(tipOf(o.g)) <= now()) { open.delete(id); continue; }
      if (!o.asked && now() - o.at < ASK_FOR) o.asked = !!(await call('odds', 'POST', '/internal/odds/reread', { match: (await lib()).matchOfGame(o.g), since: o.at }).catch(e => (console.warn('[basket] releer cuotas:', e.message), null)))?.ok;
      const r = await picks.recordGame(o.g);
      if (!r.any || r.read <= o.read) continue;
      if (!o.read) await query('UPDATE basket.absence_events SET read_at = $2 WHERE game = $1 AND read_at IS NULL AND seen_at <= $2', [id, new Date(r.read)]);
      o.read = r.read;
      await call('bets', 'POST', '/internal/alerts/value', { match: id, since: o.at, why: o.names.join(', ') });
    }
  }

  async function tick() {
    const t = now();
    const list = (await games()).filter(g => g.league === 'nba' && g.state === 'pre' && +new Date(tipOf(g)) > t && +new Date(tipOf(g)) - t < WATCH_HOURS * HOUR);
    for (const id of seen.keys()) if (!list.some(g => g.id === id)) seen.delete(id);
    const pace = paces(Math.min(Infinity, ...list.map(g => +new Date(tipOf(g)) - t)));
    if (!pace) { fast = new Map(); return; }
    let fresh = false;
    if (t - last.feed >= pace.feed - 1e3) { last.feed = t; await readFeed().then(() => { fresh = true; }, e => console.warn('[basket] RotoWire:', e.message)); }
    if (t - last.espn >= pace.espn - 1e3) { last.espn = t; await refresh(pace.espn - 5e3).then(() => { fresh = true; }, e => console.warn('[basket] parte de ESPN:', e.message)); }
    if (fresh) {
      const teams = new Map();
      for (const g of [...list].sort((a, b) => +new Date(a.date) - +new Date(b.date))) for (const s of [g.home, g.away]) if (!teams.has(s.id)) teams.set(s.id, { id: s.id, abbr: s.abbr, game: g });
      const full = await Promise.all([...teams.values()].map(async x => ({ ...x, players: await rosterOf(x.id).catch(() => []) })));
      fast = statusOf([...posts.values()], full);
      const all = await injuries();
      for (const g of list) {
        // El segundo partido de un equipo en 24 h no: la baja de hoy no dice nada del de mañana
        if (teams.get(g.home.id).game !== g && teams.get(g.away.id).game !== g) continue;
        const cur = new Map(all.filter(i => i.playerId && isOut(i.status) && [g.home.id, g.away.id].includes(i.teamId) && teams.get(i.teamId).game === g).map(i => [i.playerId, i]));
        const diff = changes(seen.get(g.id), cur);
        seen.set(g.id, cur);
        for (const c of diff) await happened(g, c);
      }
    }
    await follow();
  }

  // Tras reiniciar: las cuotas leídas antes de una baja siguen sin valer
  async function restore() {
    const { rows } = await query(`SELECT DISTINCT ON (game) game, seen_at, name, kind FROM basket.absence_events WHERE big AND start > now() ORDER BY game, seen_at DESC`);
    for (const r of rows) picks.since(r.game, +new Date(r.seen_at), `${r.name} ${r.kind === 'out' ? 'no juega' : 'vuelve'}`);
  }

  let busy = false;
  const run = async () => { if (busy) return; busy = true; try { await tick(); } catch (e) { console.error('[basket] bajas:', e.message); } finally { busy = false; } };
  async function start() {
    await restore().catch(e => console.error('[basket] bajas:', e.message));
    setTimeout(() => { run(); setInterval(run, TICK).unref(); }, 15e3).unref();
  }
  return { start, tick, fast: () => fast };
}

module.exports = { absenceWatch, readPost, statusOf, mergeInjuries, changes, paces, usWeekday };

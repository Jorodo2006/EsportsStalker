// Recomendaciones de baloncesto en el servidor (desde el 22-12-2026): el mismo modelo que la interfaz (src/lib/basket-day.ts, que carga
// shared/modelo.js) con las cuotas del servicio odds, los partidos de cada jugador y las bajas. Hace tres cosas:
//  · Contesta a /api/basket/picks: la pantalla pide sólo el resultado. Antes cada navegador se bajaba los partidos de todos los
//    equipos de la jornada y calculaba miles de líneas, también en el móvil.
//  · Elige las mejores de cada partido (src/lib/basket-best.ts) y guarda las que publica, con su cuota y su hora, en
//    bets.published_picks: lo que se ve en el partido y lo que se mide es lo mismo
//  · Cada EVERY calcula los partidos de las próximas 48 h y guarda sus líneas en bets.predictions. Antes sólo se guardaban si alguien
//    abría la pantalla: sin visitas, ni se medía el modelo, ni se reajustaba (bets/tuning.js), ni salían avisos de valor.
// No lee ninguna casa ni pide lecturas: sólo usa las cuotas que ya hay (tras una baja, las pide bajas.js)
const { tipOf } = require('../../shared/tip');
const crypto = require('crypto');
const { modelo } = require('../../shared/modelo');

const BOOKS = ['Winamax', 'Betway', 'Bet365'];
const HOUR = 3600e3;
const EVERY = 5 * 60e3, AHEAD = 48 * HOUR;
const BATCH = 400; // lo que admite predictions.record
const DATA_TTL = 5 * 60e3, ODDS_TTL = 3e3;
const hash = v => crypto.createHash('sha1').update(JSON.stringify(v ?? null)).digest('base64');
const breathe = () => new Promise(r => setImmediate(r));

// teamLogs(liga, equipo), leagueGames(liga), injuries(), gamesOf(desde, hasta) (días de España), call: las del servicio (o de prueba)
function basketPicks({ teamLogs, leagueGames, injuries, gamesOf, dayOf, call, newsFor = async () => [], now = Date.now }) {
  let lib = null;
  const load = async () => (lib ??= Object.assign({}, ...(await Promise.all(['basket-day', 'basket-picks', 'basket-model', 'basket-teams', 'basket-prediction', 'basket-best', 'news', 'book-age'].map(modelo)))));

  // Lo pedido hace un momento, con su huella: sólo se recalcula un partido si algo suyo ha cambiado de verdad
  const kept = new Map();
  function keep(key, ttl, fn) {
    const c = kept.get(key);
    if (c && now() - c.t < ttl) return c.job;
    const job = Promise.resolve().then(fn).then(v => ({ v, h: hash(v) }));
    kept.set(key, { t: now(), job });
    job.catch(() => { if (kept.get(key)?.job === job) kept.delete(key); });
    return job;
  }
  const NONE = { v: undefined, h: '' };
  const soft = (label, job) => job.catch(e => { console.error('[basket] recomendaciones:', label, e.message); return NONE; });

  // El peso del modelo frente a la casa de hoy (bets/tuning.js). Es de todo el módulo del modelo: se pone antes de cada tanda
  async function weights() {
    const { v: w, h } = await soft('pesos', keep('weights', 10 * 60e3, () => call('bets', 'GET', '/internal/model-weights')));
    if (w) { lib.setPlayerWeight(w.player); lib.setTeamWeight(w.team); lib.setMarketWeights(w.markets); lib.setTeamKindWeights(w.teamKinds); }
    return w ? hash([w.player, w.team, w.markets, w.teamKinds]) : h;
  }

  // Baja o vuelta de un habitual (bajas.js): las cuotas leídas antes ya no valen para ese partido. Con ellas y los minutos nuevos, sus
  // compañeros salían con un valor que la casa quizá ya había quitado. Se guardaba, se avisaba y se publicaba
  const sinceOf = new Map(); // partido → { at, why }
  function since(id, at, why) { sinceOf.set(id, { at, why }); kept.delete('injuries'); }

  const done = new Map(); // partido y casa → { sig, result }
  async function gameResult(g, book, inj, wsig) {
    const cut = sinceOf.get(g.id);
    const { v: raw } = await keep(`odds:${g.id}:${cut?.at ?? ''}`, ODDS_TTL, () => call('odds', 'POST', '/api/odds/match', { match: lib.matchOfGame(g), quiet: true, ...(cut ? { since: cut.at } : {}) }));
    // Con «Todas», sin las cuotas viejas de Bet365; si se elige una casa, sólo las suyas (con su antigüedad a la vista)
    const odds = book === 'all' ? lib.withoutStale(raw, now()) : lib.onlyBook(raw, book);
    const base = { read: Math.max(0, ...Object.values(raw.sources ?? {}).map(s => s.ts || 0)), any: !!raw.markets.length, book: !!odds.markets.length, ...(cut && !raw.markets.length ? { wait: cut.why } : {}) };
    const teams = lib.hasTeams(odds);
    // Sin líneas de las casas no hace falta nada más, y los partidos de los jugadores pesan
    if (!teams && !lib.hasPlayers(odds)) return { game: g, lines: [], absents: [], ...base };
    const logs = side => soft(`${g.league} ${g[side].abbr}`, keep(`logs:${g.league}:${g[side].id}`, DATA_TTL, () => teamLogs(g.league, g[side].id)));
    const [away, home, league] = await Promise.all([logs('away'), logs('home'), teams ? soft(g.league, keep(`league:${g.league}`, DATA_TTL, () => leagueGames(g.league))) : NONE]);
    const sig = hash([g.date, g.state, g.neutral, g.cup, odds.markets, away.h, home.h, league.h, inj.h, wsig]);
    const key = `${g.id}|${book}`;
    const c = done.get(key);
    if (c?.sig === sig) return { ...c.result, game: g, ...base };
    const d = { odds, away: away.v, home: home.v, league: league.v, injuries: inj.v ?? [] };
    await breathe(); // cada partido es un rato de CPU: que entre medias se atienda lo demás
    const lines = lib.gameLines(g, d);
    const result = { lines, absents: lib.absentsOf(g, d, lines) };
    // Si falta algo (una fuente que ha fallado), no se guarda: la próxima vez se intenta entero
    if (away.v && home.v && (!teams || league.v)) done.set(key, { sig, result, t: now() });
    return { game: g, ...result, ...base };
  }

  async function results(games, book = 'all') {
    await load();
    const [inj, wsig] = [await soft('bajas', keep('injuries', 60e3, injuries)), await weights()];
    const out = [];
    for (const g of games) out.push(await gameResult(g, book, inj, wsig));
    return out;
  }

  // Las mejores de un partido por jugar. Las noticias de sus equipos cuentan igual que en la interfaz (src/lib/news.ts): la que dice que
  // el jugador duda o está lesionado le baja la fiabilidad, y si no juega, fuera
  async function bestFor(r) {
    const g = r.game;
    if (g.state !== 'pre' || +new Date(tipOf(g)) <= now() || !r.lines.length) return { top: null, rest: [], doubt: [] };
    const keys = [`${g.league}:${g.away.id}`, `${g.league}:${g.home.id}`];
    const { v: news } = await soft(`noticias ${g.id}`, keep(`news:${g.id}`, 60e3, () => newsFor(keys)));
    const seen = new Map();
    const newsOf = name => { if (!seen.has(name)) seen.set(name, lib.keyNews(news, keys, name, now())); return seen.get(name); };
    const lines = !news?.length ? r.lines : r.lines.flatMap(p => {
      const k = p.who && newsOf(p.who.name);
      if (!k?.player) return [p];
      if (k.status === 'out' || k.status === 'suspended') return [];
      return [{ ...p, rel: lib.withNews(p.rel, k), ...(k.status === 'doubt' || k.status === 'injured' ? { newsNote: k.status === 'doubt' ? 'En duda' : 'Lesionado' } : {}) }];
    });
    return lib.bestOf(lines);
  }
  // Las dudosas (doubt) no se publican: se miden con lo que se guarda de todas las líneas en bets.predictions (record, FAR_SQL)
  // Se guardan al publicarlas, sólo las que salen a cuenta, y una vez cada línea: si después cambia su cuota, cuenta la de entonces
  const published = new Map(); // línea → cuándo empieza su partido
  async function publish(best) {
    const fresh = [best.top, ...best.rest].filter(p => p && lib.isGood(p)).map(lib.basketPrediction).filter(x => x && !published.has(`${x.match}|${x.key}|${x.out}`));
    if (!fresh.length) return;
    await soft('publicar', call('bets', 'POST', '/internal/published', { list: fresh }).then(() => { for (const x of fresh) published.set(`${x.match}|${x.key}|${x.out}`, +new Date(x.start)); }));
  }

  // Para la interfaz: ?ids=nba:1,nba:2&days=2026-12-22,2026-12-23&book=Betway. Los días (de España) dicen dónde buscar esos partidos
  async function reply({ ids, days, book }) {
    const list = [...new Set(days)].sort();
    const found = new Map((await Promise.all(list.map(d => gamesOf(d, d)))).flat().map(g => [g.id, g]));
    const games = ids.map(id => found.get(id)).filter(Boolean);
    const one = BOOKS.includes(book), computed = await results(games, one ? book : 'all');
    const out = (await load()).replyOf(computed);
    if (one) return out;
    out.best = {};
    for (const r of computed) {
      const b = await bestFor(r);
      await publish(b);
      out.best[r.game.id] = { top: b.top && lib.slim(b.top), rest: b.rest.map(lib.slim), doubt: b.doubt.map(lib.slim) };
    }
    return out;
  }

  // ---------- guardar lo que dice el modelo antes de cada partido ----------
  const sent = new Map(); // línea → { sig, start }
  // Un partido: publica sus mejores y guarda las líneas nuevas o cambiadas
  async function recordGame(g) {
    await load();
    let saved = 0;
    const [r] = await results([g]);
    await publish(await bestFor(r));
    const fresh = r.lines.map(lib.basketPrediction).filter(Boolean)
      .map(x => ({ x, id: `${x.match}|${x.key}|${x.out}`, sig: `${x.price}|${x.p.toFixed(3)}|${x.booksGap?.toFixed(2) ?? ''}|${x.start}` })).filter(y => sent.get(y.id)?.sig !== y.sig);
    for (let i = 0; i < fresh.length; i += BATCH) {
      const part = fresh.slice(i, i + BATCH);
      await call('bets', 'POST', '/internal/predictions', { list: part.map(y => y.x) });
      for (const y of part) sent.set(y.id, { sig: y.sig, start: +new Date(tipOf(g)) });
      saved += part.length;
    }
    return { saved, any: r.any, read: r.read };
  }
  async function record() {
    const t = now();
    const games = (await gamesOf(dayOf(t), dayOf(t + AHEAD))).filter(g => g.state === 'pre' && +new Date(tipOf(g)) > t && +new Date(tipOf(g)) < t + AHEAD);
    let saved = 0, failed = 0;
    await load();
    for (const g of games) {
      // De uno en uno: si un partido falla, los demás se guardan
      try {
        saved += (await recordGame(g)).saved;
      } catch (e) { failed++; console.error('[basket] guardar recomendaciones:', g.id, e.message); }
    }
    // Fuera lo de los partidos que ya han empezado y lo calculado que no se ha vuelto a pedir
    for (const [k, v] of published) if (v < t) published.delete(k);
    for (const [k, v] of sent) if (v.start < t) sent.delete(k);
    for (const [k, v] of sinceOf) if (t - v.at > 30 * HOUR) sinceOf.delete(k);
    for (const [k, v] of done) if (t - v.t > 6 * HOUR) done.delete(k);
    for (const [k, v] of kept) if (t - v.t > HOUR) kept.delete(k);
    return { games: games.length, saved, failed };
  }

  let running = false;
  function start() {
    const run = async () => {
      if (running) return;
      running = true;
      try {
        const r = await record();
        if (r.saved) console.log(`[basket] recomendaciones: ${r.saved} líneas nuevas o cambiadas de ${r.games} partidos`);
      } catch (e) { console.error('[basket] recomendaciones:', e.message); } finally { running = false; }
    };
    setTimeout(() => { run(); setInterval(run, EVERY).unref(); }, 30e3).unref();
  }

  return { reply, record, recordGame, since, start };
}

module.exports = { basketPicks, BOOKS };

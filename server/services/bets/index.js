// bets-svc: usuarios, apuestas, combinadas y ajustes de la app (esquema bets de PostgreSQL)
const path = require('path');
const { start, fail } = require('../../shared/service');
const { migrate, query, notify } = require('../../shared/db');
const env = require('../../shared/env');
const store = require('./store');
const auth = require('./auth');
const settle = require('./settle');
const predictions = require('./predictions');
const published = require('./published');
const friends = require('./friends');
const ranking = require('./ranking');
const alerts = require('./alerts');
const tuning = require('./tuning');
const watch = require('./model-watch');
const { focusAt } = require('../../shared/focus');
// El foco de las recomendaciones que vale hoy (ajuste común modelFocus, lo eligen los administradores en el Resumen semanal)
const focusToday = async () => focusAt((await store.getSettings(null)).modelFocus);
const authEvents = require('./auth-events');
const admin = require('./admin');
const push = require('./push');
const scan = require('./scan');
const combos = require('./combos');
const learn = require('./learn');
const internal = require('../../shared/internal');
const client = require('../../shared/client');
const ticket = require('./ticket');
const canal = require('./canal/canal');
const health = require('./health');
const usage = require('./usage');
const enJuego = require('./en-juego');
const ipOf = req => String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '');

// Una apuesta apuntada a mano se enlaza a su partido en la pasada del resolvedor: tras guardar se lanza una enseguida (una para
// varias seguidas) para que salga ya en «Tus apuestas», sin esperar a la de cada 5 min
let settleSoon = null;
function soonSettle() {
  if (settleSoon) return;
  settleSoon = setTimeout(() => { settleSoon = null; settle.run().catch(() => {}); }, 3000);
}

// A la interfaz no le llegan los valores del .env (para no mostrarlos ni guardarlos), sólo cuáles hay.
// A quien no es administrador tampoco le llegan las claves comunes
function forUi(s, isAdmin) {
  const fromEnv = Object.keys(env.settings());
  const out = { ...s, ...Object.fromEntries(fromEnv.map(k => [k, ''])), envKeys: fromEnv, envFile: fromEnv.length ? '.env del proyecto (Docker Compose)' : null };
  if (!isAdmin) for (const k of store.SECRET_KEYS) delete out[k];
  return out;
}

// Lo que no se puede guardar desde la interfaz: lo del .env y los campos informativos
function cleanPatch(patch) {
  const clean = { ...(patch || {}) };
  for (const k of ['envKeys', 'envFile', ...Object.keys(env.settings())]) delete clean[k];
  return clean;
}

// El gateway comprueba la sesión y pasa el usuario en estas cabeceras; este servicio no se publica directamente
function who(req) {
  const id = req.headers['x-user-id'];
  const admin = req.headers['x-user-admin'] === '1' ? '1' : '0';
  if (!id || !internal.verify(id, admin, req.headers['x-user-sig'])) throw fail('Inicia sesión', 401);
  return { id, isAdmin: admin === '1' };
}

// Quién mira una ruta abierta sin cuenta (el ranking): su id si ha entrado, o null
function viewerOf(req) {
  try { return who(req).id; } catch (_) { return null; }
}

// Las rutas /api/admin: el gateway ya exige administrador; aquí se vuelve a comprobar (la firma de las cabeceras lo hace fiable)
function adminOf(req) {
  const u = who(req);
  if (!u.isAdmin) throw fail('Sólo para administradores', 403);
  return u;
}

const routes = [
  // ---------- Cuenta (estas cuatro primeras son las únicas abiertas sin sesión) ----------
  ['GET', '/api/auth/config', () => auth.config()],
  ['GET', '/api/auth/me', ({ req }) => auth.userOf(auth.cookieOf(req))],
  ['POST', '/api/auth/register', ({ body, req, res }) => auth.register(body, req, res)],
  ['POST', '/api/auth/login', ({ body, req, res }) => auth.login(body, req, res)],
  ['POST', '/api/auth/logout', ({ req, res }) => auth.logout(req, res)],
  // Entrar o crear la cuenta con Google (google.js): la primera manda a Google y la segunda es la vuelta. También abiertas
  ['GET', '/api/auth/google', ({ req, res, query: q }) => auth.googleStart(req, res, q)],
  ['GET', '/api/auth/google/callback', ({ req, res, query: q }) => auth.googleCallback(req, res, q)],
  ['POST', '/api/auth/password', ({ req, body }) => auth.changePassword(who(req).id, req, body)],
  // El gateway pregunta aquí de quién es cada sesión (no se publica)
  ['POST', '/internal/auth/session', ({ body }) => auth.userOf(body?.token)],

  // ---------- Administración (admin.js): sólo administradores; cada cambio queda en bets.admin_log ----------
  ['GET', '/api/admin/users', ({ req }) => { adminOf(req); return admin.listUsers(); }],
  ['PATCH', '/api/admin/users/:id', ({ req, params, body }) => admin.updateUser(adminOf(req).id, params.id, body || {})],
  ['POST', '/api/admin/users/:id/password', ({ req, params, body }) => admin.setPassword(adminOf(req).id, params.id, body?.password)],
  ['POST', '/api/admin/users/:id/sessions/close', ({ req, params }) => admin.closeSessions(adminOf(req).id, params.id)],
  ['DELETE', '/api/admin/users/:id', ({ req, params, body }) => admin.deleteUser(adminOf(req).id, params.id, body?.confirm)],
  ['GET', '/api/admin/log', ({ req, query: q }) => { adminOf(req); return admin.listLog(q); }],
  ['GET', '/api/admin/auth-events', ({ req, query: q }) => { adminOf(req); return authEvents.list(q); }],
  // Acierto del modelo: sólo administradores (antes estaba en Mis apuestas, para todos)
  // «Valorar una combinada»: corregir una selección mal leída, guardar la valoración (sin quién) y si acierta al valorar (combos.js)
  ['POST', '/api/admin/combos/link', async ({ req, body }) => {
    const s = await store.getSettings(adminOf(req).id), at = Date.parse(body?.date);
    const games = await scan.gamesAround(Number.isFinite(at) ? at : Date.now(), Number.isFinite(at));
    const out = ticket.linkText(String(body?.text || '').slice(0, 200), { id: body?.match, event: body?.event }, games, body?.date, s.marketAliases);
    if (!out) throw fail('No entiendo esa selección. Escríbela como en la casa: «Más de 2,5 goles», «Luka Doncic - Más de 29,5 puntos»…', 422);
    return out;
  }],
  // Lo que no se entiende se pregunta (help: partidos y opciones), se enseña y se puede olvidar (scan.js, learn.js)
  ['GET', '/api/admin/combos/help', ({ req }) => { adminOf(req); return scan.help(); }],
  ['POST', '/api/admin/combos/teach', async ({ req, body }) => { const s = await store.getSettings(adminOf(req).id); return scan.teach(body || {}, s.marketAliases); }],
  ['GET', '/api/admin/combos/learned', ({ req }) => { adminOf(req); return learn.list(); }],
  ['DELETE', '/api/admin/combos/learned/:id', ({ req, params }) => { adminOf(req); return learn.forget(params.id); }],
  ['POST', '/api/admin/combos', ({ req, body }) => { adminOf(req); return combos.save(body); }],
  ['GET', '/api/admin/combos', ({ req }) => { adminOf(req); return combos.report(); }],
  ['GET', '/api/admin/predictions', ({ req }) => { adminOf(req); return predictions.report(); }],
  // El acierto de las recomendaciones de baloncesto publicadas de verdad y, aparte, la simulación con las líneas de antes (published.js)
  ['GET', '/api/admin/predictions/published', ({ req }) => { adminOf(req); return published.report(); }],
  // Las líneas resueltas de un deporte en CSV, para medir el modelo fuera del servidor
  ['GET', '/api/admin/predictions/export', ({ req, res, query: q }) => { adminOf(req); return predictions.exportCsv(res, q); }],
  // Cupo de OddsPapi y últimas lecturas de Bet365 (los tiene el servicio odds; sin las claves)
  // Cuántas surebets y líneas raras seguían en la casa al comprobarlas (odds/checks.js)
  ['GET', '/api/admin/checks', ({ req }) => { adminOf(req); return client.call('odds', 'GET', '/internal/odds/checks'); }],
  ['GET', '/api/admin/bet365', ({ req }) => { adminOf(req); return client.call('odds', 'GET', '/internal/odds/bet365'); }],
  // Canal de Telegram (canal/canal.js): bandeja de los pronósticos que los administradores marcan en el cupón, registro de lo
  // publicado y ajustes.
  // vista: bandeja | registro | ajustes
  ['GET', '/api/admin/canal', ({ req, query: q }) => { adminOf(req); return canal.resumenPanel(q.vista); }],
  ['GET', '/api/admin/canal/resumen', ({ req }) => { adminOf(req); return canal.resumenCanal(); }],
  ['GET', '/api/admin/canal/posts/:id/tarjeta', async ({ req, params }) => {
    adminOf(req);
    return { png: `data:image/png;base64,${(await canal.tarjetaPng(params.id)).toString('base64')}` };
  }],
  ['PATCH', '/api/admin/canal/posts/:id', ({ req, params, body }) => canal.editar(params.id, adminOf(req).id, body || {})],
  ['POST', '/api/admin/canal/posts/:id/publicar', ({ req, params }) => canal.publicar(params.id, adminOf(req).id)],
  ['POST', '/api/admin/canal/posts/:id/descartar', ({ req, params }) => canal.descartar(params.id, adminOf(req).id)],
  ['POST', '/api/admin/canal/posts/:id/retirar', ({ req, params }) => canal.retirar(params.id, adminOf(req).id)],
  // La foto que le falta a un pronóstico de baloncesto o MMA ({ nombre, url } de SofaScore o { nombre, image }) y rehacerlo; con la
  // de un tenista, la interfaz la pone por la API de tenis y pide rehacer
  ['PUT', '/api/admin/canal/posts/:id/foto', ({ req, params, body }) => canal.ponerFoto(params.id, adminOf(req).id, body || {})],
  ['POST', '/api/admin/canal/posts/:id/rehacer', ({ req, params }) => { adminOf(req); return canal.rehacer(params.id); }],
  ['POST', '/api/admin/canal/manual', ({ req, body }) => canal.manual(adminOf(req).id, body || {})],
  ['PUT', '/api/admin/canal/ajustes', ({ req, body }) => canal.guardarAjustes(adminOf(req).id, body || {})],
  ['POST', '/api/admin/canal/probar', ({ req }) => { adminOf(req); return canal.probar(); }],
  // Cómo están las fuentes de datos: servicios, casas, lector, Bet365 y las webs de donde salen los datos (health.js)
  ['GET', '/api/admin/health', ({ req }) => { adminOf(req); return health.report(); }],
  // Cuántas veces se abre cada pantalla (usage.js): sólo contadores, sin usuarios
  ['GET', '/api/admin/usage', ({ req, query: q }) => { adminOf(req); return usage.report(q); }],
  // La interfaz avisa de cada pantalla que se abre; abierta sin cuenta (gateway/public.js). Sólo cuenta si había sesión, no quién
  ['POST', '/api/usage', ({ req, body }) => usage.hit(body, { member: !!viewerOf(req), ip: ipOf(req) })],

  ['GET', '/api/settings', async ({ req }) => { const u = who(req); return forUi(await store.getSettings(u.id), u.isAdmin); }],
  ['PUT', '/api/settings', async ({ req, body }) => {
    const u = who(req), patch = cleanPatch(body);
    const out = forUi(await store.setSettings(u.id, u.isAdmin, patch), u.isAdmin);
    // Si el administrador ha cambiado un ajuste común, los que estén conectados lo recargan al momento (aviso SSE)
    if (u.isAdmin && Object.keys(patch).some(k => !store.USER_KEYS.includes(k))) notify('settings:changed', {});
    return out;
  }],
  // Ajustes comunes efectivos para los demás servicios (no pasa por el gateway)
  // Los pesos de hoy del modelo frente a la casa (tuning.js): los pide el servicio de fútbol
  // y el foco de las recomendaciones de esta semana (shared/focus.js), que piden fútbol y MMA
  ['GET', '/internal/model-weights', async () => ({ ...(await tuning.weights()), focus: await focusToday() })],
  // Vigilancia del modelo (model-watch.js): lo que se está estropeando, antes de que se note en el beneficio
  ['GET', '/api/admin/model-watch', ({ req }) => { adminOf(req); return watch.report(); }],
  ['GET', '/internal/settings', async () => ({ ...(await store.getSettings(null)), ...env.settings() })],

  ['GET', '/api/bets', ({ req }) => store.listBets(who(req).id)],
  ['POST', '/api/bets', async ({ req, body }) => {
    const u = who(req);
    // Una cuota que ha puesto la app no se apunta si su partido ya ha empezado (en-juego.js). Lo escrito a mano y los cambios de una ya
    // apuntada, sí
    const own = body?.id ? await store.getOwnBet(u.id, body.id) : null;
    if (!own) await enJuego.check(body);
    // canal: una apuesta nueva marcada «Subir a Telegram» en el cupón (sólo administradores): canal.registrar la apunta en la cuenta
    // oficial (y en la suya con personal) y deja su pronóstico en la bandeja. canalStake: el stake en unidades que se publica
    if (u.isAdmin && body?.canal === true && !body.id) {
      const bet = await canal.registrar(u.id, body);
      soonSettle();
      return bet;
    }
    if (!own) store.checkNewStake(body);
    const bet = await store.saveBet(u.id, body || {});
    soonSettle();
    // Si ya tenía pronóstico, se rehace o sale su resultado. Sin esperar, que no frene el guardado
    canal.alGuardar(u.id, bet).catch(e => console.error('canal:', e.message));
    return bet;
  }],
  // Cuáles de estos partidos han empezado ya: el cupón lo pregunta mientras tiene selecciones
  ['POST', '/api/bets/started', async ({ req, body }) => { who(req); return Promise.all((Array.isArray(body?.list) ? body.list.slice(0, 30) : []).map(enJuego.started)); }],
  ['DELETE', '/api/bets/:id', async ({ req, params }) => {
    const id = who(req).id;
    const out = await store.deleteBet(id, params.id);
    canal.alBorrar(id, params.id).catch(e => console.error('canal:', e.message));
    return out;
  }],
  ['POST', '/api/bets/import', ({ req, body }) => store.importBets(who(req).id, body?.list)],
  // Leer la captura de un ticket de la casa y devolverla como borrador enlazado a su partido (scan.js); no guarda nada
  // ¿Entiende la app el mercado escrito en el formulario? (para pedir que se lo enseñen si no). No guarda nada
  ['POST', '/api/bets/understand', async ({ req, body }) => {
    const s = await store.getSettings(who(req).id);
    return ticket.understands(String(body?.sport || ''), { event: body?.event, market: body?.market, selection: body?.selection }, s.marketAliases);
  }],
  ['POST', '/api/bets/scan', ({ req, body }) => scan.scan(who(req).id, body?.image)],
  // Comprobar ya los resultados (sin esperar a la pasada de cada 5 min). Pide sesión, como todo /api; devuelve cuántas cambiaron
  // Cuánto pesa hoy el modelo de baloncesto frente a la casa (reajuste diario con los resultados, tuning.js) y los últimos intentos
  // y el foco de las recomendaciones de esta semana (baloncesto y tenis eligen en el navegador)
  ['GET', '/api/bets/model-weights', async ({ req }) => { who(req); return { ...(await tuning.summary()), focus: await focusToday() }; }],
  ['POST', '/api/bets/settle', async ({ req }) => { who(req); return { changed: await settle.run() }; }],
  // El acierto de las publicadas, al lado de las recomendaciones de un partido. Sólo administradores (decisión de Roberto, 1-1-2027)
  ['GET', '/api/bets/published', ({ req }) => { adminOf(req); return published.hit(); }],
  // Recomendaciones del modelo, para medir si acierta. No son de nadie: cualquiera con sesión las manda mientras las ve
  ['POST', '/api/bets/predictions', ({ req, body }) => { who(req); return predictions.record(body?.list); }],

  // ---------- Amigos y apuestas compartidas (friends.js): siempre del usuario de la sesión ----------
  // ---------- Ranking de apostadores y perfiles públicos (ranking.js): abiertas sin cuenta en el gateway; con sesión, se marca quién mira
  ['GET', '/api/ranking', ({ req, query: q }) => ranking.list({ period: q.period, sort: q.sort, viewer: viewerOf(req) })],
  ['GET', '/api/ranking/u/:name', ({ req, params }) => ranking.profile(params.name, viewerOf(req))],

  ['GET', '/api/friends', ({ req }) => friends.list(who(req).id)],
  ['POST', '/api/friends', ({ req, body }) => friends.request(who(req).id, body?.username)],
  ['POST', '/api/friends/:id/accept', ({ req, params }) => friends.accept(who(req).id, params.id)],
  ['DELETE', '/api/friends/:id', ({ req, params }) => friends.remove(who(req).id, params.id)],
  ['POST', '/api/bets/:id/share', ({ req, params, body }) => friends.share(who(req).id, params.id, body?.to, body?.note)],
  ['GET', '/api/shared', ({ req }) => friends.inbox(who(req).id)],
  ['POST', '/api/shared/seen', ({ req }) => friends.seen(who(req).id)],
  ['POST', '/api/shared/:id/copied', ({ req, params }) => friends.copied(who(req).id, params.id)],
  ['DELETE', '/api/shared/:id', ({ req, params }) => friends.hide(who(req).id, params.id)],
  ['GET', '/api/friends/:id/chat', ({ req, params }) => friends.thread(who(req).id, params.id)],
  ['POST', '/api/friends/:id/chat', ({ req, params, body }) => friends.send(who(req).id, params.id, body?.text)],

  // ---------- Avisos de cuotas (alerts.js) y notificaciones con la app cerrada (push.js): siempre del usuario de la sesión ----------
  ['GET', '/api/alerts', ({ req }) => alerts.list(who(req).id)],
  ['POST', '/api/alerts/read', ({ req, body }) => alerts.markRead(who(req).id, body?.ids)],
  ['GET', '/api/alerts/prefs', ({ req }) => alerts.getPrefs(who(req).id)],
  ['PUT', '/api/alerts/prefs', ({ req, body }) => alerts.setPrefs(who(req).id, body)],
  ['PUT', '/api/alerts/watch', ({ req, body }) => alerts.setWatch(who(req).id, body?.list)],
  ['POST', '/api/alerts/push', ({ req, body }) => push.subscribe(who(req).id, body?.subscription)],
  ['POST', '/api/alerts/push/remove', ({ req, body }) => push.unsubscribe(who(req).id, body?.endpoint)],
  ['POST', '/api/alerts/push/test', ({ req, body }) => push.test(who(req).id, body?.endpoint)],
  // Las líneas de baloncesto que calcula el servicio basket cada pocos minutos (basket/picks.js)
  ['POST', '/internal/predictions', ({ body }) => predictions.record(body?.list)],
  // Las que se publican en un partido (basket/picks.js): se guardan una vez y no cambian
  ['POST', '/internal/published', ({ body }) => published.publish(body?.list)],
  // Los manda odds tras cada lectura (sólo por la red interna: el gateway no reparte /internal)
  ['POST', '/internal/alerts/odds', ({ body }) => alerts.fromOdds(body)],
  // Un jugador no juega, duda, está lesionado, sancionado o vuelve según una noticia nueva (football y basket, shared/news.js)
  ['POST', '/internal/alerts/news', ({ body }) => alerts.fromNews(body)],
  // Surebets nuevas: las manda odds (surebets.js) tras cada lectura y cada 15 minutos
  // Cuotas releídas tras una baja de la NBA (basket/bajas.js): las líneas con valor de ese partido, ya
  ['POST', '/internal/alerts/value', ({ body }) => alerts.valueAfter(body)],
  ['POST', '/internal/alerts/surebets', ({ body }) => alerts.fromSurebets(body)],
  ['POST', '/internal/alerts/lines', ({ body }) => alerts.fromLines(body)],
  ['POST', '/internal/alerts/odd-lines', ({ body }) => alerts.fromOddLines(body)]
];

migrate('bets', path.join(__dirname, 'migrations'))
  .then(() => auth.bootstrapAdmin())
  .then(() => start({ name: 'bets', port: Number(process.env.PORT) || 4003, routes, health: async () => (await query('SELECT 1'), true) }))
  .then(() => settle.startSettler())
  .then(() => alerts.startAlerts())
  .then(() => tuning.startTuning())
  .then(() => authEvents.startPurge())
  .then(() => canal.startCanal())
  .then(() => health.watch(alerts.fromHealth))
  .then(() => usage.start())
  .then(() => watch.start(alerts.fromHealth))
  .catch(e => { console.error(e); process.exit(1); });

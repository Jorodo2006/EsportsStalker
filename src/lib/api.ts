// Cliente del backend para el navegador: la web y el gateway van por el mismo origen (/api y /events).
// Se publica en window.api para que las vistas no tengan que saber cómo se habla con el backend.
import { reconnectWait } from './reconnect';
import { loadChunk } from './chunk';
import { fromCsv, toCsv } from './csv';
import { footballPredictions, logPredictions, mmaPredictions } from './predictions';
import type { Api, AutoJob, FootballDayPick, MmaDayPick, TeamRef } from './types';

const DOWN = 'El servidor no responde. Arranca el backend con «npm run backend» (hace falta Docker Desktop encendido).';
const TIMEOUT = 180e3; // las stats esperan en la cola de Leaguepedia

// Devuelve any porque cada respuesta la tipa la interfaz Api
async function call(method: string, path: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT)
    });
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new Error('El servidor tarda demasiado en responder');
    throw new Error(DOWN);
  }
  // Sesión caducada o cerrada desde otro sitio: AuthGate sigue sin cuenta (lo público se sigue viendo)
  if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event('auth:lost'));
  const j = await res.json().catch(() => null);
  // nginx responde 502 sin JSON cuando el gateway está parado
  if (!j) throw new Error(res.status === 502 ? DOWN : `El servidor ha respondido HTTP ${res.status}`);
  if (j.ok === false) throw new Error(j.error || 'Error del servidor');
  return j.data;
}

const get = (path: string, params?: Record<string, unknown>) => {
  const q = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();
  return call('GET', q ? `${path}?${q}` : path);
};
const part = encodeURIComponent;

type MatchRef = { a?: TeamRef; b?: TeamRef; start?: string; sport?: string; league?: string; event?: string; doubles?: boolean; game?: string };
const team = (t?: TeamRef) => ({ name: t?.name, code: t?.code, ...(t?.alt?.length ? { alt: t.alt } : {}) });
// sport y league: el lector de Docker busca el partido en la sección de ese deporte
// event: el cartel de MMA ("UFC 334: …"), con el que el lector encuentra el grupo del evento en Betway
// doubles: un dobles de tenis, que el lector busca en los torneos de dobles de las casas
const matchOf = (m?: MatchRef) => ({
  a: team(m?.a), b: team(m?.b), start: m?.start, ...(m?.sport ? { sport: m.sport, league: m.league } : {}), ...(m?.event ? { event: m.event } : {}),
  ...(m?.doubles ? { doubles: true } : {}), ...(m?.game ? { game: m.game } : {})
});

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// Pide un fichero al usuario; null si cancela
function pickFile(accept: string): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// ---------- Avisos en vivo (SSE): cuotas nuevas y progreso de los trabajos ----------
const onAuto = new Set<(job: AutoJob) => void>();
const onImported = new Set<(d?: { matchKey?: string; book?: string }) => void>();
const onSettled = new Set<() => void>();
const onSettingsChanged = new Set<() => void>();
const onChat = new Set<(type: 'new' | 'read') => void>();
const onAlert = new Set<() => void>();
const onStatus = new Set<(up: boolean) => void>();
let source: EventSource | null = null;
let connected = false;
let fails = 0; // intentos seguidos sin conectar: cada uno espera más (lib/reconnect.ts)
let retry: ReturnType<typeof setTimeout> | undefined;
let lost = false; // se cortó la conexión: al volver hay que recargar las cuotas

function setConnected(up: boolean) {
  if (up === connected) return;
  connected = up;
  onStatus.forEach(cb => cb(up));
}

function connect() {
  clearTimeout(retry);
  source?.close();
  source = new EventSource('/events');
  source.onopen = () => {
    // Al volver a conectar se han podido perder avisos de cuotas: sin clave, se recarga lo que haya en pantalla
    if (lost) onImported.forEach(cb => cb());
    lost = false;
    fails = 0;
    setConnected(true);
  };
  source.onmessage = e => {
    try {
      const ev = JSON.parse(e.data);
      if (ev.type === 'odds:imported') onImported.forEach(cb => cb(ev.data));
      else if (ev.type === 'odds:auto') onAuto.forEach(cb => cb(ev.data));
      else if (ev.type === 'bets:settled') onSettled.forEach(cb => cb());
      else if (ev.type === 'settings:changed') onSettingsChanged.forEach(cb => cb());
      else if (ev.type === 'chat:new' || ev.type === 'chat:read') onChat.forEach(cb => cb(ev.type === 'chat:new' ? 'new' : 'read'));
      else if (ev.type === 'alerts:new') onAlert.forEach(cb => cb());
    } catch { /* un aviso mal formado no debe romper la conexión */ }
  };
  // Con un 502 del proxy o un 429 (demasiadas conexiones sin cuenta desde la misma red) el navegador no reintenta por sí mismo: a mano
  source.onerror = () => { drop(); retry = setTimeout(connect, reconnectWait(fails++)); };
}

function drop() {
  clearTimeout(retry);
  source?.close();
  lost = true;
  setConnected(false);
}
// Al salir a otra página, el navegador puede guardar ésta para el botón atrás con su conexión abierta, y sin cuenta hay pocas por red: se
// suelta al irse y se abre otra vez si se vuelve
window.addEventListener('pagehide', () => { if (source) drop(); });
window.addEventListener('pageshow', e => { if (e.persisted && source) { fails = 0; connect(); } });

function listen<T>(set: Set<T>, cb: T) {
  if (!source) connect();
  set.add(cb);
  return () => { set.delete(cb); };
}

export const api: Api = {
  search: q => get('/api/search', { q }),
  auth: {
    me: () => get('/api/auth/me'),
    config: () => get('/api/auth/config'),
    login: (username, password) => call('POST', '/api/auth/login', { username, password }),
    register: (username, password) => call('POST', '/api/auth/register', { username, password }),
    logout: () => call('POST', '/api/auth/logout', {}),
    changePassword: (current, next) => call('POST', '/api/auth/password', { current, next })
  },
  settings: { get: () => get('/api/settings'), set: p => call('PUT', '/api/settings', p), public: () => get('/api/settings/public') },
  admin: {
    users: () => get('/api/admin/users'),
    updateUser: (id, patch) => call('PATCH', `/api/admin/users/${part(id)}`, patch),
    setPassword: (id, password) => call('POST', `/api/admin/users/${part(id)}/password`, { password }),
    closeSessions: id => call('POST', `/api/admin/users/${part(id)}/sessions/close`, {}),
    deleteUser: (id, confirm) => call('DELETE', `/api/admin/users/${part(id)}`, { confirm }),
    log: p => get('/api/admin/log', p),
    authEvents: p => get('/api/admin/auth-events', p),
    predictions: () => get('/api/admin/predictions'),
    published: () => get('/api/admin/predictions/published'),
    comboLink: q => call('POST', '/api/admin/combos/link', q),
    comboHelp: () => get('/api/admin/combos/help'),
    comboTeach: q => call('POST', '/api/admin/combos/teach', q),
    comboLearned: () => get('/api/admin/combos/learned'),
    comboForget: id => call('DELETE', `/api/admin/combos/learned/${id}`),
    comboSave: c => call('POST', '/api/admin/combos', c),
    comboReport: () => get('/api/admin/combos'),
    bet365: () => get('/api/admin/bet365'),
    canal: {
      panel: vista => get('/api/admin/canal', { vista }),
      resumen: () => get('/api/admin/canal/resumen'),
      tarjeta: id => get(`/api/admin/canal/posts/${part(id)}/tarjeta`),
      editar: (id, patch) => call('PATCH', `/api/admin/canal/posts/${part(id)}`, patch),
      publicar: id => call('POST', `/api/admin/canal/posts/${part(id)}/publicar`, {}),
      descartar: id => call('POST', `/api/admin/canal/posts/${part(id)}/descartar`, {}),
      retirar: id => call('POST', `/api/admin/canal/posts/${part(id)}/retirar`, {}),
      foto: (id, p) => call('PUT', `/api/admin/canal/posts/${part(id)}/foto`, p),
      rehacer: id => call('POST', `/api/admin/canal/posts/${part(id)}/rehacer`, {}),
      manual: p => call('POST', '/api/admin/canal/manual', p),
      ajustes: p => call('PUT', '/api/admin/canal/ajustes', p),
      probar: () => call('POST', '/api/admin/canal/probar', {})
    },
    checks: () => get('/api/admin/checks'),
    health: () => get('/api/admin/health'),
    usage: days => get('/api/admin/usage', { days }),
    modelWatch: () => get('/api/admin/model-watch')
  },
  usage: (screen, sport) => call('POST', '/api/usage', { screen, sport }),
  publicConfig: () => get('/api/public/config'),
  ranking: {
    list: (period, sort) => get('/api/ranking', { period, sort }),
    profile: username => get(`/api/ranking/u/${part(username)}`)
  },
  friends: {
    list: () => get('/api/friends'),
    request: username => call('POST', '/api/friends', { username }),
    accept: id => call('POST', `/api/friends/${part(id)}/accept`, {}),
    remove: id => call('DELETE', `/api/friends/${part(id)}`),
    chat: id => get(`/api/friends/${part(id)}/chat`),
    send: (id, text) => call('POST', `/api/friends/${part(id)}/chat`, { text })
  },
  alerts: {
    list: () => get('/api/alerts'),
    read: ids => call('POST', '/api/alerts/read', { ids }),
    prefs: () => get('/api/alerts/prefs'),
    setPrefs: p => call('PUT', '/api/alerts/prefs', p),
    watch: list => call('PUT', '/api/alerts/watch', { list }),
    subscribe: subscription => call('POST', '/api/alerts/push', { subscription }),
    unsubscribe: endpoint => call('POST', '/api/alerts/push/remove', { endpoint }),
    testPush: endpoint => call('POST', '/api/alerts/push/test', { endpoint })
  },
  shared: {
    inbox: () => get('/api/shared'),
    seen: () => call('POST', '/api/shared/seen', {}),
    copied: id => call('POST', `/api/shared/${part(id)}/copied`, {}),
    hide: id => call('DELETE', `/api/shared/${part(id)}`)
  },
  bets: {
    list: () => get('/api/bets'),
    save: (b, o) => call('POST', '/api/bets', o?.canal ? { ...b, canal: true, canalStake: o.stake, personal: !!o.personal } : b),
    delete: id => call('DELETE', `/api/bets/${part(id)}`),
    settle: () => call('POST', '/api/bets/settle', {}),
    started: list => call('POST', '/api/bets/started', { list }),
    published: () => get('/api/bets/published'),
    recordPredictions: list => call('POST', '/api/bets/predictions', { list }),
    share: (id, to, note) => call('POST', `/api/bets/${part(id)}/share`, { to, note }),
    scan: image => call('POST', '/api/bets/scan', { image }),
    modelWeights: () => get('/api/bets/model-weights'),
    understand: q => call('POST', '/api/bets/understand', q),
    export: async () => {
      const name = `apuestas-${new Date().toISOString().slice(0, 10)}.csv`;
      download(name, toCsv(await get('/api/bets')));
      return name;
    },
    import: async () => {
      const file = await pickFile('.csv,.json');
      if (!file) return 0;
      const raw = await file.text();
      return call('POST', '/api/bets/import', { list: file.name.toLowerCase().endsWith('.json') ? JSON.parse(raw) : fromCsv(raw) });
    }
  },
  esports: {
    leagues: game => get('/api/esports/leagues', { game: game && game !== 'lol' ? game : undefined }),
    schedule: o => get('/api/esports/schedule', { leagueIds: (o?.leagueIds || []).join(','), pageToken: o?.pageToken, game: o?.game && o.game !== 'lol' ? o.game : undefined }),
    live: game => get('/api/esports/live', { game: game && game !== 'lol' ? game : undefined }),
    eventDetails: id => get(`/api/esports/events/${part(id)}`),
    liveWindow: id => get(`/api/esports/live-window/${part(id)}`),
    playerPhotos: names => get('/api/esports/player-photos', { names: names.join(',') })
  },
  stats: {
    searchPlayers: q => get('/api/stats/players', { q }),
    searchTeams: q => get('/api/stats/teams', { q }),
    resolveTeam: (name, code) => get('/api/stats/resolve-team', { name, code }),
    playerGames: page => get('/api/stats/player-games', { page }),
    teamGames: t => get('/api/stats/team-games', { team: t }),
    teamRoster: t => get('/api/stats/team-roster', { team: t }),
    teamForm: (name, code) => get('/api/stats/team-form', { name, code })
  },
  odds: {
    match: (m, opts) => call('POST', '/api/odds/match', { match: matchOf(m), quiet: !!opts?.quiet }),
    board: (events, first) => call('POST', '/api/odds/board', { events, first }),
    history: m => call('POST', '/api/odds/history', { match: matchOf(m), recent: true }),
    // Botón "Actualizar cuotas": crea el trabajo; lo recoge el lector de Docker en unos segundos
    auto: (m, focus, inPlay) => call('POST', '/api/odds/jobs', { match: { ...matchOf(m), ...(inPlay ? { inPlay: true } : {}) }, ...(focus ? { focus } : {}) }),
    job: id => get(`/api/odds/jobs/${part(id)}`),
    autoStatus: () => get('/api/odds/auto/status'),
    surebets: force => get(`/api/odds/surebets${force ? '?fresh=1' : ''}`),
    oddLines: () => get('/api/odds/odd-lines'),
    check: c => call('POST', '/api/odds/checks', c),
    bet365: force => get(`/api/odds/bet365${force ? '?fresh=1' : ''}`)
  },
  football: {
    leagues: () => get('/api/football/leagues'),
    games: date => get('/api/football/games', { date }),
    news: teams => get('/api/football/news', { teams: teams.join(',') }),
    days: (from, n) => get('/api/football/days', { from, n }),
    live: () => get('/api/football/live'),
    match: id => get('/api/football/match', { id }),
    playerStats: (match, team, player) => get('/api/football/player-stats', { match, team, player }),
    photo: (id, name, team) => get('/api/football/photo', { id, name, team }),
    photos: players => call('POST', '/api/football/photos', { players }),
    teamGames: teamId => get(`/api/football/team-games/${part(teamId)}`),
    standings: league => get(`/api/football/standings/${part(league)}`),
    seasonStats: league => get(`/api/football/season-stats/${part(league)}`),
    picks: (date, id) => get('/api/football/picks', { date, id, all: '1' }), // all: todas las líneas, para registrarlas
    players: (date, id) => get('/api/football/picks/players', { date, id }),
    teamLines: (date, id) => get('/api/football/picks/teams', { date, id }),
    // Las del día se registran para medir si el modelo acierta (las ve la lista de fútbol). book: sólo con las cuotas de esa casa
    // (filtro «Casa»); ésas no se registran, que el registro es con la mejor cuota de todas
    picksLines: (date, book, all) => get('/api/football/picks/lines', { date, book, all: all ? '1' : undefined }),
    picksPrice: legs => call('POST', '/api/football/picks/price', { legs }),
    picksMatch: (id, date, book, part) => get('/api/football/picks/match', { id, date, book, part }),
    picksCombos: (date, book) => get('/api/football/picks/combos', { date, book }),
    sofascoreImport: texto => call('POST', '/api/football/fotos/sofascore', { texto }),
    sofascoreStatus: () => get('/api/football/fotos/sofascore'),
    sofascoreFotos: q => get('/api/football/fotos/lista', { q }),
    sofascoreQuitar: id => call('DELETE', `/api/football/foto/${part(id)}`),
    picksDay: (date, book) => get('/api/football/picks/day', { date, book }).then((list: FootballDayPick[]) => {
      if (!book) logPredictions(list.flatMap(d => footballPredictions(d, [d.top, d.mid, d.hard])));
      return list;
    })
  },
  mma: {
    games: date => get('/api/mma/games', { date }),
    days: (from, n) => get('/api/mma/days', { from, n }),
    cards: (from, n) => get('/api/mma/cards', { from, n }),
    live: () => get('/api/mma/live'),
    fighter: id => get('/api/mma/fighter', { id }),
    ranking: () => get('/api/mma/ranking'),
    profile: id => get('/api/mma/profile', { id }),
    picks: (date, id) => get('/api/mma/picks', { date, id, all: '1' }),
    // Las del día se registran para medir si el modelo acierta (las ve la lista de MMA)
    // book: sólo con las cuotas de esa casa (filtro «Casa»); ésas no se registran
    picksLines: (date, book, all) => get('/api/mma/picks/lines', { date, book, all: all ? '1' : undefined }),
    picksPrice: legs => call('POST', '/api/mma/picks/price', { legs }),
    news: teams => get('/api/mma/news', { teams: teams.join(',') }),
    sofascoreImport: texto => call('POST', '/api/mma/fotos/sofascore', { texto }),
    sofascoreStatus: () => get('/api/mma/fotos/sofascore'),
    sofascoreFotos: q => get('/api/mma/fotos/lista', { q }),
    sofascoreQuitar: id => call('DELETE', `/api/mma/foto/${part(id)}`),
    picksDay: (date, book) => get('/api/mma/picks/day', { date, book }).then((list: MmaDayPick[]) => {
      if (!book) logPredictions(list.flatMap(d => mmaPredictions(d, [d.top, d.mid, d.hard])));
      return list;
    })
  },
  tennis: {
    games: date => get('/api/tennis/games', { date }),
    doubles: date => get('/api/tennis/doubles', { date }),
    matchStats: q => get('/api/tennis/match-stats', q),
    days: (from, n) => get('/api/tennis/days', { from, n }),
    live: () => get('/api/tennis/live'),
    rankings: tour => get(`/api/tennis/rankings/${part(tour)}`),
    fotos: players => call('POST', '/api/tennis/fotos', { players }),
    uploadPhoto: (tour, name, image) => call('PUT', '/api/tennis/foto', { tour, name, image }),
    removePhoto: (tour, name) => call('DELETE', '/api/tennis/foto', { tour, name }),
    sofascorePhoto: (tour, name, url) => call('PUT', '/api/tennis/foto/sofascore', { tour, name, url }),
    sofascoreImport: texto => call('POST', '/api/tennis/fotos/sofascore', { texto }),
    sofascoreStatus: () => get('/api/tennis/fotos/sofascore'),
    profile: (tour, id) => get(`/api/tennis/profile/${part(tour)}/${part(id)}`),
    h2h: (tour, a, b) => get(`/api/tennis/h2h/${part(tour)}`, { a, b }),
    stats: (tour, id) => get(`/api/tennis/stats/${part(tour)}/${part(id)}`),
    gamelog: (tour, id) => get(`/api/tennis/gamelog/${part(tour)}/${part(id)}`),
    playerLines: (tour, id) => get(`/api/tennis/picks/player/${part(tour)}/${part(id)}`),
    surface: (tour, name, city) => get(`/api/tennis/surface/${part(tour)}`, { name, city }),
    news: teams => get('/api/tennis/news', { teams: teams.join(',') }),
    picks: (date, id) => get('/api/tennis/picks', { date, id }),
    picksPrice: legs => call('POST', '/api/tennis/picks/price', { legs }),
    picksBoard: (date, book, tour, all) => get('/api/tennis/picks/board', { date, book, tour, all: all ? '1' : undefined }) // book: sólo con las cuotas de esa casa (filtro «Casa»)
  },
  challenger: {
    picks: date => get('/api/challenger/recomendaciones', { fecha: date })
  },
  basket: {
    leagues: () => get('/api/basket/leagues'),
    games: date => get('/api/basket/games', { date }),
    news: teams => get('/api/basket/news', { teams: teams.join(',') }),
    days: (from, n) => get('/api/basket/days', { from, n }),
    live: () => get('/api/basket/live'),
    roster: (league, t) => get(`/api/basket/roster/${part(league)}/${part(t)}`),
    standings: league => get(`/api/basket/standings/${part(league)}`),
    team: (league, t) => get(`/api/basket/team/${part(league)}/${part(t)}`),
    leagueGames: league => get(`/api/basket/league-games/${part(league)}`),
    colors: league => get(`/api/basket/colors/${part(league)}`),
    teamLogs: (league, t) => get(`/api/basket/team-logs/${part(league)}/${part(t)}`),
    injuries: () => get('/api/basket/injuries'),
    backs: (ids, days) => get('/api/basket/backs', { ids: ids.join(','), days: days.join(',') }),
    picks: (ids, days, book) => get('/api/basket/picks', { ids: ids.join(','), days: days.join(','), ...(book === 'all' ? {} : { book }) }),
    boxscore: id => get(`/api/basket/boxscore/${part(id)}`),
    playerGame: (gameId, playerId) => get(`/api/basket/player-game/${part(gameId)}/${part(playerId)}`),
    search: q => get('/api/basket/players/search', { q }),
    gamelog: (league, id, t) => get(`/api/basket/gamelog/${part(league)}/${part(id)}`, { team: t }),
    absences: (league, id, t) => get(`/api/basket/absences/${part(league)}/${part(id)}`, { team: t }),
    schedule: (league, team) => get(`/api/basket/schedule/${part(league)}/${part(team)}`),
    rest: (gameId, home, away) => get(`/api/basket/rest/${part(gameId)}`, { home, away })
  },
  onOddsAuto: cb => listen(onAuto, cb),
  marcador: {
    url: async () => 'javascript:' + part((await loadChunk(() => import('../../chrome/bookmarklet/marcador.js?raw'))).default.replace(/__PORT__/g, '47365').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n')),
    paste: async m => {
      let data: unknown;
      try { data = JSON.parse(await navigator.clipboard.readText()); } catch { throw new Error('El portapapeles no tiene cuotas del marcador'); }
      return call('POST', '/api/odds/paste', { match: m ? matchOf(m) : null, data });
    }
  },
  onOddsImported: cb => listen(onImported, cb),
  onBetsSettled: cb => listen(onSettled, cb),
  onSettingsChanged: cb => listen(onSettingsChanged, cb),
  onChat: cb => listen(onChat, cb),
  onAlert: cb => listen(onAlert, cb),
  backend: { status: () => get('/api/health') },
  onBackendStatus: cb => listen(onStatus, cb),
  openExternal: async url => { if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); }
};

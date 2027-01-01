// Tipos de la interfaz (src/lib/api.ts implementa window.api) y de lo que devuelve el backend (server/)
import type { Reliability } from './value';

export type BetStatus = 'pending' | 'won' | 'lost' | 'void' | 'cashout' | 'halfwon' | 'halflost';

// Selección de una combinada
export type LegStatus = 'pending' | 'won' | 'lost' | 'void';
export type Sport = 'lol' | 'basket' | 'tennis' | 'football' | 'mma';
// A qué partido y mercado pertenece una apuesta o selección, para que el servidor la resuelva sola (server/services/bets/settle.js).
// key: la clave del comparador ("total|0||212.5", "player|Asistencias|naji marshall|2.5"); out: la selección ("over", "a", "x"…).
// settled: lo puso el servidor al resolverla; guessed: la reconoció por el texto (apuestas de antes)
// Una selección de un ticket para que el modelo la calcule con su cuota si no la hemos leído (Valorar una combinada, /picks/price)
export interface TicketLeg { match: string; date: string; key: string; out: string; odds: number; selection?: string }
export interface BetRef {
  sport: Sport; match: string; key: string; out: string; start?: string;
  guessed?: boolean; settled?: { at: string; text: string };
  // Si salió de una recomendación: lo que decía el modelo (sello «Modelo Sharpex» del canal de Telegram, server/services/bets/canal)
  modelo?: BetModelo;
}
// p: probabilidad del modelo (0-1); fiab: fiabilidad (0-100); titulo: la línea como se lee («Black: más de 19,5 pts + reb»)
export interface BetModelo { p: number; fiab?: number; ev?: number; titulo?: string; partido?: string; porque?: string; cara?: { photo?: string; badge?: string; logo?: string; name?: string; pair?: string[] } }
// Cuota de cierre (la última de la casa antes de empezar), la pone sólo el servidor (bets/closing.js) para el CLV. price null: se
// buscó y no la hay (el partido no se leyó cerca del inicio)
export interface BetClose { price: number | null; book: string }
// De dónde sale una cuota que ha puesto la app (no el usuario): el servidor la rechaza si el partido ya ha empezado y no es de directo
// (server/services/bets/en-juego.js). No se guarda en la apuesta
export interface BetQuote { sport: Sport; match?: string; start?: string; book?: string; live?: { match: SlipLive['match']; key: string; out: string } }
export interface BetLeg { quote?: BetQuote; event: string; league: string; market: string; selection: string; odds: number; status: LegStatus; sport?: Sport; ref?: BetRef; close?: BetClose }
// En el boleto se guarda también la casa de donde salió la cuota
// Para volver a leer la cuota desde el cupón: el partido como lo pide el comparador, la clave del mercado y la selección.
// at: cuándo se leyó la cuota (o se añadió); was: la cuota de antes si al actualizar cambió; gone: la casa ya no ofrece la línea.
// Sólo vive en el cupón: no se guarda en la apuesta
export interface SlipLive {
  match: { a: TeamRef; b: TeamRef; start?: string; sport?: Sport; league?: string; event?: string; game?: Exclude<EsportGame, 'lol'> };
  key: string; out: string; at?: number; was?: number; gone?: boolean;
  checked?: boolean; // ya se ha comparado con la última lectura guardada (al entrar en el cupón)
}
export type SlipLeg = BetLeg & { bookmaker?: string; live?: SlipLive };

export interface Bet {
  id: string;
  date: string; // YYYY-MM-DD
  sport?: Sport | 'mix'; // sin deporte es LoL; 'mix' = combinada con selecciones de varios deportes
  league: string;
  event: string;
  market: string;
  selection: string;
  bookmaker: string;
  odds: number;
  stake: number;
  status: BetStatus;
  cashout: number;
  notes: string;
  legs?: BetLeg[]; // combinada: 2 o más selecciones (cuota = producto, estado según las selecciones)
  ref?: BetRef; // simple: su partido y mercado, para resolverla sola
  close?: BetClose; // simple: su cuota de cierre
}

// Una recomendación del modelo tal y como se registra: su partido y mercado (como el ref de una apuesta), lo que decía
// (p, la probabilidad que enseña la app; pModel y pMarket, sus dos partes) y la cuota
// «Jugadores: remates y faltas» de un partido de fútbol (server/services/football/props.js). games: lo suyo partido a partido, el
// más reciente primero: [fecha, rival, minutos, remates, a puerta, faltas hechas, faltas recibidas, titular (1/0), paradas (sólo el portero)]. p de cada
// estadística: lines, la probabilidad del modelo de hacer 1, 2 y 3 o más (las paradas, hasta 6); q, la de jugar. streak: la línea que cumplió en sus 5
// últimos. odds: «<estadística>|<N>» → la cuota de Winamax si la tiene leída. lineup: con la alineación confirmada
export type FootballPropStat = 'shots' | 'sot' | 'fouls' | 'suffered' | 'saves';
export interface FootballPropPlayer {
  key: string; id: string; name: string; pos: 'F' | 'M' | 'D' | 'G'; lineup: 'starter' | 'bench' | null; apps: number; min: number;
  games: [string, string, number, number, number, number, number, number, number?][];
  p: Partial<Record<FootballPropStat, { mu: number; rate90: number; q: number; lines: number[] }>>;
  streak: Partial<Record<FootballPropStat, number>>;
  // key y out: la línea y la selección en las casas (wmx|…), para buscar su cuota de cierre (bets/closing.js)
  odds: Record<string, { price: number; book: string; key?: string; out?: string }>;
}
export interface FootballPropTeam { side: 'home' | 'away'; id: string; name: string; logo: string; n: number; confirmed: boolean; players: FootballPropPlayer[] }
export interface FootballProps { ready: boolean; reason?: string; teams: FootballPropTeam[] }
// Córners, remates, a puerta, faltas y tarjetas de los equipos y del partido (server/services/football/team-lines.js). f: lo que hace; c: lo
// que le hacen. side null: del partido. price, pMarket, ev y rel null: la casa no tiene la línea leída. src: la clave de esa línea en la casa
export type FootballTeamStat = 'corners' | 'shots' | 'sot' | 'fouls' | 'cards';
export interface FootballTeamGame { date: string; name: string; logo: string; home: boolean; f: number; c: number }
export interface FootballTeamProfile {
  games: number; f: number | null; c: number | null; venue: { n: number; f: number | null; c: number | null };
  split: Record<'f' | 'c', { high: number; low: number; n: number } | null>; last: FootballTeamGame[]; topC: FootballTeamGame[]; lowC: FootballTeamGame[];
}
export interface FootballTeamLine {
  id: string; key: string; stat: FootballTeamStat; side: 'a' | 'b' | null; line: number; dir: 'over' | 'under'; title: string; market: string; selection: string; family: string;
  book: string; price: number | null; prices: Record<string, number>; p: number; pModel: number; pMarket: number | null; twoWay: boolean; fair: number; ev: number | null; rel: Reliability | null;
  why: string; src?: { key: string; out: string };
}
export interface FootballTeamStatBoard { stat: FootballTeamStat; name: string; what: string; avg: number; a: number; b: number; games: number; prof: { a: FootballTeamProfile; b: FootballTeamProfile }; lines: FootballTeamLine[] }
export interface FootballTeamBoard { ready: boolean; reason?: string; oddsAge?: number | null; stats: FootballTeamStatBoard[]; picks: string[] }
// Lo de los equipos para el plan del partido (planOf de team-lines.js): lo que hace y lo que le hacen a cada uno, lo que se espera y todas
// las líneas, con cuota o sin ella. usual: la probabilidad de esa línea en un partido normal de la liga
export type FootballPlanProfile = Pick<FootballTeamProfile, 'games' | 'f' | 'c' | 'venue'>;
export interface FootballPlanLine { key: string; out: 'over' | 'under'; side: 'a' | 'b' | null; line: number; title: string; market: string; selection: string; p: number; pModel: number; usual: number; price?: number; book?: string; rel?: number }
export interface FootballPlanStat { stat: FootballTeamStat; name: string; what: string; avg: number; a: number; b: number; games: number; prof: { a: FootballPlanProfile; b: FootballPlanProfile }; lines: FootballPlanLine[] }
export interface FootballPlanTeams { stats: FootballPlanStat[]; goals: { avg: number; prof: { a: FootballPlanProfile; b: FootballPlanProfile } } | null }
// Una línea de jugador para las combinadas de jugadores (comboLegs de server/services/football/props.js): la probabilidad del modelo de
// hacer n o más de stat, las veces que lo hizo en sus últimos partidos y la cuota de la casa si la tiene
export interface FootballComboLeg {
  match: string; date: string; league: FootballLeagueId; leagueName: string;
  home: { id: string; name: string; logo: string }; away: { id: string; name: string; logo: string };
  team: string; teamLogo: string; player: string; playerId: string; starter: boolean;
  // p: con cuota, mezclada con la casa (el modelo pesa 0,3, como en las recomendaciones); pModel: la del modelo sólo
  stat: FootballPropStat; n: number; p: number; pModel: number; hits: number; played: number; odds: { price: number; book: string } | null;
}

export interface PredictionIn {
  booksGap?: number | null; booksAvg?: number | null; booksLow?: number | null; // baloncesto: lo que se separan las casas y su probabilidad media y más baja
  oneSided?: boolean; // línea de escalera de baloncesto (la casa sólo tiene el «más»)
  sport: Sport; match: string; key: string; out: string; start: string; group: string; title: string; event: string; league: string;
  book?: string; price: number; p: number; pModel?: number | null; pMarket?: number | null; ev: number; rel?: number;
  photo?: string; // la foto del jugador o el escudo, para la notificación del aviso de valor
  // La línea en las casas cuando la clave es otra (fprop|… de «Remates y faltas» es wmx|… en las casas): para su cuota de cierre
  closeKey?: string; closeOut?: string;
  selection?: string; // el nombre del jugador en las líneas de jugador de fútbol de Winamax (wmx|…), para resolverlas
}
// Administración → Fuentes (server/services/bets/health.js). status: ok | warn (algo falló hace poco) | bad (no funciona)
export type HealthStatus = 'ok' | 'warn' | 'bad';
export interface SourceRow { id: string; name: string; hosts: string[]; services: string[]; ok: number; fail: number; streak: number; okAt: string | null; failAt: string | null; error: string | null; status: HealthStatus }
export interface BookHealth { id: string; book: string; name: string; ok: number; fail: number; missing: number; okAt: string | null; lastFail: { at: string; msg: string } | null; recent: number; recentOk: number; status: HealthStatus }
export interface SourcesHealth {
  at: string;
  services: { id: string; name: string; up: boolean; status: HealthStatus }[];
  books: BookHealth[];
  reader: { name: string; waiting: number; oldestWaiting: string | null; lastDone: string | null; status: HealthStatus } | null;
  bet365: { name: string; at?: string; sport?: string; fixtures?: number; matched?: number; error?: string | null; status: HealthStatus } | null;
  sources: SourceRow[];
  missing: MissingBook[];
}
// Un partido a menos de 3 h sin una casa que debería estar, con el motivo (server/services/odds/faltan.js). solved_at: cuándo llegó
export interface MissingBook { title: string; book: string; sport: Sport; league: string; start: string; kind: 'no_intentado' | 'caducada' | 'no_encontrado' | 'fallo' | 'sin_datos'; reason: string; first_at: string; last_at: string; solved_at: string | null }
// Administración → Uso (server/services/bets/usage.js): contadores por día, pantalla, deporte y si había sesión
export interface UsageReport { days: number; rows: { day: string; screen: string; sport: string; member: boolean; n: number }[] }
export interface PublicConfig {
  ads: { client: string; slots: { rect: string | null; half: string | null } } | null;
  legal: { owner: string | null; nif: string | null; address: string | null; email: string | null };
}
// Un favorito: se identifica por deporte y nombre; el escudo es para pintarlo
export interface Favorite { sport: Sport; name: string; logo?: string }
// La cara de una apuesta (PickAvatar): foto del jugador o luchador con su bandera o escudo, el escudo del equipo o, en las del
// partido entero, las dos banderas o escudos
export interface PickFaceData { photo?: string; name?: string; badge?: string; logo?: string; pair?: string[] }
// Una apuesta favorita (la estrella de las recomendaciones y del plan; ajuste de usuario savedPicks, cleanSavedPicks de store.js).
// La forma del plan (PlanPick): id único de la línea, su partido (match) y lo que se vio al guardarla
export interface SavedPick {
  id: string; sport: Exclude<Sport, 'lol'>; match: string; event: string; league: string; title: string; start: string; book: string;
  price: number; p: number; ev: number; rel: number; market?: string; selection?: string; ref?: BetRef; face?: PickFaceData; savedAt: string;
}
// Amigos (server/services/bets/friends.js): los aceptados, las solicitudes que te han hecho y las que has hecho tú
export interface Friend { id: string; username: string; since: string }
// De los aceptados, también los mensajes sin leer y cuándo fue lo último de la conversación
export interface FriendRow extends Friend { unread: number; last: string | null; preview: string | null }
// Avisos de cuotas (server/services/bets/alerts.js): caída o subida fuerte en lo tuyo, o recomendación nueva con valor.
// open: el partido que abre el aviso (sin id, sólo el deporte y el día)
export type OddsAlertKind = 'drop' | 'rise' | 'value' | 'news' | 'sure' | 'lines' | 'chat' | 'settled';
// health: una fuente de datos ha dejado de funcionar (sólo administradores; open.admin lleva a Administración → Fuentes). No tiene preferencia
export interface OddsAlert { id: string; kind: OddsAlertKind | 'health'; sport: Sport | ''; title: string; body: string; open: { sport: Sport; id?: string; date?: string; surebets?: boolean; bets?: boolean; tab?: 'lineas'; pick?: { key: string; out: string }; admin?: 'fuentes' | 'modelo' } | null; created: string; read: boolean }
export interface AlertsList { list: OddsAlert[]; unread: number; push: { key: string | null; devices: number } }
// status y reason: lo que respondió el servicio de push (Apple, Google…) si no lo aceptó; gone: dio el dispositivo por caducado
export interface PushTestResult { ok: boolean; missing?: boolean; gone?: boolean; status?: number; reason?: string }
export type OddsAlertPrefs = Record<OddsAlertKind, boolean>;
// Lo del cupón que vigila el servidor: el partido con los nombres del comparador, la clave del mercado y la selección
export interface OddsWatch { sport: Sport; a: string; b: string; key: string; out: string; id?: string; date?: string }
export interface FriendsList { friends: FriendRow[]; incoming: Friend[]; outgoing: Friend[] }
// Una apuesta que te ha enviado un amigo: lo apostado (sin su importe ni sus notas)
export type SharedBetData = Pick<Bet, 'sport' | 'date' | 'league' | 'event' | 'market' | 'selection' | 'bookmaker' | 'odds' | 'legs' | 'ref'>;
// Cómo va ahora la apuesta original (status null: no se sabe) y, en una combinada, cada selección. open: se puede copiar,
// porque no está resuelta (server/services/bets/friends.js, stateOf)
export interface SharedState { status: BetStatus | null; legStatus: LegStatus[] | null; open: boolean }
export interface SharedBet extends SharedState { id: string; from: string; bet: SharedBetData; note: string; created: string; seen: boolean; copied: boolean }
// La conversación con un amigo: mensajes y apuestas pasadas, por fecha (mine: lo has enviado tú)
export type ChatItem =
  | { kind: 'msg'; id: string; mine: boolean; body: string; created: string; read: boolean }
  | ({ kind: 'bet'; id: string; shareId: string; mine: boolean; bet: SharedBetData; note: string; created: string; copied: boolean } & SharedState);
export interface PredictionRow {
  // closePrice: la cuota de cierre de la casa (la última antes de empezar, del histórico; bets/closing.js); null si no se leyó cerca
  sport: Sport; group: string; league: string; book: string; price: number; firstPrice: number; closePrice: number | null; firstAt?: string; p: number; pModel: number | null;
  pMarket: number | null; ev: number; rel: number | null; status: 'won' | 'lost' | 'void'; start: string; title: string; event: string; result: string | null;
  apart?: boolean; // las casas se separaban más de BOOKS_APART: no fue recomendación
  ladder?: boolean; // escalera barata (SKIP_LADDER): no es recomendación
  extra?: boolean; // recomendada de baloncesto fuera de la muestra al azar: no cuenta al medir todas las líneas
}
// El acierto de las recomendaciones de baloncesto publicadas (bets.published_picks). Con menos de 100 resueltas no hay cifras (measuring).
// said: el acierto que se esperaba; roi: resultado por unidad apostada
export interface PublishedHit { measuring: boolean; won?: number; decided?: number; said?: number; roi?: number }
// Lo mismo con detalle, para los administradores: las de verdad y la simulación con las líneas que ya había
export interface HitGroup { key: string; n: number; games: number; decided: number; won: number; said: number; hit: number; units: number; roi: number; lo: number; hi: number }
export interface HitTable { total: HitGroup | null; kind: HitGroup[]; price: HitGroup[]; ev: HitGroup[] }
export interface PublishedReport { since: string | null; pending: number; unknown: number; wrong: number; need: number; real: HitTable; simulation: HitTable & { since: string }; doubtful: HitTable & { since: string } }
// Lo que falta por resolver, por lo que le pasa: por jugar, en juego (menos de 2 h), acabadas esperando resultado y sin poder
// resolver en 4 días (fuera de las cuentas). oldestWaiting: el partido más antiguo de las que esperan resultado
export interface PredictionQueue { resolved: number; upcoming: number; playing: number; waiting: number; unknown: number; oldestWaiting: string | null }
// Bet365 por OddsPapi (server/services/odds/oddspapi-sync.js): el cupo de cada clave y las últimas lecturas
export interface Bet365Key { sports: string[]; limit?: number; used?: number; today?: number; usedToday?: number; error?: string; missing?: string } // missing: la variable del .env que falta
export interface Bet365Read { sport: string; tournaments: number[]; reason: 'morning' | 'midday' | 'afternoon' | 'evening' | 'night' | 'prematch' | 'manual'; fixtures: number; matched: number; error: string | null; missed?: string[]; at: string }
// unknown: mercados de jugador de la última semana que no se convirtieron; los de baloncesto empiezan por «Baloncesto · » y llevan el formato en que llegaron
export interface Bet365Status { keys: Bet365Key[]; reads: Bet365Read[]; unknown?: string[] }
export interface PredictionReport { pending: number; unknown: number; since: string | null; sampled?: { shown: number; total: number } | null; queue: PredictionQueue & { bySport: Partial<Record<Sport, PredictionQueue>> }; rows: PredictionRow[]; gaps?: GapBand[] }
// Líneas de baloncesto resueltas según lo que se separaban las casas (from, en puntos): lo que decían de media, la más baja y lo que salió
export interface GapBand { from: number; n: number; games: number; hit: number; avg: number; low: number; units: number }

// fromSlip: la combinada viene del boleto (se vacía al guardarla)
export type BetDraft = Partial<Bet> & { fromSlip?: boolean; quote?: BetQuote };
// Lo leído de la captura de un ticket: el borrador y, por selección, si se ha enlazado a su partido (y si no, por qué)
export interface TicketScan {
  book: string; kind: 'single' | 'combo' | 'builder'; draft: BetDraft; warnings: string[];
  // sub, near y match: lo de debajo, el partido como lo pone la casa y el nuestro, para preguntar lo que no se entiende (learn.js)
  legs: { linked: boolean; text: string; game: string | null; why: string | null; sub?: string; near?: string | null; match?: string | null; none?: boolean }[];
}

// Lo que se pregunta cuando no se entiende una selección (server/services/bets/learn.js), lo que vuelve y lo aprendido
export interface ComboHelp { games: { sport: Sport; id: string; event: string; league: string; start: string }[]; meanings: Partial<Record<Sport, { id: string; label: string }[]>> }
export interface ComboTaught { sport: Sport; match: string; event: string; league: string; start: string; market: string | null; selection: string; ref: BetRef | null; none?: boolean; learned: string[] }
export interface ComboLesson { id: number; sport: Sport; kind: 'market' | 'team'; says: string; means: string }

// Una valoración de «Valorar una combinada» como se guarda para medirla (server/services/bets/combos.js) y su resumen. said: las que
// tenían que salir según el modelo; product: multiplicando sin contar con que van ligadas; units: a 1 unidad cada una
export interface ComboSave {
  replace?: number | null; book: string; kind: string; level: string; p: number; low: number; high: number; product: number; odds: number;
  legs: { sport: string; match: string; key: string; out: string; selection: string; start: string; event: string; title: string; p: number; rel: number; odds: number }[];
}
export interface ComboTally { n: number; won: number; said: number; product: number; priced: number; units: number }
export interface ComboReport { levels: (ComboTally & { level: 'good' | 'fair' | 'bad' | 'unknown' })[]; linked: ComboTally; pending: number; out: number }

// Ranking de apostadores (server/services/bets/ranking.js): sólo perfiles públicos y apuestas comprobadas. Cada apuesta cuenta
// 1 unidad apostada (stake plano): units, lo ganado así; yield, units entre n; hit, las que ganan algo. Nunca hay dinero
export type RankingPeriod = '30' | '90' | 'all';
export type RankingSort = 'units' | 'yield';
export interface RankingStats { n: number; units: number; yield: number; hit: number; odds: number }
export interface RankingRow extends RankingStats { pos: number; username: string; me: boolean }
export interface RankingList {
  period: RankingPeriod; sort: RankingSort; min: number; rows: RankingRow[];
  me: (RankingStats & { public: boolean; pos: number | null }) | null; // quien mira, si ha entrado
}
export interface PublicBet {
  at: string; sport: string; league: string; event: string; market: string; selection: string; bookmaker: string; odds: number;
  status: BetStatus; units: number; legs: { event: string; market: string; selection: string; odds: number; status: LegStatus; sport: string }[];
}
export interface PublicProfile {
  username: string; since: string; public: boolean; own: boolean; min: number;
  all: RankingStats; last30: RankingStats; sports: (RankingStats & { sport: string })[]; bets: PublicBet[];
}

export interface Settings {
  currency: string;
  initialBankroll: number;
  unitSize?: number; // lo que vale una unidad (Mis apuestas); 0 = el 1 % de la banca inicial (useUnit)
  walletFrom?: string; // desde cuándo cuentan las apuestas en la cartera y en Mis apuestas: '', 'year' o un día (lib/wallet-from.ts)
  welcomed?: boolean; // la cuenta ya vio la bienvenida (Welcome.tsx)
  publicProfile?: boolean; // perfil público: sale en el ranking de apostadores (RankingView), sin su dinero
  featuredBooks: string;
  leaguepediaUser: string;
  leaguepediaPassword: string;
  lolesportsKey: string;
  refreshSeconds: number;
  favoriteLeagues: string[];
  favorites?: Favorite[]; // equipos, jugadores y luchadores que sigue el usuario (components/Favorites.tsx)
  savedPicks?: SavedPick[]; // sus apuestas favoritas (components/SavedPicks.tsx)
  marketAliases?: Record<string, string>; // mercados que el usuario ha enseñado: { texto sin acentos: mercado de la app } (MarketHint)
  oddsAutoEnabled: boolean; // lecturas de cuotas programadas (las hace el lector de Docker)
  oddsFarEnabled: boolean; // leer también, más espaciados, los partidos de hasta 48 h
  challengerOddsEnabled?: boolean; // leer los Challenger: una vez hasta 12 h antes y la de cierre
  signupOpen: boolean; // si se pueden crear cuentas nuevas (lo cambia el administrador)
  // Foco de las recomendaciones por semana: el lunes desde el que vale (src/lib/focus.ts; lo eligen los administradores)
  modelFocus?: Record<string, 'balanced' | 'hit' | 'value'>;
  oddsRefreshMinutes: number; // cada cuántos minutos se vuelve a leer cada partido
  oddsAutoHours: number; // partidos que empiezan en las próximas N horas
  envKeys?: (keyof Settings)[]; // ajustes que vienen del fichero .env (sus valores no llegan a la interfaz)
  envFile?: string | null;
}

// Juegos de la app de esports: LoL (lolesports) y los de Liquipedia
export type EsportGame = 'lol' | 'cs2' | 'valorant' | 'dota2';
export interface League { id: string; slug: string; name: string; region: string; image: string; priority: number }

export interface MatchTeam {
  name: string; code: string; image: string;
  wins: number | null; outcome: 'win' | 'loss' | null; record: string;
}

export interface MatchEvent {
  id: string;
  startTime: string;
  state: 'unstarted' | 'inProgress' | 'completed';
  blockName: string;
  league: string;
  leagueSlug: string;
  bestOf: number | null;
  teams: MatchTeam[];
  // CS2, Valorant o Dota 2 (de Liquipedia); sin esto es un partido de LoL. leagueImage: el logo del torneo, si lo trae
  game?: Exclude<EsportGame, 'lol'>;
  leagueImage?: string;
}

export interface Schedule { events: MatchEvent[]; older: string | null; newer: string | null; readAt?: string | null /* Liquipedia: cuándo se leyó */ }

export interface EventDetails {
  id: string;
  league: string;
  teams: { id: string; name: string; code: string; image: string; wins: number }[];
  games: { id: string; number: number; state: 'unstarted' | 'inProgress' | 'completed' | 'unneeded'; vods: number }[];
}

export interface LivePlayer {
  name: string; champion: string; role: string; level: number; kills: number; deaths: number; assists: number;
  cs: number; gold: number; hp: number; maxHp: number;
}

export interface LiveSide {
  teamId: string | null; gold: number; kills: number; towers: number; inhibitors: number; barons: number;
  dragons: string[]; players: LivePlayer[];
}

export interface LiveWindow {
  patch: string; state: 'in_game' | 'paused' | 'finished'; timestamp: string; firstTimestamp: string;
  blue: LiveSide; red: LiveSide;
}

export interface PlayerHit { id: string; page: string; realName: string; team: string; role: string; country: string; retired: boolean }

export interface PlayerGame {
  player: string; team: string; champion: string; role: string; kills: number; deaths: number; assists: number;
  cs: number; gold: number; damage: number; win: boolean; date: string; tournament: string; side: string;
}

export interface TeamGame {
  team1: string; team2: string; winner: string; date: string; tournament: string; length: string; k1: string; k2: string;
}

export interface TeamHit { name: string; page: string; short: string; region: string; disbanded: boolean }
export interface RosterPlayer { id: string; page: string; role: string; country: string }

// Últimas partidas de cada jugador con su equipo actual (Leaguepedia), lo más reciente primero
export interface FormGame { k: number; d: number; a: number; win: boolean; date: string }
export interface TeamForm { team: string; players: { name: string; link: string; role: string; games: FormGame[] }[] }

export interface MarketOutcome { id: string; label: string; prices: Record<string, number> }

export interface MarketLine {
  key: string;
  group: string; // "Ganador del partido", "Mapa 1 · Total de kills"…
  period: number; // 0 = partido, 1..5 = mapa, 50 = otros, 99 = especiales
  line: number | null;
  main: boolean;
  outcomes: MarketOutcome[];
}

// Una cuota de una casa desde ts (book en minúsculas: "betway"; market_key y outcome_id, los del comparador)
export interface PriceHistoryRow { book: string; market_key: string; outcome_id: string; price: number; ts: number }

export interface MatchOdds {
  books: string[];
  markets: MarketLine[];
  sources: Record<string, { ok: boolean; msg: string; ts?: number; live?: boolean }>; // live: leída en juego con «Actualizar cuotas»
}

export interface TeamRef { name: string; code: string; alt?: string[] } // alt: otros nombres del equipo en las casas

// «Bet365 paga más» (server/services/odds/bet365-edges.js): una selección en la que Bet365 paga claramente más que la mejor de las
// otras casas. p: la probabilidad sin el margen de las otras; ev: el valor de la cuota de Bet365 con ella; diff: cuánto paga de más
export interface Bet365Edge { key: string; market: string; out: string; label: string; price: number; other: { book: string; price: number }; diff: number; p: number; ev: number }
export interface Bet365EdgeMatch { match: { a: TeamRef; b: TeamRef; start: string; sport: Sport; league: string }; read: number | null; edges: Bet365Edge[] }
export interface Bet365EdgeScan { at: string; matches: number; list: Bet365EdgeMatch[] }
// Líneas raras (server/services/odds/odd-lines.js). line: las casas tienen otra línea principal en lo mismo; price: la misma línea con
// probabilidades muy distintas. odd: la casa que se sale, si se sabe. gap: diferencia de línea o de probabilidad
export interface OddLine {
  kind: 'line' | 'price'; id: string; key: string; type: string; market: string; label?: string; odd: string | null; gap: number;
  lines?: { book: string; line: number; over: number; under: number }[]; prices?: { book: string; price: number }[];
}
export interface OddLineMatch { match: { a: TeamRef; b: TeamRef; start: string; sport: Sport; league: string }; read: Record<string, number>; lines: OddLine[] }
export interface OddLineScan { at: string; matches: number; list: OddLineMatch[] }
// Lo que un administrador ha visto al comprobar una surebet o una línea rara en la casa (server/services/odds/checks.js)
export interface OddsCheck { kind: 'sure' | 'odd'; match: { a: TeamRef; b: TeamRef; start: string; sport: Sport }; key: string; books: string[]; edge: number; age: number | null; ok: boolean }
export interface CheckGroup { name: string; n: number; ok: number }
export interface CheckSummary { n: number; ok: number; books: CheckGroup[]; markets: CheckGroup[]; ages: CheckGroup[] }
// Surebets entre Winamax, Betway y Bet365 (server/services/odds/surebets.js): cada selección del mercado con la casa que mejor la paga.
// edge: lo que se gana sobre lo apostado si se reparte bien; check: 3 % o más, que conviene comprobar antes de apostar
export interface SurebetLeg { id: string; label: string; book: string; price: number }
export interface Surebet { key: string; market: string; legs: SurebetLeg[]; sum: number; edge: number; check: boolean }
export interface SurebetMatch {
  match: { a: TeamRef; b: TeamRef; start: string; sport: Sport; league: string };
  read: Record<string, number>; // cuándo se leyó cada casa (ms)
  arbs: Surebet[];
}
// matches: con cuotas de dos casas o más (los que se pueden comparar); total: los de las próximas 48 h; one: con cuotas de una sola casa
export interface SurebetScan { at: string; matches: number; total?: number; one?: number; list: SurebetMatch[] }

// Trabajo del botón "Actualizar cuotas" (lo hace la extensión de Chrome)
export interface AutoJob {
  id: string;
  match: { a: TeamRef; b: TeamRef };
  books: string[];
  source?: 'manual' | 'auto'; // botón "Actualizar cuotas" o lectura programada
  created: number;
  picked: boolean;
  done: boolean;
  error?: string;
  steps: Record<string, { estado: 'esperando' | 'buscando' | 'leyendo' | 'ok' | 'error'; msg: string }>;
}

// Estado de las lecturas programadas (pantalla de Ajustes)
export interface AutoStatus {
  enabled: boolean;
  minutes: number;
  hours: number;
  lastRun: number | null; // última pasada del programador
  error: string | null;
  matches: { id: string; league: string; start: string; a: TeamRef; b: TeamRef }[]; // partidos cercanos que entran ahora
  far: number; // partidos más lejanos que se leen más espaciados
  challengerEnabled?: boolean;
  challenger?: number; // Challenger con lecturas programadas (de las próximas 12 h o con retraso)
  queued: number; // trabajos esperando al lector
  running: number;
  lastPoll: number | null; // última vez que el lector preguntó si había trabajo (null: no lo ha visto)
}

// true si responde cada pieza del backend
export type BackendStatus = { gateway: boolean; bets: boolean; esports: boolean; odds: boolean; basket?: boolean; tennis?: boolean; football?: boolean; mma?: boolean; challenger?: boolean };

// ---------- Fútbol (servicio football: ESPN) ----------
export type FootballLeagueId = 'laliga' | 'champions' | 'premier' | 'seriea' | 'bundesliga' | 'ligue1' | 'europa' | 'conference' | 'segunda' | 'copa' | 'supercopait' | 'aleague' | 'nations' | 'amistosos' | 'wchampions' | 'ligaf' | 'wsl';
// Una noticia unida a los equipos de un partido (server/shared/news.js). seen_at: cuándo la vio Sharpex. teams: claves de los
// equipos (fútbol: id de ESPN; baloncesto: «nba:19»).
// tags: baja, duda, vuelve, sancion, rotacion, alineacion, entrenador
// La noticia en la que se basa algo (una baja, una recomendación). seen_at: cuándo la vio Sharpex
// Reajuste diario del modelo de baloncesto (server/services/bets/tuning.js). ll: pérdida logarítmica en los días de prueba con el peso
// de antes, el nuevo, la casa sola y el modelo solo
export interface ModelTuningRow {
  day: string; kind: string; prev: number; fit: number; w: number; applied: boolean; reason: string; nFit: number; nTest: number;
  ll: { prev: number | null; next: number | null; market: number | null; model: number | null };
}
// feed: las líneas de baloncesto guardadas por día de partido de las dos últimas semanas (de lo que aprende el reajuste)
// kind: player y team (baloncesto, generales), player:<mercado> y team:total | team:team_total (baloncesto, de un mercado con muestra
// propia), fb_match, fb_player, fb_corners y fb_teams (fútbol). markets y teamKinds: sólo los mercados con un peso propio aplicado
export interface ModelWeights {
  player: number; team: number; markets?: Record<string, number>; teamKinds?: Record<string, number>;
  football?: { match: number; player: number; corners: number; teams?: number };
  updated: string | null; history: ModelTuningRow[];
  // El foco de las recomendaciones de esta semana (src/lib/focus.ts, server/shared/focus.js)
  focus?: 'balanced' | 'hit' | 'value';
  feed?: { day: string; n: number; resolved: number }[]; feedFootball?: { day: string; n: number; resolved: number }[];
}
// Administración → Acierto del modelo → Vigilancia (server/services/bets/model-watch.js)
export interface ModelWatchCheck { id: string; level: 'warn' | 'bad'; group: string; title: string; body: string }
export interface ModelWatchGroup {
  group: string; name: string; n: number; matches: number; said: number | null; hit: number | null; z: number | null;
  vsMarket: number | null; nMarket: number; clv: number | null; clvN: number; stuck: number; unknown7: number;
}
export interface ModelWatch { checks: ModelWatchCheck[]; groups: ModelWatchGroup[]; lastTuning: string | null; at: string }
export interface NewsBasis { title: string; source: string; url: string; published: string; seen_at: string }
// Lo que dice una noticia de un jugador (shared/news.js, playerStatuses)
export type PlayerNewsStatus = 'out' | 'doubt' | 'injured' | 'suspended' | 'back';
// past: lo decía de un partido que su equipo ya ha jugado (freshOuts del servidor): no vale para el siguiente
export interface PlayerNews { name: string; team: string; status: PlayerNewsStatus; past?: boolean }
export interface NewsItem {
  id: string; source: string; url: string; title: string; summary: string; published: string; seen_at: string;
  teams: string[]; players: string[]; tags: string[]; outs: PlayerNews[];
}
export interface FootballLeague { id: FootballLeagueId; name: string; country: string; logo: string }
// form: últimos resultados (G, E o P); record: ganados-empatados-perdidos en la competición; color y alt: los del equipo, sin #
export interface FootballTeam {
  id: string; name: string; short: string; abbr: string; logo: string; color: string | null; alt: string | null;
  score: number | null; winner: boolean; form: string; record: string; alts: string[];
  pens?: number | null; // los goles de la tanda de penaltis
}
export type FootballEventKind = 'goal' | 'penalty' | 'owngoal' | 'missed' | 'yellow' | 'red' | 'sub';
// other: en los goles, quien da la asistencia; en los cambios, el que sale
export interface FootballEvent { kind: FootballEventKind; minute: string; team: string; player: string; other?: string }
export interface FootballMatch {
  id: string; league: FootballLeagueId; leagueName: string; date: string; state: 'pre' | 'in' | 'post'; status: string; off: boolean;
  stage: string; venue: string; city: string; neutral?: boolean; home: FootballTeam; away: FootballTeam; incidents: FootballEvent[];
}
export interface FootballPlayer { id: string; name: string; number: string; pos: string; starter: boolean; subIn: boolean; subOut: boolean; place: number | null }
export interface FootballLineup { team: string; formation: string; players: FootballPlayer[] }
export interface FootballPastGame { id: string; date: string; result: 'G' | 'E' | 'P' | ''; score: string; home: boolean; league: string; opponent: { id: string; name: string; logo: string }; team?: string }
// Un tiro: x de 0 a 100 hacia la portería rival (100 es su línea de gol), y de 0 a 100 a lo ancho (lo bajo es la derecha
// del que tira); x2/y2, hasta dónde llegó. kind: gol, parado (a puerta), fuera o bloqueado
export interface FootballShot {
  kind: 'goal' | 'saved' | 'off' | 'blocked'; team: string; player: string; minute: string; header: boolean; penalty: boolean;
  x: number; y: number; x2: number | null; y2: number | null;
}
export interface FootballDetail {
  match: FootballMatch; timeline: FootballEvent[]; stats: Record<string, Record<string, number | null>>; lineups: FootballLineup[]; shots: FootballShot[];
  form: Record<string, FootballPastGame[]>; h2h: FootballPastGame[]; attendance: number | null; hasStandings: boolean;
  firstLeg?: [number, number] | null; ranks?: Record<string, number>; // la ida, con el local de este partido primero, y el puesto de cada equipo
}
export interface FootballStandingRow {
  rank: number | null; team: { id: string; name: string; abbr: string; logo: string }; played: number; won: number; drawn: number; lost: number;
  gf: number; ga: number; gd: number; points: number; zone: { color: string; text: string } | null;
}
export interface FootballGroup { name: string; rows: FootballStandingRow[] }
// Estadísticas de la temporada (server/services/football/season.js): sumas de los partidos terminados. games: partidos con datos;
// missing: los que faltan por traer de ESPN (se completan solos). Los córneres sólo por equipo: ESPN no los da por jugador
export interface FootballSeasonTeam {
  id: string; name: string; logo: string; games: number; cornersFor: number; cornersAgainst: number; shots: number; shotsOnTarget: number;
  shotsAgainst: number; yellow: number; yellowAgainst: number; red: number; fouls: number;
  log: number[][]; // cada partido, del más antiguo al último: [córneres a favor, en contra, tarjetas suyas, del rival, remates]
}
export interface FootballSeasonPlayer {
  id: string; name: string; team: string; games: number; starts: number; shots: number; shotsOnTarget: number; goals: number; assists: number;
  fouls: number; fouled: number; yellow: number; red: number;
  log: number[][]; // cada partido, del más antiguo al último: [remates, a puerta, faltas hechas, faltas recibidas, tarjetas]
}
export interface FootballSeasonStats { season: string; games: number; missing: number; teams: FootballSeasonTeam[]; players: FootballSeasonPlayer[] }

// ---------- Tenis (servicio tennis: ESPN, ATP y WTA individuales) ----------
export type Tour = 'atp' | 'wta';
export interface TennisPlayer {
  id: string; name: string; short: string; flag: string; country: string; seed: number | null; rank: number | null;
  sets: number[]; setWins: boolean[]; tiebreaks: (number | null)[]; winner: boolean; alt: string[];
  entry?: string | null; // Challenger: cómo entró al cuadro, de ProTennisLive ('PR' ranking protegido, 'WC', 'Q'…)
  // Dobles: el lado es una pareja (name "Orlando Luz / Rafael Matos", short "Luz / Matos") y aquí van sus dos jugadores
  players?: { name: string; short: string; flag: string; country: string }[];
}
// Estadísticas de un jugador en un partido (server/services/tennis/matchstats.js); null si la fuente no lo da
export interface TennisStatSide {
  aces: number | null; df: number | null; servePts: number | null; firstIn: number | null; firstWon: number | null; secondWon: number | null;
  bpConv: number | null; bpChances: number | null; bpSaved: number | null; bpFaced: number | null; serveGames: number | null; totalPts: number | null;
}
export interface TennisMatchStats {
  source: string; live: boolean; minutes?: number | null;
  total: { a: TennisStatSide; b: TennisStatSide } | null;
  sets: { n: number; time: string | null; a: TennisStatSide; b: TennisStatSide }[];
}
export interface TennisMatch {
  id: string; tour: Tour; tournament: string; tournamentId: string; major: boolean; date: string; state: 'pre' | 'in' | 'post';
  status: string; round: string; court: string; city: string; bestOf: number; note: string; a: TennisPlayer; b: TennisPlayer;
  points?: TennisPoints | null; // sólo en juego, si cuadra con los juegos de ESPN
  level?: 'challenger'; // ATP Challenger (LiveScore): el ganador lo recomienda su motor; sets, juegos y hándicap, el modelo de tenis
  fixed?: string; // el rival de ESPN no cuadraba con LiveScore y se ha cambiado (checkRivals en el servicio): qué daba cada uno
  // Dobles (server/services/tennis/doubles.js, id "dbl:…"): sin modelo, recomendaciones ni fichas, y sus cuotas sólo se leen a mano.
  // mtb: el tercer set es un super tie-break (llega como un set 1-0 con los puntos en tiebreaks)
  doubles?: true; mtb?: true;
}
// Puntos del juego en curso: "15", "40", "AD"; en el tie-break, los que lleven. at: cuándo cambiaron por última vez (ms); source: de dónde salen
export interface TennisPoints { a: string; b: string; server: 'a' | 'b' | null; tiebreak: boolean; at: number; source: string }
// Ranking de Tenis → Jugadores hasta el 1000 (server/services/tennis/ranking.js). approx: del 151 de la ATP en adelante, el puesto de
// su último partido (el día del torneo); previous null si no se sabe. profile: con qué ficha se abre (null: sin ficha). clave y photo:
// su foto (tennis/fotos.js); photoFrom 'subida' si la subió un administrador
export interface TennisRank {
  rank: number; previous: number | null; points: number; trend: string; id: string; name: string; short: string; flag: string; country: string;
  approx?: string; profile?: 'atp' | 'wta' | 'challenger' | null; clave?: string; photo?: string | null; photoFrom?: 'subida' | 'sofascore' | 'espn' | null;
}
export interface TennisPhotoResult { clave: string; photo: string | null; photoFrom: 'subida' | 'sofascore' | null }
// equipos: los de fútbol que se reconocieron en la página. yaEstaban: emparejados que no se bajan (ya tenían esa foto, o se quitó o se
// subió otra); nuevos: los que se ponen a la cola; segundos: lo que tardan; espera: lo que falta para que empiecen (la cola de antes)
export interface SofascoreImport {
  recibidos: number; emparejados: number; sinEmparejar: number; ejemplosSinEmparejar: string[]; segundos: number; equipos?: string[];
  yaEstaban?: number; nuevos?: number; espera?: number;
}
// enCola: tandas pegadas que esperan detrás de la que se descarga
export interface SofascoreStatus { activa: boolean; total: number; hechas: number; guardadas: number; sinFoto: number; errores: number; enCola?: number; empezada: string | null; acabada: string | null }
// Las fotos de SofaScore guardadas de fútbol o MMA, para revisarlas (las 60 más nuevas, o las que buscas)
export interface SofascoreFotos { total: number; fotos: { id: string; nombre: string; equipo: string; url: string }[] }

// Recomendaciones de un partido (modelo + cuotas). p, pModel y pMarket van de 0 a 1; ev es el valor esperado por unidad
export interface TennisPick {
  id: string; title: string; market: string; selection: string; family: string; side: 'a' | 'b' | null; who?: 'a' | 'b' | null; book: string; price: number; prices: Record<string, number>;
  p: number; pModel: number; pMarket: number; fair: number; ev: number; rel: Reliability; why: string;
  story?: string; // la explicación larga: cómo llegan, superficie, cara a cara y lo que dice el modelo (picks.js, storyOf)
}
// Cómo llega un jugador a un partido, de TennisMyLife (picks.js, formOf). prevHours: horas en pista de su torneo anterior, de las
// dos últimas semanas (en el histórico, haber jugado mucho es estar en forma, no cansancio)
export interface TennisForm {
  last10: { won: number; lost: number }; streak: { win: boolean; n: number } | null; weeks4: { won: number; lost: number };
  matches14: number; hours14: number; prevHours: number; surface: { won: number; lost: number } | null; gamesAvg: number | null; acesAvg: number | null;
}
export interface TennisFormContext { a: TennisForm; b: TennisForm; h2h: { a: number; b: number }; surface: TennisSurface | null }
// Un partido de un tenista en TennisMyLife (GET /api/tennis/gamelog), desde su lado. date: el lunes de la semana del torneo (no da
// el día). Las estadísticas de saque son null si el partido no las tiene; breaks: los que hizo él
export interface TennisLogMatch {
  id: string; date: string; tournament: string; surface: TennisSurface | null; level: string; round: string; bestOf: number;
  opp: string; oppRank: number | null; win: boolean; score: string; retired: boolean; minutes: number | null;
  gamesWon: number; gamesLost: number; setsWon: number; setsLost: number; tbWon: number; tbLost: number;
  aces: number | null; df: number | null; svpt: number | null; firstIn: number | null; firstWon: number | null; secondWon: number | null; svGms: number | null;
  bpFaced: number | null; bpSaved: number | null; breaks: number | null; oppAces: number | null;
}
export interface TennisGamelog { source: string; updated: string | null; found: boolean; matches: TennisLogMatch[] }
// Los mercados del perfil del tenista (pestaña Líneas): sus juegos, los del partido, su hándicap, sus aces, sus sets y sus dobles
// faltas (de estas sólo el histórico: ni el modelo ni las casas)
export type TennisLineMarket = 'games' | 'total' | 'spread' | 'aces' | 'sets' | 'df';
export type TennisModelMarket = Exclude<TennisLineMarket, 'df'>;
// Su próximo partido y lo que espera el modelo (GET /api/tennis/picks/player): next null si no juega en 7 días; ready false si ya
// ha empezado. ladders: la probabilidad de superar cada línea (en el hándicap, de cubrirlo); picks: sus líneas de las casas
export interface TennisPlayerLines {
  next: TennisMatch | null; side?: 'a' | 'b'; ready?: boolean; reason?: string;
  surface?: TennisSurface | null; bestOf?: number; withOdds?: boolean; oddsAge?: number | null; known?: boolean; pWin?: number; weight?: number;
  expected?: Record<TennisModelMarket, number>; ladders?: Record<TennisModelMarket, { line: number; p: number }[]>; picks?: TennisPick[]; warnings?: string[];
}
// summary: el partido según el modelo (pModel, pElo, pStats), las casas (pMarket) y la mezcla (pFinal), todo para el jugador a.
// picks: las líneas de las casas que el servicio no descarta; la interfaz las separa por riesgo (lib/tennis-picks.ts)
export interface TennisMatchPicks {
  context?: TennisFormContext;
  surface: TennisSurface | null; indoor: boolean; bestOf: number; oddsAge: number;
  summary: { pModel: number; pElo: number; pStats: number; pMarket: number | null; pFinal: number; expectedGames: number; holdA: number; holdB: number; weight: number };
  picks: TennisPick[]; considered: number; warnings: string[];
  // La más fiable, las fáciles y las complicadas según el servicio: son las que se registran para medir el acierto (lib/predictions.ts)
  top: TennisPick | null; easy: TennisPick[]; hard: TennisPick[];
}
// Recomendaciones de fútbol (server/services/football/picks.js): las mismas piezas que las de tenis. who: de qué equipo es la
// línea (goles de un equipo) o a quién favorece
export type FootballPick = TennisPick & { who?: 'a' | 'b' | null };
export interface FootballPicks {
  ready: boolean; reason?: 'started' | 'finished' | 'noodds' | 'nomodel'; oddsAge?: number;
  match?: { home: number; draw: number; away: number; pMarketHome: number | null; goalsHome: number; goalsAway: number; weight: number; fav: 'a' | 'b'; pFav: number };
  all?: FootballPick[]; top?: FootballPick | null; easy?: FootballPick[]; mid?: FootballPick[]; hard?: FootballPick[]; considered?: number; warnings?: string[];
  // Cómo están los jugadores según las noticias de las últimas 48 h; removed: se han quitado sus líneas (no juega o sancionado)
  basis?: (PlayerNews & { removed: boolean; news: NewsBasis })[];
}

// ---------- MMA (servicio mma: UFC y PFL de ESPN, WOW de wowmma.com) ----------
export type MmaOrg = 'ufc' | 'pfl' | 'wow';
// a: esquina roja (el primero del cartel); b: esquina azul. age, weightKg y heightM sólo los da WOW
export interface MmaFighter {
  id: string; name: string; short: string; country: string; flag: string; record: string; photo: string; alt: string[];
  age?: number | null; weightKg?: number | null; heightM?: number | null;
}
export type MmaMethod = 'ko' | 'sub' | 'dec' | 'other' | '';
export interface MmaResult { winner: 'a' | 'b' | null; method: MmaMethod; round: number | null; time: string; draw: boolean; noContest: boolean }
export interface MmaFight {
  id: string; org: MmaOrg; orgName: string; event: string; eventId: string; date: string; state: 'pre' | 'in' | 'post'; status: string;
  weightClass: string; title: boolean; rounds: number; cardPos: number; venue: string; city: string; cancelled?: boolean;
  a: MmaFighter; b: MmaFighter; result?: MmaResult;
}
// Una cartelera (GET /api/mma/cards): day es el de su combate principal; first y last, la hora del primer y el último combate
export interface MmaCard {
  key: string; org: MmaOrg; orgName: string; event: string; day: string; first: string; last: string; count: number; live: number; done: number;
}
export interface MmaHistoryRow { id: string; date: string; org: MmaOrg; event: string; opponent: { id: string; name: string }; result: 'G' | 'P' | 'E' | 'N'; method: MmaMethod; round: number | null; time: string }
// Ficha de un luchador de ESPN (GET /api/mma/profile): medidas en métrico, KO y sumisiones ganados y estilo. null: ESPN no lo da
export interface MmaProfile {
  age: number | null; heightCm: number | null; reachCm: number | null; weightKg: number | null; stance: string; country: string;
  wins: number | null; losses: number | null; draws: number | null; kos: number | null; subs: number | null; decisions: number | null; titleWins: number | null;
  strikesPerMin: number | null; strikeAccuracy: number | null; takedownAvg: number | null; submissionAvg: number | null;
}
// Ranking por Elo del modelo (no es el oficial de ninguna organización): luchadores activos con al menos 5 combates
export interface MmaRank { id: string; rank: number; name: string; record: string; org: MmaOrg; photo?: string; elo: number; fights: number; lastDate: string }
export interface MmaFighterCard {
  id: string; name: string; record: string; rating: { elo: number; fights: number; lastDate: string } | null;
  photo?: string; // la de SofaScore (/api/mma/foto/…), la de wowmma.com o vacía (la de ESPN sale del id)
  stats: { fights: number; wins: number; losses: number; streak: number; methods: { ko: number; sub: number; dec: number } | null };
  history: MmaHistoryRow[];
}
// Recomendaciones (server/services/mma/picks.js): las mismas piezas que las de tenis y fútbol
export type MmaPick = TennisPick & { who?: 'a' | 'b' | null };
export interface MmaPred { pA: number; pB: number; method: { ko: number; sub: number; dec: number }; goesDistance: number; reliability: 'alta' | 'media' | 'baja' }
export interface MmaPicks {
  ready: boolean; reason?: 'started' | 'finished' | 'noodds'; pred?: MmaPred;
  match?: { pModel: number; pMarket: number | null; pFinal: number; weight: number };
  all?: MmaPick[]; top?: MmaPick | null; easy?: MmaPick[]; mid?: MmaPick[]; hard?: MmaPick[]; considered?: number; warnings?: string[];
}
// Una línea del escáner: el combate y lo que el modelo calcula de ella
export interface MmaLineRow { id: string; org: MmaOrg; orgName: string; date: string; a: MmaFighter; b: MmaFighter; pick: MmaPick }
export interface MmaDayPick { id: string; org: MmaOrg; orgName: string; date: string; a: MmaFighter; b: MmaFighter; top: MmaPick | null; value: MmaPick | null; mid?: MmaPick | null; hard: MmaPick | null }
// Buscador (GET /api/search): partidos de ayer a dentro de una semana y competiciones de los cuatro deportes. team: encaja por
// equipo o jugador (no sólo por la competición). event: en LoL, el partido entero para abrirlo
export interface SearchMatch {
  sport: Sport; id: string; home: string; away: string; league: string; stage: string; date: string; state: 'pre' | 'in' | 'post';
  // player: en baloncesto y fútbol, el jugador de uno de los dos equipos por el que se ha encontrado
  status: string; score: string | null; team: boolean; player?: string; event?: MatchEvent;
}
export interface SearchCompetition { sport: Sport; id: string; name: string; sub: string; next: string | null }
export interface SearchResults { matches: SearchMatch[]; competitions: SearchCompetition[] }
// top: la más fiable del partido, que puede pagar poco (valor negativo); value: la mejor con valor positivo, para «Recomendaciones del día»
export interface FootballDayPick { id: string; league: FootballLeagueId; leagueName: string; date: string; home: FootballTeam; away: FootballTeam; top: FootballPick | null; value: FootballPick | null; mid?: FootballPick | null; hard: FootballPick | null }
// Una línea del escáner: el partido y lo que el modelo calcula de ella
export interface FootballLineRow { id: string; league: FootballLeagueId; leagueName: string; date: string; home: FootballTeam; away: FootballTeam; pick: FootballPick }
export type TennisPicks = ({ ready: true } & TennisMatchPicks) | { ready: false; reason: 'started' | 'finished' | 'noodds' };
// Las recomendaciones de los partidos de un día (day, en hora de España) y los que todavía no tienen cuotas
export interface TennisBoardMatch extends TennisMatchPicks { m: TennisMatch; day: string }
export interface TennisBoard { matches: TennisBoardMatch[]; noOdds: { id: string; date: string; a: string; b: string }[] }

// Recomendaciones de los Challenger (servicio challenger, fase 3 del motor: server/sharpex-tenis/src/picks.js). En cada partido,
// las probabilidades son del jugador a; en cada pick, de su jugador. tipo 'probabilidad': alta probabilidad, sin ventaja sobre la
// casa; 'valor': valor esperado mínimo por tramo, que no se enseña mientras valorVisible sea false (se registra para medirlo)
export type ChallengerAviso = 'local' | 'pocos_datos' | 'datos_viejos' | 'ranking_protegido' | 'retirada_reciente' | 'tmo_reciente';
export interface ChallengerPick {
  tipo: 'valor' | 'probabilidad'; tramo: 'baja' | 'media' | 'alta'; lado: 'a' | 'b'; jugador: string; p: number; pModelo: number; pCasa: number;
  valor: number; cuota: number; casa: string; fiabilidad: number; avisos: ChallengerAviso[]; visible: boolean;
}
export interface ChallengerMatchPicks {
  id: string; fecha: string; torneo: string; ronda: string; a: string; b: string; superficie: TennisSurface; superficieConocida: boolean;
  partidosJugados: [number, number] | null; modelo: number | null; casa: number | null; final: number | null; fiabilidad: Reliability | null;
  factores: {
    weeks5: [number, number]; lastWeek: [number, number]; home: [number | null, number | null]; venue: string | null; stale: boolean;
    retire?: [number, number]; recentRet?: [boolean, boolean]; pr?: [boolean, boolean];
  } | null;
  // quien: de qué jugador es cada aviso; retirada: probabilidad de que se retire cada uno (fase 4); entradas: cómo entró cada uno al cuadro
  avisos: ChallengerAviso[]; quien?: Partial<Record<ChallengerAviso, ('a' | 'b')[]>>; retirada?: { a: number; b: number; total: number };
  entradas?: [string | null, string | null]; descartado: 'sin_modelo' | 'sin_cuotas' | 'pocos_datos' | 'discrepancia' | 'ninguna' | null; picks: ChallengerPick[];
}
export interface ChallengerDay { fecha: string; peso: number; valorVisible: boolean; modelo: { ultimoPartido: string | null }; partidos: ChallengerMatchPicks[] }

// Ficha de un tenista: datos personales, balance y últimos resultados
// El circuito de la ficha de un jugador: los de los Challenger no la tienen en ESPN y salen de TennisMyLife, con su nombre como id
export type SheetTour = Tour | 'challenger';
export interface TennisRecord { won: number; lost: number; titles: number; doublesTitles: number; prize: number }
export interface TennisResult {
  id: string; date: string; tournament: string; major: boolean; round: string; city: string; win: boolean; score: string; note: string;
  sets: number; games: number; opponent: { id: string; name: string; flag: string; rank: number | null };
  // La superficie del torneo (null si no se sabe) y, en los de TennisMyLife, su nivel ('C' Challenger, 'A' ATP, 'G' Grand Slam…)
  surface?: TennisSurface | null; level?: string;
}
export interface TennisProfile {
  id: string; tour: SheetTour; name: string; photo: string; photoFrom: string; flag: string; country: string; rank: number | null; previous: number | null; points: number | null;
  age: number | null; birthDate: string | null; birthPlace: string; height: string; weight: string; hand: string; years: number | null; debut: number | null; active: boolean;
  year: number; season: TennisRecord | null; lastSeason: TennisRecord | null; career: TennisRecord | null; matches: TennisResult[];
}

// Estadísticas de juego (TennisMyLife): los porcentajes van de 0 a 1 y son null si no hay datos
export type TennisSurface = 'Hard' | 'Clay' | 'Grass';
export interface TennisStatBlock {
  matches: number; won: number; lost: number; winPct: number | null; statMatches: number;
  gamesWon: number; gamesLost: number; gamesPct: number | null; gamesPerMatch: number | null; gamesWonPerMatch: number | null; gamesLostPerMatch: number | null;
  setsWon: number; setsLost: number; setsPct: number | null; tbWon: number; tbLost: number; tbPct: number | null; minutesPerMatch: number | null;
  aces: number; df: number; acesPerMatch: number | null; dfPerMatch: number | null; acePct: number | null; dfPct: number | null;
  firstInPct: number | null; firstWonPct: number | null; secondWonPct: number | null; servePtsPct: number | null; holdPct: number | null; bpSavedPct: number | null; bpFacedPerMatch: number | null;
  acesAgainstPerMatch: number | null; ret1Pct: number | null; ret2Pct: number | null; retPtsPct: number | null; breakPct: number | null; bpConvPct: number | null; bpChancesPerMatch: number | null; totalPtsPct: number | null;
}
export interface TennisWinLoss { won: number; lost: number; winPct: number | null }
export interface TennisStatPeriod {
  key: string; label: string; total: TennisStatBlock; surfaces: Record<TennisSurface, TennisStatBlock>; tour: Record<TennisSurface | 'all', TennisStatBlock>; best: TennisSurface | null; worst: TennisSurface | null;
  vs: { top10: TennisWinLoss; top11to50: TennisWinLoss; rest: TennisWinLoss }; levels: { grandSlam: TennisWinLoss; masters: TennisWinLoss; others: TennisWinLoss; challenger?: TennisWinLoss };
}
export interface TennisStats { source: string; updated: string | null; minSurface: number; found: boolean; periods: TennisStatPeriod[] }

// ---------- Baloncesto (servicio basket: ESPN para NBA/WNBA, API de la Euroliga para Euroliga/EuroCup) ----------
export type BasketLeagueId = 'nba' | 'wnba' | 'euroleague' | 'eurocup' | 'nbl';
export interface BasketLeague { id: BasketLeagueId; name: string; country: string; logo: string }
export interface BasketSide { id: string; abbr: string; name: string; logo: string; score: string | null; record: string; alt?: string[] }
// Los colores de un equipo ya elegidos (lib/nba-colors.ts)
export interface TeamKit { base: string; lights: [string, string]; strip: [string, string, string]; second: string; alt: string }
export interface BasketGame {
  id: string; league: BasketLeagueId; date: string; tip?: string; /* NBA: la hora del salto inicial, 10 min después (tipOf) */ state: 'pre' | 'in' | 'post'; status: string; clock: string; round?: string;
  home: BasketSide; away: BasketSide;
  // NBA: partido de la NBA Cup (fase de grupos o eliminatoria) y pista neutral (sin ventaja de campo: Las Vegas, otros países)
  cup?: 'group' | 'ko'; neutral?: boolean;
  // Fase de la temporada (ESPN): temporada regular, playoffs, pretemporada o play-in
  phase?: 'reg' | 'post' | 'pre' | 'playin';
}
export interface BasketRosterPlayer { id: string; name: string; pos: string; jersey: string; headshot: string; injury: string | null }
// Clasificación y ficha de equipo
export interface BasketStanding {
  id: string; abbr: string; name: string; logo: string; pos: number; seed: number | null; w: number; l: number; pct: number; home: string; road: string; last: string;
  streak: string; pf: number | null; pa: number | null; diff: number | null; gb: string; form: string[];
}
export interface BasketGroup { name: string; teams: BasketStanding[] }
export interface BasketTeamSide { me: boolean; abbr: string; name: string; logo: string; score: string | null; winner: boolean }
export interface BasketTeamGame { id: string; date: string; tip?: string; state: string; home: boolean; us: BasketTeamSide; them: BasketTeamSide }
export interface BasketTeamPlayer {
  id: string; name: string; pos: string; jersey: string; headshot: string; age: number | null; height: string; weight: string; from: string; years: number | null; salary: number | null;
  injury: string | null; injuryDetail: string; injuryReturn: string | null; avg: { pts?: number; reb?: number; ast?: number; min?: number } | null;
}
export interface BasketTeamInfo {
  id: string; league: BasketLeagueId; name: string; abbr: string; logo: string; color: string; coach: string; venue: string; capacity: number | null; city: string; country: string;
  president: string; website: string; division: string; group: string; standing: BasketStanding | null; stats: { label: string; value: string; group?: string }[];
  leaders: { label: string; players: { id: string; name: string; value: string }[] }[]; results: BasketTeamGame[]; upcoming: BasketTeamGame[]; roster: BasketTeamPlayer[];
}
// Colores de un equipo ("#552583"); alt puede faltar
export interface BasketTeamColor { color: string; alt: string | null; kit?: TeamKit }
// news: la noticia en la que se basa una baja que todavía no da ESPN (/api/basket/injuries la añade si la prensa dice que no juega)
export interface BasketInjury { playerId: string | null; name: string; teamId: string; team: string; status: string; detail: string; returnDate: string | null; news?: NewsBasis }
export interface BasketPlayerHit { id: string; league: BasketLeagueId; name: string; team: string; teamId?: string; pos: string; headshot: string }
// Un partido de un jugador (lo más reciente primero en BasketGamelog.games)
export interface BasketLogGame {
  id: string; date: string; season: number; type: 'reg' | 'post' | 'pre'; home: boolean | null; opp: string;
  team: string | null; teamId: string | null; result: string; score: string;
  min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fg3m: number;
  cup?: 'group' | 'ko'; // NBA Cup: fase de grupos o eliminatoria (de eventNote de ESPN; los registros guardados antes no lo llevan)
}
export interface BasketGamelog { currentSeason: number; games: BasketLogGame[] }
// Un partido reciente de su equipo que no jugó, con el motivo (sólo NBA y WNBA)
// Descanso de un equipo antes de un partido: noches libres desde el anterior (0 = B2B), partidos en las 4 últimas noches
export interface BasketRest { teamId: string; days: number | null; b2b: boolean; in4: number; prev: { date: string; opp: string; home: boolean } | null; nextB2b: boolean }
export interface BasketAbsence { id: string; date: string; home: boolean; opp: string; reason: string }
// Plantilla con los partidos de cada jugador (escáner de líneas)
export interface BasketTeamLogs { currentSeason: number; players: (BasketRosterPlayer & { games: BasketLogGame[] })[] }
// Partidos terminados de una liga con sus parciales (q: un valor por cuarto y prórroga), de más reciente a más antiguo
export interface BasketPointSide { id: string; pts: number; q: number[] }
export interface BasketPointGame { id: string; date: string; season: number; type: 'reg' | 'post'; home: BasketPointSide; away: BasketPointSide }
export interface BasketLeagueGames { currentSeason: number; teams: Record<string, { abbr: string; name: string; logo: string }>; games: BasketPointGame[] }
// Cómo fue un partido: el marcador tras cada canasta (t: minutos jugados; a: visitante, b: local)
export interface FlowPoint { t: number; a: number; b: number; per: number }
export interface BasketFlow { periodLen: number; points: FlowPoint[] }
// Un partido acabado de un equipo de fútbol, con sus goles primero
export interface FootballTeamGame { id: string; date: string; home: boolean; gf: number; ga: number; opp: { id: string; name: string; logo: string }; league: string }
// Estadísticas de un partido: por equipo, puntos por cuarto, jugadores y totales; series = enfrentamientos de la temporada
// oreb/dreb: rebotes ofensivos y defensivos; pf: faltas personales
export interface BoxLine { min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fg: string; fg3: string; ft: string; pm: string; oreb?: number; dreb?: number; pf?: number }
// El partido de un jugador por cuartos (de las jugadas de ESPN) y sus tiros. x, y: pies desde el aro (x a lo ancho, 0 en el
// centro; y hacia el medio campo). period 0 = todo el partido. available: false si la fuente no da jugada a jugada (Euroliga)
export interface BasketShot { period: number; clock: string; x: number; y: number; made: boolean; value: 2 | 3; text: string }
export interface BasketPlayerGame {
  available: boolean; periods: number[];
  byPeriod: Record<string, { pts: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; oreb: number; dreb: number; ast: number; stl: number; blk: number; tov: number; pf: number }>;
  shots: BasketShot[];
}
export interface BoxTeam { id: string; name: string; abbr: string; logo: string; side: 'home' | 'away'; periods: number[]; players: (BoxLine & { id: string; name: string; starter: boolean })[]; out?: { id: string; name: string; reason: string }[]; totals: BoxLine }
// at: cuándo se leyó de la fuente; status y score: el reloj y el marcador de esa misma lectura; flow: null si la liga no da jugadas (Euroliga)
export interface BasketBox {
  teams: BoxTeam[]; series: { date: string; status: string; score: { abbr: string; score: string; winner: boolean }[] }[];
  at: number; status: string; score: { a: number | null; b: number | null }; flow: BasketFlow | null;
}

// google: tiene Google vinculado (googleEmail, su correo); hasPassword: también puede entrar con contraseña
// Panel de administración (docs/superpowers/specs/2026-11-18-panel-admin-design.md): cuentas y registros, sólo para administradores
export interface AdminUser { id: string; username: string; isAdmin: boolean; suspended: boolean; createdAt: string; lastSeenAt: string | null; hasPassword: boolean; googleEmail: string | null; bets: number; sessions: number }
export interface AdminLogRow { id: string; at: string; adminId: string | null; adminName: string; action: string; targetId: string | null; targetName: string | null; detail: Record<string, unknown> }
export type AuthEventKind = 'login_ok' | 'login_fail' | 'register' | 'register_blocked';
export interface AuthEventRow { id: string; at: string; kind: AuthEventKind; userId: string | null; username: string | null; ip: string | null }

// Canal de Telegram (server/services/bets/canal): bandeja de los pronósticos que los administradores marcan en el cupón y registro
// de lo publicado
export type CanalKind = 'buenos_dias' | 'pronostico' | 'resultado' | 'resumen_dia' | 'resumen_semana' | 'resumen_mes' | 'manual';
export type CanalState = 'borrador' | 'publicado' | 'error' | 'descartado' | 'retirado';
// Un jugador o luchador de un pronóstico que sale sin foto: se le pone desde la bandeja (tour, sólo en tenis)
export interface CanalFalta { deporte: 'tennis' | 'basket' | 'mma'; nombre: string; tour?: Tour }
// por: quien la publicó, descartó o retiró; autor: de quién es la apuesta de un pronóstico
export interface CanalPost {
  id: string; kind: CanalKind; betId: string | null; state: CanalState; clave: string | null; texto: string; flyer: string | null; tarjeta: boolean;
  // stake: el de un pronóstico en unidades; stakeElegido: si lo eligió un administrador (si no, sale del importe entre su unidad)
  stake: number | null; stakeElegido: boolean;
  // autor: quien lo subió desde su cupón; copia: su apuesta está apuntada en la cuenta oficial (se borra si no se publica)
  messageIds: string[]; pruebas: boolean; error: string | null; por: string | null; autor: string | null; copia: boolean; faltan: CanalFalta[]; createdAt: string; publishedAt: string | null;
}
export interface CanalHorarios { buenosDias: string; resumenDia: string; resumenSemana: string; resumenMes: string }
// telegram: si están el token y el canal en el .env (nunca llegan aquí)
// oficial: la cuenta donde se apuntan las apuestas que se suben a Telegram (null: en la de quien la sube)
export interface CanalAjustes { oficial: string | null; oficialNombre: string | null; activo: boolean; pruebas: boolean; horarios: CanalHorarios; telegram: boolean }
export interface CanalPanel { ajustes: CanalAjustes; flyers: string[]; posts?: CanalPost[] }
// Cabecera de la pantalla Telegram: por publicar, publicadas en juego, el mes de lo publicado y las automáticas de hoy (pasada: ya es
// su hora; sin estado y pasada es que no salió)
export interface CanalAgenda { kind: CanalKind; hora: string; state: CanalState | null; pasada: boolean }
export interface CanalResumen {
  ajustes: CanalAjustes; pendientes: number; enJuego: number;
  mes: { picks: number; ganadas: number; perdidas: number; nulas: number; u: number; yield: number; acierto: number };
  agenda: CanalAgenda[];
}

export interface AuthUser { id: string; username: string; isAdmin: boolean; google?: boolean; googleEmail?: string | null; hasPassword?: boolean }

export interface Api {
  search(q: string): Promise<SearchResults>;
  auth: {
    me(): Promise<AuthUser | null>;
    // google: si está configurado «Continuar con Google» (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y PUBLIC_URL en el .env)
    config(): Promise<{ first: boolean; signupOpen: boolean; google?: boolean }>;
    login(username: string, password: string): Promise<AuthUser>;
    register(username: string, password: string): Promise<AuthUser>;
    logout(): Promise<void>;
    changePassword(current: string, next: string): Promise<void>;
  };
  // public: los comunes sin credenciales, para quien no ha entrado
  settings: { get(): Promise<Settings>; set(p: Partial<Settings>): Promise<Settings>; public(): Promise<Settings> };
  admin: {
    users(): Promise<AdminUser[]>;
    updateUser(id: string, patch: { username?: string; isAdmin?: boolean; suspended?: boolean }): Promise<AdminUser>;
    setPassword(id: string, password: string): Promise<{ ok: true }>;
    closeSessions(id: string): Promise<{ closed: number }>;
    deleteUser(id: string, confirm: string): Promise<{ ok: true }>;
    log(p?: { limit?: number; before?: string }): Promise<AdminLogRow[]>;
    authEvents(p?: { kind?: string; limit?: number; before?: string }): Promise<AuthEventRow[]>;
    // Acierto del modelo: las recomendaciones resueltas de todos los deportes
    predictions(): Promise<PredictionReport>;
    published(): Promise<PublishedReport>;
    // «Valorar una combinada»: enlazar una selección escrita a mano, guardar la valoración (sin quién la hizo) y si acierta al valorar
    comboLink(q: { text: string; match?: string; event?: string; date?: string }): Promise<{ event: string; league: string; market: string; selection: string; ref: BetRef }>;
    comboHelp(): Promise<ComboHelp>;
    comboTeach(q: { text?: string; sub?: string; near?: string | null; match: string; means?: string; written?: string }): Promise<ComboTaught>;
    comboLearned(): Promise<ComboLesson[]>;
    comboForget(id: number): Promise<{ ok: boolean }>;
    comboSave(c: ComboSave): Promise<{ id: number }>;
    comboReport(): Promise<ComboReport>;
    // Cupo de cada clave de OddsPapi (por los deportes que la usan, nunca la clave) y últimas lecturas de Bet365
    bet365(): Promise<Bet365Status>;
    canal: {
      panel(vista: 'bandeja' | 'registro' | 'ajustes'): Promise<CanalPanel>;
      resumen(): Promise<CanalResumen>;
      tarjeta(id: string): Promise<{ png: string }>;
      editar(id: string, patch: { texto?: string; stake?: number }): Promise<CanalPost>;
      publicar(id: string): Promise<CanalPost>;
      descartar(id: string): Promise<CanalPost>;
      retirar(id: string): Promise<CanalPost>;
      // La foto que le falta a un pronóstico de baloncesto o MMA (enlace de SofaScore o subida, data:image/jpeg) y lo rehace
      foto(id: string, p: { nombre: string; url?: string; image?: string }): Promise<CanalPost>;
      // Rehacer un pronóstico (tras poner la foto de un tenista por la API de tenis)
      rehacer(id: string): Promise<CanalPost>;
      manual(p: { texto: string; flyer?: string | null }): Promise<CanalPost>;
      ajustes(p: Partial<Omit<CanalAjustes, 'telegram' | 'oficialNombre'>>): Promise<CanalAjustes>;
      probar(): Promise<{ bot: string; chat: string; pruebas: boolean }>;
    };
    checks(): Promise<{ sure: CheckSummary; odd: CheckSummary }>;
    // Cómo están las fuentes de datos (bets/health.js)
    health(): Promise<SourcesHealth>;
    // Cuántas veces se abrió cada pantalla, los últimos días (bets/usage.js)
    usage(days: number): Promise<UsageReport>;
    // Lo que se está estropeando en el modelo (bets/model-watch.js)
    modelWatch(): Promise<ModelWatch>;
  };
  // Cuenta una pantalla abierta (anónimo: sólo se suma; src/lib/usage.ts)
  usage(screen: string, sport: string): Promise<{ ok: boolean }>;
  // Anuncios (cuenta de AdSense) y responsable de la web (aviso legal), del .env del servidor
  publicConfig(): Promise<PublicConfig>;
  bets: {
    // canal: subir su pronóstico a la bandeja del canal de Telegram (sólo cuenta si quien la guarda es administrador), con el stake
    // en unidades que se publica (stake), que no sale del importe
    list(): Promise<Bet[]>; save(b: BetDraft, o?: { canal?: boolean; stake?: number; personal?: boolean }): Promise<Bet>; delete(id: string): Promise<void>;
    // Mira ya los resultados de las pendientes (el servidor también lo hace solo cada 5 minutos)
    settle(): Promise<{ changed: number }>;
    // ¿Han empezado ya estos partidos? En el mismo orden
    started(list: Pick<BetQuote, 'sport' | 'match' | 'start'>[]): Promise<boolean[]>;
    export(): Promise<string | null>; import(): Promise<number>;
    // Recomendaciones del modelo, para medir si acierta (no son de ningún usuario)
    published(): Promise<PublishedHit>;
    recordPredictions(list: PredictionIn[]): Promise<{ saved: number }>;
    // Enviar una apuesta tuya a amigos (sin tu importe ni tus notas; ven cómo va)
    share(id: string, to: string[], note?: string): Promise<{ sent: number }>;
    // Leer la captura de un ticket de la casa (PNG/JPEG en data URL): borrador enlazado a su partido, sin guardar (server/services/bets/scan.js)
    scan(image: string): Promise<TicketScan>;
    // Cuánto pesa hoy el modelo de baloncesto frente a la casa (reajuste diario con los resultados) y los últimos intentos
    modelWeights(): Promise<ModelWeights>;
    // ¿Entiende la app el mercado escrito? (fútbol, tenis y MMA; null si aún no hay partido o mercado). market: cómo lo entiende
    understand(q: { sport: Sport; event: string; market: string; selection: string }): Promise<{ known: boolean; market: string | null } | null>;
  };
  // El ranking de apostadores y los perfiles públicos: se ven sin cuenta
  ranking: {
    list(period: RankingPeriod, sort: RankingSort): Promise<RankingList>;
    profile(username: string): Promise<PublicProfile>;
  };
  friends: {
    list(): Promise<FriendsList>;
    request(username: string): Promise<{ username: string; status: 'pending' | 'accepted' }>;
    accept(id: string): Promise<FriendsList>;
    remove(id: string): Promise<FriendsList>;
    chat(id: string): Promise<{ items: ChatItem[] }>;
    send(id: string, text: string): Promise<ChatItem>;
  };
  alerts: {
    list(): Promise<AlertsList>;
    read(ids?: string[]): Promise<{ ok: boolean }>;
    prefs(): Promise<OddsAlertPrefs>;
    setPrefs(p: OddsAlertPrefs): Promise<OddsAlertPrefs>;
    watch(list: OddsWatch[]): Promise<{ n: number }>;
    subscribe(subscription: PushSubscriptionJSON): Promise<{ ok: boolean }>;
    unsubscribe(endpoint: string): Promise<{ ok: boolean }>;
    // Un aviso de prueba sólo a este dispositivo: lo que dijo su servicio de push (missing: el servidor no lo tiene apuntado)
    testPush(endpoint: string): Promise<PushTestResult>;
  };
  shared: {
    inbox(): Promise<{ unseen: number; list: SharedBet[] }>;
    seen(): Promise<{ ok: boolean }>;
    copied(id: string): Promise<{ ok: boolean }>;
    hide(id: string): Promise<{ ok: boolean }>;
  };
  esports: {
    leagues(game?: EsportGame): Promise<League[]>;
    schedule(o: { leagueIds?: string[]; pageToken?: string | null; game?: EsportGame }): Promise<Schedule>;
    live(game?: EsportGame): Promise<MatchEvent[]>;
    eventDetails(id: string): Promise<EventDetails | null>;
    liveWindow(gameId: string): Promise<LiveWindow | null>;
    // Fotos de jugadores (las de lolesports) por su nombre: { nombre: url o null }
    playerPhotos(names: string[]): Promise<Record<string, string | null>>;
  };
  stats: {
    searchPlayers(q: string): Promise<PlayerHit[]>;
    searchTeams(q: string): Promise<TeamHit[]>;
    resolveTeam(name: string, code?: string): Promise<string>;
    playerGames(page: string): Promise<PlayerGame[]>;
    teamGames(team: string): Promise<TeamGame[]>;
    teamRoster(team: string): Promise<RosterPlayer[]>;
    teamForm(name: string, code?: string): Promise<TeamForm>;
  };
  odds: {
    // quiet: sólo leer, sin apuntarlo como el último partido abierto (el marcador lo usa para repartir sus capturas)
    match(m: { a: TeamRef; b: TeamRef; start?: string; sport?: Sport; league?: string; event?: string; game?: Exclude<EsportGame, 'lol'> }, opts?: { quiet?: boolean }): Promise<MatchOdds>;
    board(events: { id: string; a: TeamRef; b: TeamRef; start: string; game?: Exclude<EsportGame, 'lol'> }[], first?: 'winamax'): Promise<Record<string, { a: number; b: number; x?: number }>>; // x: empate (fútbol). first: las de esa casa y, si no las tiene, las de otra
    // focus: la clave del mercado que interesa; el lector sólo lee sus pestañas de Betway (más rápido). Sin ella, todo el partido
    auto(m: { a: TeamRef; b: TeamRef; start?: string; sport?: Sport; league?: string; event?: string; game?: Exclude<EsportGame, 'lol'> }, focus?: string, inPlay?: boolean): Promise<AutoJob>; // inPlay: el partido está en juego
    job(id: string): Promise<AutoJob>; // cómo va una lectura
    autoStatus(): Promise<AutoStatus>;
    // Cuotas del partido que han cambiado en las últimas 24 h: de cada una, el precio de antes y el de ahora (odds.price_history)
    history(m: { a: TeamRef; b: TeamRef; start?: string; sport?: Sport; league?: string; game?: Exclude<EsportGame, 'lol'> }): Promise<PriceHistoryRow[]>;
    // Surebets entre Winamax, Betway y Bet365 con las cuotas ya leídas (pide cuenta)
    surebets(force?: boolean): Promise<SurebetScan>; // force: sin la caché de 2 min del servidor
    oddLines(): Promise<OddLineScan>;
    check(c: OddsCheck): Promise<{ ok: boolean }>; // sólo administradores
    bet365(force?: boolean): Promise<Bet365EdgeScan>; // «Bet365 paga más» (server/services/odds/bet365-edges.js)
  };
  football: {
    leagues(): Promise<FootballLeague[]>;
    games(date: string): Promise<FootballMatch[]>;
    days(from: string, n: number): Promise<Record<string, { total: number; live: number }>>;
    live(): Promise<FootballMatch[]>;
    match(id: string): Promise<FootballDetail>;
    // Noticias de los dos equipos (ids de ESPN) de los últimos días, lo más nuevo primero
    news(teams: string[]): Promise<NewsItem[]>;
    // Estadísticas de un jugador en un partido (API core de ESPN), { nombre de ESPN: valor }
    playerStats(match: string, team: string, player: string): Promise<Record<string, number>>;
    // Foto del jugador: la de SofaScore o la de ESPN; url vacía si no hay
    photo(id: string, name: string, team: string): Promise<{ url: string; from: string }>;
    // Las de una alineación entera: null en las que aún se están buscando (hay que volver a preguntar)
    photos(players: { id: string; name: string; team: string }[]): Promise<Record<string, { url: string; from: string } | null>>;
    // Últimos partidos acabados de un equipo (todas las competiciones)
    teamGames(teamId: string): Promise<FootballTeamGame[]>;
    standings(league: FootballLeagueId): Promise<FootballGroup[]>;
    seasonStats(league: FootballLeagueId): Promise<FootballSeasonStats>;
    picks(date: string, id: string): Promise<FootballPicks>;
    // «Jugadores: remates y faltas» del partido (server/services/football/props.js)
    players(date: string, id: string): Promise<FootballProps>;
    teamLines(date: string, id: string): Promise<FootballTeamBoard>;
    picksDay(date: string, book?: string): Promise<FootballDayPick[]>;
    picksLines(date: string, book?: string, all?: boolean): Promise<FootballLineRow[]>; // all: también las que el escáner deja fuera
    picksPrice(legs: TicketLeg[]): Promise<FootballLineRow[]>; // las de esos partidos, con la cuota del ticket en lo que no está leído
    picksMatch(id: string, date: string, book?: string, part?: 'players'): Promise<{ rows: FootballLineRow[]; players: FootballComboLeg[]; teams: FootballPlanTeams | null }>; // las líneas de un partido, para su plan (pide cuenta); part: sólo las de jugador, que tardan
    picksCombos(date: string, book?: string): Promise<FootballComboLeg[]>; // las líneas de jugador del día, para las combinadas (pide cuenta)
    // Fotos de SofaScore (sólo administradores): lo que copia el marcador en la página de un equipo (server/services/football/sofascore.js),
    // las guardadas y quitar una (vuelve la de ESPN, si tiene)
    sofascoreImport(texto: string): Promise<SofascoreImport>;
    sofascoreStatus(): Promise<SofascoreStatus>;
    sofascoreFotos(q: string): Promise<SofascoreFotos>;
    sofascoreQuitar(id: string): Promise<{ quitada: boolean }>;
  };
  mma: {
    games(date: string): Promise<MmaFight[]>;
    days(from: string, n: number): Promise<Record<string, { total: number; live: number }>>;
    cards(from: string, n: number): Promise<MmaCard[]>;
    live(): Promise<MmaFight[]>;
    fighter(id: string): Promise<MmaFighterCard>;
    ranking(): Promise<MmaRank[]>;
    profile(id: string): Promise<MmaProfile>;
    picks(date: string, id: string): Promise<MmaPicks>;
    picksDay(date: string, book?: string): Promise<MmaDayPick[]>;
    picksLines(date: string, book?: string, all?: boolean): Promise<MmaLineRow[]>;
    picksPrice(legs: TicketLeg[]): Promise<MmaLineRow[]>;
    news(teams: string[]): Promise<NewsItem[]>;
    // Fotos de SofaScore (sólo administradores): lo que copia el marcador en una cartelera o un ranking (server/services/mma/sofascore.js),
    // las guardadas y quitar una (vuelve la de ESPN o WOW)
    sofascoreImport(texto: string): Promise<SofascoreImport>;
    sofascoreStatus(): Promise<SofascoreStatus>;
    sofascoreFotos(q: string): Promise<SofascoreFotos>;
    sofascoreQuitar(id: string): Promise<{ quitada: boolean }>;
  };
  tennis: {
    games(date: string): Promise<TennisMatch[]>;
    doubles(date: string): Promise<TennisMatch[]>; // los dobles del día (ATP, WTA y Challenger), aparte de games
    // Estadísticas de un partido: de la web de la WTA o, ya acabado, de TennisMyLife (null si aún no hay)
    matchStats(q: { tour: SheetTour; date: string; state: TennisMatch['state']; a: string; b: string }): Promise<TennisMatchStats | null>;
    // doubles y doublesLive: los dobles de cada día, aparte (total y live son sólo los individuales)
    days(from: string, n: number): Promise<Record<string, { total: number; live: number; doubles?: number; doublesLive?: number }>>;
    live(): Promise<TennisMatch[]>;
    rankings(tour: Tour): Promise<TennisRank[]>;
    // Las fotos de una lista de jugadores, { 'atp|Nombre': url, '' si no hay o null mientras se busca (hay que volver a preguntar)
    fotos(players: { tour: string; name: string; id?: string }[]): Promise<Record<string, string | null>>;
    // Subir o quitar la foto de un tenista (sólo administradores). image: data:image/jpeg;base64,…
    uploadPhoto(tour: Tour, name: string, image: string): Promise<TennisPhotoResult>;
    removePhoto(tour: Tour, name: string): Promise<TennisPhotoResult>;
    // Fotos de SofaScore (sólo administradores): la de un jugador por su enlace y lo que copia el marcador (server/services/tennis/sofascore.js)
    sofascorePhoto(tour: Tour, name: string, url: string): Promise<TennisPhotoResult>;
    sofascoreImport(texto: string): Promise<SofascoreImport>;
    sofascoreStatus(): Promise<SofascoreStatus>;
    profile(tour: SheetTour, id: string): Promise<TennisProfile>;
    // Cara a cara de los últimos tres años (TennisMyLife, desde el año since), por los nombres y desde a; found: false si no encuentra a alguno
    h2h(tour: SheetTour, a: string, b: string): Promise<{ found: boolean; since: string; matches: TennisResult[] }>;
    stats(tour: SheetTour, id: string): Promise<TennisStats>;
    gamelog(tour: SheetTour, id: string): Promise<TennisGamelog>; // su partido a partido (TennisMyLife)
    playerLines(tour: Tour, id: string): Promise<TennisPlayerLines>; // su próximo partido y sus líneas (pide cuenta)
    surface(tour: SheetTour, name: string, city: string): Promise<TennisSurface | null>;
    news(teams: string[]): Promise<NewsItem[]>; // noticias de unos tenistas, por su clave (tennisNewsKey de lib/tennis-news.ts)
    picks(date: string, id: string): Promise<TennisPicks>;
    picksBoard(date: string, book?: string, tour?: 'challenger', all?: boolean): Promise<TennisBoard>;
    picksPrice(legs: TicketLeg[]): Promise<TennisBoard>; // tour: los Challenger, sólo sets, juegos y hándicap
  };
  // Motor de los Challenger (servicio challenger): las recomendaciones de los Challenger de un día
  challenger: {
    picks(date: string): Promise<ChallengerDay>;
  };
  basket: {
    leagues(): Promise<BasketLeague[]>;
    games(date: string): Promise<BasketGame[]>;
    // Noticias de unos equipos («nba:19»), de los últimos días, lo más nuevo primero
    news(teams: string[]): Promise<NewsItem[]>;
    days(from: string, n: number): Promise<Record<string, { total: number; live: number }>>;
    live(): Promise<BasketGame[]>;
    roster(league: BasketLeagueId, teamId: string): Promise<BasketRosterPlayer[]>;
    standings(league: BasketLeagueId): Promise<BasketGroup[]>;
    team(league: BasketLeagueId, teamId: string): Promise<BasketTeamInfo>;
    leagueGames(league: BasketLeagueId): Promise<BasketLeagueGames>;
    colors(league: BasketLeagueId): Promise<Record<string, BasketTeamColor>>;
    teamLogs(league: BasketLeagueId, teamId: string): Promise<BasketTeamLogs>;
    injuries(): Promise<BasketInjury[]>;
    backs(ids: string[], days: string[]): Promise<import('./basket-day').BasketPicksReply['backs']>;
    // Las recomendaciones de unos partidos, calculadas en el servidor; days, los días de España en que se juegan (lib/use-basket-picks.ts)
    picks(ids: string[], days: string[], book: string): Promise<import('./basket-day').BasketPicksReply>;
    boxscore(gameId: string): Promise<BasketBox>;
    // El partido de un jugador por cuartos y sus tiros (sólo NBA y WNBA)
    playerGame(gameId: string, playerId: string): Promise<BasketPlayerGame>;
    search(q: string): Promise<BasketPlayerHit[]>;
    gamelog(league: BasketLeagueId, playerId: string, teamId?: string): Promise<BasketGamelog>;
    absences(league: BasketLeagueId, playerId: string, teamId: string): Promise<BasketAbsence[]>;
    schedule(league: BasketLeagueId, teamId: string): Promise<{ id: string; date: string }[]>;
    rest(gameId: string, homeId: string, awayId: string): Promise<{ home: BasketRest | null; away: BasketRest | null }>;
  };
  onOddsAuto(cb: (job: AutoJob) => void): () => void;
  marcador: { url(): Promise<string>; paste(m?: { a: TeamRef; b: TeamRef }): Promise<{ ok: boolean; partido: string | null }> };
  // d.matchKey: el partido que tiene cuotas nuevas ("equipo A|equipo B"); sin d, una reconexión
  onOddsImported(cb: (d?: { matchKey?: string; book?: string }) => void): () => void;
  // El servidor ha resuelto alguna apuesta sola
  onBetsSettled(cb: () => void): () => void;
  // El administrador ha cambiado los ajustes de la app: valen para todos y se recargan
  onSettingsChanged(cb: () => void): () => void;
  // Un amigo te ha escrito o pasado una apuesta (new), o ha leído lo tuyo (read). Sólo le llega al destinatario
  onChat(cb: (type: 'new' | 'read') => void): () => void;
  onAlert(cb: () => void): () => void; // hay un aviso de cuotas nuevo (sólo le llega a su usuario)
  backend: { status(): Promise<BackendStatus> };
  onBackendStatus(cb: (up: boolean) => void): () => void;
  openExternal(url: string): Promise<void>;
}

declare global {
  interface Window { api: Api }
}

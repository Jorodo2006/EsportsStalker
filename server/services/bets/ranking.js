'use strict';
// Ranking de apostadores y perfiles públicos (/api/ranking, abiertas sin cuenta en el gateway). Sólo sale quien ha hecho público su
// perfil (ajuste publicProfile, en Tu cuenta) y sólo con sus apuestas comprobadas (checked, migración 026): apuntadas antes de la
// hora del partido, resueltas solas por el resolvedor (settle.js) y sin cambios del usuario después de empezar (store.js, writeBet).
//
// Nunca sale dinero. Cada apuesta cuenta como 1 unidad apostada, sea cual sea su importe (stake plano): las unidades son lo que se
// habría ganado apostando 1 u a cada una, y el yield, esas unidades entre las apuestas. Así nadie sube por cómo defina su unidad
// (unitSize lo pone cada uno) ni por apostar más, y del ranking no se puede sacar cuánto apuesta nadie.
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');

const MIN_BETS = 10; // con menos, el yield es casi todo suerte
const PERIODS = { '30': 30, '90': 90, all: null };
const FINAL = ['won', 'lost', 'halfwon', 'halflost', 'cashout'];
const RECENT = 20;
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

// ---------- Puro (pruebas en server/test/ranking.test.js) ----------

// Lo que gana o pierde 1 unidad apostada a esta apuesta (como betProfit de la interfaz, dividido por el importe)
function unitsOf(b) {
  const stake = Number(b.stake) || 0, odds = Number(b.odds) || 0;
  if (stake <= 0) return 0;
  switch (b.status) {
    case 'won': return odds - 1;
    case 'lost': return -1;
    case 'halfwon': return (odds - 1) / 2;
    case 'halflost': return -0.5;
    case 'cashout': return (Number(b.cashout) || 0) / stake - 1;
    default: return 0;
  }
}

// Las cifras de una lista de apuestas comprobadas: cuántas, unidades, yield, acierto (las que ganan algo) y cuota media
function statsOf(bets) {
  const n = bets.length;
  const units = bets.reduce((s, b) => s + unitsOf(b), 0);
  const wins = bets.filter(b => unitsOf(b) > 0).length;
  const odds = n ? bets.reduce((s, b) => s + (Number(b.odds) || 0), 0) / n : 0;
  return { n, units: round(units), yield: n ? round(units / n, 4) : 0, hit: n ? round(wins / n, 4) : 0, odds: round(odds) };
}

// Por deporte, de más a menos apuestas
function bySport(bets) {
  const m = new Map();
  for (const b of bets) m.set(b.sport, [...(m.get(b.sport) || []), b]);
  return [...m].map(([sport, list]) => ({ sport, ...statsOf(list) })).sort((a, b) => b.n - a.n);
}

// La tabla: los que llegan al mínimo, por unidades (o por yield) y, a igualdad, por más apuestas
function rank(users, betsOf, sort = 'units') {
  const rows = users.map(u => ({ id: u.id, username: u.username, ...statsOf(betsOf(u.id)) })).filter(r => r.n >= MIN_BETS);
  const key = sort === 'yield' ? 'yield' : 'units';
  rows.sort((a, b) => b[key] - a[key] || b.n - a.n || a.username.localeCompare(b.username));
  return rows.map((r, i) => ({ pos: i + 1, ...r }));
}

const sinceOf = (period, now = Date.now()) => (PERIODS[period] ? new Date(now - PERIODS[period] * 864e5).toISOString() : null);

// ---------- Con base de datos ----------

const PUBLIC_USERS = `SELECT u.id, u.username FROM bets.users u
  JOIN bets.user_settings s ON s.user_id = u.id AND s.key = 'publicProfile' AND s.value = 'true'::jsonb
  WHERE u.suspended_at IS NULL`;

async function checkedBets(userIds, since) {
  if (!userIds.length) return [];
  const { rows } = await query(`SELECT user_id, sport, odds, stake, status, cashout, kickoff FROM bets.bets
    WHERE checked AND status = ANY($1) AND stake > 0 AND odds > 1 AND user_id = ANY($2) AND ($3::timestamptz IS NULL OR kickoff >= $3)`,
  [FINAL, userIds, since]);
  return rows;
}

const groupBy = rows => { const m = new Map(); for (const r of rows) m.set(String(r.user_id), [...(m.get(String(r.user_id)) || []), r]); return m; };

// La tabla del periodo ('30', '90' o 'all') y, si hay sesión (viewer), cómo está quien la mira aunque su perfil sea privado o no
// llegue al mínimo: para decirle qué le falta
async function list({ period, sort, viewer }) {
  const p = period in PERIODS ? period : '30';
  const since = sinceOf(p);
  const users = (await query(PUBLIC_USERS)).rows;
  const ids = [...new Set([...users.map(u => String(u.id)), ...(viewer ? [String(viewer)] : [])])];
  const bets = groupBy(await checkedBets(ids, since));
  const rows = rank(users, id => bets.get(String(id)) || [], sort).map(({ id, ...r }) => ({ ...r, me: viewer != null && String(id) === String(viewer) }));
  let me = null;
  if (viewer) {
    const isPublic = users.some(u => String(u.id) === String(viewer));
    me = { public: isPublic, ...statsOf(bets.get(String(viewer)) || []), pos: rows.find(r => r.me)?.pos ?? null };
  }
  return { period: p, sort: sort === 'yield' ? 'yield' : 'units', min: MIN_BETS, rows, me };
}

// El perfil público de alguien: sus cifras (siempre, 30 días y por deporte) y sus últimas apuestas comprobadas, sin importe ni
// notas. Uno privado sólo lo ve su dueño (para ver cómo quedaría)
async function profile(name, viewer) {
  const { rows: found } = await query(`SELECT u.id, u.username, u.created_at, COALESCE(s.value = 'true'::jsonb, false) AS public FROM bets.users u
    LEFT JOIN bets.user_settings s ON s.user_id = u.id AND s.key = 'publicProfile'
    WHERE lower(u.username) = lower($1) AND u.suspended_at IS NULL`, [String(name || '').slice(0, 60)]);
  const u = found[0];
  const own = u && viewer != null && String(u.id) === String(viewer);
  if (!u || (!u.public && !own)) throw fail('Este perfil no existe o es privado', 404);
  const all = await checkedBets([u.id], null);
  const recent = all.filter(b => Date.parse(b.kickoff) >= Date.parse(sinceOf('30')));
  const { rows: last } = await query(`SELECT b.kickoff, b.sport, b.league, b.event, b.market, b.selection, b.bookmaker, b.odds, b.stake, b.status, b.cashout,
      (SELECT json_agg(json_build_object('event', l.event, 'market', l.market, 'selection', l.selection, 'odds', l.odds, 'status', l.status, 'sport', l.sport)
        ORDER BY l.pos) FROM bets.bet_legs l WHERE l.bet_id = b.id) AS legs
    FROM bets.bets b WHERE b.user_id = $1 AND b.checked AND b.status = ANY($2) AND b.stake > 0 AND b.odds > 1
    ORDER BY b.kickoff DESC LIMIT $3`, [u.id, FINAL, RECENT]);
  return {
    username: u.username, since: u.created_at, public: u.public, own, min: MIN_BETS,
    all: statsOf(all), last30: statsOf(recent), sports: bySport(all),
    bets: last.map(b => ({
      at: b.kickoff, sport: b.sport, league: b.league, event: b.event, market: b.market, selection: b.selection, bookmaker: b.bookmaker,
      odds: b.odds, status: b.status, units: round(unitsOf(b)), legs: b.legs || []
    }))
  };
}

module.exports = { list, profile, unitsOf, statsOf, bySport, rank, sinceOf, MIN_BETS };

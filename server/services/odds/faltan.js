// Casas que faltan: partidos que empiezan en menos de 3 h y no tienen cuotas vigentes de una casa que debería tenerlas, con el motivo
// (odds.missing_books). Se ve en Administración → Fuentes y avisa a los administradores (bets/health.js). No lee nada ni pide lecturas:
// sólo mira lo que ya han hecho el lector (odds.jobs) y OddsPapi (odds.api_reads).
const { query } = require('../../shared/db');
const bridge = require('./bridge');

const HOURS = 3;
const EVERY_MS = 5 * 60e3;
const KEEP_DAYS = 30;
const TELL_MIN = 20; // lo que se espera antes de avisar: a menos de 3 h el programador lo vuelve a leer, y casi siempre se arregla solo
const NAME = { winamax: 'Winamax', betway: 'Betway', bet365: 'Bet365' };
const when = t => new Date(t).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// ---------- Puro (pruebas en server/test/faltan.test.js) ----------

// Por qué falta una casa. jobs: las lecturas del partido de los últimos 2 días, de la más nueva a la más vieja ({ steps, created,
// picked_at, done_at, error }). api: la última petición a OddsPapi de su deporte ({ at, error }), sólo para Bet365
const VALID_MS = 6 * 3600e3; // lo que vale una lectura del lector de un partido cercano (TTL_SQL de bridge.js)
function reasonOf(book, jobs, api, now = Date.now()) {
  if (book === 'bet365') {
    if (!api) return { kind: 'no_intentado', reason: 'No hay ninguna petición a OddsPapi de este deporte en los últimos 2 días' };
    if (api.error) return { kind: 'fallo', reason: `Falló la última petición a OddsPapi (${when(api.at)}): ${api.error}` };
    return { kind: 'sin_datos', reason: `En la última petición a OddsPapi (${when(api.at)}) no venía el partido, venía suspendido o no se reconocieron los equipos` };
  }
  const name = NAME[book], step = j => j.steps?.[book];
  const last = jobs.find(j => j.picked_at && j.done_at && step(j) && step(j).estado !== 'esperando');
  const newer = jobs.filter(j => !last || new Date(j.created) > new Date(last.created));
  const lost = newer.filter(j => !j.picked_at && j.done_at).length, open = newer.some(j => !j.done_at);
  // Lo que ha pasado desde esa lectura
  const since = [lost && `${lost} ${lost === 1 ? 'lectura caducó' : 'lecturas caducaron'} en la cola`, open && 'hay una pedida ahora'].filter(Boolean).join(' y ');
  const tail = since ? ` (${since})` : '';
  if (!last) return { kind: 'no_intentado', reason: `El lector no ha llegado a intentarlo en los últimos 2 días${tail}` };
  const s = step(last), at = when(last.done_at);
  if (s.estado === 'ok' && now - new Date(last.done_at) < VALID_MS) return { kind: 'fallo', reason: `La lectura del ${at} acabó bien, pero no hay cuotas guardadas de ${name}${tail}` };
  if (s.estado === 'ok') return { kind: 'caducada', reason: `Se leyó bien el ${at}, pero no se ha vuelto a leer y esas cuotas ya no valen${tail}` };
  if (/no encuentro el partido/i.test(s.msg || '')) return { kind: 'no_encontrado', reason: `El lector no encontró el partido en ${name} el ${at}: puede que la casa no lo tenga o que lo llame de otra forma${tail}` };
  return { kind: 'fallo', reason: `Falló la lectura del ${at}: ${String(s.estado === 'error' && s.msg ? s.msg : last.error || 'se quedó a medias').slice(0, 200)}${tail}` };
}

// Las que faltan. matches: los que empiezan pronto ({ key, title, sport, league, start }); have: Set de «clave|casa» con cuotas vigentes;
// expected: Set de «deporte|liga|casa» que esa casa ha dado estos días (en un torneo pequeño que no tiene, no falta nada)
function missingOf({ matches, have, expected, jobs, api, now }) {
  return matches.flatMap(m => Object.keys(NAME)
    .filter(b => expected.has(`${m.sport}|${m.league}|${b}`) && !have.has(`${m.key}|${b}`))
    .map(book => ({ ...m, book, ...reasonOf(book, jobs.get(m.key) || [], api.get(m.sport === 'lol' ? 'esports' : m.sport), now) })));
}

// Las que faltan ahora, en un aviso por casa y deporte: uno por partido serían decenas una noche mala
const SPORT = { lol: 'esports', basket: 'baloncesto', tennis: 'tenis', football: 'fútbol', mma: 'MMA' };
function groupsOf(rows, now = Date.now()) {
  const by = new Map();
  for (const r of rows) {
    if (r.solved_at || new Date(r.start) <= now || now - new Date(r.first_at) < TELL_MIN * 60e3) continue;
    const id = `${r.book}:${r.sport}`;
    by.set(id, [...(by.get(id) || []), r]);
  }
  return [...by].map(([id, list]) => ({
    id: `falta:${id}`,
    title: `Faltan cuotas de ${NAME[list[0].book]} en ${list.length} ${list.length === 1 ? 'partido' : 'partidos'} de ${SPORT[list[0].sport] || list[0].sport} a punto de empezar`,
    body: list.slice(0, 3).map(r => `${r.title}: ${r.reason}`).join('. ') + (list.length > 3 ? `. Y ${list.length - 3} más` : '')
  }));
}

// ---------- Con base de datos ----------
let lastRun = 0;
// upcoming: los partidos que lleva el programador (scheduler.js)
async function check(upcoming, now = Date.now()) {
  if (now - lastRun < EVERY_MS) return;
  lastRun = now;
  const matches = (upcoming || []).filter(m => Date.parse(m.start) > now && Date.parse(m.start) - now <= HOURS * 3600e3)
    .map(m => ({ key: bridge.keyOf(m), title: `${m.a.name} - ${m.b.name}`, sport: m.sport || 'lol', league: m.league || '', start: new Date(m.start).toISOString() }));
  await query(`DELETE FROM odds.missing_books WHERE first_at < now() - interval '${KEEP_DAYS} days'`);
  if (!matches.length) return;
  const keys = matches.map(m => m.key);
  const [vigentes, dadas, lecturas, apis] = await Promise.all([
    query(`SELECT DISTINCT match_key, book FROM odds.imports i WHERE match_key = ANY($1) AND ${bridge.fresh}`, [keys]),
    // Lo que da cada casa: las lecturas buenas de 2 días y, de Bet365, lo que hay guardado
    query(`SELECT DISTINCT COALESCE(m.sport, 'lol') AS sport, COALESCE(m.league, '') AS league, s.key AS book FROM odds.jobs j JOIN odds.matches m ON m.key = j.match_key,
        jsonb_each(j.steps) s WHERE s.value->>'estado' = 'ok'
      UNION SELECT DISTINCT COALESCE(m.sport, 'lol'), COALESCE(m.league, ''), i.book FROM odds.imports i JOIN odds.matches m ON m.key = i.match_key`),
    query(`SELECT match_key, steps, created, picked_at, done_at, error FROM odds.jobs WHERE match_key = ANY($1) ORDER BY created DESC`, [keys]),
    query(`SELECT DISTINCT ON (sport) sport, at, error FROM odds.api_reads WHERE at > now() - interval '2 days' ORDER BY sport, at DESC`)
  ]);
  const have = new Set(vigentes.rows.map(r => `${r.match_key}|${r.book}`));
  const jobs = new Map();
  for (const r of lecturas.rows) jobs.set(r.match_key, [...(jobs.get(r.match_key) || []), r]);
  const list = missingOf({ matches, have, expected: new Set(dadas.rows.map(r => `${r.sport}|${r.league}|${r.book}`)), jobs, api: new Map(apis.rows.map(r => [r.sport, r])), now });
  for (const x of list) {
    const { rows } = await query(`INSERT INTO odds.missing_books (match_key, book, start, title, sport, league, kind, reason) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (match_key, book, start) DO UPDATE SET kind = EXCLUDED.kind, reason = EXCLUDED.reason, last_at = now(), solved_at = NULL
      RETURNING (xmax = 0) AS nueva`, [x.key, x.book, x.start, x.title, x.sport, x.league, x.kind, x.reason]);
    if (rows[0]?.nueva) console.warn(`Falta ${NAME[x.book]} en ${x.title} (${when(x.start)}): ${x.reason}`);
  }
  // Las que ya han llegado
  await query(`UPDATE odds.missing_books b SET solved_at = now() WHERE solved_at IS NULL AND start > now()
    AND EXISTS (SELECT 1 FROM odds.imports i WHERE i.match_key = b.match_key AND i.book = b.book AND ${bridge.fresh})`);
}

// Para Administración → Fuentes: las del último día y los avisos de las que faltan ahora
async function report() {
  const { rows } = await query(`SELECT title, book, sport, league, start, kind, reason, first_at, last_at, solved_at FROM odds.missing_books
    WHERE first_at > now() - interval '24 hours' ORDER BY (solved_at IS NULL AND start > now()) DESC, start DESC LIMIT 60`);
  return { list: rows.map(r => ({ ...r, book: NAME[r.book] || r.book })), alerts: groupsOf(rows) };
}

module.exports = { check, report, reasonOf, missingOf, groupsOf };

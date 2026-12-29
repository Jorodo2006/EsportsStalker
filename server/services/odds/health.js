// Salud de las cuotas para Administración → Fuentes (bets lo pide en /api/admin/health): cómo le han ido al lector sus lecturas de
// cada casa en las últimas 24 h, si el lector está cogiendo trabajos y la última petición de Bet365 a OddsPapi. Sólo cuenta, no
// guarda nada nuevo: sale de odds.jobs y odds.api_reads.
const { query } = require('../../shared/db');
const faltan = require('./faltan');

const BOOKS = ['winamax', 'betway'];
// Que la casa no tenga el partido (o todavía sin mercados) no es un fallo del lector: no cuenta ni como buena ni como mala
const NORMAL = /no encuentro el partido|aún no tiene mercados|sin cuotas/i;
const isFail = s => s?.estado === 'error' && !NORMAL.test(s.msg || '');

// De las lecturas terminadas (con steps de cada casa y done_at), lo de cada casa. Pura (pruebas en server/test/salud.test.js)
function booksOf(jobs, now = Date.now()) {
  return BOOKS.map(book => {
    const b = { book, ok: 0, fail: 0, missing: 0, okAt: null, lastFail: null, recent: 0, recentOk: 0 };
    for (const j of jobs) {
      const s = j.steps?.[book];
      if (!s || s.estado === 'esperando') continue;
      const at = new Date(j.done_at).toISOString(), recent = now - Date.parse(at) < 6 * 3600e3;
      if (s.estado === 'ok') { b.ok++; if (!b.okAt || at > b.okAt) b.okAt = at; if (recent) { b.recent++; b.recentOk++; } }
      else if (isFail(s)) { b.fail++; if (recent) b.recent++; if (!b.lastFail || at > b.lastFail.at) b.lastFail = { at, msg: String(s.msg || '').slice(0, 160) }; }
      else b.missing++;
    }
    return b;
  });
}

async function report() {
  const [jobs, open, done, api, missing] = await Promise.all([
    query(`SELECT steps, done_at FROM odds.jobs WHERE done_at > now() - interval '24 hours'`),
    query(`SELECT count(*)::int AS n, min(created) AS oldest FROM odds.jobs WHERE done_at IS NULL AND picked_at IS NULL AND created > now() - interval '1 day'`),
    query(`SELECT max(done_at) AS at FROM odds.jobs`),
    query(`SELECT sport, reason, fixtures, matched, error, at FROM odds.api_reads ORDER BY at DESC LIMIT 1`),
    faltan.report()
  ]);
  const iso = t => (t ? new Date(t).toISOString() : null);
  const a = api.rows[0];
  return {
    books: booksOf(jobs.rows),
    reader: { waiting: open.rows[0].n, oldestWaiting: iso(open.rows[0].oldest), lastDone: iso(done.rows[0].at) },
    bet365: a ? { at: iso(a.at), sport: a.sport, fixtures: a.fixtures, matched: a.matched, error: a.error ? String(a.error).slice(0, 160) : null } : null,
    missing
  };
}

module.exports = { report, booksOf };

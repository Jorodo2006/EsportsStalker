// Salud de las fuentes de datos (Administración → Fuentes): cada servicio apunta en memoria, por web, cómo le han ido sus
// peticiones a internet (ESPN, la Euroliga, LiveScore, los RSS de prensa, OddsPapi…). Se envuelve fetch una sola vez al arrancar
// (service.js), así ninguna fuente nueva se queda fuera por olvidar apuntarla. Las peticiones entre servicios (http://bets:4003,
// sin punto en el nombre) no cuentan. No se guarda nada más que la web, la hora y el error: ni direcciones enteras ni respuestas.
const hosts = new Map();
const internalHost = h => !h.includes('.') || h === '127.0.0.1';

// Una respuesta cuenta como buena si la web contestó: 404 de un partido que no existe es normal. 403 y 429 son bloqueos y
// límites, y 5xx, que la web falla
const failedStatus = s => s >= 500 || s === 403 || s === 429;

function mark(url, ok, error) {
  let host;
  try { host = new URL(String(url)).hostname; } catch { return; }
  if (internalHost(host)) return;
  const h = hosts.get(host) || { host, ok: 0, fail: 0, streak: 0, okAt: null, failAt: null, error: null };
  if (ok) { h.ok++; h.streak = 0; h.okAt = new Date().toISOString(); }
  else { h.fail++; h.streak++; h.failAt = new Date().toISOString(); h.error = String(error || '').slice(0, 160); }
  hosts.set(host, h);
}

let wrapped = false;
function watchFetch() {
  if (wrapped || typeof globalThis.fetch !== 'function') return;
  wrapped = true;
  const real = globalThis.fetch;
  globalThis.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    try {
      const res = await real(input, init);
      mark(url, !failedStatus(res.status), `respondió ${res.status}`);
      return res;
    } catch (e) {
      mark(url, false, e?.name === 'TimeoutError' ? 'no respondió a tiempo' : e?.message || String(e));
      throw e;
    }
  };
}

const snapshot = () => [...hosts.values()].map(h => ({ ...h }));

// ---------- Reglas (puras, pruebas en server/test/salud.test.js) ----------

const MIN = 60e3;
// Una web: mal si lleva 3 fallos seguidos y ninguna respuesta buena en 30 min; aviso si la última petición falló y fue en la
// última hora; si no, bien. Sólo la última cuenta para el aviso: ESPN responde 403 a lo que no tiene (historiales de la PFL de
// 2018) y al arrancar salen cientos, pero si lo siguiente responde bien la web funciona
function hostStatus(h, now = Date.now()) {
  const ago = t => (t ? now - Date.parse(t) : Infinity);
  if (h.streak >= 3 && ago(h.okAt) > 30 * MIN) return 'bad';
  if (h.streak > 0 && ago(h.failAt) < 60 * MIN) return 'warn';
  return 'ok';
}

// Una casa leída por el lector, de sus lecturas de las últimas 24 h ({ ok, fail, okAt, lastFail, recentOk, recent }: recent y
// recentOk son las de las últimas 6 h). Mal si en 6 h hubo 3 lecturas o más y ninguna buena; aviso si fallaron más de la mitad
// del día. «No encuentro el partido» es normal (la casa no lo tiene): eso no lo cuenta el servicio de cuotas como fallo
function bookStatus(b) {
  if (b.recent >= 3 && !b.recentOk) return 'bad';
  if (b.ok + b.fail >= 4 && b.fail > b.ok) return 'warn';
  return 'ok';
}

// El lector: parado si hay lecturas esperando desde hace más de 20 min y no ha terminado ninguna en 20 min
function readerStatus(r, now = Date.now()) {
  const ago = t => (t ? now - Date.parse(t) : Infinity);
  if (r.waiting && ago(r.oldestWaiting) > 20 * MIN && ago(r.lastDone) > 20 * MIN) return 'bad';
  return 'ok';
}

// Bet365 por OddsPapi: mal si la última petición falló; aviso si no hubo ninguna en 24 h (con cupo, alguna se hace cada día)
function apiStatus(a, now = Date.now()) {
  if (!a?.at) return 'warn';
  if (a.error) return 'bad';
  if (now - Date.parse(a.at) > 24 * 60 * MIN) return 'warn';
  return 'ok';
}

module.exports = { watchFetch, mark, snapshot, hostStatus, bookStatus, readerStatus, apiStatus, failedStatus };

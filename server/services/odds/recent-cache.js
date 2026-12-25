// Los cambios de cuota de las últimas 24 h de cada partido (las flechas ▲▼), ya calculados. Leerlos del histórico la primera vez
// tardaba hasta 2,6 s en producción: son miles de filas repartidas por el disco. Aquí se dejan hechos después de cada lectura y al
// arrancar, y quien abre el partido no espera. Comprimidos: 200-300 KB de texto por partido se quedan en unos 20-30
const { gzipSync, gunzipSync } = require('node:zlib');

const DAY = 24 * 3600e3;
const at = s => (s ? +new Date(s) : null);

// load(key, start): lee y calcula las filas de un partido (lastMoves de moves.js: de dos en dos, la de antes y la de ahora)
// same: a partir de cuántos ms de diferencia en el inicio es otro partido de la misma pareja
function recentCache({ load, max = 300, wait = 3000, same = 12 * 3600e3, now = Date.now }) {
  const saved = new Map(); // key → { start, gz }, del más viejo en usarse al más nuevo
  const loading = new Map(); // key → { start, p }
  const version = new Map(); // key → cuántas veces ha cambiado: lo que se leyó antes de un cambio no se guarda
  const timers = new Map();
  const fits = (a, b) => (a == null || b == null ? a === b : Math.abs(a - b) < same);
  // Los cambios que ya han cumplido 24 h desde que se calcularon no cuentan
  const fresh = rows => rows.filter((r, i) => now() - (i % 2 ? r : rows[i + 1]).ts <= DAY);

  function read(key, start) {
    const t = at(start), busy = loading.get(key);
    if (busy && fits(busy.start, t)) return busy.p;
    const v = version.get(key) || 0;
    const p = load(key, start).then(rows => {
      if ((version.get(key) || 0) === v) {
        saved.delete(key);
        saved.set(key, { start: t, gz: gzipSync(JSON.stringify(rows), { level: 1 }) });
        while (saved.size > max) saved.delete(saved.keys().next().value);
      }
      return rows;
    }).finally(() => { if (loading.get(key)?.p === p) loading.delete(key); });
    loading.set(key, { start: t, p });
    return p;
  }

  return {
    async get(key, start) {
      const e = saved.get(key);
      if (!e || !fits(e.start, at(start))) return fresh(await read(key, start));
      saved.delete(key); saved.set(key, e);
      return fresh(JSON.parse(gunzipSync(e.gz)));
    },
    has: key => saved.has(key),
    // Han cambiado cuotas: lo guardado ya no vale y se vuelve a calcular. Una lectura llega en varias páginas seguidas: se espera a
    // la última. Si alguien lo pide mientras tanto, se lee en ese momento
    changed(key, start) {
      version.set(key, (version.get(key) || 0) + 1);
      saved.delete(key); loading.delete(key);
      clearTimeout(timers.get(key));
      const t = setTimeout(() => { timers.delete(key); if (!saved.has(key)) read(key, start).catch(e => console.warn('Cambios de cuotas:', e.message)); }, wait);
      t.unref?.();
      timers.set(key, t);
    }
  };
}

module.exports = { recentCache };

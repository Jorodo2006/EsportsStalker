'use strict';
// Buscador: cómo se compara lo que escribe el usuario con los nombres de equipos, jugadores y competiciones. Sin tildes ni
// mayúsculas, y cada palabra tiene que estar al principio de alguna palabra del nombre ("barc" encuentra "FC Barcelona",
// "real mad" encuentra "Real Madrid", pero "drid" no). Lo usan los servicios en su ruta /api/<servicio>/search.

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// q ya normalizado; names: todos los nombres por los que se puede encontrar algo (el oficial, la abreviatura, otros)
function hits(q, names) {
  const words = q.split(' ').filter(Boolean);
  if (!words.length) return false;
  return names.some(n => {
    const parts = norm(n).split(' ');
    return words.every(w => parts.some(p => p.startsWith(w)));
  });
}

// La consulta de la ruta, o null si es demasiado corta para buscar
const queryOf = q => { const v = norm(String(q || '').slice(0, 60)); return v.length >= 2 ? v : null; };

// Los jugadores de los equipos con partido cercano, para encontrar el partido de un jugador en los deportes de equipo. Las plantillas se
// piden poco a poco por detrás (una cada `gap`) y se guardan 12 h: buscar sólo mira lo que ya hay y nunca espera a la fuente.
// teams: () => [{ key, … }] los equipos de ahora; rosterOf: equipo => [nombres]
function playerIndex({ name, teams, rosterOf, gap = 1000, ttl = 12 * 3600e3 }) {
  const seen = new Map(); // clave del equipo → { t, names }
  let busy = false;
  async function fill() {
    if (busy) return;
    busy = true;
    try {
      const list = await teams();
      const now = new Set(list.map(t => t.key));
      for (const k of seen.keys()) if (!now.has(k)) seen.delete(k);
      for (const t of list) {
        const hit = seen.get(t.key);
        if (hit && Date.now() - hit.t < ttl) continue;
        // Si falla, se queda lo que había y se reintenta en una hora
        const names = await rosterOf(t).catch(() => null);
        seen.set(t.key, names?.length ? { t: Date.now(), names } : { t: Date.now() - ttl + 3600e3, names: hit?.names || [] });
        await new Promise(r => setTimeout(r, gap));
      }
    } catch (e) { console.error(`[${name}] jugadores del buscador:`, e.message); } finally { busy = false; }
  }
  return {
    fill,
    start: (delay = 30e3) => { setTimeout(() => { fill(); setInterval(fill, 30 * 60e3).unref(); }, delay).unref(); },
    // El primer jugador de esos equipos que encaja, o ''. Con dos letras no: saldría medio calendario
    find: (q, keys) => (q.length < 3 ? '' : keys.flatMap(k => seen.get(k)?.names || []).find(n => hits(q, [n])) || '')
  };
}

module.exports = { playerIndex, norm, hits, queryOf };

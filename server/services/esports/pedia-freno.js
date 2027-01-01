// Freno común a las páginas y a las imágenes de Liquipedia: tras un 429 no se le pide nada durante un rato, que se dobla cada vez
// que vuelve a limitar (10, 20, 40 y como mucho 60 min), o lo que diga su cabecera Retry-After si es más. Antes las peticiones se
// quedaban esperando y la web se colgaba. Se guarda (esports.cache, lo conecta index.js): en memoria, cada despliegue borraba la pausa
// y volvía a pedir enseguida, y Liquipedia nos seguía limitando
const PAUSE = 10 * 60e3, MAX_PAUSE = 60 * 60e3;
const MAX_ASKED = 24 * 3600e3; // lo que se respeta de un Retry-After, como mucho
let until = 0, times = 0, store = null;

const useStore = fn => { store = fn; };
const keep = () => { if (store) Promise.resolve(store({ until, times })).catch(e => console.error('Pausa de Liquipedia:', e.message)); };
// Lo que había guardado, al arrancar
const restore = s => { if (Number(s?.until) > until) { until = Math.min(Number(s.until), Date.now() + MAX_ASKED); times = Math.max(1, Number(s.times) || 1); } };
// Retry-After: segundos o una fecha. Devuelve ms (0 si no viene o no se entiende)
const asked = (v, now = Date.now()) => {
  const s = String(v ?? '').trim();
  const ms = /^\d+$/.test(s) ? Number(s) * 1000 : Date.parse(s) - now;
  return ms > 0 ? Math.min(ms, MAX_ASKED) : 0;
};

const blocked = (now = Date.now()) => now < until;
const limit = (now = Date.now(), retryAfter = null) => {
  if (!blocked(now)) times++;
  until = Math.max(until, now + Math.max(Math.min(PAUSE * 2 ** (times - 1), MAX_PAUSE), asked(retryAfter, now)));
  keep();
};
// Una lectura de página ha ido bien: se vuelve a empezar
const ok = () => { if (!until && !times) return; until = 0; times = 0; keep(); };
const message = () => {
  const at = new Date(until).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
  return `Liquipedia nos ha limitado las lecturas (429); se reintenta a partir de las ${at}`;
};

module.exports = { blocked, limit, ok, message, useStore, restore, asked };

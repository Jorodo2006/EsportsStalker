// Freno común a las páginas y a las imágenes de Liquipedia: tras un 429 no se le pide nada durante un rato, que se dobla cada vez
// que vuelve a limitar (10, 20, 40 y como mucho 60 min). Antes las peticiones se quedaban esperando y la web se colgaba
const PAUSE = 10 * 60e3, MAX_PAUSE = 60 * 60e3;
let until = 0, times = 0;

const blocked = (now = Date.now()) => now < until;
const limit = (now = Date.now()) => {
  if (!blocked(now)) times++;
  until = now + Math.min(PAUSE * 2 ** (times - 1), MAX_PAUSE);
};
// Una lectura de página ha ido bien: se vuelve a empezar
const ok = () => { until = 0; times = 0; };
const message = () => {
  const at = new Date(until).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
  return `Liquipedia nos ha limitado las lecturas (429); se reintenta a partir de las ${at}`;
};

module.exports = { blocked, limit, ok, message };

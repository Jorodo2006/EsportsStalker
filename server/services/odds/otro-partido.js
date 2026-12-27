// Los mismos equipos se vuelven a enfrentar (en la NBA, a menudo dos noches seguidas; en tenis y LoL, en otro torneo) y las
// direcciones de cada casa se guardan por los nombres (odds.book_urls): una dirección guardada puede llevar al partido anterior,
// ya terminado, y entonces cada lectura volvía a traer sus cuotas viejas. Winamax dice la hora del partido que ha leído
// (matchStart, en segundos) y su estado: si no es el del trabajo, la lectura se rechaza y la dirección se olvida (bridge.add).
const { teamScore } = require('./equipos');
const MAX_DIFF = 12 * 3600e3;

// jobStart y now en milisegundos; book: el partido de Winamax ({ matchStart, status })
function isOtherMatch(jobStart, book, now = Date.now()) {
  if (!jobStart || !book) return false;
  const start = Number(book.matchStart) * 1000;
  if (start && Math.abs(start - jobStart) > MAX_DIFF) return true;
  // Terminado cuando el nuestro aún no ha empezado
  return /^(ENDED|CLOSED|FINISHED)$/i.test(String(book.status || '')) && jobStart > now;
}

// Betway no da la hora, pero el título de la página dice los dos equipos: «Cuotas para apostar en Los Angeles Clippers - Memphis
// Grizzlies, Apuestas de Baloncesto». El lector cogió ese partido para Grizzlies–Lakers (los dos son «Los Angeles…») y todas sus
// cuotas eran del otro. Basta con que cada equipo tenga algo suyo en el título: su nombre o una palabra que no sea una ciudad con
// dos equipos. Si el título no se entiende, no se rechaza
const SHARED = /^(basket|basketball|baloncesto|club|sporting|united|city|angeles|istanbul|estambul|belgrad[eo]|beograd|melbourne|athens|atenas)$/;
const wordsOf = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 5 && !SHARED.test(w));
const fits = (t, name) => teamScore(t, name) > 0 || [t.name, ...(t.alt || [])].flatMap(wordsOf).some(w => wordsOf(name).includes(w));
function otherTeams(match, title) {
  const m = /apostar en (.+?) - (.+?), apuestas/i.exec(String(title || ''));
  if (!m || !match?.a?.name || !match?.b?.name) return null;
  const [, x, y] = m;
  return (fits(match.a, x) && fits(match.b, y)) || (fits(match.a, y) && fits(match.b, x)) ? null : `${x} - ${y}`;
}

module.exports = { isOtherMatch, otherTeams };

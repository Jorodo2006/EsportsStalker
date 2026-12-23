'use strict';
// Las piezas de texto que comparten el lector de tickets (ticket.js) y lo que aprende (learn.js): limpiar, comparar nombres de equipo y
// reconocer números, periodos y estadísticas de jugador

const num = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));
// Sin acentos ni mayúsculas, sólo letras, cifras y espacios
const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
// Palabras del texto, con los errores típicos del OCR en las que mezclan letras y cifras ("b05" → "bos")
const tokensOf = s => plain(s).split(' ').filter(Boolean).map(t => (/[a-z]/.test(t) && /\d/.test(t) ? t.replace(/0/g, 'o').replace(/5/g, 's').replace(/1/g, 'l') : t));
const OU = /\b(m[aá]s|menos)\s+de\s+(\d+(?:[.,]\d+)?)/i;
// ---------- Equipos ----------
// Los nombres con los que puede salir un equipo o jugador en un ticket: el entero, la abreviatura, los otros nombres y, en
// baloncesto, el apodo ("Kings"); en tenis y MMA, el apellido
// En fútbol, las palabras propias del nombre («Celta de Vigo» → "celta"; ESPN puede llamarlo «Celta Vigo»), sin las que comparten
// muchos clubes
const COMMON = new Set(['real', 'club', 'atletico', 'athletic', 'sporting', 'deportivo', 'united', 'city', 'union', 'balompie', 'football', 'calcio']);
function aliasesOf(side, sport) {
  const list = [side.name, side.short, side.abbr, ...(side.alt || []), ...(side.alts || [])].filter(Boolean);
  const words = plain(side.name).split(' ');
  if ((sport === 'basket' || sport === 'tennis' || sport === 'mma') && words.length > 1 && words.at(-1).length >= 4) list.push(words.at(-1));
  // También las del nombre corto y los otros («Internazionale» es «Inter Milan»: "inter", y la casa pone «Inter de Milán»)
  if (sport === 'football') list.push(...[side.name, side.short, ...(side.alts || [])].flatMap(n => plain(n).split(' ')).filter(w => w.length >= 5 && !COMMON.has(w)));
  return [...new Set(list.map(plain).filter(a => a.length >= 3))]; // las de dos letras («NO», «SA») son palabras corrientes
}
// Palabras que empiezan como un equipo («Inter») y no lo son
const NOT_TEAM = /^(interv|interc|interr|intern?ad|intermed)/;
// ¿Sale este nombre en el texto? Palabras enteras; un nombre de 5 letras o más también pegado a otra ("SACKings")
function mentions(aliases, text) {
  const toks = tokensOf(text), joined = ` ${toks.join(' ')} `;
  return aliases.some(a => (a.includes(' ') ? joined.includes(` ${a} `)
    : toks.includes(a) || (a.length >= 5 && toks.some(t => t.length > a.length && !NOT_TEAM.test(t) && (t.endsWith(a) || t.startsWith(a))))));
}
// "1º cuarto", "19 cuarto" (el OCR lee la º como un 9), "1ª mitad", "2.ª parte"
function periodOf(text) {
  let m = /\b([1-4])\s*[º°ª9o]?\s*(?:\.?\s*er\s*)?cuarto/i.exec(text);
  if (m) return 10 + Number(m[1]);
  m = /\b([12])\s*[º°ª9a?*]?\s*(?:mitad|parte|tiempo)/i.exec(text);
  return m ? Number(m[1]) : 0;
}
const cleanName = s => String(s || '').replace(/[[\]|]/g, ' ').replace(/\s+/g, ' ').trim();
// Qué estadística de jugador es y cuántas: el título que entiende la resolución (FOOTBALL_COUNT de settle.js)
function playerTitle(n, what) {
  if (/paradas/.test(what)) return `Realiza ${n} o más paradas`;
  if (/(remates?|tiros?) a puerta/.test(what)) return `Realiza ${n} o más remates a puerta`;
  if (/remates?|tiros?/.test(what)) return `Realiza ${n} o más remates`;
  if (/faltas? (cometidas?|concedidas?)|comete/.test(what)) return `Comete ${n} o más faltas`;
  if (/faltas? recibidas?|recibe .*faltas?/.test(what)) return `Recibe ${n} o más faltas`;
  if (/(gol\w*|marca\w*) o asist/.test(what)) return n === 1 ? 'Marca o asiste' : null;
  if (/asistencias?/.test(what)) return n === 1 ? 'Da 1 o más asistencias' : null;
  if (/tarjetas?/.test(what)) return n === 1 ? 'El jugador recibe una o más tarjetas' : null;
  if (/goles?|marca/.test(what)) return n === 1 ? 'Goleador' : `Marca ${n} goles o más`;
  return null;
}

module.exports = { num, plain, tokensOf, OU, COMMON, aliasesOf, mentions, periodOf, cleanName, playerTitle };

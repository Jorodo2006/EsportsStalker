// Textos del canal de Telegram. Funciones puras: reciben los datos ya calculados y devuelven el texto tal y como se publica.
// Reglas que no se pueden romper:
// - unidades siempre, nunca euros;
// - «stake» seguido de un número sólo en los pronósticos (en los resultados va «1 u»): así cualquier lector automático del
//   canal distingue un pronóstico de su resultado;
// - todas las publicaciones acaban con el pie (PIE): el enlace a la app y +18 con juegoseguro.es.
// Desde el 4-12-2026 todos los pronósticos van iguales, sin el sello «Modelo / Equipo Sharpex» (lo decidió Hugo); ni la casa ni
// la probabilidad del modelo salen en el texto. Desde el mismo día, tampoco el argumento.
const URL_APP = 'sharpex.codeviaesp.com';
const PIE = [
  `📲 Entra en Sharpex ➜ https://${URL_APP}`,
  '🔞 Solo +18 · Juega con responsabilidad ➜ https://www.juegoseguro.es',
].join('\n');
// Pone el pie a un texto escrito a mano si no lo lleva ya
const conPie = t => (t.includes(URL_APP) && /juegoseguro/.test(t) ? t : `${t.trim()}\n\n${PIE}`);

// Deporte de la app → nombre, emoji y flyer de «Pronóstico gratuito»
const DEPORTE = {
  basket: { nombre: 'Baloncesto', emoji: '🏀', flyer: 'pronostico-baloncesto' },
  tennis: { nombre: 'Tenis', emoji: '🎾', flyer: 'pronostico-tenis' },
  football: { nombre: 'Fútbol', emoji: '⚽', flyer: 'pronostico-futbol' },
  mma: { nombre: 'MMA', emoji: '🥊', flyer: 'pronostico-mma' },
  lol: { nombre: 'League of Legends', emoji: '🎮', flyer: 'pronostico-lol' },
  mix: { nombre: 'Combinada', emoji: '📊', flyer: 'pronostico' },
};
const deporte = s => DEPORTE[s] || DEPORTE.mix;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// Cifras con coma decimal, como la app; el signo menos es el tipográfico (−), como en la guía
const coma = (v, d = 2) => Number(v).toFixed(d).replace('.', ',');
const cuota = v => coma(v, 2);
const unidades = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${coma(Math.abs(v), 2)} u`;
const stake = v => coma(v, Number(v) % 1 ? 1 : 0);
const pct = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${coma(Math.abs(v), d)} %`;

// La hora del partido en Madrid (HH:MM), o null
function horaMadrid(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t));
}
// «miércoles 3» a partir de AAAA-MM-DD
function diaCorto(ymd) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`;
}
const mesDe = ymd => MESES[Number(String(ymd).slice(5, 7)) - 1];

// Una línea por selección: «Black más de 19,5 pts + reb @2,70». En las combinadas cada selección lleva su cuota
function lineasSeleccion(p) {
  if (p.legs && p.legs.length > 1) return p.legs.map(l => `${l.seleccion} @${cuota(l.cuota)}`);
  return [`${p.seleccion} @${cuota(p.cuota)}`];
}

// La liga como etiqueta de Telegram: «NBA» → #NBA, «Liga F» → #LigaF; una combinada de dos ligas, las dos
const hashtags = liga => [...new Set(String(liga || '').split('/').map(l => l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '')).filter(Boolean))]
  .map(l => `#${l}`).join(' ');

/**
 * Pronóstico gratuito. p: { sport, liga, partido, inicio (ISO), seleccion, cuota, stake (u), legs? }
 *   🆓 Pronóstico gratuito · #NBA
 *   🏀 CLE @ CHI · 02:00
 *
 *   Pts + Reb + Ast · Josh Giddey: Menos de 29,5 @2,10
 *   STAKE 1
 *
 *   (pie)
 */
function pronostico(p) {
  const d = deporte(p.sport);
  const hora = horaMadrid(p.inicio);
  const out = [['🆓 Pronóstico gratuito', hashtags(p.liga)].filter(Boolean).join(' · ')];
  const partido = [p.partido, hora].filter(Boolean).join(' · ');
  if (partido) out.push(`${d.emoji} ${partido}`);
  out.push('', ...lineasSeleccion(p), `STAKE ${stake(p.stake)}`);
  out.push('', PIE);
  return out.join('\n');
}

const ESTADO = {
  won: ['✅ ACERTADA', 'acertada'], halfwon: ['✅ ACERTADA (MEDIA)', 'acertada'],
  lost: ['❌ FALLADA', 'fallada'], halflost: ['❌ FALLADA (MEDIA)', 'fallada'],
  void: ['➖ NULA', 'nula'], cashout: ['➖ CERRADA ANTES', 'nula'],
};
const estadoDe = s => ESTADO[s] || null;

/** Resultado. r: { status, seleccion, cuota, stake, u, mes: { nombre, u, yield } } */
function resultado(r) {
  const e = estadoDe(r.status);
  if (!e) throw new Error(`Estado sin resultado: ${r.status}`);
  const out = [e[0], ...lineasSeleccion(r).map((l, i, a) => (i === a.length - 1 ? `${l} · ${stake(r.stake)} u` : l))];
  out.push(e[1] === 'nula' && !r.u ? 'Se devuelve lo apostado.' : unidades(r.u));
  if (r.mes) out.push(`${r.mes.nombre.charAt(0).toUpperCase() + r.mes.nombre.slice(1)}: ${unidades(r.mes.u)} · yield ${pct(r.mes.yield)}`);
  if (e[1] === 'fallada') out.push('Mañana, la misma gestión: el stake no se sube para recuperar.');
  out.push('', PIE);
  return out.join('\n');
}

/** Buenos días. b: { n (pronósticos del día ya preparados), deportes: [sport], primera: 'HH:MM'|null } */
function buenosDias(b) {
  const nombres = [...new Set((b.deportes || []).map(s => deporte(s).nombre.toLowerCase()))];
  const lista = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}` : nombres[0];
  const out = ['Buenos días, equipo.'];
  if (b.n > 0) {
    out.push(`Hoy hay ${b.n} ${b.n === 1 ? 'pronóstico gratuito' : 'pronósticos gratuitos'}${lista ? `: ${lista}` : ''}.`);
    if (b.primera) out.push(`El primero sale a las ${b.primera}.`);
  } else {
    out.push('Hoy los pronósticos gratuitos salen a lo largo del día.');
  }
  out.push('Cuotas, análisis y directo en la app.', '', PIE);
  return out.join('\n');
}

const conteo = r => `${r.picks} ${r.picks === 1 ? 'pronóstico' : 'pronósticos'}: ${r.ganadas} ✅ · ${r.perdidas} ❌${r.nulas ? ` · ${r.nulas} ➖` : ''}`;

/** Resumen del día. r: resumen del día (estadisticas.js) y mes: resumen del mes en curso; fecha AAAA-MM-DD; enlace opcional */
function resumenDia(r, mes, fecha, enlace) {
  const out = [`📊 RESUMEN DEL DÍA · ${diaCorto(fecha)}`];
  if (r.picks) out.push(conteo(r), `Hoy: ${unidades(r.u)}`);
  else out.push('Hoy no se ha resuelto ningún pronóstico.');
  if (mes && mes.picks) out.push(`${mesDe(fecha).charAt(0).toUpperCase() + mesDe(fecha).slice(1)}: ${unidades(mes.u)} · yield ${pct(mes.yield)} · ${mes.picks} ${mes.picks === 1 ? 'pronóstico' : 'pronósticos'}`);
  if (enlace) out.push(`Todos, uno a uno: ${enlace}`);
  out.push('Buenas noches, equipo. Mañana a las 9:00, los del día.', '', PIE);
  return out.join('\n');
}

/** Resumen de una semana o un mes ya cerrados. titulo: «RESUMEN DE LA SEMANA · 1-7 de diciembre» */
function resumenPeriodo(titulo, r, enlace) {
  const out = [`📊 ${titulo}`];
  if (!r.picks) out.push('Sin pronósticos resueltos en este periodo.');
  else out.push(conteo(r), `${unidades(r.u)} · yield ${pct(r.yield)} · acierto ${coma(r.acierto, 1)} %`);
  if (enlace) out.push(`El detalle, uno a uno: ${enlace}`);
  out.push('', PIE);
  return out.join('\n');
}

// Títulos de los periodos: «1-7 de diciembre» (o «29 de diciembre - 4 de enero») y «Diciembre de 2026»
function tituloSemana(desde, hasta) {
  const a = new Date(`${desde}T12:00:00Z`), b = new Date(`${hasta}T12:00:00Z`);
  const mesA = MESES[a.getUTCMonth()], mesB = MESES[b.getUTCMonth()];
  return mesA === mesB ? `${a.getUTCDate()}-${b.getUTCDate()} de ${mesB}` : `${a.getUTCDate()} de ${mesA} - ${b.getUTCDate()} de ${mesB}`;
}
const tituloMes = ym => `${MESES[Number(ym.slice(5, 7)) - 1].replace(/^./, c => c.toUpperCase())} de ${ym.slice(0, 4)}`;

// Comprobación de la regla del stake: true si el texto lleva «stake» seguido de un número
const llevaStake = t => /\bstake\b\s*[:=]?\s*\d/i.test(t);

module.exports = {
  DEPORTE, deporte, pronostico, resultado, estadoDe, buenosDias, resumenDia, resumenPeriodo,
  tituloSemana, tituloMes, horaMadrid, llevaStake, unidades, cuota, conPie, hashtags, URL_APP, PIE,
};

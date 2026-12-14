// Textos del canal de Telegram. Funciones puras: reciben los datos ya calculados y devuelven el texto tal y como se publica.
// Reglas que no se pueden romper:
// - unidades siempre, nunca euros;
// - «stake» seguido de un número sólo en los pronósticos (en los resultados va «1 u»): así cualquier lector automático del
//   canal distingue un pronóstico de su resultado;
// - todas las publicaciones acaban con el pie (PIE): el enlace a la app y +18 con juegoseguro.es.
// Desde el 4-12-2026 todos los pronósticos van iguales, sin el sello «Modelo / Equipo Sharpex» (lo decidió Hugo); ni la casa ni
// la probabilidad del modelo salen en el texto. Desde el mismo día, tampoco el argumento.
// Desde el 14-12-2026, textos cortos y con más emojis (los de antes eran planos y largos, dijo Hugo). Se escriben con unas marcas
// sencillas, legibles al retocarlos en la bandeja: *negrita*, «> » al principio de línea para la cita de Telegram y
// [texto](https://…) para un enlace; aHtml las pasa al HTML de Telegram al enviar. Los emojis animados de Telegram no se pueden:
// los bots sólo los usan en chats privados y grupos (Bot API 9.4), no en canales.
const URL_APP = 'sharpex.codeviaesp.com';
// El pie en una línea, con los enlaces como texto en vez de la dirección entera
const PIE = `📲 [Entra en Sharpex](https://${URL_APP}) · 🔞 +18 · [juegoseguro.es](https://www.juegoseguro.es)`;
// Pone el pie a un texto escrito a mano si no lo lleva ya
const conPie = t => (t.includes(URL_APP) && /juegoseguro/.test(t) ? t : `${t.trim()}\n\n${PIE}`);

// Las marcas de los textos → HTML de Telegram (parse_mode HTML). Todo lo demás se escapa: un «<» escrito a mano no rompe el envío
const escHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const enLinea = s => escHtml(s)
  .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, txt, url) => `<a href="${url.replace(/"/g, '&quot;')}">${txt}</a>`)
  .replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
function aHtml(t) {
  const out = [];
  let cita = null;
  const cerrar = () => { if (cita) out.push(`<blockquote>${cita.join('\n')}</blockquote>`); cita = null; };
  for (const l of String(t || '').split('\n')) {
    if (l.startsWith('> ')) { (cita = cita || []).push(enLinea(l.slice(2))); continue; }
    cerrar();
    out.push(enLinea(l));
  }
  cerrar();
  return out.join('\n');
}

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
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);

// Cifras con coma decimal, como la app; el signo menos es el tipográfico (−), como en la guía
const coma = (v, d = 2) => Number(v).toFixed(d).replace('.', ',');
const cuota = v => coma(v, 2);
const unidades = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${coma(Math.abs(v), 2)} u`;
// Con los decimales que lleve, hasta dos: el stake se escribe a mano (2,25 no puede salir 2,3)
const stake = v => { const c = Math.round(Number(v) * 100); return coma(v, c % 100 === 0 ? 0 : c % 10 === 0 ? 1 : 2); };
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

// La liga como etiqueta de Telegram: «NBA» → #NBA, «Liga F» → #LigaF; una combinada de dos ligas, las dos
const hashtags = liga => [...new Set(String(liga || '').split('/').map(l => l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '')).filter(Boolean))]
  .map(l => `#${l}`).join(' ');

/**
 * Pronóstico gratuito. p: { sport, liga, partido, inicio (ISO), seleccion, cuota, stake (u), legs? }
 *   🔥 *PRONÓSTICO GRATIS* · #NBA
 *   🏀 CLE @ CHI · ⏰ 02:00
 *
 *   > 🎯 *Pts + Reb + Ast · Josh Giddey: Menos de 29,5*
 *   > 📈 *@2,10* · Stake 1
 *
 *   (pie)
 * «Stake» va sin negrita a propósito: la regla del stake (llevaStake) busca la palabra seguida del número
 */
function pronostico(p) {
  const d = deporte(p.sport);
  const hora = horaMadrid(p.inicio);
  const out = [['🔥 *PRONÓSTICO GRATIS*', hashtags(p.liga)].filter(Boolean).join(' · ')];
  const combinada = p.legs && p.legs.length > 1;
  // En una combinada, «Combinada de 3» en vez de la lista de partidos, que ya va en cada selección
  const partido = [combinada ? `Combinada de ${p.legs.length}` : p.partido, hora && `⏰ ${hora}`].filter(Boolean).join(' · ');
  if (partido) out.push(`${d.emoji} ${partido}`);
  out.push('');
  if (combinada) {
    p.legs.forEach(l => out.push(`> ${l.sport ? deporte(l.sport).emoji : '🎯'} *${l.seleccion}* @${cuota(l.cuota)}`));
    out.push(`> 📈 Cuota total *@${cuota(p.cuota)}* · Stake ${stake(p.stake)}`);
  } else {
    out.push(`> 🎯 *${p.seleccion}*`, `> 📈 *@${cuota(p.cuota)}* · Stake ${stake(p.stake)}`);
  }
  out.push('', PIE);
  return out.join('\n');
}

const ESTADO = {
  won: ['✅✅✅ *¡ACERTADA!*', 'acertada'], halfwon: ['✅ *ACERTADA A MEDIAS*', 'acertada'],
  lost: ['❌ *FALLADA*', 'fallada'], halflost: ['❌ *FALLADA A MEDIAS*', 'fallada'],
  void: ['➖ *NULA*', 'nula'], cashout: ['➖ *CERRADA ANTES*', 'nula'],
};
const estadoDe = s => ESTADO[s] || null;

/** Resultado. r: { status, sport, seleccion, cuota, stake, u, legs?, mes: { nombre, u, yield } } */
function resultado(r) {
  const e = estadoDe(r.status);
  if (!e) throw new Error(`Estado sin resultado: ${r.status}`);
  const d = deporte(r.sport);
  const out = [e[0]];
  if (r.legs && r.legs.length > 1) {
    r.legs.forEach(l => out.push(`▫️ ${l.seleccion} @${cuota(l.cuota)}`));
    out.push(`${d.emoji} Combinada @${cuota(r.cuota)} · ${stake(r.stake)} u`);
  } else {
    out.push(`${d.emoji} ${r.seleccion} @${cuota(r.cuota)} · ${stake(r.stake)} u`);
  }
  if (e[1] === 'acertada') out.push(`💚 *${unidades(r.u)}*`);
  else if (e[1] === 'fallada') out.push(`🔻 *${unidades(r.u)}* · 💪 Seguimos con la misma gestión`);
  else out.push(r.u ? `➖ *${unidades(r.u)}*` : '↩️ Se devuelve lo apostado');
  if (r.mes) out.push(`📅 ${mayus(r.mes.nombre)}: ${unidades(r.mes.u)} · yield ${pct(r.mes.yield)}`);
  out.push('', PIE);
  return out.join('\n');
}

/** Buenos días. b: { n (pronósticos del día ya preparados), deportes: [sport], primera: 'HH:MM' del primer partido | null } */
function buenosDias(b) {
  const emojis = [...new Set((b.deportes || []).map(s => deporte(s).emoji))].join('');
  const out = ['☀️ *¡Buenos días, equipo!*'];
  if (b.n > 0) {
    out.push(`Hoy hay *${b.n} ${b.n === 1 ? 'pronóstico' : 'pronósticos'}*${emojis ? ` ${emojis}` : ''}`);
    if (b.primera) out.push(`⏰ El primer partido, a las ${b.primera}`);
  } else {
    out.push('Hoy los pronósticos irán saliendo a lo largo del día 👀');
  }
  out.push('', PIE);
  return out.join('\n');
}

// Los resultados a la vista: ✅✅❌; con muchos, contados
function fila(r) {
  const nulas = r.nulas || 0;
  if (r.ganadas + r.perdidas + nulas <= 12) return '✅'.repeat(r.ganadas) + '❌'.repeat(r.perdidas) + '➖'.repeat(nulas);
  return [`✅ ${r.ganadas}`, `❌ ${r.perdidas}`, nulas ? `➖ ${nulas}` : null].filter(Boolean).join(' · ');
}

/** Resumen del día. r: resumen del día (estadisticas.js) y mes: resumen del mes en curso; fecha AAAA-MM-DD; enlace opcional.
 *  Sin pronósticos resueltos no se publica (canal.js): este texto es para cuando los hay */
function resumenDia(r, mes, fecha, enlace) {
  const out = [`🌙 *RESUMEN DEL DÍA* · ${diaCorto(fecha)}`];
  if (r.picks) out.push(`${fila(r)} → *${unidades(r.u)}*`);
  else out.push('Hoy no se ha resuelto ningún pronóstico.');
  if (mes && mes.picks) out.push(`📅 ${mayus(mesDe(fecha))}: ${unidades(mes.u)} · yield ${pct(mes.yield)}`);
  if (enlace) out.push(`🔎 [Todos, uno a uno](${enlace})`);
  out.push('😴 Buenas noches. Mañana, más.', '', PIE);
  return out.join('\n');
}

/** Resumen de una semana o un mes ya cerrados. titulo, con su emoji y sus marcas: «📊 *RESUMEN DE LA SEMANA* · 1-7 de diciembre» */
function resumenPeriodo(titulo, r, enlace) {
  const out = [titulo];
  if (!r.picks) out.push('Sin pronósticos resueltos en este periodo.');
  else out.push(fila(r), `*${unidades(r.u)}* · yield ${pct(r.yield)} · acierto ${coma(r.acierto, r.acierto % 1 ? 1 : 0)} %`);
  if (enlace) out.push(`🔎 [El detalle, uno a uno](${enlace})`);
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
  tituloSemana, tituloMes, horaMadrid, llevaStake, unidades, cuota, conPie, hashtags, aHtml, URL_APP, PIE,
};

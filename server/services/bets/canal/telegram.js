// Cliente mínimo de la Bot API de Telegram para el canal de Sharpex. Sólo lo que hace falta: publicar un flyer (animación),
// una tarjeta (foto con su texto) o un texto, y borrar un mensaje. El token y los chats salen del .env y nunca se guardan en
// la base de datos ni llegan a la interfaz:
//   TELEGRAM_CANAL_TOKEN  token del bot (@BotFather)
//   TELEGRAM_CANAL_ID     el canal de verdad (@usuario o -100…); el bot tiene que ser administrador con permiso para publicar
//   TELEGRAM_PRUEBAS_ID   un canal o chat privado de pruebas: con el modo pruebas encendido, todo va aquí
const API = 'https://api.telegram.org';
const { aHtml } = require('./textos');

const TIMEOUT = 30e3;
// Subir un flyer o una tarjeta tarda más que un texto: con 30 s, Telegram a veces publicaba después de que diéramos el envío por
// fallido, y el reintento lo repetía
const TIMEOUT_SUBIDA = 90e3;
// Sin respuesta no se sabe si salió: Telegram no tiene una clave para no repetir un envío. Este principio del error es el que
// canal.js mira para no reintentarlo solo
const SIN_RESPUESTA = 'Telegram no contestó';

const configurado = () => !!process.env.TELEGRAM_CANAL_TOKEN && !!(process.env.TELEGRAM_CANAL_ID || process.env.TELEGRAM_PRUEBAS_ID);
// A qué chat va: el de pruebas mientras esté el modo pruebas (si no hay chat de pruebas, nada sale)
function chatDe(pruebas) {
  const id = pruebas ? process.env.TELEGRAM_PRUEBAS_ID : process.env.TELEGRAM_CANAL_ID;
  if (!id) throw new Error(pruebas ? 'Falta TELEGRAM_PRUEBAS_ID en el .env: con el modo pruebas no se publica en el canal de verdad' : 'Falta TELEGRAM_CANAL_ID en el .env');
  return id;
}

async function llamar(metodo, cuerpo) {
  const token = process.env.TELEGRAM_CANAL_TOKEN;
  if (!token) throw new Error('Falta TELEGRAM_CANAL_TOKEN en el .env');
  const ctrl = new AbortController();
  const espera = cuerpo instanceof FormData ? TIMEOUT_SUBIDA : TIMEOUT;
  const t = setTimeout(() => ctrl.abort(), espera);
  try {
    const opts = cuerpo instanceof FormData ? { method: 'POST', body: cuerpo } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) };
    const r = await fetch(`${API}/bot${token}/${metodo}`, { ...opts, signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    // El texto de error de Telegram es claro («chat not found», «not enough rights…»): se enseña tal cual en el registro
    if (!j.ok) throw new Error(`Telegram: ${j.description || `HTTP ${r.status}`}`);
    return j.result;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`${SIN_RESPUESTA} en ${espera / 1000} s: puede que sí se publicara; mira el canal antes de volver a publicarlo`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

// Los textos van con las marcas de textos.js y salen en HTML. El pie de una foto o un GIF admite 1024 caracteres: se corta antes
// de pasarlo a HTML, para no partir una etiqueta
const pieDeFoto = t => aHtml(String(t).slice(0, 1000));

// Animación (los flyers MP4 sin audio, que Telegram reproduce como GIF). archivo: { file_id } ya subido, o { buffer, nombre }.
// Devuelve { id, fileId }: el file_id se guarda para no volver a subir el mismo flyer
async function animacion(pruebas, archivo, texto) {
  const chat = chatDe(pruebas);
  let res;
  if (archivo.file_id) {
    res = await llamar('sendAnimation', { chat_id: chat, animation: archivo.file_id, ...(texto ? { caption: pieDeFoto(texto), parse_mode: 'HTML' } : {}) });
  } else {
    const fd = new FormData();
    fd.append('chat_id', chat);
    fd.append('animation', new Blob([archivo.buffer], { type: 'video/mp4' }), archivo.nombre || 'flyer.mp4');
    if (texto) { fd.append('caption', pieDeFoto(texto)); fd.append('parse_mode', 'HTML'); }
    res = await llamar('sendAnimation', fd);
  }
  return { id: res.message_id, fileId: res.animation?.file_id || res.document?.file_id || null };
}

// Tarjeta: la imagen con su texto como pie (hasta 1024 caracteres; los de la guía andan por 250-400)
async function foto(pruebas, png, texto) {
  const fd = new FormData();
  fd.append('chat_id', chatDe(pruebas));
  fd.append('photo', new Blob([png], { type: 'image/png' }), 'sharpex.png');
  if (texto) { fd.append('caption', pieDeFoto(texto)); fd.append('parse_mode', 'HTML'); }
  const res = await llamar('sendPhoto', fd);
  return { id: res.message_id };
}

async function texto(pruebas, t) {
  const res = await llamar('sendMessage', { chat_id: chatDe(pruebas), text: aHtml(t), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  return { id: res.message_id };
}

// Telegram sólo deja borrar mensajes del canal durante 48 h
const borrar = (pruebas, id) => llamar('deleteMessage', { chat_id: chatDe(pruebas), message_id: Number(id) });

// Para «Probar el bot»: quién es y si llega al chat (sin publicar nada)
async function comprobar(pruebas) {
  const yo = await llamar('getMe', {});
  const chat = await llamar('getChat', { chat_id: chatDe(pruebas) });
  return { bot: yo.username, chat: chat.title || chat.username || String(chat.id) };
}

module.exports = { SIN_RESPUESTA, configurado, animacion, foto, texto, borrar, comprobar };

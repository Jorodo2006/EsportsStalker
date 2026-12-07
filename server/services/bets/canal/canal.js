// Centro de control del canal de Telegram (Administración → Canal de Telegram). El canal se maneja desde la app:
// - cada apuesta de la cuenta oficial (canal_ajustes.usuario) deja un borrador de pronóstico en la bandeja, con su texto y
//   su tarjeta, que un administrador publica con un botón;
// - al resolverse una apuesta publicada sale sola su acertada, fallada o nula;
// - a su hora salen solos los buenos días y los resúmenes (del día, de la semana los lunes y del mes el día 1);
// - todo queda en bets.canal_posts, que es la bandeja y el registro a la vez.
// Excepción a «el administrador nunca ve apuestas de otro usuario» (AGENTS.md): sólo las de la cuenta oficial, que un
// administrador designa a propósito para que sus apuestas se publiquen. Siempre filtrando por su user_id.
const fs = require('fs');
const path = require('path');
const { query, tx } = require('../../../shared/db');
const { fail } = require('../../../shared/service');
const store = require('../store');
const textos = require('./textos');
const est = require('./estadisticas');
const tarjetas = require('./tarjetas');
const telegram = require('./telegram');
const caras = require('./caras');
const client = require('../../../shared/client');

const FLYERS = path.join(__dirname, 'flyers');
const FLYER_NOMBRES = fs.readdirSync(FLYERS).filter(f => f.endsWith('.mp4')).map(f => f.slice(0, -4));
// Las fotos y escudos sólo de los servidores de imágenes que ya usa la app (los mismos que predictions.js)
const IMAGEN = /^https:\/\/(?:a\.espncdn\.com|media-cdn\.incrowdsports\.com|media-cdn\.cortextech\.io|(?:upload|thumb)\.wikimedia\.org)\/[^\s?#]{1,300}$/i;
// Las fotos de tenistas subidas por un administrador (tennis/fotos.js), del servicio de tenis por la red de Docker
const SUBIDA = new RegExp(`^${client.URLS.tennis.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/api/tennis/foto/[^\\s/#?&]{1,120}(\\?v=\\d+)?$`);
const imagenPermitida = url => IMAGEN.test(url) || SUBIDA.test(url);
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
// Si el servicio estuvo parado, una publicación programada sale como mucho 3 h tarde; más, se salta (unos buenos días a
// las seis de la tarde quedan peor que no ponerlos)
const MARGEN_MIN = 180;

// ---------- ajustes ----------
async function ajustes() {
  const { rows } = await query('SELECT usuario, activo, pruebas, horarios, file_ids FROM bets.canal_ajustes WHERE id = 1');
  const r = rows[0] || {};
  return {
    usuario: r.usuario ? String(r.usuario) : null, activo: !!r.activo, pruebas: r.pruebas !== false, horarios: r.horarios || {},
    fileIds: r.file_ids || {}, telegram: telegram.configurado(),
  };
}
const paraUi = a => ({ usuario: a.usuario, activo: a.activo, pruebas: a.pruebas, horarios: a.horarios, telegram: a.telegram });

async function actorDe(id) {
  const { rows } = await query('SELECT id, username FROM bets.users WHERE id = $1', [id]);
  if (!rows[0]) throw fail('Inicia sesión', 401);
  return rows[0];
}
// Cada acción del centro de control queda en el registro de administradores, como las de cuentas
async function anotar(actorId, accion, post, detalle = {}) {
  const a = actorId ? await actorDe(actorId) : { id: null, username: 'programador' };
  await query('INSERT INTO bets.admin_log (admin_id, admin_name, action, target_id, target_name, detail) VALUES ($1, $2, $3, $4, $5, $6::jsonb)',
    [a.id, a.username, accion, post ? post.id : null, post ? post.kind : null, JSON.stringify(detalle)]);
}

async function guardarAjustes(actorId, patch = {}) {
  const sets = [], vals = [];
  const poner = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  if ('usuario' in patch) {
    if (patch.usuario == null || patch.usuario === '') poner('usuario', null);
    else {
      const id = String(patch.usuario);
      const { rows } = await query('SELECT id FROM bets.users WHERE id = $1', [/^\d+$/.test(id) ? id : 0]);
      if (!rows[0]) throw fail('No existe esa cuenta', 400);
      poner('usuario', id);
    }
  }
  if (typeof patch.activo === 'boolean') poner('activo', patch.activo);
  if (typeof patch.pruebas === 'boolean') poner('pruebas', patch.pruebas);
  if (patch.horarios && typeof patch.horarios === 'object') {
    const h = {};
    for (const k of ['buenosDias', 'resumenDia', 'resumenSemana', 'resumenMes']) {
      const v = String(patch.horarios[k] ?? '');
      if (!HORA.test(v)) throw fail('Las horas van como 09:00', 400);
      h[k] = v;
    }
    poner('horarios', JSON.stringify(h));
  }
  if (sets.length) {
    await query(`UPDATE bets.canal_ajustes SET ${sets.join(', ')}, updated_at = now() WHERE id = 1`, vals);
    oficial = { t: 0, id: null };
    await anotar(actorId, 'canal.ajustes', null, Object.fromEntries(Object.entries(patch).filter(([k]) => ['usuario', 'activo', 'pruebas', 'horarios'].includes(k))));
  }
  return paraUi(await ajustes());
}

// ---------- de una apuesta a lo que se publica ----------
async function unidadDe(usuario) {
  const s = await store.getSettings(usuario);
  const u = Number(s.unitSize);
  return u > 0 ? u : 1;
}

// La línea que se lee del pronóstico: la de la recomendación si salió de ahí («Black: más de 19,5 pts + reb»); si no, el
// mercado y la selección tal y como se apuntaron, con coma decimal como en la app («Menos de 29.5» → «Menos de 29,5»)
const lineaDe = b => (b.ref?.modelo?.titulo || [b.market, b.selection].filter(Boolean).join(': ') || b.selection || '')
  .trim().replace(/(\d)\.(\d)/g, '$1,$2');

function cuandoDe(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const dia = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return `${dia.charAt(0).toUpperCase() + dia.slice(1)} · ${textos.horaMadrid(iso)}`;
}

// Todo lo de un pronóstico: el texto, el flyer de su deporte y los datos de la tarjeta (con las direcciones de las imágenes;
// se descargan al pintarla). cara: la de su partido (caras.js); sin ella, la que traía la recomendación
function pronosticoDe(b, unidad, cara = undefined, fiab = null) {
  const m = b.ref?.modelo || null;
  const legs = b.legs && b.legs.length > 1 ? b.legs.map(l => ({ seleccion: lineaDe(l), cuota: l.odds })) : null;
  const stakeU = Math.round(((Number(b.stake) || 0) / unidad) * 100) / 100;
  // Sin argumento (decisión del 4-12-2026): las notas de la apuesta no salen en el canal
  const comun = { sport: b.sport, liga: b.league, seleccion: lineaDe(b), cuota: b.odds, stake: stakeU };
  const partido = m?.partido || b.event;
  const texto = textos.pronostico({ ...comun, partido, inicio: b.ref?.start, legs });
  const c = (cara === undefined ? caras.desdeModelo(m?.cara) : cara) || {};
  const tarjeta = {
    tipo: 'pronostico',
    datos: {
      ...comun, partido, cuando: cuandoDe(b.ref?.start), fiab: m?.fiab ?? fiab,
      jugador: c.foto ? c.jugador || '' : '', foto: c.foto || null, escudos: c.escudos || null, equipos: c.equipos || null,
    },
  };
  return { texto, flyer: textos.deporte(b.sport).flyer, tarjeta, betId: b.id };
}

function resultadoDe(b, unidad, mes, mesNombre) {
  const g = est.beneficio(b);
  const stakeU = Math.round(((Number(b.stake) || 0) / unidad) * 100) / 100;
  const u = Math.round((g / unidad) * 100) / 100;
  const e = textos.estadoDe(b.status);
  const legs = b.legs && b.legs.length > 1 ? b.legs.map(l => ({ seleccion: lineaDe(l), cuota: l.odds })) : null;
  const texto = textos.resultado({ status: b.status, seleccion: lineaDe(b), cuota: b.odds, stake: stakeU, u, legs, mes: mes && mes.picks ? { nombre: mesNombre, u: mes.u, yield: mes.yield } : null });
  const flyer = e[1] === 'acertada' ? 'acertada' : e[1] === 'fallada' ? 'fallada' : 'nula';
  const tarjeta = {
    tipo: 'resultado',
    datos: {
      estado: flyer, sport: b.sport, liga: b.league, seleccion: lineaDe(b), partido: b.ref?.modelo?.partido || b.event,
      cuota: b.odds, stake: stakeU, u, mes: mes && mes.picks ? `${mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1)}: ${textos.unidades(mes.u)} · yield ${mes.yield > 0 ? '+' : ''}${String(mes.yield).replace('.', ',')} %` : '',
    },
  };
  return { texto, flyer, tarjeta, betId: b.id };
}

// ---------- imágenes de las tarjetas ----------
const cacheImg = new Map();
async function imagen(url) {
  if (!url || !imagenPermitida(url)) return null;
  if (cacheImg.has(url)) return cacheImg.get(url);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10e3) });
    const tipo = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\/(png|jpe?g|webp)/.test(tipo)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 3e6) return null;
    const uri = `data:${tipo.split(';')[0]};base64,${buf.toString('base64')}`;
    if (cacheImg.size > 200) cacheImg.delete(cacheImg.keys().next().value);
    cacheImg.set(url, uri);
    return uri;
  } catch (_) {
    return null;
  }
}
// La fiabilidad del cálculo de una línea, del registro de recomendaciones (bets.predictions, lo que la app calculó para ese
// partido, mercado y selección; son del modelo, no de ningún usuario). Así la lleva cualquier apuesta, salga de donde salga: la
// cuota de la tarjeta del partido, la ficha o el plan. null si la app no la calculó (el ganador en baloncesto, que el modelo no
// hace, o un partido sin recomendaciones)
async function fiabDe(ref) {
  if (!ref || !ref.match || !ref.key || !ref.out) return null;
  const { rows } = await query('SELECT rel FROM bets.predictions WHERE match = $1 AND key = $2 AND out = $3 AND rel IS NOT NULL', [ref.match, ref.key, ref.out]);
  if (rows[0]) return Number(rows[0].rel);
  // Un mercado del partido entero que la app no calcula (el ganador en baloncesto): la fiabilidad con la que calcula ese partido,
  // la mediana de sus líneas de partido y de equipo (en baloncesto, los puntos de cada equipo y el total, de la misma proyección).
  // Las de jugador no cuentan: dependen de cada jugador. Sin ninguna línea del partido, nada
  if (/^(player|fprop|wmx)\|/.test(ref.key)) return null;
  const m = await query(`SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY rel)) AS rel FROM bets.predictions
    WHERE match = $1 AND rel IS NOT NULL AND key !~ '^(player|fprop|wmx)[|]'`, [ref.match]);
  return m.rows[0] && m.rows[0].rel != null ? Number(m.rows[0].rel) : null;
}
// La de la apuesta de un borrador: sólo de la cuenta oficial (regla 7: siempre filtrando por su user_id)
async function fiabDeApuesta(betId) {
  const usuario = await cuentaOficial();
  if (!betId || !usuario) return null;
  const { rows } = await query('SELECT ref FROM bets.bets WHERE id = $1 AND user_id = $2', [betId, usuario]);
  return rows[0] ? fiabDe(rows[0].ref) : null;
}

// betId: el de un pronóstico. Una tarjeta guardada sin fiabilidad (de antes, o porque la recomendación se registró después de
// apuntar la apuesta) la busca al pintarse
async function pintar(tarjeta, betId = null) {
  const d = { ...tarjeta.datos };
  if (tarjeta.tipo === 'pronostico' && d.fiab == null && betId) d.fiab = await fiabDeApuesta(betId).catch(() => null);
  if (d.foto) d.foto = await imagen(d.foto);
  if (d.escudos) {
    const e = await Promise.all(d.escudos.map(imagen));
    d.escudos = e.every(Boolean) ? e : null;
  }
  return tarjetas.render(tarjeta.tipo, d);
}

// ---------- bandeja y registro ----------
const aPost = r => ({
  id: String(r.id), kind: r.kind, betId: r.bet_id, state: r.state, clave: r.clave, texto: r.payload?.texto || '', flyer: r.payload?.flyer || null,
  tarjeta: !!r.payload?.tarjeta, messageIds: (r.message_ids || []).map(String), pruebas: !!r.pruebas, error: r.error, por: r.username || null,
  createdAt: r.created_at, publishedAt: r.published_at,
});
async function lista(vista) {
  const where = vista === 'bandeja' ? "p.state IN ('borrador', 'error')" : "p.state NOT IN ('borrador')";
  const { rows } = await query(`SELECT p.*, u.username FROM bets.canal_posts p LEFT JOIN bets.users u ON u.id = p.user_id
    WHERE ${where} ORDER BY coalesce(p.published_at, p.created_at) DESC LIMIT 200`);
  return rows.map(aPost);
}
async function post(id) {
  const { rows } = await query('SELECT * FROM bets.canal_posts WHERE id = $1', [/^\d+$/.test(String(id)) ? String(id) : 0]);
  if (!rows[0]) throw fail('No existe esa publicación', 404);
  return rows[0];
}
async function tarjetaPng(id) {
  const p = await post(id);
  if (!p.payload?.tarjeta) throw fail('Esta publicación no lleva tarjeta', 404);
  return pintar(p.payload.tarjeta, p.kind === 'pronostico' ? p.bet_id : null);
}

// Crea o rehace una publicación por su clave. Una ya publicada, descartada o retirada no se toca
async function guardarBorrador(kind, clave, payload, betId = null) {
  const { rows } = await query(`INSERT INTO bets.canal_posts (kind, clave, payload, bet_id) VALUES ($1, $2, $3::jsonb, $4)
    ON CONFLICT (clave) DO UPDATE SET error = NULL,
      -- si un administrador ya retocó el texto, se rehace todo menos el texto
      payload = CASE WHEN bets.canal_posts.payload ? 'editado'
        THEN EXCLUDED.payload || jsonb_build_object('texto', bets.canal_posts.payload -> 'texto', 'editado', true)
        ELSE EXCLUDED.payload END
      WHERE bets.canal_posts.state IN ('borrador', 'error') RETURNING *`, [kind, clave, JSON.stringify(payload), betId]);
  return rows[0] || null;
}

// ---------- publicar ----------
const enCurso = new Set();
async function flyerArchivo(nombre, a) {
  if (!FLYER_NOMBRES.includes(nombre)) return null;
  if (a.fileIds[nombre]) return { file_id: a.fileIds[nombre] };
  return { buffer: fs.readFileSync(path.join(FLYERS, `${nombre}.mp4`)), nombre: `sharpex-${nombre}.mp4` };
}
async function enviar(p, a) {
  const ids = [];
  const pl = p.payload || {};
  if (pl.flyer) {
    const archivo = await flyerArchivo(pl.flyer, a);
    if (archivo) {
      const r = await telegram.animacion(a.pruebas, archivo, pl.tarjeta ? '' : textos.conPie(pl.texto));
      ids.push(r.id);
      // el file_id vale para cualquier chat del mismo bot: el flyer ya no se vuelve a subir
      if (r.fileId && !archivo.file_id) await query("UPDATE bets.canal_ajustes SET file_ids = file_ids || jsonb_build_object($1::text, $2::text) WHERE id = 1", [pl.flyer, r.fileId]);
      if (!pl.tarjeta) return ids;
    }
  }
  // El pie va siempre, aunque al retocar el texto se haya borrado
  if (pl.tarjeta) ids.push((await telegram.foto(a.pruebas, await pintar(pl.tarjeta, p.kind === 'pronostico' ? p.bet_id : null), textos.conPie(pl.texto))).id);
  else ids.push((await telegram.texto(a.pruebas, textos.conPie(pl.texto))).id);
  return ids;
}
async function publicar(id, actorId = null) {
  const key = String(id);
  if (enCurso.has(key)) throw fail('Ya se está publicando', 409);
  enCurso.add(key);
  try {
    const p = await post(id);
    if (!['borrador', 'error'].includes(p.state)) throw fail('Esa publicación ya no está pendiente', 409);
    const a = await ajustes();
    if (!a.telegram) throw fail('Falta configurar el bot en el .env (TELEGRAM_CANAL_TOKEN y el canal)', 400);
    try {
      const ids = await enviar(p, a);
      await query(`UPDATE bets.canal_posts SET state = 'publicado', message_ids = $2, pruebas = $3, published_at = now(), error = NULL, user_id = $4 WHERE id = $1`,
        [p.id, ids, a.pruebas, actorId]);
      await anotar(actorId, 'canal.publicar', p, { pruebas: a.pruebas, mensajes: ids.length });
    } catch (e) {
      if (e.status) throw e;
      await query(`UPDATE bets.canal_posts SET state = 'error', error = $2 WHERE id = $1`, [p.id, String(e.message).slice(0, 500)]);
      throw fail(e.message, 502);
    }
    return aPost(await post(id));
  } finally {
    enCurso.delete(key);
  }
}

async function editar(id, actorId, patch = {}) {
  const p = await post(id);
  if (!['borrador', 'error'].includes(p.state)) throw fail('Sólo se puede editar lo que no se ha publicado', 409);
  const pl = { ...p.payload };
  if (typeof patch.texto === 'string') {
    const t = patch.texto.trim();
    if (!t || t.length > 1024) throw fail('El texto tiene que tener entre 1 y 1024 caracteres', 400);
    pl.texto = t;
    pl.editado = true;
  }
  await query('UPDATE bets.canal_posts SET payload = $2::jsonb WHERE id = $1', [p.id, JSON.stringify(pl)]);
  await anotar(actorId, 'canal.editar', p);
  return aPost(await post(id));
}
async function descartar(id, actorId) {
  const p = await post(id);
  if (!['borrador', 'error'].includes(p.state)) throw fail('Esa publicación ya no está pendiente', 409);
  await query(`UPDATE bets.canal_posts SET state = 'descartado', user_id = $2 WHERE id = $1`, [p.id, actorId]);
  await anotar(actorId, 'canal.descartar', p);
  return aPost(await post(id));
}
// Borrar del canal lo publicado (Telegram sólo deja durante 48 h)
async function retirar(id, actorId) {
  const p = await post(id);
  if (p.state !== 'publicado') throw fail('Sólo se retira lo publicado', 409);
  const a = await ajustes();
  for (const m of p.message_ids || []) await telegram.borrar(p.pruebas, m).catch(e => { throw fail(e.message, 502); });
  await query(`UPDATE bets.canal_posts SET state = 'retirado', user_id = $2 WHERE id = $1`, [p.id, actorId]);
  await anotar(actorId, 'canal.retirar', p, { pruebas: a.pruebas });
  return aPost(await post(id));
}
// Publicar a mano: un flyer de la biblioteca con un texto (un «en directo», una pieza de la app...)
async function manual(actorId, body = {}) {
  // El pie (la app, juegoseguro.es y la ayuda) se añade si no lo lleva
  const texto = String(body.texto || '').trim() ? textos.conPie(String(body.texto)) : '';
  if (!texto || texto.length > 1024) throw fail('Escribe el texto (con el pie, hasta 1024 caracteres)', 400);
  const flyer = body.flyer && FLYER_NOMBRES.includes(String(body.flyer)) ? String(body.flyer) : null;
  const { rows } = await query(`INSERT INTO bets.canal_posts (kind, payload, user_id) VALUES ('manual', $1::jsonb, $2) RETURNING id`,
    [JSON.stringify({ texto, flyer }), actorId]);
  return publicar(rows[0].id, actorId);
}
async function probar() {
  const a = await ajustes();
  if (!a.telegram) throw fail('Falta configurar el bot en el .env (TELEGRAM_CANAL_TOKEN y el canal)', 400);
  try { return { ...(await telegram.comprobar(a.pruebas)), pruebas: a.pruebas }; } catch (e) { throw fail(e.message, 502); }
}

// ---------- enganches con las apuestas ----------
// La cuenta oficial, recordada 30 s: el resolvedor pasa por cientos de apuestas en cada vuelta y casi ninguna es suya
let oficial = { t: 0, id: null };
async function cuentaOficial() {
  if (Date.now() - oficial.t > 30e3) oficial = { t: Date.now(), id: (await ajustes()).usuario };
  return oficial.id;
}
// Al guardar una apuesta (la ruta de la app y el resolvedor). Sólo hace algo con las de la cuenta oficial
async function alGuardar(userId, bet) {
  if (!bet || String(userId) !== (await cuentaOficial())) return;
  const a = await ajustes();
  const unidad = await unidadDe(a.usuario);
  if (bet.status === 'pending') {
    const [cara, fiab] = await Promise.all([caras.caraDe(bet).catch(() => null), fiabDe(bet.ref).catch(() => null)]);
    await guardarBorrador('pronostico', `pronostico:${bet.id}`, pronosticoDe(bet, unidad, cara, fiab), bet.id);
    return;
  }
  // Resuelta: su resultado sale solo, pero sólo si el pronóstico llegó a publicarse
  const { rows } = await query(`SELECT 1 FROM bets.canal_posts WHERE clave = $1 AND state = 'publicado'`, [`pronostico:${bet.id}`]);
  if (!rows[0]) return;
  const hoy = est.ymdMadrid();
  const bets = await store.listBets(a.usuario);
  const mes = est.resumen(bets, `${hoy.slice(0, 7)}-01`, hoy, unidad);
  const mesNombre = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', month: 'long' }).format(new Date());
  const r = await guardarBorrador('resultado', `resultado:${bet.id}`, resultadoDe(bet, unidad, mes, mesNombre), bet.id);
  if (r && a.activo) await publicar(r.id).catch(e => console.error('canal: resultado', e.message));
}
// Al borrar una apuesta de la cuenta oficial, su borrador se descarta (lo ya publicado se queda en el registro)
async function alBorrar(userId, betId) {
  if (String(userId) !== (await cuentaOficial())) return;
  await query(`UPDATE bets.canal_posts SET state = 'descartado' WHERE clave = $1 AND state IN ('borrador', 'error')`, [`pronostico:${betId}`]);
}

// ---------- programador ----------
function horaMadridAhora(d = new Date()) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}
const minutos = hhmm => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toca = (ahora, hora) => HORA.test(hora || '') && minutos(ahora) >= minutos(hora) && minutos(ahora) < minutos(hora) + MARGEN_MIN;

async function programar(ahora = new Date()) {
  const a = await ajustes();
  if (!a.activo || !a.usuario || !a.telegram) return;
  const hoy = est.ymdMadrid(ahora), hm = horaMadridAhora(ahora), h = a.horarios;
  const diaSemana = new Date(`${hoy}T12:00:00Z`).getUTCDay();
  const pend = [];
  const bets = await store.listBets(a.usuario);
  const unidad = await unidadDe(a.usuario);
  if (toca(hm, h.buenosDias)) {
    const delDia = bets.filter(b => b.status === 'pending' && b.date === hoy);
    const horas = delDia.map(b => textos.horaMadrid(b.ref?.start)).filter(Boolean).sort();
    pend.push(['buenos_dias', `buenos_dias:${hoy}`, { texto: textos.buenosDias({ n: delDia.length, deportes: delDia.map(b => b.sport), primera: horas[0] || null }), flyer: 'buenos-dias' }]);
  }
  if (toca(hm, h.resumenDia)) {
    const r = est.resumen(bets, hoy, hoy, unidad), mes = est.resumen(bets, `${hoy.slice(0, 7)}-01`, hoy, unidad);
    pend.push(['resumen_dia', `resumen_dia:${hoy}`, { texto: textos.resumenDia(r, mes, hoy), flyer: 'resumen-dia' }]);
  }
  if (diaSemana === 1 && toca(hm, h.resumenSemana)) {
    const [desde, hasta] = est.semanaAnterior(hoy);
    const r = est.resumen(bets, desde, hasta, unidad);
    const titulo = textos.tituloSemana(desde, hasta);
    pend.push(['resumen_semana', `resumen_semana:${desde}`, {
      texto: textos.resumenPeriodo(`RESUMEN DE LA SEMANA · ${titulo}`, r), flyer: 'resumen-semanal',
      tarjeta: r.picks ? { tipo: 'resumen', datos: { periodo: titulo, titulo: 'Resumen de la semana', r } } : null,
    }]);
  }
  if (hoy.endsWith('-01') && toca(hm, h.resumenMes)) {
    const [desde, hasta, ym] = est.mesAnterior(hoy);
    const r = est.resumen(bets, desde, hasta, unidad);
    pend.push(['resumen_mes', `resumen_mes:${ym}`, {
      texto: textos.resumenPeriodo(`${textos.tituloMes(ym).toUpperCase()} EN SHARPEX`, r), flyer: 'resumen-semanal',
      tarjeta: r.picks ? { tipo: 'resumen', datos: { periodo: textos.tituloMes(ym), titulo: 'Resumen del mes', r } } : null,
    }]);
  }
  for (const [kind, clave, payload] of pend) {
    // La clave del día hace que, publicada una vez, no se repita aunque el programador vuelva a pasar. Si falló (Telegram no
    // respondía, faltaba algo en el .env), se reintenta cada REINTENTO_MIN mientras siga en su margen, con el texto que tenía (por
    // si se editó en la bandeja). Lo descartado a mano no vuelve a salir
    if (Date.now() - (reintentos.get(clave) || 0) < REINTENTO_MIN * 60e3) continue;
    const { rows } = await query(`INSERT INTO bets.canal_posts (kind, clave, payload) VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (clave) DO UPDATE SET state = bets.canal_posts.state WHERE bets.canal_posts.state = 'error' RETURNING id`, [kind, clave, JSON.stringify(payload)]);
    if (!rows[0]) continue;
    reintentos.set(clave, Date.now());
    await publicar(rows[0].id).catch(e => console.error(`canal: ${kind}`, e.message));
  }
}
// Cuándo se intentó por última vez cada publicación automática (en memoria: tras un reinicio se intenta al momento)
const REINTENTO_MIN = 5;
const reintentos = new Map();

function startCanal() {
  const pasar = () => programar().catch(e => console.error('canal: programador', e.message));
  setTimeout(pasar, 20e3);
  setInterval(pasar, 60e3);
}

// Lo que ve la pestaña: ajustes, bandeja, registro y las próximas automáticas
async function resumenPanel(vista = 'bandeja') {
  const a = await ajustes();
  const flyers = FLYER_NOMBRES;
  if (vista === 'ajustes') return { ajustes: paraUi(a), flyers };
  return { ajustes: paraUi(a), flyers, posts: await lista(vista) };
}

module.exports = {
  ajustes, guardarAjustes, resumenPanel, tarjetaPng, publicar, editar, descartar, retirar, manual, probar, alGuardar, alBorrar, startCanal,
  programar, pronosticoDe, resultadoDe,
};

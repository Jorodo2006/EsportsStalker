// Centro de control del canal de Telegram (pantalla Telegram, /telegram, sólo de administradores). El canal se maneja desde la app:
// - un administrador marca «Subir a Telegram» en el cupón al registrar su apuesta (registrar), y su pronóstico (texto y tarjeta)
//   queda en la bandeja, que cualquier administrador publica con un botón o descarta (desde el 10-12-2026; antes subía todo lo de
//   una cuenta oficial). Desde el 17-12-2026 la apuesta se apunta en la cuenta oficial que se elige en Ajustes, con el stake del
//   canal, y en la de quien la sube sólo si marca «Contar en mis estadísticas»; sin cuenta oficial, en la suya. La de la
//   cuenta oficial (copia) se borra si su pronóstico no llega a publicarse o se retira. Si al jugador o luchador le falta la foto,
//   se le pone desde la bandeja;
// - al resolverse una apuesta publicada sale sola su acertada, fallada o nula;
// - a su hora salen solos los buenos días y los resúmenes (del día, de la semana los lunes y del mes el día 1), con lo publicado;
// - todo queda en bets.canal_posts, que es la bandeja y el registro a la vez.
// Excepción a «el administrador nunca ve apuestas de otro usuario» (AGENTS.md): sólo las marcadas para el canal (las que el canal
// apuntó en la cuenta oficial y las que un administrador subió desde la suya). Siempre a través de bets.canal_posts
// (store.canalBets), nunca por el usuario. Y el canal es lo único que apunta o borra apuestas en otra cuenta: sus copias en la oficial.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { query, tx } = require('../../../shared/db');
const { fail } = require('../../../shared/service');
const store = require('../store');
const textos = require('./textos');
const est = require('./estadisticas');
const tarjetas = require('./tarjetas');
const bloque = require('./bloque');
const recorte = require('./recorte');
const telegram = require('./telegram');
const caras = require('./caras');
const fotos = require('./fotos');
const client = require('../../../shared/client');

const FLYERS = path.join(__dirname, 'flyers');
const FLYER_NOMBRES = fs.readdirSync(FLYERS).filter(f => f.endsWith('.mp4')).map(f => f.slice(0, -4));
// Las fotos y escudos sólo de los servidores de imágenes que ya usa la app (los mismos que predictions.js), con o sin parámetros
// detrás: las de Wikipedia llegan desde diciembre de 2026 con ?utm_source=… y se quedaban fuera (tarjeta sin la foto del tenista)
const IMAGEN = /^https:\/\/(?:a\.espncdn\.com|media-cdn\.incrowdsports\.com|media-cdn\.cortextech\.io|(?:upload|thumb)\.wikimedia\.org)\/[^\s?#]{1,300}(?:\?[^\s#]{1,300})?$/i;
// Las fotos de tenistas subidas por un administrador (tennis/fotos.js), del servicio de tenis por la red de Docker
const SUBIDA = new RegExp(`^${client.URLS.tennis.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/api/tennis/foto/[^\\s/#?&]{1,120}(\\?v=\\d+)?$`);
// Las de SofaScore de los luchadores (mma/sofascore.js), del servicio de MMA
const SOFA_MMA = new RegExp(`^${client.URLS.mma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/api/mma/foto/[A-Za-z0-9%:-]{1,120}(\\?v=\\d+)?$`);
const imagenPermitida = url => IMAGEN.test(url) || SUBIDA.test(url) || SOFA_MMA.test(url);
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
// Si el servicio estuvo parado, una publicación programada sale como mucho 3 h tarde; más, se salta (unos buenos días a
// las seis de la tarde quedan peor que no ponerlos)
const MARGEN_MIN = 180;

// ---------- ajustes ----------
// oficial: la cuenta donde se apuntan las apuestas que se suben a Telegram (canal_ajustes.usuario, migraciones 027 y 033); null: en
// la de quien la sube
async function ajustes() {
  const { rows } = await query(`SELECT a.usuario, u.username AS oficial_nombre, a.activo, a.pruebas, a.horarios, a.file_ids
    FROM bets.canal_ajustes a LEFT JOIN bets.users u ON u.id = a.usuario WHERE a.id = 1`);
  const r = rows[0] || {};
  return {
    oficial: r.usuario ? String(r.usuario) : null, oficialNombre: r.oficial_nombre || null,
    activo: !!r.activo, pruebas: r.pruebas !== false, horarios: r.horarios || {}, fileIds: r.file_ids || {}, telegram: telegram.configurado(),
  };
}
const paraUi = a => ({ oficial: a.oficial, oficialNombre: a.oficialNombre, activo: a.activo, pruebas: a.pruebas, horarios: a.horarios, telegram: a.telegram });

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
  if ('oficial' in patch) {
    if (patch.oficial == null || patch.oficial === '') poner('usuario', null);
    else {
      const id = String(patch.oficial);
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
    await anotar(actorId, 'canal.ajustes', null, Object.fromEntries(Object.entries(patch).filter(([k]) => ['oficial', 'activo', 'pruebas', 'horarios'].includes(k))));
  }
  return paraUi(await ajustes());
}

// ---------- de una apuesta a lo que se publica ----------
// La unidad de una cuenta, como la de su Mis apuestas (useUnit): su «Tamaño de la unidad» o, sin él, el 1 % de su banca inicial
async function unidadDe(usuario) {
  const s = await store.getSettings(usuario);
  const u = Number(s.unitSize) || (Number(s.initialBankroll) || 0) / 100;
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
  const legs = b.legs && b.legs.length > 1 ? b.legs.map(l => ({ seleccion: lineaDe(l), cuota: l.odds, sport: l.sport || l.ref?.sport || null })) : null;
  const stakeU = Math.round(((Number(b.stake) || 0) / unidad) * 100) / 100;
  // Sin argumento (decisión del 4-12-2026): las notas de la apuesta no salen en el canal
  const comun = { sport: b.sport, liga: b.league, seleccion: lineaDe(b), cuota: b.odds, stake: stakeU };
  const partido = m?.partido || b.event;
  const texto = textos.pronostico({ ...comun, partido, inicio: b.ref?.start, legs });
  const c = (cara === undefined ? caras.desdeModelo(m?.cara) : cara) || {};
  // Una combinada lleva en la tarjeta una fila por selección con su cara (caras.js); sin buscarla, la de su recomendación
  const piernas = legs ? b.legs.map((l, i) => {
    const pc = (c.piernas ? c.piernas[i] : caras.desdeModelo(l.ref?.modelo?.cara)) || {};
    return { ...legs[i], sport: legs[i].sport || b.sport, partido: l.ref?.modelo?.partido || l.event || '', foto: pc.foto || null, escudos: pc.escudos || null };
  }) : null;
  const tarjeta = {
    tipo: 'pronostico',
    datos: {
      ...comun, partido, cuando: cuandoDe(b.ref?.start), fiab: m?.fiab ?? fiab, piernas,
      jugador: c.foto ? c.jugador || '' : '', foto: c.foto || null, escudos: c.escudos || null, equipos: c.equipos || null,
    },
  };
  // faltan: los jugadores sin foto, para que la bandeja deje ponérsela (caras.js)
  return { texto, flyer: textos.deporte(b.sport).flyer, tarjeta, betId: b.id, faltan: c.faltan || [] };
}

function resultadoDe(b, unidad, mes, mesNombre) {
  const g = est.beneficio(b);
  const stakeU = Math.round(((Number(b.stake) || 0) / unidad) * 100) / 100;
  const u = Math.round((g / unidad) * 100) / 100;
  const e = textos.estadoDe(b.status);
  const legs = b.legs && b.legs.length > 1 ? b.legs.map(l => ({ seleccion: lineaDe(l), cuota: l.odds })) : null;
  const texto = textos.resultado({ status: b.status, sport: b.sport, seleccion: lineaDe(b), cuota: b.odds, stake: stakeU, u, legs, mes: mes && mes.picks ? { nombre: mesNombre, u: mes.u, yield: mes.yield } : null });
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
  // Las que puso un administrador desde la bandeja: de la base de datos (canal/fotos.js)
  if (fotos.esPropia(url)) return fotos.dataUri(url).catch(() => null);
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
// El partido enlazado de la apuesta de un pronóstico: sólo de las marcadas para el canal (regla 7: siempre a través de bets.canal_posts)
async function refDeApuesta(betId) {
  if (!betId) return null;
  const { rows } = await query(`SELECT b.ref FROM bets.bets b JOIN bets.canal_posts p ON p.bet_id = b.id AND p.kind = 'pronostico' WHERE b.id = $1`, [betId]);
  return rows[0] ? rows[0].ref : null;
}

// betId: el de un pronóstico. Una tarjeta guardada sin fiabilidad (de antes, o porque la recomendación se registró después de
// apuntar la apuesta) la busca al pintarse. El bloque de color (el del equipo, su escudo de fondo y los «Últimos 10») se busca
// siempre al pintar (bloque.js), también en las que ya estaban en la bandeja; una combinada no lo lleva
async function pintar(tarjeta, betId = null) {
  const d = { ...tarjeta.datos };
  const sola = tarjeta.tipo === 'pronostico' && !(d.piernas && d.piernas.length > 1);
  const ref = sola && betId ? await refDeApuesta(betId).catch(() => null) : null;
  if (sola && d.fiab == null && ref) d.fiab = await fiabDe(ref).catch(() => null);
  const b = ref ? await bloque.bloqueDe(ref) : null;
  if (b) Object.assign(d, { color: b.color, color2: b.color2 || null, barra: b.barra, fantasma: b.fantasma || null, ultimos: b.ultimos || null, suelo: b.suelo || null, pista: b.pista || null });
  if (d.fantasma) d.fantasma = await imagen(d.fantasma);
  // las fotos de perfil, sin su fondo blanco: van sobre oscuro. En el cartel del tenis van las de los dos y no la de la apuesta
  const cara = async url => (url ? recorte.sinFondo(await imagen(url)) : null);
  if (d.pista) {
    const lado = async p => ({ ...p, foto: await cara(p.foto), bandera: p.bandera ? await imagen(p.bandera) : null });
    const [a, bb] = await Promise.all([lado(d.pista.a), lado(d.pista.b)]);
    d.pista = { ...d.pista, a, b: bb };
    d.foto = null;
    d.escudos = null;
  }
  if (d.foto) d.foto = await cara(d.foto);
  if (d.escudos) {
    const e = await Promise.all(d.escudos.map(imagen));
    d.escudos = e.every(Boolean) ? e : null;
  }
  if (d.piernas) {
    d.piernas = await Promise.all(d.piernas.map(async p => {
      const e = p.escudos ? await Promise.all(p.escudos.map(imagen)) : null;
      return { ...p, foto: await cara(p.foto), escudos: e && e.every(Boolean) ? e : null };
    }));
  }
  return tarjetas.render(tarjeta.tipo, d);
}

// ---------- bandeja y registro ----------
// por: quien la publicó, descartó o retiró; autor: quien subió el pronóstico desde su cupón (desde el 17-12-2026 se guarda; antes, el
// dueño de la apuesta); copia: su apuesta está en la cuenta oficial (registrar)
const aPost = r => ({
  id: String(r.id), kind: r.kind, betId: r.bet_id, state: r.state, clave: r.clave, texto: r.payload?.texto || '', flyer: r.payload?.flyer || null,
  tarjeta: !!r.payload?.tarjeta, stake: r.payload?.stakeCanal ?? r.payload?.tarjeta?.datos?.stake ?? null, stakeElegido: !!r.payload?.stakeCanal,
  messageIds: (r.message_ids || []).map(String), pruebas: !!r.pruebas, error: r.error, por: r.username || null,
  autor: r.autor || null, copia: !!r.copia, faltan: r.payload?.faltan || [], createdAt: r.created_at, publishedAt: r.published_at,
});
async function lista(vista) {
  const where = vista === 'bandeja' ? "p.state IN ('borrador', 'error')" : "p.state NOT IN ('borrador')";
  const { rows } = await query(`SELECT p.*, u.username, coalesce(au.username, o.username) AS autor FROM bets.canal_posts p
    LEFT JOIN bets.users u ON u.id = p.user_id LEFT JOIN bets.users au ON au.id = p.autor
    LEFT JOIN bets.bets b ON b.id = p.bet_id AND p.kind = 'pronostico' LEFT JOIN bets.users o ON o.id = b.user_id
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

// Crea o rehace una publicación por su clave. Una ya publicada, descartada o retirada no se toca. autor y copia sólo al crearla
async function guardarBorrador(kind, clave, payload, betId = null, { autor = null, copia = false } = {}) {
  const { rows } = await query(`INSERT INTO bets.canal_posts (kind, clave, payload, bet_id, autor, copia) VALUES ($1, $2, $3::jsonb, $4, $5, $6)
    ON CONFLICT (clave) DO UPDATE SET error = NULL,
      -- si un administrador ya retocó el texto, se rehace todo menos el texto
      payload = CASE WHEN bets.canal_posts.payload ? 'editado'
        THEN EXCLUDED.payload || jsonb_build_object('texto', bets.canal_posts.payload -> 'texto', 'editado', true)
        ELSE EXCLUDED.payload END
      WHERE bets.canal_posts.state IN ('borrador', 'error') RETURNING *`, [kind, clave, JSON.stringify(payload), betId, autor, copia]);
  return rows[0] || null;
}

// ---------- publicar ----------
const enCurso = new Set();
// El file_id de Telegram se guarda con la huella del MP4 y no sólo con su nombre: guardado por el nombre, al cambiar un flyer
// (buenos días sin la frase de debajo, 14-12-2026) seguía saliendo el viejo, porque el canal reenviaba el que ya tenía subido
const huellas = new Map();
function claveFlyer(nombre) {
  if (!huellas.has(nombre)) {
    const sha = crypto.createHash('sha1').update(fs.readFileSync(path.join(FLYERS, `${nombre}.mp4`))).digest('hex');
    huellas.set(nombre, `${nombre}:${sha.slice(0, 12)}`);
  }
  return huellas.get(nombre);
}
async function flyerArchivo(nombre, a) {
  if (!FLYER_NOMBRES.includes(nombre)) return null;
  const clave = claveFlyer(nombre);
  if (a.fileIds[clave]) return { file_id: a.fileIds[clave], clave };
  return { buffer: fs.readFileSync(path.join(FLYERS, `${nombre}.mp4`)), nombre: `sharpex-${nombre}.mp4`, clave };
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
      if (r.fileId && !archivo.file_id) await query("UPDATE bets.canal_ajustes SET file_ids = file_ids || jsonb_build_object($1::text, $2::text) WHERE id = 1", [archivo.clave, r.fileId]);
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
    // Un pronóstico de una apuesta ya resuelta no sale: sería anunciar algo que ya ha pasado
    if (p.kind === 'pronostico' && p.bet_id) {
      const { rows } = await query('SELECT status FROM bets.bets WHERE id = $1', [p.bet_id]);
      if (rows[0] && rows[0].status !== 'pending') throw fail('Esa apuesta ya se ha resuelto: su pronóstico no se puede publicar', 409);
    }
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
  if (patch.stake !== undefined) {
    const s = stakeCanal(patch.stake);
    if (p.kind !== 'pronostico' || !p.bet_id) throw fail('Sólo los pronósticos llevan stake', 400);
    if (!s) throw fail('El stake tiene que estar entre 0,5 y 10 unidades, de medio en medio', 400);
    const [b] = await store.canalBets({ states: ['borrador', 'error'], betId: p.bet_id });
    if (!b) throw fail('No encuentro la apuesta de ese pronóstico', 404);
    // La copia de la cuenta oficial lleva el stake del canal en sus unidades: cambia con él
    if (p.copia) {
      b.stake = importeOficial(s, await unidadDe(b.userId));
      await query('UPDATE bets.bets SET stake = $2, updated_at = now() WHERE id = $1', [b.id, b.stake]);
    }
    await borradorDe(b.userId, b, s);
    // Un texto retocado a mano se queda como estaba, pero con el stake nuevo
    const nuevo = await post(id);
    if (nuevo.payload?.editado && typeof nuevo.payload.texto === 'string') {
      const texto = nuevo.payload.texto.replace(/\bStake \d+(?:,\d+)?/i, `Stake ${String(s).replace('.', ',')}`);
      await query('UPDATE bets.canal_posts SET payload = payload || jsonb_build_object($2::text, $3::text) WHERE id = $1', [p.id, 'texto', texto]);
    }
    await anotar(actorId, 'canal.editar', p, { stake: s });
    if (typeof patch.texto !== 'string') return aPost(await post(id));
  }
  const pl = { ...(await post(id)).payload };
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
  await borrarCopia(p);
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
  if (p.kind === 'pronostico') await borrarCopia(p);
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
// Cada apuesta con la unidad de su dueño, para las cuentas (unos pocos administradores)
// El stake del canal, en unidades, lo elige el administrador al subir la apuesta (cupón) o en la bandeja: el importe entre su unidad
// no sale redondo (14 € con unidades de 5 € eran 2,8 u). Entre 0,5 y 10, de medio en medio; null si no vale
// El stake del canal lo escribe el administrador (desde el 15-12-2026; antes, botones de medio en medio): más de 0 y hasta 5, con
// dos decimales como mucho
const STAKE_MAX = 5;
function stakeCanal(v) {
  const t = String(v ?? '').trim().replace(',', '.');
  const n = t ? Math.round(Number(t) * 100) / 100 : NaN;
  return Number.isFinite(n) && n > 0 && n <= STAKE_MAX ? n : null;
}
// La unidad con la que se cuenta una apuesta en el canal: con stake elegido, la que convierte su importe en esas unidades (así el
// pronóstico, su resultado y los resúmenes dicen lo mismo); sin él, la del usuario
const unidadCanal = (b, unidadUsuario) => (b.stakeCanal > 0 && Number(b.stake) > 0 ? Number(b.stake) / b.stakeCanal : unidadUsuario);
// El stake elegido para el pronóstico de una apuesta, guardado en su borrador o publicación
async function stakeGuardado(betId) {
  const { rows } = await query("SELECT payload->>'stakeCanal' AS s FROM bets.canal_posts WHERE clave = $1", [`pronostico:${betId}`]);
  return stakeCanal(rows[0] && rows[0].s);
}

async function conUnidades(bets) {
  const u = new Map();
  for (const id of new Set(bets.map(b => b.userId))) u.set(id, await unidadDe(id));
  return bets.map(b => ({ ...b, unidad: unidadCanal(b, u.get(b.userId)) }));
}
// Lo publicado en el modo de ahora (en pruebas, lo del chat de pruebas; si no, lo del canal), cada uno en sus unidades
const publicadas = pruebas => store.canalBets({ states: ['publicado'], pruebas }).then(conUnidades);

// Hace (o rehace) el borrador del pronóstico de una apuesta pendiente, con su cara y su fiabilidad. stake: el elegido en el cupón o
// en la bandeja; sin él, el que ya tenía el borrador (se conserva al rehacerlo: al editar la apuesta, al enlazarla, al poner una foto).
// extra: { autor, copia } al crearlo (registrar)
async function borradorDe(userId, bet, stake = null, extra = {}) {
  const s = stake || (await stakeGuardado(bet.id));
  // Sólo cuentan las fotos que la tarjeta podrá descargar; las demás pasan a faltan y la bandeja pide ponerlas
  const cargable = async url => !!(await imagen(url));
  const [unidad, cara, fiab] = await Promise.all([unidadDe(userId), caras.caraDe(bet, cargable).catch(() => null), fiabDe(bet.ref).catch(() => null)]);
  const payload = pronosticoDe(bet, unidadCanal({ ...bet, stakeCanal: s }, unidad), cara, fiab);
  return guardarBorrador('pronostico', `pronostico:${bet.id}`, s ? { ...payload, stakeCanal: s } : payload, bet.id, extra);
}

// El importe de la copia en la cuenta oficial: el stake del canal en sus unidades
const importeOficial = (stake, unidad) => Math.round(stake * unidad * 100) / 100;

// Una apuesta nueva marcada «Subir a Telegram» en el cupón (POST /api/bets con canal: true; sólo administradores, lo mira la ruta).
// Con cuenta oficial, y si no es ella quien la sube, se apunta allí (copia) con el stake del canal en sus unidades, y en la de quien
// la sube sólo con personal: true («Contar en mis estadísticas», con su importe). Sin cuenta oficial, en la suya, como antes
// del 17-12-2026. El borrador se hace después, sin esperar (caras y fotos tardan). Devuelve la de quien la sube o, si no la tiene,
// la de la cuenta oficial
async function registrar(userId, body = {}) {
  const s = stakeCanal(body.canalStake);
  if (!s) throw fail('Escribe el stake con el que sale en Telegram: más de 0 y hasta 5', 400);
  const { canal: _c, canalStake: _s, personal, id: _i, ...apuesta } = body;
  const { oficial } = await ajustes();
  const autor = String(userId);
  const borrador = (dueno, bet, copia) => borradorDe(dueno, bet, s, { autor, copia }).catch(e => console.error('canal:', e.message));
  // La copia de la cuenta oficial lleva el stake del canal; el importe sólo cuenta si se apunta en la de quien la sube
  if (!oficial || oficial === autor || personal === true) store.checkNewStake(apuesta);
  if (!oficial || oficial === autor) {
    const bet = await store.saveBet(userId, apuesta);
    borrador(userId, bet, false);
    return bet;
  }
  const copia = await store.saveBet(oficial, { ...apuesta, stake: importeOficial(s, await unidadDe(oficial)) });
  const propia = personal === true ? await store.saveBet(userId, apuesta) : null;
  borrador(oficial, copia, true);
  return propia || copia;
}

// La apuesta que el canal apuntó en la cuenta oficial (copia), cuando su pronóstico no llega a salir o se retira: la cuenta oficial
// lleva justo lo publicado (decisión de Hugo, 17-12-2026). Las que no son copia no se tocan nunca
async function borrarCopia(p) {
  if (!p || !p.copia || !p.bet_id) return;
  await query('DELETE FROM bets.bets WHERE id = $1', [p.bet_id]);
}

// Al guardar una apuesta (la ruta de la app y el resolvedor). Sólo toca lo que ya tiene pronóstico (lo crea registrar): el borrador
// se rehace si se edita la apuesta o el resolvedor la enlaza a su partido, y al resolverse sale su resultado si llegó a publicarse
// (si no, el borrador se descarta, ya no tiene sentido, y su copia de la cuenta oficial se borra)
async function alGuardar(userId, bet) {
  if (!bet) return;
  const clave = `pronostico:${bet.id}`;
  const { rows } = await query('SELECT state, copia, bet_id FROM bets.canal_posts WHERE clave = $1', [clave]);
  const estado = rows[0] ? rows[0].state : null;
  if (bet.status === 'pending') {
    if (estado === 'borrador' || estado === 'error') await borradorDe(userId, bet);
    return;
  }
  if (estado === 'borrador' || estado === 'error') {
    await query(`UPDATE bets.canal_posts SET state = 'descartado' WHERE clave = $1 AND state IN ('borrador', 'error')`, [clave]);
    await borrarCopia(rows[0]);
    return;
  }
  if (estado !== 'publicado') return;
  const a = await ajustes();
  // El resultado, en el stake con el que se publicó el pronóstico
  const unidad = unidadCanal({ ...bet, stakeCanal: await stakeGuardado(bet.id) }, await unidadDe(userId));
  const hoy = est.ymdMadrid();
  const mes = est.resumen(await publicadas(a.pruebas), `${hoy.slice(0, 7)}-01`, hoy);
  const mesNombre = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', month: 'long' }).format(new Date());
  const r = await guardarBorrador('resultado', `resultado:${bet.id}`, resultadoDe(bet, unidad, mes, mesNombre), bet.id);
  if (r && a.activo) await publicar(r.id).catch(e => console.error('canal: resultado', e.message));
}
// Al borrar una apuesta, su borrador se descarta (lo ya publicado se queda en el registro). La ruta sólo deja borrar las propias
async function alBorrar(userId, betId) {
  await query(`UPDATE bets.canal_posts SET state = 'descartado' WHERE clave = $1 AND state IN ('borrador', 'error')`, [`pronostico:${betId}`]);
}

// Rehacer el borrador de un pronóstico (después de ponerle la foto que faltaba)
async function rehacer(id) {
  const p = await post(id);
  if (p.kind !== 'pronostico' || !['borrador', 'error'].includes(p.state)) throw fail('Sólo se rehace un pronóstico pendiente', 409);
  const [bet] = p.bet_id ? await store.canalBets({ states: ['borrador', 'error'], betId: p.bet_id }) : [];
  if (!bet) throw fail('La apuesta de este pronóstico ya no existe', 404);
  if (bet.status !== 'pending') throw fail('Esa apuesta ya se ha resuelto', 409);
  await borradorDe(bet.userId, bet);
  return aPost(await post(id));
}
// La foto que falta en un pronóstico de baloncesto o MMA (canal/fotos.js: subida o de SofaScore por su enlace). La de un tenista
// se pone por la API de tenis, para que sea también la del ranking, y luego se llama a rehacer
async function ponerFoto(id, actorId, body = {}) {
  const p = await post(id);
  if (p.kind !== 'pronostico' || !['borrador', 'error'].includes(p.state)) throw fail('Sólo a un pronóstico pendiente', 409);
  const f = (p.payload?.faltan || []).find(x => x.nombre === body.nombre);
  if (!f) throw fail('A este pronóstico no le falta la foto de ese jugador', 400);
  const url = String(body.url || '').trim();
  await fotos.guardar({ deporte: f.deporte, nombre: f.nombre, url, image: body.image }, actorId);
  await anotar(actorId, 'canal.foto', p, { deporte: f.deporte, nombre: f.nombre, origen: url ? 'sofascore' : 'subida' });
  return rehacer(id);
}

// ---------- programador ----------
function horaMadridAhora(d = new Date()) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}
const minutos = hhmm => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toca = (ahora, hora) => HORA.test(hora || '') && minutos(ahora) >= minutos(hora) && minutos(ahora) < minutos(hora) + MARGEN_MIN;

async function programar(ahora = new Date()) {
  const a = await ajustes();
  if (!a.activo || !a.telegram) return;
  const hoy = est.ymdMadrid(ahora), hm = horaMadridAhora(ahora), h = a.horarios;
  const diaSemana = new Date(`${hoy}T12:00:00Z`).getUTCDay();
  const pend = [];
  // Los resúmenes cuentan lo publicado; se lee sólo cuando toca alguno (el programador pasa cada minuto)
  const resumenes = toca(hm, h.resumenDia) || (diaSemana === 1 && toca(hm, h.resumenSemana)) || (hoy.endsWith('-01') && toca(hm, h.resumenMes));
  const bets = resumenes ? await publicadas(a.pruebas) : [];
  const unidad = 1; // cada apuesta lleva la suya (conUnidades)
  if (toca(hm, h.buenosDias)) {
    // Los pronósticos de hoy, en la bandeja o ya publicados
    const delDia = (await store.canalBets({ states: ['borrador', 'error', 'publicado'] })).filter(b => b.status === 'pending' && b.date === hoy);
    const horas = delDia.map(b => textos.horaMadrid(b.ref?.start)).filter(Boolean).sort();
    pend.push(['buenos_dias', `buenos_dias:${hoy}`, { texto: textos.buenosDias({ n: delDia.length, deportes: delDia.map(b => b.sport), primera: horas[0] || null }), flyer: 'buenos-dias' }]);
  }
  // Los resúmenes sin ningún pronóstico resuelto no salen: cada noche un «hoy no se ha resuelto ninguno» deja el canal pobre
  if (toca(hm, h.resumenDia)) {
    const delResumen = await resueltasDesdeElUltimo(bets, ahora, `resumen_dia:${hoy}`);
    const r = est.resumen(delResumen, '0000-01-01', '9999-12-31', unidad), mes = est.resumen(bets, `${hoy.slice(0, 7)}-01`, hoy, unidad);
    if (r.picks) pend.push(['resumen_dia', `resumen_dia:${hoy}`, { texto: textos.resumenDia(r, mes, hoy), flyer: 'resumen-dia' }]);
  }
  if (diaSemana === 1 && toca(hm, h.resumenSemana)) {
    const [desde, hasta] = est.semanaAnterior(hoy);
    const r = est.resumen(bets, desde, hasta, unidad);
    const titulo = textos.tituloSemana(desde, hasta);
    if (r.picks) pend.push(['resumen_semana', `resumen_semana:${desde}`, {
      texto: textos.resumenPeriodo(`📊 *RESUMEN DE LA SEMANA* · ${titulo}`, r), flyer: 'resumen-semanal',
      tarjeta: r.picks ? { tipo: 'resumen', datos: { periodo: titulo, titulo: 'Resumen de la semana', r } } : null,
    }]);
  }
  if (hoy.endsWith('-01') && toca(hm, h.resumenMes)) {
    const [desde, hasta, ym] = est.mesAnterior(hoy);
    const r = est.resumen(bets, desde, hasta, unidad);
    if (r.picks) pend.push(['resumen_mes', `resumen_mes:${ym}`, {
      texto: textos.resumenPeriodo(`🗓️ *${textos.tituloMes(ym).toUpperCase()}* · resumen del mes`, r), flyer: 'resumen-semanal',
      tarjeta: r.picks ? { tipo: 'resumen', datos: { periodo: textos.tituloMes(ym), titulo: 'Resumen del mes', r } } : null,
    }]);
  }
  for (const [kind, clave, payload] of pend) {
    // La clave del día hace que, publicada una vez, no se repita aunque el programador vuelva a pasar. Si falló (Telegram no
    // respondía, faltaba algo en el .env), se reintenta cada REINTENTO_MIN mientras siga en su margen, con el texto que tenía (por
    // si se editó en la bandeja). Lo descartado a mano no vuelve a salir, ni lo que quedó sin respuesta de Telegram (reintentable)
    if (Date.now() - (reintentos.get(clave) || 0) < REINTENTO_MIN * 60e3) continue;
    const { rows } = await query(`INSERT INTO bets.canal_posts (kind, clave, payload) VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (clave) DO UPDATE SET state = bets.canal_posts.state WHERE bets.canal_posts.state = 'error' RETURNING id, error`, [kind, clave, JSON.stringify(payload)]);
    if (!rows[0] || !reintentable(rows[0].error)) continue;
    reintentos.set(clave, Date.now());
    await publicar(rows[0].id).catch(e => console.error(`canal: ${kind}`, e.message));
  }
}
// El resumen del día cuenta los pronósticos publicados cuyo resultado llegó desde el resumen del día anterior, no los que tienen la
// fecha de hoy: con la fecha, uno apuntado la víspera o un partido que acaba de madrugada (la NBA, a las 4) no salía en ningún resumen
// del día, y el 15-12-2026 salieron 2 de 4. La hora del resultado es la de su publicación `resultado:<id>`, que alGuardar crea al
// resolverse la apuesta, con el automático encendido o apagado. hoyClave: la del resumen de hoy, que no cuenta como «el anterior»
// (al reintentarlo ya existe)
async function resueltasDesdeElUltimo(bets, ahora, hoyClave) {
  const { rows } = await query(`SELECT max(created_at) AS t FROM bets.canal_posts WHERE kind = 'resumen_dia' AND clave <> $1 AND created_at < $2`, [hoyClave, ahora]);
  const [desde, hasta] = ventanaResumen(rows[0] && rows[0].t, ahora);
  const r = await query(`SELECT bet_id FROM bets.canal_posts WHERE kind = 'resultado' AND created_at > $1 AND created_at <= $2`, [desde, hasta]);
  const ids = new Set(r.rows.map(x => String(x.bet_id)));
  return bets.filter(b => ids.has(String(b.id)));
}
// Desde el resumen anterior hasta ahora, pero no más de 30 h atrás: la primera vez, o tras días sin resumen, no se junta todo lo de
// la semana en un resumen «del día»
const VENTANA_MAX_H = 30;
function ventanaResumen(ultimo, ahora) {
  const tope = new Date(ahora.getTime() - VENTANA_MAX_H * 3600e3);
  const u = ultimo ? new Date(ultimo) : null;
  return [u && u > tope ? u : tope, ahora];
}

// Un fallo claro de Telegram (sin permiso, chat que no existe…) o del .env se reintenta solo. Si Telegram no contestó, no: puede que
// sí publicara, y el reintento salía repetido en el canal. Se queda en error en la bandeja y lo decide un administrador
const reintentable = error => !String(error || '').startsWith(telegram.SIN_RESPUESTA);
// Cuándo se intentó por última vez cada publicación automática (en memoria: tras un reinicio se intenta al momento)
const REINTENTO_MIN = 5;
const reintentos = new Map();

function startCanal() {
  const pasar = () => programar().catch(e => console.error('canal: programador', e.message));
  setTimeout(pasar, 20e3);
  setInterval(pasar, 60e3);
}

// La cabecera de la pantalla Telegram y el número del menú: cuántas faltan por publicar, cuántas publicadas siguen en juego, el mes
// de lo publicado (en el modo de ahora, como los resúmenes) y las automáticas de hoy con su estado. pasada: ya es su hora; sin
// estado y pasada es que no salió (apagado, o un resumen sin ningún pronóstico resuelto, que no se publica)
async function resumenCanal() {
  const a = await ajustes();
  const hoy = est.ymdMadrid(), h = a.horarios, hm = horaMadridAhora();
  const agenda = [['buenos_dias', `buenos_dias:${hoy}`, h.buenosDias], ['resumen_dia', `resumen_dia:${hoy}`, h.resumenDia]];
  if (new Date(`${hoy}T12:00:00Z`).getUTCDay() === 1) agenda.push(['resumen_semana', `resumen_semana:${est.semanaAnterior(hoy)[0]}`, h.resumenSemana]);
  if (hoy.endsWith('-01')) agenda.push(['resumen_mes', `resumen_mes:${est.mesAnterior(hoy)[2]}`, h.resumenMes]);
  const [bets, estados, pend] = await Promise.all([
    publicadas(a.pruebas),
    query('SELECT clave, state FROM bets.canal_posts WHERE clave = ANY($1)', [agenda.map(x => x[1])]),
    query("SELECT count(*)::int AS n FROM bets.canal_posts WHERE state IN ('borrador', 'error')"),
  ]);
  const estadoDe = new Map(estados.rows.map(r => [r.clave, r.state]));
  const { picks, ganadas, perdidas, nulas, u, yield: y, acierto } = est.resumen(bets, `${hoy.slice(0, 7)}-01`, hoy);
  return {
    ajustes: paraUi(a), pendientes: pend.rows[0].n, enJuego: bets.filter(b => b.status === 'pending').length,
    mes: { picks, ganadas, perdidas, nulas, u, yield: y, acierto },
    agenda: agenda.map(([kind, clave, hora]) => ({ kind, hora, state: estadoDe.get(clave) || null, pasada: HORA.test(hora || '') && minutos(hm) >= minutos(hora) })),
  };
}

// Lo que ve cada pestaña: ajustes, bandeja y registro
async function resumenPanel(vista = 'bandeja') {
  const a = await ajustes();
  const flyers = FLYER_NOMBRES;
  if (vista === 'ajustes') return { ajustes: paraUi(a), flyers };
  return { ajustes: paraUi(a), flyers, posts: await lista(vista) };
}

module.exports = {
  ajustes, guardarAjustes, resumenPanel, resumenCanal, tarjetaPng, publicar, editar, descartar, retirar, manual, probar, registrar, alGuardar, alBorrar, rehacer, ponerFoto,
  startCanal, programar, pronosticoDe, resultadoDe, reintentable, pintar, stakeCanal, unidadCanal, importeOficial, ventanaResumen, imagenPermitida,
};

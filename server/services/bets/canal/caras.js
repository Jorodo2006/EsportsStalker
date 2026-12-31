// Las imágenes de la tarjeta de un pronóstico, para cualquier apuesta con su partido enlazado (ref), venga de una recomendación o
// apuntada a mano: el resolvedor enlaza las de a mano a los pocos segundos (settle.js) y entonces se rehace el borrador con su cara.
// - jugador de baloncesto: su foto (plantilla del equipo) y los escudos de los dos equipos;
// - tenis y MMA: la foto del jugador o luchador elegido (en los mercados de los dos, las dos fotos);
// - el resto: los escudos de los dos equipos.
// Devuelve las direcciones; se descargan al pintar la tarjeta y sólo de ESPN, la Euroliga, Wikimedia, las fotos de tenistas subidas
// al servicio de tenis (IMAGEN de canal.js) y las que pone un administrador desde la bandeja (canal/fotos.js, que mandan). null si
// no hay nada. faltan: los jugadores o luchadores de la apuesta que se quedan sin foto, para que la bandeja deje ponérsela
// ({ deporte, nombre, tour? }). cargable(url): si la tarjeta podrá descargar esa foto (canal.js); la que no se descarga (un
// servidor que no se admite, caída, borrada) cuenta como que no hay, así la tarjeta no sale sin cara y sin pedirla
const client = require('../../../shared/client');
const est = require('./estadisticas');
const fotos = require('./fotos');

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dia = ref => (ref.start && !Number.isNaN(Date.parse(ref.start)) ? est.ymdMadrid(new Date(ref.start)) : null);
const siempre = async () => true;
// La foto si se puede descargar; si no, null
const valida = cargable => async url => (url && (await cargable(url).catch(() => false)) ? url : null);

// El partido, en el día de su hora de inicio y los dos de al lado (como gamesAround del resolvedor)
async function partidoDe(servicio, ruta, ref) {
  const d = dia(ref);
  if (!d) return null;
  for (const x of [d, est.sumarDias(d, -1), est.sumarDias(d, 1)]) {
    const lista = await client.call(servicio, 'GET', `${ruta}?date=${x}`).catch(() => []);
    const g = (lista || []).find(p => p.id === ref.match);
    if (g) return g;
  }
  return null;
}

async function basket(ref, cargable) {
  const g = await partidoDe('basket', '/api/basket/games', ref);
  if (!g) return null;
  const base = { escudos: [g.away.logo, g.home.logo], equipos: [g.away.name, g.home.name] };
  // Línea de jugador: player|<estadística>|<jugador>|<línea>. Se busca en las plantillas de los dos equipos
  const [tipo, , nombre] = String(ref.key).split('|');
  if (tipo !== 'player' || !nombre) return base;
  let jugador = nombre.replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()), espn = null;
  for (const t of [g.away, g.home]) {
    const plantilla = await client.call('basket', 'GET', `/api/basket/roster/${encodeURIComponent(g.league)}/${encodeURIComponent(t.id)}`).catch(() => []);
    const p = (plantilla || []).find(x => norm(x.name) === norm(nombre));
    if (p) { jugador = p.name; espn = p.headshot || null; break; }
  }
  // La puesta desde la bandeja manda sobre la de ESPN
  const ok = valida(cargable);
  const foto = (await ok(await fotos.fotoDe('basket', jugador).catch(() => null))) || (await ok(espn));
  return foto ? { ...base, foto, jugador } : { ...base, faltan: [{ deporte: 'basket', nombre: jugador }] };
}

// Tenis y MMA: el lado elegido (a o b) en los mercados de ganador y método; en el resto, los dos. faltan: los que salen en la
// tarjeta y no tienen foto (los dobles no cuentan)
function dosLados(a, b, out, foto) {
  const quien = out === 'a' ? [a] : out === 'b' ? [b] : [a, b];
  return { cara: dosLadosCara(a, b, out, foto), faltan: quien.filter(x => x && x.name && !/\//.test(x.name) && !foto(x)) };
}
function dosLadosCara(a, b, out, foto) {
  if ((out === 'a' || out === 'b') && foto(out === 'a' ? a : b)) {
    const x = out === 'a' ? a : b;
    return { foto: foto(x), jugador: x.name, escudos: a.flag && b.flag ? [a.flag, b.flag] : null };
  }
  return foto(a) && foto(b) ? { escudos: [foto(a), foto(b)], equipos: [a.name, b.name] } : null;
}
// La foto de un tenista: la de Tenis → Jugadores (la subida por un administrador, la de ESPN o la de Wikipedia; tennis/fotos.js), por
// su nombre, que es lo único que traen los de los Challenger. La subida llega con su camino en el servicio de tenis
async function fotoTenista(tour, p) {
  if (!p?.name || /\//.test(p.name)) return null; // los dobles no
  const r = await client.call('tennis', 'GET', `/api/tennis/foto-de?tour=${tour === 'wta' ? 'wta' : 'atp'}&name=${encodeURIComponent(p.name)}&id=${encodeURIComponent(p.id || '')}`).catch(() => null);
  const url = r && r.url;
  return !url ? null : url.startsWith('/') ? `${client.URLS.tennis}${url}` : url;
}

async function tennis(ref, cargable) {
  const m = await partidoDe('tennis', /^dbl:/.test(String(ref.match)) ? '/api/tennis/doubles' : '/api/tennis/games', ref);
  if (!m) return null;
  const ok = valida(cargable);
  const [fa, fb] = await Promise.all([m.a, m.b].map(async p => ok(await fotoTenista(m.tour, p))));
  const foto = p => (p === m.a ? fa : p === m.b ? fb : null);
  const { cara } = dosLados(m.a, m.b, ref.out, foto);
  // en la tarjeta (el cartel de la pista, tarjetas.js) salen los dos jugadores: faltan las fotos de los dos (los dobles no cuentan)
  const faltan = [m.a, m.b].filter(x => x && x.name && !/\//.test(x.name) && !foto(x));
  const tour = m.tour === 'wta' ? 'wta' : 'atp';
  const c = cara || (m.a.flag && m.b.flag ? { escudos: [m.a.flag, m.b.flag], equipos: [m.a.name, m.b.name] } : {});
  return { ...c, faltan: faltan.map(p => ({ deporte: 'tennis', tour, nombre: p.name })) };
}

async function mma(ref, cargable) {
  const d = dia(ref);
  const r = await client.call('mma', 'GET', `/api/mma/match?id=${encodeURIComponent(ref.match)}${d ? `&date=${d}` : ''}`).catch(() => null);
  const f = r && r.fight;
  if (!f) return null;
  // La puesta desde la bandeja manda sobre la de ESPN
  const ok = valida(cargable);
  // la de SofaScore (mma/sofascore.js) llega con su camino: se baja del servicio de MMA por la red de Docker
  const deMma = u => (u && u.startsWith('/') ? `${client.URLS.mma}${u}` : u);
  const [pa, pb] = await Promise.all([f.a, f.b].map(async p => (await ok(await fotos.fotoDe('mma', p && p.name).catch(() => null))) || ok(deMma(p && p.photo))));
  const foto = p => (p === f.a ? pa : p === f.b ? pb : null);
  const { cara, faltan } = dosLados(f.a, f.b, ref.out, foto);
  return { ...(cara || {}), faltan: faltan.map(p => ({ deporte: 'mma', nombre: p.name })) };
}

async function football(ref) {
  const r = await client.call('football', 'GET', `/api/football/match?id=${encodeURIComponent(ref.match)}`).catch(() => null);
  const m = r && r.match;
  if (!m || !m.home?.logo || !m.away?.logo) return null;
  return { escudos: [m.home.logo, m.away.logo], equipos: [m.home.name, m.away.name] };
}

const POR_DEPORTE = { basket, tennis, mma, football };

// La cara de una apuesta: la de su partido; si no se encuentra, la que traía la recomendación (ref.modelo.cara). Si la de la
// recomendación pone la foto que faltaba, ya no falta ninguna. Una combinada lleva la de cada selección (carasCombinada)
async function caraDe(bet, cargable = siempre) {
  if (bet.legs && bet.legs.length > 1) return carasCombinada(bet, cargable);
  const ref = bet.ref;
  const f = ref && POR_DEPORTE[ref.sport];
  const r = f ? await f(ref, cargable).catch(() => null) : null;
  const faltan = (r && r.faltan) || [];
  const propia = r && (r.foto || r.escudos) ? r : null;
  let cara = propia || desdeModelo(ref && ref.modelo && ref.modelo.cara);
  // La de la recomendación con una foto que no se descarga: sólo sus escudos
  if (cara && cara !== propia && cara.foto && !(await valida(cargable)(cara.foto))) cara = cara.escudos ? { escudos: cara.escudos } : null;
  if (!cara) return faltan.length ? { faltan } : null;
  return { ...cara, faltan: cara.foto && !propia ? [] : faltan };
}
function desdeModelo(c) {
  if (!c) return null;
  if (c.photo) return { foto: c.photo, jugador: c.name || '', escudos: c.pair && c.pair.length === 2 ? c.pair : null };
  if (c.pair && c.pair.length === 2) return { escudos: c.pair };
  return null;
}

// Una combinada: la cara de cada selección, buscada como la de una apuesta suelta (su partido o, si no, su recomendación). Hasta
// el 14-12-2026 salía sin ninguna imagen. faltan: los jugadores sin foto de todas las selecciones, sin repetir
async function carasCombinada(bet, cargable) {
  const res = await Promise.all(bet.legs.map(l => caraDe({ ref: l.ref ? { ...l.ref, sport: l.ref.sport || l.sport } : null }, cargable).catch(() => null)));
  const vistos = new Set();
  const faltan = res.flatMap(r => (r && r.faltan) || []).filter(f => {
    const k = `${f.deporte}|${norm(f.nombre)}`;
    return vistos.has(k) ? false : vistos.add(k);
  });
  return { piernas: res.map(r => (r && (r.foto || r.escudos) ? { foto: r.foto || null, escudos: r.escudos || null } : null)), faltan };
}

// partidoDe y norm también los usa el bloque de color de la tarjeta (bloque.js)
module.exports = { caraDe, desdeModelo, partidoDe, norm, fotoTenista };

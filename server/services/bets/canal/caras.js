// Las imágenes de la tarjeta de un pronóstico, para cualquier apuesta con su partido enlazado (ref), venga de una recomendación o
// apuntada a mano: el resolvedor enlaza las de a mano a los pocos segundos (settle.js) y entonces se rehace el borrador con su cara.
// - jugador de baloncesto: su foto (plantilla del equipo) y los escudos de los dos equipos;
// - tenis y MMA: la foto del jugador o luchador elegido (en los mercados de los dos, las dos fotos);
// - el resto: los escudos de los dos equipos.
// Devuelve las direcciones; se descargan al pintar la tarjeta y sólo de ESPN, la Euroliga, Wikimedia y las fotos de tenistas subidas
// al servicio de tenis (IMAGEN de canal.js). null si no hay nada
const client = require('../../../shared/client');
const est = require('./estadisticas');

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dia = ref => (ref.start && !Number.isNaN(Date.parse(ref.start)) ? est.ymdMadrid(new Date(ref.start)) : null);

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

async function basket(ref) {
  const g = await partidoDe('basket', '/api/basket/games', ref);
  if (!g) return null;
  const base = { escudos: [g.away.logo, g.home.logo], equipos: [g.away.name, g.home.name] };
  // Línea de jugador: player|<estadística>|<jugador>|<línea>. Se busca en las plantillas de los dos equipos
  const [tipo, , nombre] = String(ref.key).split('|');
  if (tipo !== 'player' || !nombre) return base;
  for (const t of [g.away, g.home]) {
    const plantilla = await client.call('basket', 'GET', `/api/basket/roster/${encodeURIComponent(g.league)}/${encodeURIComponent(t.id)}`).catch(() => []);
    const p = (plantilla || []).find(x => norm(x.name) === norm(nombre));
    if (p) return { ...base, foto: p.headshot || null, jugador: p.name };
  }
  return base;
}

// Tenis y MMA: el lado elegido (a o b) en los mercados de ganador y método; en el resto, los dos
function dosLados(a, b, out, foto) {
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

async function tennis(ref) {
  const m = await partidoDe('tennis', /^dbl:/.test(String(ref.match)) ? '/api/tennis/doubles' : '/api/tennis/games', ref);
  if (!m) return null;
  const [fa, fb] = await Promise.all([fotoTenista(m.tour, m.a), fotoTenista(m.tour, m.b)]);
  const foto = p => (p === m.a ? fa : p === m.b ? fb : null);
  return dosLados(m.a, m.b, ref.out, foto) || (m.a.flag && m.b.flag ? { escudos: [m.a.flag, m.b.flag], equipos: [m.a.name, m.b.name] } : null);
}

async function mma(ref) {
  const d = dia(ref);
  const r = await client.call('mma', 'GET', `/api/mma/match?id=${encodeURIComponent(ref.match)}${d ? `&date=${d}` : ''}`).catch(() => null);
  const f = r && r.fight;
  if (!f) return null;
  return dosLados(f.a, f.b, ref.out, p => p.photo || null);
}

async function football(ref) {
  const r = await client.call('football', 'GET', `/api/football/match?id=${encodeURIComponent(ref.match)}`).catch(() => null);
  const m = r && r.match;
  if (!m || !m.home?.logo || !m.away?.logo) return null;
  return { escudos: [m.home.logo, m.away.logo], equipos: [m.home.name, m.away.name] };
}

const POR_DEPORTE = { basket, tennis, mma, football };

// La cara de una apuesta: la de su partido; si no se encuentra, la que traía la recomendación (ref.modelo.cara). Una combinada no
// lleva cara: son varios partidos
async function caraDe(bet) {
  if (bet.legs && bet.legs.length > 1) return null;
  const ref = bet.ref;
  const f = ref && POR_DEPORTE[ref.sport];
  const cara = f ? await f(ref).catch(() => null) : null;
  return cara || desdeModelo(ref && ref.modelo && ref.modelo.cara);
}
function desdeModelo(c) {
  if (!c) return null;
  if (c.photo) return { foto: c.photo, jugador: c.name || '', escudos: c.pair && c.pair.length === 2 ? c.pair : null };
  if (c.pair && c.pair.length === 2) return { escudos: c.pair };
  return null;
}

module.exports = { caraDe, desdeModelo };

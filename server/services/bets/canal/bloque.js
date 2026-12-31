// El bloque de color de la tarjeta de un pronóstico (tarjetas.js), como la tarjeta de una recomendación de la app (PickCard.tsx): el color
// del equipo, su escudo de fondo y, en una línea de jugador de baloncesto, sus «Últimos 10» (desde el 30-12-2026, decisión de Hugo). Los
// colores salen de los mismos sitios que en la app, que el servidor carga tal cual de src/lib (shared/modelo.js): la tabla de la NBA y los
// dos colores de cada equipo (gameColors de basket-colors.ts), las equipaciones de fútbol (football-kits.ts), rojo y azul en MMA
// (mma-colors.ts) y, en tenis, el color de la pista (el de TennisPoster.tsx). El color del equipo sólo dice de quién es, nunca si algo es
// bueno. Se calcula al pintar la tarjeta y no se guarda en el borrador: así lo llevan también los que ya estaban en la bandeja
const client = require('../../../shared/client');
const { modelo } = require('../../../shared/modelo');
const { partidoDe, norm, fotoTenista } = require('./caras');

// La barra de lo que es de los dos (el total): neutra, como la de la app (paint de PickCard.tsx)
const NEUTRA = '#d5d5db';
// El fondo de fuera de la pista y su barra, más clara (tenis.css: --fuera), y el de dentro (--suelo); sin superficie, gris azulado
const PISTA = { Hard: ['#1c3961', '#8fb3ee'], Clay: ['#833a1d', '#eb9a74'], Grass: ['#2b5727', '#8fcf84'] };
const SUELO = { Hard: '#295290', Clay: '#ad522e', Grass: '#3a7333' };
const SIN_PISTA = { fuera: '#1f2632', suelo: '#29313e', barra: '#b4bdca' };

let lib = null;
const cargar = async () => (lib ??= Object.assign({}, ...(await Promise.all(['basket-colors', 'nba-colors', 'basket-model', 'football-kits', 'mma-colors'].map(modelo)))));

// Lo mismo que last10 de scanLine (basket-model.ts), para que la tarjeta diga lo que dice la app: los 10 últimos partidos que no son de
// pretemporada (vienen del más reciente al más antiguo) y en cuántos pasó la línea por el lado de la apuesta
function ultimos(games, f, linea, lado) {
  const reg = (games || []).filter(g => g.type !== 'pre').slice(0, 10);
  if (!reg.length || !Number.isFinite(linea) || (lado !== 'over' && lado !== 'under')) return null;
  return { n: reg.length, won: reg.filter(g => (lado === 'over' ? f(g) > linea : f(g) < linea)).length, lado, linea };
}

// Un lado (el del jugador o el del equipo de la apuesta) o, si es de los dos, cada mitad de su color
const deUno = (c, logo) => ({ color: c.bg, barra: c.bar, fantasma: logo || null });
const deDos = (izq, der) => ({ color: izq.bg, color2: der.bg, barra: NEUTRA });

async function basket(ref) {
  const g = await partidoDe('basket', '/api/basket/games', ref);
  if (!g) return null;
  const L = await cargar();
  const tabla = (await client.call('basket', 'GET', `/api/basket/colors/${encodeURIComponent(g.league)}`).catch(() => null)) || {};
  // Los de la NBA, elegidos (nba-colors.ts), como useBasketColors de team-colors.ts
  const de = t => ({ color: null, alt: null, ...tabla[t.id], ...(g.league === 'nba' && L.NBA_KITS[t.id] ? { kit: L.NBA_KITS[t.id] } : {}) });
  const { a, b } = L.gameColors(de(g.away), de(g.home));
  // Línea de jugador: player|<estadística>|<jugador>|<línea>. Su equipo, el de la plantilla en la que está
  const [tipo, stat, nombre, linea] = String(ref.key || '').split('|');
  if (tipo === 'player' && nombre) {
    const M = Object.values(L.BASKET_MARKETS).find(m => m.label === stat);
    for (const [t, c] of [[g.away, a], [g.home, b]]) {
      const logs = await client.call('basket', 'GET', `/api/basket/team-logs/${encodeURIComponent(g.league)}/${encodeURIComponent(t.id)}`).catch(() => null);
      const p = ((logs && logs.players) || []).find(x => norm(x.name) === norm(nombre));
      if (p) return { ...deUno(c, t.logo), ultimos: M ? ultimos(p.games, M.f, Number(linea), ref.out) : null };
    }
  }
  if (ref.out === 'away') return deUno(a, g.away.logo);
  if (ref.out === 'home') return deUno(b, g.home.logo);
  // los escudos de baloncesto van visitante y local (caras.js)
  return deDos(a, b);
}

async function football(ref) {
  const r = await client.call('football', 'GET', `/api/football/match?id=${encodeURIComponent(ref.match)}`).catch(() => null);
  const m = r && r.match;
  if (!m || !m.home || !m.away) return null;
  const L = await cargar();
  // Los de football-kits.ts (los de ESPN no valían) y, si no está, los de ESPN; oscurecidos como los de baloncesto para el blanco encima
  const de = t => { const k = L.kitOf(String(t.id)); return { color: k ? k[0] : t.color || null, alt: k ? k[1] : t.alt || null }; };
  const { a, b } = L.gameColors(de(m.away), de(m.home));
  if (ref.out === 'home') return deUno(b, m.home.logo);
  if (ref.out === 'away') return deUno(a, m.away.logo);
  // los escudos de fútbol van local y visitante (caras.js)
  return deDos(b, a);
}

async function mma(ref) {
  const L = await cargar();
  const c = L.MMA_COLORS[ref.out];
  return c ? deUno(c, null) : deDos(L.MMA_COLORS.a, L.MMA_COLORS.b);
}

// Sus últimos 10 partidos (TennisMyLife, los de la pestaña Líneas de su ficha; van del más reciente al más antiguo): cuántos ganó.
// Los de ESPN por su id; los de los Challenger, por su nombre. TennisMyLife va unos días por detrás: el torneo de ahora puede no estar
async function ultimosTenista(tour, p) {
  const ruta = tour !== 'challenger' && /^\d+$/.test(String(p.id || '')) ? `/api/tennis/gamelog/${tour}/${p.id}`
    : tour !== 'wta' && p.name ? `/api/tennis/gamelog/challenger/${encodeURIComponent(p.name)}` : null;
  if (!ruta) return null;
  const r = await client.call('tennis', 'GET', ruta).catch(() => null);
  const l = ((r && r.matches) || []).slice(0, 10);
  return l.length ? { n: l.length, won: l.filter(m => m.win).length, lado: 'gana' } : null;
}

// El cartel de la app (TennisPoster.tsx): la pista de su superficie y los dos jugadores, con su foto (la de Tenis → Jugadores), bandera
// y puesto; elegido, el de la apuesta (en una de los dos, como el total de juegos, ninguno). Los dobles, sólo con el color de la pista
async function tennis(ref) {
  const dobles = /^dbl:/.test(String(ref.match));
  const m = await partidoDe('tennis', dobles ? '/api/tennis/doubles' : '/api/tennis/games', ref);
  if (!m) return null;
  const tour = m.level === 'challenger' ? 'challenger' : m.tour === 'wta' ? 'wta' : 'atp';
  const s = await client.call('tennis', 'GET', `/api/tennis/surface/${tour}?name=${encodeURIComponent(m.tournament || '')}&city=${encodeURIComponent(m.city || '')}`).catch(() => null);
  const p = PISTA[s];
  if (dobles || !m.a?.name || !m.b?.name) return p ? { color: p[0], barra: p[1] } : null;
  const elegido = ref.out === 'a' || ref.out === 'b' ? ref.out : null;
  const lado = async x => ({ nombre: x.name, corto: x.short || null, foto: await fotoTenista(m.tour, x).catch(() => null), bandera: x.flag || null, rank: x.rank || null });
  const [a, b, ult] = await Promise.all([lado(m.a), lado(m.b), elegido ? ultimosTenista(tour, m[elegido]) : null]);
  return {
    color: p ? p[0] : SIN_PISTA.fuera, suelo: SUELO[s] || SIN_PISTA.suelo, barra: p ? p[1] : SIN_PISTA.barra, ultimos: ult,
    pista: { a, b, elegido, ronda: m.round || null },
  };
}

const POR_DEPORTE = { basket, football, mma, tennis };
// Una tarjeta se pinta varias veces (la bandeja, publicar): lo calculado vale 10 min
const hecho = new Map();
const VALE = 10 * 60e3;

// { color, color2?, barra, fantasma?, ultimos?, suelo?, pista? } de la apuesta de un pronóstico (su ref) o null: sin él, la tarjeta va en turquesa oscuro
async function bloqueDe(ref) {
  const f = ref && ref.match && POR_DEPORTE[ref.sport];
  if (!f) return null;
  const clave = `${ref.sport}|${ref.match}|${ref.key}|${ref.out}`;
  const c = hecho.get(clave);
  if (c && Date.now() - c.t < VALE) return c.v;
  const v = await f(ref).catch(e => { console.error('[canal] bloque de la tarjeta:', e.message); return null; });
  if (hecho.size > 200) hecho.delete(hecho.keys().next().value);
  hecho.set(clave, { t: Date.now(), v });
  return v;
}

module.exports = { bloqueDe, ultimos };

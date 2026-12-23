'use strict';
// Subir la captura de un ticket (POST /api/bets/scan): OCR (ocr.js) → qué dice (ticket.js) → los partidos de esos días de cada
// deporte, pedidos a su servicio por su API → borrador de apuesta enlazado. No guarda nada: el usuario lo revisa y lo guarda
// con la ruta de siempre (POST /api/bets).
const client = require('../../shared/client');
const { fail } = require('../../shared/service');
const ocr = require('./ocr');
const learn = require('./learn');
const { parseTicket, linkTicket, linkText, gameOf, isSlipText, slipOk, readOk, ticketScore } = require('./ticket');

// Las maneras de leer una captura, por orden, hasta que está entera: limpia y con la letra a 14 px (acierta sola el 99 % de las medidas), más
// grande o por columnas y, por si la limpieza estropea algo, tal cual (docs/specs/05-apuestas.md)
const READS = [{ letter: 14 }, { letter: 18 }, { letter: 18, psm: '4' }, { letter: 24 }, {}, { psm: '4', threshold: '1' }];
const { limiter } = require('./auth');

// Cada lectura cuesta ~1 s de CPU: 30 por hora y usuario
const perUser = limiter(30, 60 * 60e3);
const SPORTS = [['basket', '/api/basket/games'], ['football', '/api/football/games'], ['tennis', '/api/tennis/games'], ['mma', '/api/mma/games']];
const madridDay = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Los partidos del día de la apuesta, el anterior y el siguiente (se apuesta antes del partido, y la hora de España cruza días).
// Si el ticket no trae fecha (bet365), desde 4 días antes de hoy: la captura se puede subir días después
// more: los días que pone el ticket junto a cada partido (bet365)
// pre: un cupón sin apostar todavía: sus partidos están por jugar (o acaban de empezar), hasta seis días más allá
async function gamesAround(at, dated, more = [], pre = false) {
  const day = madridDay(at);
  // La NBA de madrugada está en la lista del día español en que se juega, como lo pone la casa
  const days = [...new Set([...(dated ? [-1, 0, 1] : pre ? [-1, 0, 1, 2, 3, 4, 5, 6] : [-4, -3, -2, -1, 0, 1]).map(n => addDays(day, n)), ...more.slice(0, 8)])];
  const lists = await Promise.all(SPORTS.flatMap(([sport, path]) => days.map(d =>
    client.call(sport, 'GET', `${path}?date=${d}`).then(list => (Array.isArray(list) ? list : []).map(g => gameOf(sport, g)).filter(Boolean)).catch(() => []))));
  const seen = new Set();
  return lists.flat().filter(g => !seen.has(`${g.sport}|${g.id}`) && seen.add(`${g.sport}|${g.id}`));
}

// El cupón de bet365 se lee de otras maneras hasta que las cuotas cuadren con la total, y cualquier otra captura, hasta que esté entera
// (cuota, importe y todas las selecciones). Si no se llega, la lectura que más saca. Que es un cupón lo puede decir cualquiera de ellas
// Una captura de esta misma pantalla (el resultado de «Valorar una combinada») se confunde fácil con la de la casa: se dice, no se lee
const OWN_SCREEN = /valorar una combinada|no se puede valorar entera|faltan? \d+ datos? para valorarla|no reconozco el mercado/i;
async function readTicket(read) {
  const texts = [await read(READS[0])];
  if (OWN_SCREEN.test(texts[0])) throw fail('Esta captura es de Sharpex, no de la casa: has subido la pantalla del resultado. Sube la del cupón o el ticket de la casa.', 422);
  let slip = isSlipText(texts[0]), t = parseTicket(texts[0]);
  for (const how of READS.slice(1)) {
    // A una captura que no es un cupón le puede faltar el importe por el recorte: dos lecturas más y ya
    if ((slip ? slipOk : readOk)(t) || (!slip && !t.winamaxSlip && texts.length > 2)) break;
    const text = await read(how).catch(() => '');
    texts.push(text);
    // Una lectura posterior dice que es un cupón: las de antes se vuelven a entender como tal
    if (!slip && isSlipText(text)) { slip = true; t = texts.map(x => parseTicket(x, { slip })).sort((a, b) => ticketScore(b) - ticketScore(a))[0]; continue; }
    const other = parseTicket(text, { slip });
    if (ticketScore(other) > ticketScore(t)) t = other;
  }
  return { ...t, pre: slip || !!t.winamaxSlip };
}

async function scan(userId, image) {
  if (perUser.blocked(userId)) throw fail('Has subido muchos tickets seguidos: espera un rato', 429);
  perUser.add(userId);
  const t = await readTicket(ocr.open(image));
  if (!t.legs.length) throw fail('No encuentro ninguna apuesta en la imagen. Sube la captura del ticket entero, sin recortar, con el importe y las selecciones.', 422);
  const games = await gamesAround(t.placedAt ?? Date.now(), t.placedAt != null, Object.values(t.days || {}), t.pre);
  return linkTicket(t, games, Date.now(), await learn.rules());
}

// «Valorar una combinada» no ha entendido una selección y se le ha dicho qué es: su partido (match), qué es de la lista (means) o cómo se
// escribe (written). Devuelve la selección enlazada, o sólo su partido si aún falta el mercado, y guarda lo que valga para otras veces
const upcoming = async () => (await gamesAround(Date.now(), true, [2, 3, 4].map(n => addDays(madridDay(Date.now()), n)))).filter(g => Date.parse(g.start) > Date.now()).sort((a, b) => String(a.start).localeCompare(String(b.start)));
async function teach({ text, sub, near, match, means, written }, aliases) {
  const rules = await learn.rules(), G = learn.withTeams(await upcoming(), rules).find(g => String(g.id) === String(match));
  if (!G) throw fail('Elige el partido: ése ya ha empezado o no está entre los próximos', 422);
  const learned = [];
  for (const x of near ? learn.teamsOf(String(near).slice(0, 160), G) : []) { await learn.put('team', G.sport, x.pattern, x.means); learned.push(`«${x.pattern}» es ${x.means}`); }
  const base = { sport: G.sport, match: G.id, event: G.event, league: G.league, start: G.start };
  const said = String(text || '').slice(0, 200), seen = said ? learn.lookAt(said, String(sub || '').slice(0, 120), G) : null;
  let mk = null, id = null;
  if (written) {
    const out = linkText(String(written).slice(0, 200), { id: G.id }, [G], null, aliases);
    if (!out) throw fail('No entiendo esa selección. Escríbela como en la casa: «Lautaro Martínez: 2+ remates», «Lazio - Más de 4,5 córners», «Más de 2,5 goles»…', 422);
    mk = { key: out.ref.key, out: out.ref.out, market: out.market, selection: out.selection };
    id = seen && learn.meaningOf(seen, G, mk);
  } else if (means === learn.NONE) {
    if (seen && learn.teachable(seen.pattern)) { await learn.put('market', G.sport, seen.pattern, learn.NONE); learned.push(`«${seen.pattern}» es ${learn.NONE_LABEL}`); }
    return { ...base, market: null, selection: '', ref: null, none: true, learned };
  } else if (means) {
    const r = seen && learn.readAs(String(means), seen, G);
    if (!r) throw fail('Elige qué es', 422);
    if (r.missing) throw fail(`Falta ${r.missing} en lo que se ha leído («${said}»): escríbela entera abajo.`, 422);
    mk = r; id = String(means);
  } else {
    // Sólo se ha dicho el partido: con él puede que ya se entienda
    mk = seen && (learn.recall(rules, said, sub, G) || linkText(said, { id: G.id }, [G], null, aliases, String(sub || '')));
    if (mk?.ref) mk = { key: mk.ref.key, out: mk.ref.out, market: mk.market, selection: mk.selection };
  }
  if (id && learn.teachable(seen.pattern) && learn.recall(rules, said, sub, G)?.key !== mk.key) {
    await learn.put('market', G.sport, seen.pattern, id);
    learned.push(`«${seen.pattern}» es ${learn.MEANINGS[G.sport][id].label.toLowerCase()}`);
  }
  return { ...base, market: mk?.market ?? null, selection: mk?.selection ?? '', ref: mk ? { sport: G.sport, match: G.id, key: mk.key, out: mk.out, start: G.start } : null, learned };
}
// Lo que hace falta para preguntar: los próximos partidos y qué puede ser una selección en cada deporte
const help = async () => ({ games: (await upcoming()).map(g => ({ sport: g.sport, id: g.id, event: g.event, league: g.league, start: g.start })), meanings: learn.labels });

module.exports = { scan, readTicket, gamesAround, teach, help };

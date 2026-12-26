'use strict';
// No se apunta una cuota nuestra de antes del partido cuando ya ha empezado. La interfaz manda con cada cuota que ha puesto ella un
// `quote` (partido, hora, casa y con qué volver a mirarla: quoteOf de src/lib/in-play.ts). Lo que escribe el usuario (una apuesta ya
// hecha, un ticket) va sin él y no pasa por aquí. Si el partido ha empezado, la cuota sólo vale si es de directo: leída en juego hace
// menos de un minuto y todavía la misma, y eso se comprueba con el servicio de cuotas, no con lo que diga el navegador.
const { fail } = require('../../shared/service');

const LIVE_MS = 60e3;    // el mismo que en src/lib/in-play.ts
const STATE_MS = 15e3;   // lo que se recuerda el estado de un partido
const TIMEOUT = 8e3;
const LIVE_BOOKS = ['Winamax', 'Betway']; // Bet365 llega de OddsPapi unas pocas veces al día: nunca es de directo
const madridDay = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function create({ call, now = Date.now }) {
  const states = new Map();

  // El estado del partido según su deporte: 'pre', 'in' o 'post'; null si no se sabe
  async function lookup({ sport, match, start }) {
    const id = encodeURIComponent(match), get = (s, p) => call(s, 'GET', p, undefined, TIMEOUT);
    if (sport === 'football') return (await get('football', `/api/football/match?id=${id}`))?.match?.state ?? null;
    if (sport === 'mma') return (await get('mma', `/api/mma/match?id=${id}${start ? `&date=${madridDay(start)}` : ''}`))?.fight?.state ?? null;
    if (sport === 'lol') {
      const e = await get('esports', `/api/esports/events/${id}`);
      if (!e) return null;
      if (e.state) return e.state === 'completed' ? 'post' : e.state === 'inProgress' ? 'in' : 'pre';
      const games = e.games || [];
      return !games.length ? null : games.some(g => g.state === 'inProgress' || g.state === 'completed') ? 'in' : 'pre';
    }
    if ((sport !== 'basket' && sport !== 'tennis') || !start) return null;
    const path = sport === 'basket' ? '/api/basket/games' : /^dbl:/.test(match) ? '/api/tennis/doubles' : '/api/tennis/games';
    const day = madridDay(start);
    // Un partido que se mueve de día sigue siendo el mismo: el suyo y los de al lado, sólo si hace falta
    for (const d of [day, addDays(day, -1), addDays(day, 1)]) {
      const g = (await get(sport, `${path}?date=${d}`).catch(() => []))?.find(x => x.id === match);
      if (g) return g.state ?? null;
    }
    return null;
  }

  // ¿Ha empezado? Manda el estado del partido (en tenis y MMA la hora es una estimación, y en todos hay retrasos); la hora, sólo si no
  // se puede saber
  async function started(q) {
    const t = q?.start ? +new Date(q.start) : NaN;
    let state = null;
    if (q?.match) {
      const key = `${q.sport}|${q.match}`, hit = states.get(key);
      if (hit && now() - hit.t < STATE_MS) state = await hit.v;
      else {
        const v = lookup({ sport: String(q.sport || 'lol'), match: String(q.match), start: Number.isNaN(t) ? null : t }).catch(() => null);
        if (states.size > 500) states.clear();
        states.set(key, { t: now(), v });
        state = await v;
      }
    }
    if (state) return state !== 'pre';
    return !Number.isNaN(t) && t <= now();
  }

  // ¿La cuota es de directo? La última lectura de esa casa, hecha en juego hace menos de un minuto, y con esa misma cuota
  async function live(q, odds) {
    if (!q.live?.match || !LIVE_BOOKS.includes(q.book)) return false;
    const r = await call('odds', 'POST', '/api/odds/match', { match: q.live.match, quiet: true }, TIMEOUT).catch(() => null);
    const s = r?.sources?.[q.book];
    // live: pedida con el partido en juego (odds.js). La hora prevista no vale: puede haber empezado tarde
    if (!s?.live || !s.ts || now() - s.ts >= LIVE_MS) return false;
    const price = r.markets?.find(m => m.key === q.live.key)?.outcomes?.find(o => o.id === q.live.out)?.prices?.[q.book];
    return Math.abs(Number(price) - Number(odds)) < 0.005;
  }

  // Una apuesta nueva (y cada selección de una combinada). Lanza el error que ve el usuario
  async function check(bet) {
    const all = [bet, ...(Array.isArray(bet?.legs) ? bet.legs.slice(0, 30) : [])].filter(x => x?.quote && typeof x.quote === 'object');
    await Promise.all(all.map(async x => {
      if (!(await started(x.quote)) || (await live(x.quote, x.odds))) return;
      throw fail(`${x.event || 'El partido'} ya ha empezado y esa cuota es de antes. Si ya tenías hecha la apuesta, apúntala a mano con la cuota de tu boleto.`, 409);
    }));
  }

  return { started, check };
}

module.exports = { create, ...create({ call: (...x) => require('../../shared/client').call(...x) }) };

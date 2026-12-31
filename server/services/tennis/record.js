'use strict';
// Guarda en bets.predictions, sin que nadie abra la app, las líneas que el modelo sabe calcular de los partidos de las próximas 48 h (ATP, WTA y
// los mercados de los Challenger), para medir si acierta más que las casas y cuánto debe pesar frente a ellas. Hasta el 31-12-2026 sólo se
// guardaban las que se enseñaban en los partidos que abría alguien: unas 750 de 20 partidos, y lo medido dependía de qué se miraba. No lee
// casas: usa las cuotas que ya hay.
const EVERY = 10 * 60e3, AHEAD = 48 * 3600e3, BATCH = 400; // BATCH: lo que admite predictions.record

// Las claves que sabe resolver settle.js (evaluate y evaluateTennis): las demás no se cerrarían nunca
const KNOWN = /^(moneyline|spread|total|team_total)\||^wmx\|(Gana al menos un set |Hándicap de Sets \(handicap\)|Número de sets\||Tiebreak\||Cualquier set a cero|Doble resultado \(1º set y partido\)|(\d\S* set - )?Total de juegos - Par\/Impar)/i;

// Sólo las que salen con valor (isPick) llevan casa: son lo que cuenta para el beneficio en Acierto del modelo. Las demás, para medir
function rowsOf(m, picks, isPick) {
  return picks.filter(x => x.p >= 0.05 && x.p <= 0.95).map(x => {
    const [key, out] = x.id.split('#');
    return {
      sport: 'tennis', match: m.id, start: m.date, key, out, group: m.level === 'challenger' ? `Challenger · ${x.market}` : x.market, title: x.title,
      event: `${m.a.name} - ${m.b.name}`, league: m.tournament || '', book: isPick(x) ? x.book : '', price: x.price, p: x.p, pModel: x.pModel, pMarket: x.pMarket, ev: x.ev, rel: x.rel?.score,
      ...(key.startsWith('wmx|') ? { selection: x.selection } : {})
    };
  }).filter(x => x.key && x.out && KNOWN.test(x.key));
}

// matches(): los de los próximos días; picks(m): todas las líneas calculadas; send(list): a bets
function recorder({ matches, picks, isPick, send, now = Date.now, wait = () => new Promise(r => setTimeout(r, 50)) }) {
  const sent = new Map(); // línea → { sig, start }: sólo se manda lo nuevo o lo que ha cambiado
  async function record() {
    const t = now(), list = (await matches()).filter(m => m.state === 'pre' && +new Date(m.date) > t && +new Date(m.date) < t + AHEAD);
    let saved = 0, failed = 0;
    for (const m of list) {
      // De uno en uno: si un partido falla, los demás se guardan
      try {
        const r = await picks(m);
        if (!r?.ready) continue; // aún sin cuotas
        const fresh = rowsOf(m, r.picks, isPick).map(x => ({ x, id: `${x.match}|${x.key}|${x.out}`, sig: `${x.book}|${x.price}|${x.p.toFixed(3)}|${x.start}` })).filter(y => sent.get(y.id)?.sig !== y.sig);
        for (let i = 0; i < fresh.length; i += BATCH) {
          const part = fresh.slice(i, i + BATCH);
          await send(part.map(y => y.x));
          for (const y of part) sent.set(y.id, { sig: y.sig, start: +new Date(m.date) });
          saved += part.length;
        }
      } catch (e) { failed++; console.error('[tennis] guardar líneas:', m.id, e.message); }
      await wait(); // cada partido es un rato de CPU: que entre medias se atienda lo demás
    }
    for (const [k, v] of sent) if (v.start < t) sent.delete(k);
    return { games: list.length, saved, failed };
  }
  let running = false;
  function start() {
    const run = async () => {
      if (running) return;
      running = true;
      try {
        const r = await record();
        if (r.saved) console.log(`[tennis] líneas guardadas: ${r.saved} nuevas o cambiadas de ${r.games} partidos`);
      } catch (e) { console.error('[tennis] guardar líneas:', e.message); } finally { running = false; }
    };
    setTimeout(() => { run(); setInterval(run, EVERY).unref(); }, 90e3).unref();
  }
  return { record, start };
}

module.exports = { recorder, rowsOf };

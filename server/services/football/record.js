// Guarda en bets.predictions, sin que nadie abra la app, las líneas de córners, remates, faltas y tarjetas de los partidos de las próximas
// 48 h (team-lines.js), para medir si el modelo gana a las casas y ajustar su peso. No lee casas: usa las cuotas que ya hay. Hasta el
// 26-12-2026 sólo se guardaban las de los partidos cuya pestaña abría alguien, y lo medido dependía de qué se miraba
const EVERY = 10 * 60e3, AHEAD = 48 * 3600e3, BATCH = 400; // BATCH: lo que admite predictions.record

const isValue = l => l.ev != null && l.ev >= 0.02 && (l.rel?.score ?? 0) >= 55;
const useful = l => l.p >= 0.05 && l.p <= 0.95;
const row = (m, l, x) => ({
  sport: 'football', match: m.id, start: m.date, out: x.out, key: x.key, group: x.group, title: l.title, event: `${m.home.name} - ${m.away.name}`, league: m.leagueName,
  book: x.pick ? l.book : '', price: l.price, p: l.p, pModel: l.pModel, pMarket: l.pMarket, ev: l.ev, rel: l.rel?.score,
  ...(l.src && l.src.key !== x.key ? { closeKey: l.src.key, closeOut: l.src.out } : {})
});

// Las líneas en las que la casa tiene «más» y «menos» (con las dos se sabe qué probabilidad les da). Sólo los picks con valor llevan casa: son
// lo único que se recomienda y lo que cuenta para el beneficio en Acierto del modelo. Los córners del partido van aparte (cornerRows)
function teamRows(m, d) {
  const picks = new Set(d.picks || []);
  return (d.stats || []).flatMap(s => s.lines.filter(l => l.price != null && l.pMarket != null && !l.key.startsWith('corners|')).flatMap(l => {
    const pick = picks.has(l.id) && isValue(l);
    return pick || (l.twoWay && useful(l)) ? [row(m, l, { key: l.key, out: l.dir, group: `${l.side ? 'Equipo' : 'Partido'} · ${s.what}`, pick })] : [];
  }));
}
// Los córners del partido, con las cifras de las recomendaciones (picksFor), que registran la misma clave cuando alguien las ve
const cornerRows = (m, r) => (r?.all || []).filter(l => l.id.startsWith('corners|') && useful(l)).map(l => {
  const [key, out] = l.id.split('#');
  return row(m, l, { key, out, group: l.market, pick: isValue(l) });
});

// matches: los de los próximos días; teams y picks: el tablero y las recomendaciones de un partido; send: a bets
function recorder({ matches, teams, picks, send, now = Date.now, wait = () => new Promise(r => setTimeout(r, 50)) }) {
  const sent = new Map(); // línea → { sig, start }
  async function record() {
    const t = now(), list = (await matches(t, t + AHEAD)).filter(m => m.state === 'pre' && !m.off && +new Date(m.date) > t && +new Date(m.date) < t + AHEAD);
    let saved = 0, failed = 0;
    for (const m of list) {
      // De uno en uno: si un partido falla, los demás se guardan
      try {
        const d = await teams(m);
        if (!d.ready || !d.stats.some(s => s.lines.some(l => l.price != null))) continue; // aún sin cuotas de estas líneas
        const fresh = [...teamRows(m, d), ...cornerRows(m, await picks(m))]
          .map(x => ({ x, id: `${x.match}|${x.key}|${x.out}`, sig: `${x.book}|${x.price}|${x.p.toFixed(3)}|${x.start}` })).filter(y => sent.get(y.id)?.sig !== y.sig);
        for (let i = 0; i < fresh.length; i += BATCH) {
          const part = fresh.slice(i, i + BATCH);
          await send(part.map(y => y.x));
          for (const y of part) sent.set(y.id, { sig: y.sig, start: +new Date(m.date) });
          saved += part.length;
        }
      } catch (e) { failed++; console.error('[football] guardar líneas:', m.id, e.message); }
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
        if (r.saved) console.log(`[football] líneas de equipos: ${r.saved} nuevas o cambiadas de ${r.games} partidos`);
      } catch (e) { console.error('[football] líneas de equipos:', e.message); } finally { running = false; }
    };
    setTimeout(() => { run(); setInterval(run, EVERY).unref(); }, 90e3).unref();
  }
  return { record, start };
}

module.exports = { recorder, teamRows, cornerRows };

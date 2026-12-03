// Vigía del lector: cada minuto pregunta al servidor qué listas mirar (odds/vigia.js) y le manda lo que ve. Va aparte de las lecturas
// de partidos, con su propia ventana, y abre las páginas de una en una. Sin trucos anti-bot: si una casa bloquea, no se manda nada
const { blocked } = require('./red');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const WM = { basket: 2, tennis: 5, football: 1 };

// Dentro de la página de Winamax: los partidos sin empezar del deporte, con cuántos mercados tiene cada uno
function winamaxList(sport) {
  const s = window.PRELOADED_STATE;
  if (!s || !s.matches) return null;
  return Object.values(s.matches).filter(m => m && m.sportId === sport && m.competitor1Name && m.competitor2Name && m.moreBets != null && m.matchStart * 1000 > Date.now())
    .map(m => ({ a: m.competitor1Name, b: m.competitor2Name, start: m.matchStart * 1000, n: Number(m.moreBets) || 0 }));
}
const betwayTabs = () => [...new Set([...document.querySelectorAll('[data-navitemid]')].map(e => e.getAttribute('data-navitemid')).filter(Boolean))];

async function round({ getBrowser, get, post }) {
  const plan = await get('/auto/vigia');
  if (!plan || !(plan.lists?.length || plan.peeks?.length)) return;
  const ctx = await (await getBrowser()).newContext({ locale: 'es-ES', timezoneId: 'Europe/Madrid', viewport: { width: 1366, height: 900 } });
  try {
    const page = await ctx.newPage();
    const look = async (url, fn, arg) => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      for (let i = 0; i < 12; i++) { const r = await page.evaluate(fn, arg).catch(() => null); if (r?.length) return r; await sleep(700); }
      return null;
    };
    if (plan.lists?.length && !(await blocked('winamax').catch(() => null))) for (const sport of plan.lists) {
      const list = await look(`https://www.winamax.es/apuestas-deportivas/sports/${WM[sport]}`, winamaxList, WM[sport]).catch(() => null);
      if (list) await post('/auto/vigia', { book: 'winamax', sport, list });
    }
    if (plan.peeks?.length && !(await blocked('betway').catch(() => null))) for (const p of plan.peeks) {
      const tabs = await look(`https://betway.es/es/es/sports/event/${encodeURIComponent(p.event)}`, betwayTabs).catch(() => null);
      if (tabs) await post('/auto/vigia', { book: 'betway', sport: 'basket', key: p.key, tabs });
      await sleep(1500);
    }
  } finally { await ctx.close().catch(() => {}); }
}

async function vigia(deps) {
  for (;;) {
    let timer;
    // Como las lecturas: una ronda que se cuelga no puede parar al vigía
    try { await Promise.race([round(deps), new Promise((_, no) => { timer = setTimeout(() => no(new Error('ronda colgada')), 4 * 60e3); })]); } catch (e) { console.error('Vigía:', e.message.split('\n')[0]); } finally { clearTimeout(timer); }
    await sleep(60e3);
  }
}

module.exports = { vigia, winamaxList, betwayTabs };

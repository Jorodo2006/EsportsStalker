// Partidos de hoy (/partidos-hoy) y el mapa de la web (/sitemap.xml), para quien llega de un buscador y para Google y AdSense: HTML ya
// escrito, con enlaces a cada partido, que se lee sin ejecutar nada. No es una pantalla de la app: la portada «Hoy» se quitó porque
// repetía Partidos y confundía. Aquí sólo va lo que ya es público: ni cuotas ni recomendaciones, que piden cuenta.
// Lo puro (matchesOf, factOf, pageOf, sitemapOf) tiene sus pruebas en server/test/hoy.test.js
const { tipOf } = require('../../shared/tip');
const { call } = require('../../shared/client');

const HOUR = 3600e3;
const TZ = 'Europe/Madrid';
const dayOf = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: TZ });
const nextDay = d => new Date(Date.parse(`${d}T12:00:00Z`) + 24 * HOUR).toISOString().slice(0, 10);
const hhmm = iso => new Date(iso).toLocaleTimeString('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Las mismas direcciones que hrefOf de src/lib/route.ts
const enc = s => encodeURIComponent(s).replace(/%3A/gi, ':');

const BASKET = { nba: 'NBA', wnba: 'WNBA', euroleague: 'Euroliga', eurocup: 'EuroCup', nbl: 'NBL' };
const SPORTS = [
  { id: 'football', slug: 'futbol', name: 'Fútbol', word: ['partido', 'partidos'] },
  { id: 'basket', slug: 'baloncesto', name: 'Baloncesto', word: ['partido', 'partidos'] },
  { id: 'tennis', slug: 'tenis', name: 'Tenis', word: ['partido', 'partidos'] },
  { id: 'mma', slug: 'mma', name: 'MMA', word: ['combate', 'combates'] },
  { id: 'lol', slug: 'lol', name: 'League of Legends', word: ['partido', 'partidos'] }
];
const MAX = 40; // por deporte y día: el tenis trae más de cien; el resto, en la app

// Los partidos de cada servicio, en una sola forma: { id, date, state: pre|in|post, group, a, b, score }
function matchesOf(sport, list) {
  const rows = (Array.isArray(list) ? list : []).map(m => {
    if (sport === 'lol') {
      if (m.teams?.length !== 2) return null;
      const state = m.state === 'inProgress' ? 'in' : m.state === 'completed' ? 'post' : 'pre';
      return { id: m.id, date: m.startTime, state, group: m.league, a: m.teams[0].name, b: m.teams[1].name, score: state === 'pre' ? '' : `${m.teams[0].wins ?? 0}-${m.teams[1].wins ?? 0}` };
    }
    if (sport === 'mma') return m.cancelled ? null : { id: m.id, date: m.date, state: m.state, group: [m.orgName, m.event].filter(Boolean).join(' · '), a: m.a?.name, b: m.b?.name, score: '' };
    if (sport === 'tennis') {
      const won = p => (p?.setWins || []).filter(Boolean).length;
      return { id: m.id, date: m.date, state: m.state, group: m.tournament, a: m.a?.name, b: m.b?.name, score: m.state === 'pre' ? '' : `${won(m.a)}-${won(m.b)}` };
    }
    return { id: m.id, date: tipOf(m), state: m.state, group: m.leagueName || BASKET[m.league] || m.league, a: m.home?.name, b: m.away?.name, score: m.state === 'pre' ? '' : `${m.home?.score ?? 0}-${m.away?.score ?? 0}` };
  });
  return rows.filter(m => m && m.id && m.a && m.b && !Number.isNaN(Date.parse(m.date))).sort((x, y) => Date.parse(x.date) - Date.parse(y.date));
}

// El dato del día, siempre de algo que está en los datos: quien vuelve tras más partidos de baja y, si no vuelve nadie, el partido de
// los dos equipos con mejor balance; si tampoco, el combate principal
const winPct = r => { const m = /^(\d+)-(\d+)/.exec(r || ''); const n = m ? +m[1] + +m[2] : 0; return n >= 10 ? +m[1] / n : null; };
const LEAGUES = Object.keys(BASKET); // la NBA antes que la liga australiana: es lo que se busca aquí
const rank = g => { const i = LEAGUES.indexOf(g.league); return i < 0 ? 99 : i; };
function factOf({ basket = [], backs = [], mma = [], now = Date.now() }) {
  // La NBA de esta noche ya es de mañana en España
  const when = iso => `${dayOf(iso) === dayOf(now) ? 'hoy' : 'mañana'} a las ${hhmm(iso)}`;
  const pre = new Map(basket.filter(g => g.state === 'pre').map(g => [g.id, g]));
  const b = backs.filter(x => pre.has(x.game) && x.missed >= 3).sort((x, y) => y.missed - x.missed)[0];
  if (b) {
    const g = pre.get(b.game), mine = g.home.id === b.teamId ? g.home : g.away, other = mine === g.home ? g.away : g.home;
    return { title: `${b.name} puede volver tras ${b.missed} partidos sin jugar`, text: `Las casas ya ofrecen líneas suyas para el ${mine.name} contra ${other.name}, ${when(tipOf(g))}.`, sport: 'basket', id: g.id, date: tipOf(g) };
  }
  const best = [...pre.values()].map(g => ({ g, h: winPct(g.home.record), a: winPct(g.away.record) })).filter(x => x.h != null && x.a != null && Math.min(x.h, x.a) >= 0.5)
    .sort((x, y) => rank(x.g) - rank(y.g) || y.h + y.a - x.h - x.a)[0];
  if (best) return { title: `${best.g.home.name} y ${best.g.away.name}, el cruce con mejor balance`, text: `Llegan con ${best.g.home.record} y ${best.g.away.record}. Se juega ${when(tipOf(best.g))}.`, sport: 'basket', id: best.g.id, date: tipOf(best.g) };
  const f = mma.filter(x => x.state === 'pre' && !x.cancelled).sort((x, y) => (y.cardPos ?? 0) - (x.cardPos ?? 0))[0];
  if (f) return { title: `${f.a.name} contra ${f.b.name}`, text: `Es el combate principal de ${f.event}, ${when(f.date)}.`, sport: 'mma', id: f.id, date: f.date };
  return null;
}

const slugOf = id => SPORTS.find(s => s.id === id).slug;
// El partido con su día de lista (de España), como lo abre la app. Los de LoL se abren por su calendario, sin día
const hrefOf = (sport, m, day) => `/${slugOf(sport)}/partido/${enc(m.id)}${sport === 'lol' ? '' : `?dia=${day || dayOf(m.date)}`}`;

const CSS = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0f1113;color:#d4d4d8;font:15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
a{color:inherit;text-decoration:none}a:hover{color:#fff}.w{max-width:880px;margin:0 auto;padding:0 16px}header{border-bottom:1px solid #27292c}header .w{display:flex;align-items:center;justify-content:space-between;height:60px}header img{height:26px;display:block}
.b{background:#3aa894;color:#0b1211;font-weight:600;padding:8px 14px;border-radius:6px;font-size:14px}.b:hover{color:#0b1211;background:#4bb8a4}h1{font-size:28px;line-height:1.2;margin:32px 0 6px;color:#fafafa;letter-spacing:-.02em}h2{font-size:19px;color:#fafafa;margin:34px 0 10px}h3{font-size:13px;font-weight:500;color:#9a9ca1;margin:0;padding:10px 14px;border-bottom:1px solid #27292c}
.p{background:#17191b;border:1px solid #27292c;border-radius:10px;margin:0 0 12px;overflow:hidden}ul{list-style:none;margin:0;padding:0}li+li{border-top:1px solid #212326}li a{display:flex;gap:12px;align-items:baseline;padding:10px 14px}li a:hover{background:#1d1f22}.t{width:62px;flex:none;color:#fafafa;font-weight:600;font-size:14px}.in .t{color:#f0707a}.post .t{color:#8b8d92;font-weight:400}.n{flex:1;min-width:0}.s{color:#fafafa;font-weight:600}
.f{padding:16px 18px;display:block;margin-top:20px}.f b{display:block;color:#fafafa;font-size:18px;line-height:1.3}.f small{color:#9a9ca1;font-size:13px}.m{color:#9a9ca1;font-size:14px}nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin:14px 0 0;font-size:14px}nav a,.l{color:#5cc4b1}
footer{border-top:1px solid #27292c;margin-top:44px;padding:22px 0 40px;font-size:13px;color:#9a9ca1}footer p{margin:0 0 10px}footer a{text-decoration:underline;text-underline-offset:2px}.r{color:#f0707a;font-weight:600}`;

function listOf(sport, rows, day) {
  const s = SPORTS.find(x => x.id === sport);
  const shown = rows.slice(0, MAX), groups = new Map();
  for (const m of shown) groups.set(m.group || s.name, [...(groups.get(m.group || s.name) || []), m]);
  const when = m => (m.state === 'in' ? 'En juego' : m.state === 'post' ? 'Final' : hhmm(m.date));
  return [...groups].map(([g, ms]) => `<section class="p"><h3>${esc(g)}</h3><ul>${ms.map(m =>
    `<li class="${m.state === 'in' ? 'in' : m.state === 'post' ? 'post' : 'pre'}"><a href="${esc(hrefOf(sport, m, day))}"><span class="t">${when(m)}</span><span class="n">${esc(m.a)} – ${esc(m.b)}</span>${m.score ? `<span class="s">${esc(m.score)}</span>` : ''}</a></li>`).join('')}</ul></section>`).join('')
    + (rows.length > shown.length ? `<p class="m"><a class="l" href="/${s.slug}${day ? `?dia=${day}` : ''}">Ver los ${rows.length} de ${esc(s.name.toLowerCase())}</a></p>` : '');
}

// days: [{ day, label, sports: { football: [...] } }]; base: https://… (PUBLIC_URL) o ''
function pageOf({ days, fact, base = '', now = Date.now() }) {
  const [today] = days;
  const total = Object.values(today.sports).reduce((t, l) => t + l.length, 0);
  const live = Object.values(today.sports).reduce((t, l) => t + l.filter(m => m.state === 'in').length, 0);
  const parts = SPORTS.filter(s => today.sports[s.id]?.length).map(s => { const n = today.sports[s.id].length; return `${n} ${s.word[n === 1 ? 0 : 1]} de ${s.name === 'MMA' || s.id === 'lol' ? s.name : s.name.toLowerCase()}`; });
  const sum = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0] || '';
  const title = `Partidos de hoy, ${longDay(today.day)}: horarios y resultados | Sharpex`;
  const desc = total ? `Hoy hay ${sum}. Horarios en hora de España, resultados en directo y estadísticas de cada partido.` : 'Horarios en hora de España, resultados en directo y estadísticas de fútbol, baloncesto, tenis, MMA y esports.';
  const body = days.map(d => {
    const with_ = SPORTS.filter(s => d.sports[s.id]?.length);
    if (!with_.length) return d === today ? '<p class="m">Hoy no hay partidos de las competiciones que seguimos.</p>' : '';
    return with_.map(s => `<h2 id="${s.slug}-${d.day}">${esc(s.name)} ${d.label}</h2>${listOf(s.id, d.sports[s.id], d.day)}`).join('');
  }).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${base ? `<link rel="canonical" href="${esc(base)}/partidos-hoy"><meta property="og:url" content="${esc(base)}/partidos-hoy"><meta property="og:image" content="${esc(base)}/icon-512.png">` : ''}<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta name="theme-color" content="#0f1113"><link rel="icon" href="/favicon-32.png"><style>${CSS}</style></head><body>
<header><div class="w"><a href="/" aria-label="Sharpex, ir a la app"><img src="/logo.png" alt="Sharpex"></a><a class="b" href="/">Abrir la app</a></div></header>
<main class="w"><h1>Partidos de hoy, ${esc(longDay(today.day))}</h1><p class="m">${total ? `Hoy hay ${esc(sum)}${live ? `, ${live} en juego ahora` : ''}. Horas de España.` : 'Horas de España.'}</p>
${fact ? `<a class="p f" href="${esc(hrefOf(fact.sport, fact))}"><small>El dato del día</small><b>${esc(fact.title)}</b>${esc(fact.text)}</a>` : ''}
<nav aria-label="Deportes">${SPORTS.map(s => `<a href="/${s.slug}">${esc(s.name)}</a>`).join('')}<a href="/ranking">Ranking de apostadores</a></nav>
${body}
<h2>Qué es Sharpex</h2><p>Una herramienta gratuita de análisis estadístico: los partidos del día en directo, las cuotas de varias casas comparadas, la ficha de cada equipo y jugador y un registro de tus apuestas con su beneficio y su ROI. Sin cuenta se ven los partidos, las estadísticas y las cuotas.</p></main>
<footer><div class="w"><p><span class="r">+18</span> · El juego es un riesgo: juega con responsabilidad. <a href="https://www.ordenacionjuego.es/participantes-juego/juego-seguro/rgiaj" rel="noopener noreferrer">AutoProhibición</a> · <a href="https://www.juegoseguro.es" rel="noopener noreferrer">juegoseguro.es</a> · <a href="https://www.fejar.org" rel="noopener noreferrer">FEJAR</a>, 900 200 225</p>
<p>Sharpex no es un operador de juego, no acepta apuestas y no gestiona dinero de usuarios.</p><p><a href="/aviso-legal">Aviso legal</a> · <a href="/privacidad">Privacidad</a> · <a href="/cookies">Cookies</a></p><p>Actualizado a las ${hhmm(now)}. © ${new Date(now).getFullYear()} Sharpex</p></div></footer></body></html>`;
}

// Las pantallas públicas. Los partidos no van: cambian cada día y los enlaza /partidos-hoy
const PATHS = ['/partidos-hoy', '/futbol', '/futbol/clasificacion', '/baloncesto', '/baloncesto/jugadores', '/tenis', '/tenis/jugadores', '/mma', '/mma/luchadores', '/lol', '/lol/jugadores', '/ranking', '/aviso-legal', '/privacidad', '/cookies'];
const sitemapOf = base => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PATHS.map(p => `  <url><loc>${esc(base + p)}</loc></url>`).join('\n')}\n</urlset>\n`;

const baseOf = (env = process.env) => { try { const u = new URL(env.PUBLIC_URL); return /^https?:$/.test(u.protocol) ? u.origin : ''; } catch { return ''; } };

const soft = (label, p) => p.catch(e => { console.error('[partidos-hoy]', label, e.message); return []; });
async function gather(now = Date.now()) {
  const today = dayOf(now), tomorrow = nextDay(today);
  const get = (svc, path) => soft(svc, call(svc, 'GET', path, undefined, 10e3));
  const raw = {};
  await Promise.all(['football', 'basket', 'tennis', 'mma'].flatMap(s => [today, tomorrow].map(async d => { (raw[s] ??= {})[d] = await get(s, `/api/${s}/games?date=${d}`); })));
  const lol = matchesOf('lol', (await get('esports', '/api/esports/schedule')).events);
  const days = [[today, 'hoy'], [tomorrow, 'mañana']].map(([day, label]) => ({
    day, label, sports: { ...Object.fromEntries(Object.keys(raw).map(s => [s, matchesOf(s, raw[s][day])])), lol: lol.filter(m => dayOf(m.date) === day) }
  }));
  const both = s => [...(raw[s][today] || []), ...(raw[s][tomorrow] || [])];
  const pre = both('basket').filter(g => g.state === 'pre');
  const backs = pre.length ? await get('basket', `/api/basket/backs?ids=${pre.map(g => encodeURIComponent(g.id)).join(',')}&days=${today},${tomorrow}`) : [];
  return { days, fact: factOf({ basket: both('basket'), backs, mma: both('mma'), now }) };
}

// La página se guarda un minuto; pasado, se da la que hay y se hace otra por detrás: quien entra no espera a los cinco servicios
const FRESH = 60e3, OLD = 20 * 60e3;
let page = null, making = null;
function make() {
  making ??= gather().then(d => { page = { at: Date.now(), html: pageOf({ ...d, base: baseOf() }) }; return page; }).finally(() => { making = null; });
  return making;
}
async function html() {
  const age = page ? Date.now() - page.at : Infinity;
  if (age < FRESH) return page.html;
  const job = make();
  if (age < OLD) { job.catch(e => console.error('[partidos-hoy]', e.message)); return page.html; }
  return (await job).html;
}

module.exports = { html, sitemapOf, baseOf, matchesOf, factOf, pageOf };

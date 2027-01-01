const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const lp = require('../services/esports/liquipedia');

// Respuesta real de Liquipedia:Matches (CS) recortada: dos próximos y dos terminados
const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'liquipedia-cs-matches.html'), 'utf8');
const AT = ts => ts * 1000;

test('los próximos salen sin empezar, con equipos, escudos, formato y torneo', () => {
  const ev = lp.parseMatches(html, 'cs2', AT(1796800000));
  const m = ev.find(e => e.teams[0].name === 'G2 Esports');
  assert.strictEqual(m.state, 'unstarted');
  assert.strictEqual(m.teams[1].name, 'Ninjas in Pyjamas');
  assert.strictEqual(m.teams[0].code, 'G2');
  assert.strictEqual(m.teams[1].code, 'NIP');
  assert.strictEqual(m.bestOf, 3);
  assert.strictEqual(m.league, 'PGL Major Singapore 2026');
  assert.strictEqual(m.startTime, new Date(1796893200 * 1000).toISOString());
  assert.strictEqual(m.game, 'cs2');
  // el logo va por nuestro servicio (Liquipedia no deja enlazar sus imágenes) y es el grande del srcset (2x), no el de 43 px
  assert.match(m.teams[0].image, /^\/api\/esports\/logo\?u=https%3A%2F%2Fliquipedia\.net%2Fcommons%2Fimages%2F/);
  const raw = decodeURIComponent(m.teams[0].image.split('u=')[1]);
  assert.match(raw, /\/88px-G2_Esports_2019_darkmode\.png$/);
  assert.strictEqual(m.teams[0].wins, null);
});

test('si la hora ya ha pasado y no ha terminado, está en juego', () => {
  const ev = lp.parseMatches(html, 'cs2', AT(1796893200 + 600));
  assert.strictEqual(ev.find(e => e.teams[0].name === 'G2 Esports').state, 'inProgress');
  assert.strictEqual(ev.find(e => e.teams[0].name === 'Natus Vincere').state, 'unstarted');
});

test('los terminados llevan marcador y ganador', () => {
  const ev = lp.parseMatches(html, 'cs2', AT(1797000000));
  const m = ev.find(e => e.teams[0].name === 'paiN Gaming');
  assert.strictEqual(m.state, 'completed');
  assert.deepStrictEqual(m.teams.map(t => t.wins), [1, 2]);
  assert.deepStrictEqual(m.teams.map(t => t.outcome), ['loss', 'win']);
  assert.strictEqual(m.league, 'ECL Season 52: SA Cup #4');
  // sin formato (Bo) en el que no lo trae
  assert.strictEqual(ev.find(e => e.teams[0].name === 'Team Nemesis').bestOf, null);
});

test('salen ordenados por hora y con identificadores distintos y estables', () => {
  const ev = lp.parseMatches(html, 'cs2', AT(1797000000));
  assert.strictEqual(ev.length, 4);
  assert.deepStrictEqual(ev.map(e => e.startTime), [...ev.map(e => e.startTime)].sort());
  assert.strictEqual(new Set(ev.map(e => e.id)).size, 4);
  assert.strictEqual(lp.parseMatches(html, 'cs2', 1)[0].id, ev[0].id);
});

test('un partido con un equipo por decidir (TBD) no entra', () => {
  const tbd = html.replace('G2 Esports</div></a>', 'TBD</div></a>').replace(/class="team-name">G2 Esports</, 'class="team-name">TBD<');
  const ev = lp.parseMatches(tbd, 'cs2', AT(1796800000));
  assert.ok(!ev.some(e => e.teams.some(t => /tbd/i.test(t.name))));
  assert.strictEqual(ev.length, 3);
});

test('las ligas del desplegable salen una vez cada una', () => {
  const ls = lp.leaguesOf(lp.parseMatches(html, 'cs2', 1));
  assert.deepStrictEqual(ls.map(l => l.name).sort(), ['ECL Season 52: EU Cup #14', 'ECL Season 52: SA Cup #4', 'PGL Major Singapore 2026']);
});

test('sin contacto en el .env no se lee Liquipedia', async () => {
  const old = { c: process.env.LIQUIPEDIA_CONTACTO, u: process.env.PUBLIC_URL }; delete process.env.LIQUIPEDIA_CONTACTO; delete process.env.PUBLIC_URL;
  try { await assert.rejects(() => lp.load('cs2'), /LIQUIPEDIA_CONTACTO/); } finally { if (old.c) process.env.LIQUIPEDIA_CONTACTO = old.c; if (old.u) process.env.PUBLIC_URL = old.u; }
});

// Los equipos de CS2, Valorant y Dota 2 son los mismos que los de LoL (G2, Fnatic…): la clave de las cuotas lleva el juego
test('la clave de cuotas de un partido de CS2 no se mezcla con la de LoL entre los mismos equipos', () => {
  const bridge = require('../services/odds/bridge');
  const lol = bridge.keyOf({ a: { name: 'G2 Esports' }, b: { name: 'Fnatic' } });
  assert.strictEqual(lol, 'G2 Esports|Fnatic');
  assert.strictEqual(bridge.keyOf({ a: { name: 'G2 Esports' }, b: { name: 'Fnatic' }, game: 'cs2' }), 'G2 Esports|Fnatic|cs2');
  // un juego que no existe no cambia la clave
  assert.strictEqual(bridge.keyOf({ a: { name: 'G2 Esports' }, b: { name: 'Fnatic' }, game: 'otro' }), lol);
});

// Lo guardado en esports.cache (seed al arrancar) se sirve al momento aunque sea de hace horas: antes, tras un despliegue, la
// página esperaba a la cola de lecturas (una cada 32 s) y el tercer juego tardaba más de un minuto. Sin red: la lectura por
// detrás falla sin contacto en el .env y no cambia lo servido
test('lo guardado de hace unas horas se sirve sin esperar a Liquipedia', async () => {
  const before = process.env.LIQUIPEDIA_CONTACTO;
  process.env.LIQUIPEDIA_CONTACTO = 'pruebas';
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('sin red en las pruebas'));
  try {
    const ev = [{ id: 'cs2-1-a-b', game: 'cs2', teams: [] }];
    lp.seed('cs2', Date.now() - 5 * 3600e3, ev);
    const t0 = Date.now();
    assert.deepStrictEqual(await lp.load('cs2'), ev);
    assert.ok(Date.now() - t0 < 1000);
  } finally {
    globalThis.fetch = realFetch;
    if (before == null) delete process.env.LIQUIPEDIA_CONTACTO; else process.env.LIQUIPEDIA_CONTACTO = before;
  }
});

test('sólo se bajan logos de liquipedia.net/commons/images', () => {
  const logos = require('../services/esports/pedia-logos');
  assert.ok(logos.valid('https://liquipedia.net/commons/images/thumb/4/4b/G2_Esports_2020_lightmode.png/86px-G2_Esports_2020_lightmode.png'));
  for (const bad of ['http://liquipedia.net/commons/images/a.png', 'https://evil.com/commons/images/a.png', 'https://liquipedia.net/commons/images/../x.png',
    'https://liquipedia.net/counterstrike/api.php?x=1', 'https://liquipedia.net.evil.com/commons/images/a.png', 'file:///etc/passwd', '', null]) assert.ok(!logos.valid(bad), String(bad));
});

test('un nombre mal codificado en la fuente («QT DIGâˆž») se arregla, y uno normal con tildes no se toca', () => {
  const mal = html.replace(/>Ninjas in Pyjamas</g, '>QT DIG\u00e2\u02c6\u017e<').replace(/>G2 Esports</g, '>Ni\u00f1os \u00c1lvaro<');
  const m = lp.parseMatches(mal, 'cs2', AT(1796800000)).find(e => e.teams[0].name === 'Ni\u00f1os \u00c1lvaro');
  assert.strictEqual(m.teams[1].name, 'QT DIG\u221e');
  assert.strictEqual(m.teams[0].name, 'Ni\u00f1os \u00c1lvaro');
});

test('tras un 429 no se espera: se sirve lo que haya o el aviso, sin pedir nada a Liquipedia', async () => {
  const freno = require('../services/esports/pedia-freno');
  const before = process.env.LIQUIPEDIA_CONTACTO, realFetch = globalThis.fetch;
  let calls = 0;
  process.env.LIQUIPEDIA_CONTACTO = 'pruebas';
  globalThis.fetch = () => { calls++; return Promise.reject(new Error('no debía pedirse')); };
  try {
    freno.limit();
    await assert.rejects(lp.load('valorant'), /429/);
    const ev = [{ id: 'dota2-1-a-b', game: 'dota2', teams: [] }];
    lp.seed('dota2', Date.now() - 5 * 3600e3, ev);
    assert.deepStrictEqual(await lp.load('dota2'), ev);
    assert.strictEqual(calls, 0);
  } finally {
    freno.ok();
    globalThis.fetch = realFetch;
    if (before == null) delete process.env.LIQUIPEDIA_CONTACTO; else process.env.LIQUIPEDIA_CONTACTO = before;
  }
});

test('la pausa tras un 429 se dobla si vuelve a limitar, hasta una hora', () => {
  const freno = require('../services/esports/pedia-freno');
  freno.ok();
  let now = 1_000_000;
  for (const min of [10, 20, 40, 60, 60]) {
    freno.limit(now);
    assert.ok(freno.blocked(now + min * 60e3 - 1), `${min} min`);
    assert.ok(!freno.blocked(now + min * 60e3), `${min} min`);
    now += min * 60e3;
  }
  freno.ok();
});

test('la pausa se guarda, vuelve tras un reinicio y respeta Retry-After', () => {
  const freno = require('../services/esports/pedia-freno');
  freno.ok();
  const saved = [], now = Date.now();
  freno.useStore(v => { saved.push(v); });
  try {
    freno.limit(now, '7200');
    assert.ok(freno.blocked(now + 7199e3)); assert.ok(!freno.blocked(now + 7200e3));
    const kept = saved.at(-1);
    freno.ok();
    assert.deepStrictEqual(saved.at(-1), { until: 0, times: 0 });
    assert.ok(!freno.blocked(now));
    freno.restore(kept);
    assert.ok(freno.blocked(now + 7199e3));
    // y la siguiente se dobla, no empieza de cero
    const later = now + 7200e3;
    freno.limit(later);
    assert.ok(freno.blocked(later + 20 * 60e3 - 1)); assert.ok(!freno.blocked(later + 20 * 60e3));
    freno.restore(null);
  } finally { freno.useStore(null); freno.ok(); }
  assert.strictEqual(freno.asked(new Date(now + 60e3).toUTCString(), now) > 58e3, true);
  for (const v of [null, '', 'mañana', '-5', '0']) assert.strictEqual(freno.asked(v, now), 0);
});

test('cada juego se lee cada 10 min, cada 3 con uno en juego, y un intento fallido también cuenta', () => {
  const now = Date.UTC(2027, 0, 2, 12), min = 60e3, at = m => new Date(now + m * min).toISOString();
  const quiet = [{ state: 'unstarted', startTime: at(60) }, { state: 'completed', startTime: at(-60) }], live = [{ state: 'unstarted', startTime: at(-1) }];
  const due = (events, ago, opts, tried) => lp.due({ t: now - ago * min, events, ...(tried != null ? { tried: now - tried * min } : {}) }, opts, now);
  assert.ok(!due(quiet, 9)); assert.ok(due(quiet, 10));
  assert.ok(!due(live, 2)); assert.ok(due(live, 3));
  assert.ok(!due(live, 9, { calm: true })); assert.ok(due(live, 10, { calm: true }));
  assert.ok(!due(live, 29, { slow: true })); assert.ok(due(live, 30, { slow: true }));
  assert.ok(!due(quiet, 600, {}, 1));
  assert.ok(lp.due(undefined, {}, now));
});

test('lo leído se pone al día con la hora, y lo viejo no dice «en juego»', () => {
  const now = Date.UTC(2027, 0, 2, 12), at = m => new Date(now + m * 60e3).toISOString();
  const ev = [{ id: 'hecho', state: 'completed', startTime: at(-300) }, { id: 'va', state: 'inProgress', startTime: at(-50) }, { id: 'empieza', state: 'unstarted', startTime: at(-2) }, { id: 'luego', state: 'unstarted', startTime: at(90) }];
  assert.deepStrictEqual(lp.aged(ev, now - 5 * 60e3, now).map(e => e.state), ['completed', 'inProgress', 'inProgress', 'unstarted']);
  assert.deepStrictEqual(lp.aged(ev, now - 26 * 3600e3, now).map(e => e.id), ['hecho', 'luego']);
});

test('limitados más de un día, se sigue enseñando lo último leído', async () => {
  const freno = require('../services/esports/pedia-freno');
  const before = process.env.LIQUIPEDIA_CONTACTO;
  process.env.LIQUIPEDIA_CONTACTO = 'pruebas';
  try {
    freno.limit();
    const t = Date.now() - 30 * 3600e3, ev = [{ id: 'valorant-9-a-b', state: 'unstarted', startTime: new Date(Date.now() + 3600e3).toISOString(), teams: [] }];
    lp.seed('valorant', t, ev);
    assert.deepStrictEqual(await lp.load('valorant'), ev);
    assert.strictEqual(lp.readAt('valorant'), new Date(t).toISOString());
  } finally { freno.ok(); if (before == null) delete process.env.LIQUIPEDIA_CONTACTO; else process.env.LIQUIPEDIA_CONTACTO = before; }
});

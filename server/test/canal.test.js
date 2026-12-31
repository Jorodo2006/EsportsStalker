// Canal de Telegram (server/services/bets/canal): los textos, las cuentas en unidades y el paso de una apuesta de la cuenta oficial
// a lo que se publica. Reglas que no se pueden romper: unidades y nunca euros, «stake» con número sólo en los pronósticos y el pie
// (la app, +18 con juegoseguro.es y la ayuda) en todo. Sin base de datos ni Telegram: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const textos = require('../services/bets/canal/textos');
const est = require('../services/bets/canal/estadisticas');
const { pronosticoDe, resultadoDe, reintentable, stakeCanal, unidadCanal } = require('../services/bets/canal/canal');
const telegram = require('../services/bets/canal/telegram');

const modelo = {
  id: 'b1', sport: 'basket', date: '2026-12-03', league: 'NBA', event: 'Lakers @ Magic', market: 'Pts + Reb · Anthony Black', selection: 'Más de 19.5',
  bookmaker: 'Winamax', odds: 2.7, stake: 10, status: 'pending', notes: '',
  ref: {
    sport: 'basket', match: 'nba:1', key: 'player|Pts + Reb|anthony black|19.5', out: 'over', start: '2026-12-04T00:30:00.000Z',
    modelo: { p: 0.46, fiab: 72, ev: 0.24, titulo: 'Black: más de 19,5 pts + reb', partido: 'Lakers @ Magic', cara: { photo: 'https://a.espncdn.com/x.png', name: 'Anthony Black' } }
  }
};
const equipo = { ...modelo, id: 'b2', notes: 'Viene de 24 de media en los últimos 5 y el rival concede mucho rebote.', ref: { ...modelo.ref, modelo: undefined } };

test('el resumen del día cuenta desde el anterior, como mucho 30 h', () => {
  const { ventanaResumen } = require('../services/bets/canal/canal');
  const ahora = new Date('2026-12-15T22:00:00Z');
  // el de ayer a las 23 (hora de España): lo que se resolvió de madrugada entra hoy
  assert.deepEqual(ventanaResumen('2026-12-14T22:00:00Z', ahora), [new Date('2026-12-14T22:00:00Z'), ahora]);
  // sin anterior o muy viejo: 30 h
  assert.deepEqual(ventanaResumen(null, ahora), [new Date('2026-12-14T16:00:00Z'), ahora]);
  assert.deepEqual(ventanaResumen('2026-12-01T22:00:00Z', ahora), [new Date('2026-12-14T16:00:00Z'), ahora]);
});

test('pronóstico: formato único, sin sello, casa, probabilidad ni argumento; con stake y el pie', () => {
  const p = pronosticoDe(modelo, 10);
  assert.match(p.texto, /^🔥 \*PRONÓSTICO GRATIS\* · #NBA\n🏀 Lakers @ Magic · ⏰ 01:30\n/);
  assert.match(p.texto, /> 🎯 \*Black: más de 19,5 pts \+ reb\*\n> 📈 \*@2,70\* · Stake 1\n/);
  assert.ok(!/MODELO|EQUIPO|Probabilidad del modelo|Winamax|ARGUMENTO|FEJAR/.test(p.texto));
  assert.ok(p.texto.endsWith(textos.PIE));
  assert.match(p.texto, /https:\/\/sharpex\.codeviaesp\.com/);
  assert.match(p.texto, /https:\/\/www\.juegoseguro\.es/);
  assert.ok(!/€|euro/i.test(p.texto));
  assert.ok(textos.llevaStake(p.texto));
  assert.equal(p.flyer, 'pronostico-baloncesto');
  assert.equal(p.tarjeta.datos.foto, 'https://a.espncdn.com/x.png'); // sin cara del partido, la de la recomendación
  assert.equal(p.tarjeta.datos.origen, undefined);
});

test('pronóstico apuntado a mano: sin sus notas, con coma decimal y la cara de su partido', () => {
  const a = { ...equipo, market: 'Pts + Reb + Ast · Josh Giddey', selection: 'Menos de 29.5' };
  const cara = { foto: 'https://a.espncdn.com/giddey.png', jugador: 'Josh Giddey', escudos: ['https://a.espncdn.com/cle.png', 'https://a.espncdn.com/chi.png'] };
  const p = pronosticoDe(a, 10, cara);
  assert.match(p.texto, /Pts \+ Reb \+ Ast · Josh Giddey: Menos de 29,5\*\n> 📈 \*@2,70\*/);
  assert.ok(!p.texto.includes('Viene de 24 de media'));
  assert.equal(p.tarjeta.datos.porque, undefined);
  assert.equal(p.tarjeta.datos.jugador, 'Josh Giddey');
  assert.deepEqual(p.tarjeta.datos.escudos, cara.escudos);
});

test('etiquetas de la liga y pie de los textos a mano', () => {
  assert.equal(textos.hashtags('NBA'), '#NBA');
  assert.equal(textos.hashtags('Liga F / Euroliga'), '#LigaF #Euroliga');
  assert.ok(textos.conPie('Hoy hay directo').endsWith(textos.PIE));
  const ya = textos.conPie('x');
  assert.equal(textos.conPie(ya), ya); // no lo repite
});

test('resultado: sin «stake» con número, con las unidades y el mes', () => {
  const won = { ...modelo, status: 'won' };
  const r = resultadoDe(won, 10, { picks: 3, u: 2.4, yield: 18.5 }, 'diciembre');
  assert.match(r.texto, /^✅✅✅ \*¡ACERTADA!\*\n🏀 /);
  assert.match(r.texto, /\+1,70 u/);
  assert.match(r.texto, /📅 Diciembre: \+2,40 u · yield \+18,5 %/);
  assert.ok(!textos.llevaStake(r.texto));
  assert.equal(r.flyer, 'acertada');
  const lost = resultadoDe({ ...modelo, status: 'lost' }, 10, null, 'diciembre');
  assert.match(lost.texto, /^❌ \*FALLADA\*/);
  assert.match(lost.texto, /−1,00 u/);
  assert.match(lost.texto, /Seguimos con la misma gestión/);
  assert.ok(!textos.llevaStake(lost.texto));
  assert.equal(resultadoDe({ ...modelo, status: 'void' }, 10, null, 'diciembre').flyer, 'nula');
});

test('cuentas: beneficio, yield y acierto en unidades, separados por sello', () => {
  const bets = [
    { ...modelo, status: 'won' }, // +17 → +1,7 u
    { ...equipo, status: 'lost' }, // −10 → −1 u
    { ...modelo, id: 'b3', status: 'void' },
    { ...modelo, id: 'b4', status: 'pending' },
    { ...modelo, id: 'b5', date: '2026-11-30', status: 'won' } // fuera del periodo
  ];
  const r = est.resumen(bets, '2026-12-01', '2026-12-07', 10);
  assert.equal(r.picks, 3);
  assert.equal(r.ganadas, 1);
  assert.equal(r.perdidas, 1);
  assert.equal(r.nulas, 1);
  assert.equal(r.u, 0.7);
  assert.equal(r.apostado, 2); // la nula no cuenta como apostado
  assert.equal(r.yield, 35);
  assert.equal(r.acierto, 50);
  assert.equal(r.modelo.u, 1.7);
  assert.equal(r.equipo.u, -1);
  assert.deepEqual(r.curva, [0, 1.7, 0.7, 0.7]);
});

test('combinada: es del modelo sólo si lo son todas sus selecciones', () => {
  const leg = (m) => ({ event: 'x', league: 'NBA', market: 'm', selection: 's', odds: 1.8, status: 'pending', ref: m ? { modelo: { p: 0.6 } } : {} });
  assert.equal(est.origenDe({ legs: [leg(true), leg(true)] }), 'modelo');
  assert.equal(est.origenDe({ legs: [leg(true), leg(false)] }), 'equipo');
});

test('fechas: semana anterior de lunes a domingo y mes anterior', () => {
  assert.deepEqual(est.semanaAnterior('2026-12-07'), ['2026-11-30', '2026-12-06']);
  assert.deepEqual(est.mesAnterior('2026-01-01'), ['2025-12-01', '2025-12-31', '2025-12']);
  assert.equal(textos.tituloSemana('2026-11-30', '2026-12-06'), '30 de noviembre - 6 de diciembre');
  assert.equal(textos.tituloMes('2026-12'), 'Diciembre de 2026');
});

test('resúmenes y buenos días: +18 y sin stake con número', () => {
  const r = est.resumen([{ ...modelo, status: 'won' }], '2026-12-03', '2026-12-03', 10);
  const dia = textos.resumenDia(r, r, '2026-12-03');
  assert.match(dia, /RESUMEN DEL DÍA\* · jueves 3/);
  assert.ok(dia.endsWith(textos.PIE));
  assert.ok(textos.resultado({ status: 'won', seleccion: 'x', cuota: 2, stake: 1, u: 1 }).endsWith(textos.PIE));
  assert.ok(textos.buenosDias({ n: 0 }).endsWith(textos.PIE));
  assert.ok(!textos.llevaStake(dia));
  assert.match(textos.buenosDias({ n: 2, deportes: ['basket', 'tennis'], primera: '18:00' }), /Hoy hay \*2 pronósticos\* 🏀🎾\n⏰ El primer partido, a las 18:00/);
});

// Desde el 10-12-2026 suben pronósticos los administradores que lo marcan en el cupón: cada uno en las unidades de su cuenta
test('cuentas de lo publicado: cada apuesta en la unidad de quien la subió', () => {
  const bets = [
    { ...modelo, status: 'won', unidad: 10 }, // +17 € con unidad de 10 → +1,7 u
    { ...equipo, status: 'lost', stake: 50, unidad: 50 }, // −50 € con unidad de 50 → −1 u
    { ...modelo, id: 'b6', status: 'won', stake: 2, odds: 2 } // sin unidad: la de por defecto (1) → +2 u
  ];
  const r = est.resumen(bets, '2026-12-01', '2026-12-07');
  assert.equal(r.u, 2.7);
  assert.equal(r.apostado, 4); // 1 + 1 + 2 unidades
  assert.equal(r.picks, 3);
});

test('pronóstico: lleva los jugadores que se quedan sin foto, para ponérsela desde la bandeja', () => {
  const faltan = [{ deporte: 'tennis', tour: 'atp', nombre: 'Jan Kumstat' }];
  assert.deepEqual(pronosticoDe(equipo, 10, { escudos: ['https://a.espncdn.com/a.png', 'https://a.espncdn.com/b.png'], faltan }, null).faltan, faltan);
  assert.deepEqual(pronosticoDe(modelo, 10).faltan, []);
});

test('fotos de la bandeja: enlaces de SofaScore y subidas', () => {
  const fotos = require('../services/bets/canal/fotos');
  // Jugadores de equipo: su foto está en /player; tenistas y luchadores van como «equipo»
  assert.deepEqual(fotos.deEnlace('https://www.sofascore.com/player/lebron-james/817050'), { id: '817050', tipos: ['player', 'team'] });
  assert.deepEqual(fotos.deEnlace('https://www.sofascore.com/es/basketball/player/anthony-black/1153234#tab'), { id: '1153234', tipos: ['player', 'team'] });
  assert.deepEqual(fotos.deEnlace('https://www.sofascore.com/tennis/player/carlos-alcaraz/275923'), { id: '275923', tipos: ['team', 'player'] });
  assert.deepEqual(fotos.deEnlace('https://www.sofascore.com/mma/fighter/jon-jones/464412'), { id: '464412', tipos: ['team', 'player'] });
  assert.equal(fotos.deEnlace('https://www.flashscore.com/player/x/123'), null);
  assert.equal(fotos.deEnlace('sofascore lebron'), null);
  assert.equal(fotos.claveDe('Nikola Jokić'), 'nikola jokic');
  // La subida: sólo imágenes de verdad, por sus primeros bytes
  const png = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64')}`;
  assert.equal(fotos.leerImagen(png).mime, 'image/png');
  assert.throws(() => fotos.leerImagen(`data:image/png;base64,${Buffer.from('hola').toString('base64')}`), /no es una imagen/);
  assert.throws(() => fotos.leerImagen('data:image/gif;base64,R0lGODlh'), /JPEG, PNG o WebP/);
  assert.ok(fotos.esPropia('canal-foto:basket|anthony black?v=1') && !fotos.esPropia('https://a.espncdn.com/x.png'));
});

// Las fotos pueden llegar con parámetros detrás (las de Wikipedia traían ?utm_source=…: Ficovich, 16-12-2026, la tarjeta salía con
// las banderas y la bandeja no pedía la foto); y la foto que no se descarga cuenta como que falta. Desde el 31-12-2026 las de
// Wikipedia ya no se usan
test('canal: fotos con parámetros y fotos que no se descargan', async () => {
  const { imagenPermitida } = require('../services/bets/canal/canal');
  const conParams = 'https://a.espncdn.com/i/headshots/tennis/players/full/4065.png?w=350&h=254&utm_source=x';
  assert.ok(imagenPermitida(conParams));
  assert.ok(!imagenPermitida('https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f4/Ficovich.jpg/960px-Ficovich.jpg?utm_source=en.wikipedia.org'));
  assert.ok(imagenPermitida('https://a.espncdn.com/i/headshots/nba/players/full/1966.png'));
  assert.ok(!imagenPermitida('https://ejemplo.com/foto.jpg?x=https://a.espncdn.com/'));
  assert.ok(!imagenPermitida('http://a.espncdn.com/i/x.png'));

  const client = require('../shared/client');
  const caras = require('../services/bets/canal/caras');
  const call = client.call;
  const m = { id: 'ch:1', tour: 'atp', a: { id: 'ls1', name: 'Juan Pablo Ficovich', flag: 'https://a.espncdn.com/arg.png' }, b: { id: 'ls2', name: 'Lorenzo Claverie', flag: 'https://a.espncdn.com/ven.png' } };
  client.call = async (_s, _m, ruta) => (ruta.startsWith('/api/tennis/games') ? [m] : { url: /Ficovich/.test(decodeURIComponent(ruta)) ? conParams : null });
  try {
    const bet = { ref: { sport: 'tennis', match: 'ch:1', out: 'a', start: '2026-12-16T16:00:00Z' } };
    const bien = await caras.caraDe(bet, async () => true);
    assert.equal(bien.foto, conParams);
    // en la tarjeta (el cartel de la pista) salen los dos: también falta la del rival
    assert.deepEqual(bien.faltan, [{ deporte: 'tennis', tour: 'atp', nombre: 'Lorenzo Claverie' }]);
    const sinBajar = await caras.caraDe(bet, async () => false);
    assert.equal(sinBajar.foto, undefined);
    assert.deepEqual(sinBajar.escudos, [m.a.flag, m.b.flag]);
    assert.deepEqual(sinBajar.faltan, [{ deporte: 'tennis', tour: 'atp', nombre: 'Juan Pablo Ficovich' }, { deporte: 'tennis', tour: 'atp', nombre: 'Lorenzo Claverie' }]);
    // La foto de la recomendación que no se descarga tampoco vale: se queda con sus escudos
    const modelo = await caras.caraDe({ ref: { sport: 'esports', modelo: { cara: { photo: conParams, name: 'X', pair: ['https://a.espncdn.com/1.png', 'https://a.espncdn.com/2.png'] } } } }, async () => false);
    assert.deepEqual(modelo, { escudos: ['https://a.espncdn.com/1.png', 'https://a.espncdn.com/2.png'], faltan: [] });
  } finally {
    client.call = call;
  }
});

// Desde el 17-12-2026 lo que se sube a Telegram se apunta en la cuenta oficial con el stake del canal en sus unidades: su importe
// entre la unidad vuelve a dar ese stake, y el resultado y los resúmenes cuentan con la unidad de la cuenta oficial
test('canal: importe de la copia en la cuenta oficial', () => {
  const { importeOficial } = require('../services/bets/canal/canal');
  assert.equal(importeOficial(2.5, 10), 25);
  assert.equal(importeOficial(1.33, 3), 3.99);
  assert.equal(importeOficial(1, 1), 1);
  assert.equal(unidadCanal({ stake: importeOficial(2.5, 10), stakeCanal: 2.5 }, 99), 10);
});

// Sin respuesta de Telegram puede que el mensaje sí saliera: el programador no lo reintenta solo (salía dos veces en el canal)
test('canal: lo que quedó sin respuesta de Telegram no se reintenta solo', () => {
  assert.equal(reintentable(null), true);
  assert.equal(reintentable('Telegram: Bad Request: chat not found'), true);
  assert.equal(reintentable('Falta TELEGRAM_CANAL_ID en el .env'), true);
  assert.equal(reintentable(`${telegram.SIN_RESPUESTA} en 90 s: puede que sí se publicara; mira el canal antes de volver a publicarlo`), false);
});

// Las marcas de los textos pasan al HTML de Telegram; lo escrito a mano se escapa para que un «<» no rompa el envío
test('canal: marcas de los textos a HTML de Telegram', () => {
  assert.equal(textos.aHtml('*Hola* & <b>'), '<b>Hola</b> &amp; &lt;b&gt;');
  assert.equal(textos.aHtml('> 🎯 *A*\n> 📈 B\n\nfin'), '<blockquote>🎯 <b>A</b>\n📈 B</blockquote>\n\nfin');
  assert.equal(textos.aHtml('[Entra](https://sharpex.codeviaesp.com/?a=1&b=2)'), '<a href="https://sharpex.codeviaesp.com/?a=1&amp;b=2">Entra</a>');
  assert.match(textos.aHtml(textos.PIE), /<a href="https:\/\/sharpex\.codeviaesp\.com">Entra en Sharpex<\/a> · 🔞 \+18 · <a href="https:\/\/www\.juegoseguro\.es">juegoseguro\.es<\/a>/);
});

// El stake del canal lo elige el administrador: 14 € con unidades de 5 € no son 2,8 u, son las que él diga, y el resultado y los
// resúmenes cuentan con ese mismo stake
test('canal: stake elegido para el canal', () => {
  assert.equal(stakeCanal(3), 3);
  assert.equal(stakeCanal('2,5'), 2.5);
  assert.equal(stakeCanal(2.7), 2.7);
  assert.equal(stakeCanal('0,25'), 0.25);
  assert.equal(stakeCanal('1,234'), 1.23); // dos decimales como mucho
  assert.equal(stakeCanal(5), 5);
  assert.equal(stakeCanal(0), null);
  assert.equal(stakeCanal(5.5), null); // hasta 5
  assert.equal(stakeCanal(''), null);
  assert.equal(stakeCanal('nada'), null);
  const b = { ...modelo, stake: 14, odds: 2 };
  assert.equal(unidadCanal({ ...b, stakeCanal: null }, 5), 5);
  const u = unidadCanal({ ...b, stakeCanal: 3 }, 5);
  const p = pronosticoDe(b, u);
  assert.match(p.texto, /Stake 3\n/);
  assert.equal(p.tarjeta.datos.stake, 3);
  const r = resultadoDe({ ...b, status: 'won' }, u, null, 'diciembre');
  assert.match(r.texto, /· 3 u\n💚 \*\+3,00 u\*/);
  const resumen = est.resumen([{ ...b, status: 'lost', unidad: u }], '2026-12-01', '2026-12-31');
  assert.equal(resumen.u, -3);
});

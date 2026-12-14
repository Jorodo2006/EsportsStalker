// Muestras del canal: manda a un chat de pruebas una publicación de cada tipo (buenos días, pronóstico, acertada, fallada y
// resúmenes del día y de la semana), con su GIF, su tarjeta y su texto, tal y como saldrían en el canal. Sirve para retocar los
// textos viéndolos en Telegram sin tocar la base de datos ni el programador.
//
//   TELEGRAM_CANAL_TOKEN=… TELEGRAM_MUESTRAS_ID=… [TELEGRAM_CANAL_ID=…] npm run canal:muestras [-- buenos pronostico deportes …]
//
// TELEGRAM_MUESTRAS_ID es un canal o chat privado aparte, con el bot de administrador. Si coincide con TELEGRAM_CANAL_ID (el
// canal de verdad) no se manda nada: las muestras las verían los seguidores.
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // canal.js carga el pool, que no conecta hasta usarse
const fs = require('fs');
const path = require('path');
const textos = require('./textos');
const telegram = require('./telegram');
const canal = require('./canal');

const destino = process.env.TELEGRAM_MUESTRAS_ID;
if (!process.env.TELEGRAM_CANAL_TOKEN || !destino) {
  console.error('Faltan TELEGRAM_CANAL_TOKEN y TELEGRAM_MUESTRAS_ID (un chat de pruebas aparte del canal)');
  process.exit(1);
}
if (process.env.TELEGRAM_CANAL_ID && destino === process.env.TELEGRAM_CANAL_ID) {
  console.error('TELEGRAM_MUESTRAS_ID es el canal de verdad: las muestras las verían los seguidores. Usa otro chat');
  process.exit(1);
}
// telegram.js manda lo de pruebas a TELEGRAM_PRUEBAS_ID: aquí, al chat de las muestras
process.env.TELEGRAM_PRUEBAS_ID = destino;

const flyer = nombre => ({ buffer: fs.readFileSync(path.join(__dirname, 'flyers', `${nombre}.mp4`)), nombre: `sharpex-${nombre}.mp4` });
const espera = ms => new Promise(r => setTimeout(r, ms));

// Una apuesta de ejemplo con foto de ESPN (LeBron James, id 1966), como las que se suben desde las recomendaciones
const hoy = new Date();
const inicio = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + 1, 1, 0)).toISOString();
const apuesta = {
  id: 'muestra', sport: 'basket', league: 'NBA', event: 'Lakers @ Warriors', market: 'Puntos · LeBron James', selection: 'Más de 24.5',
  odds: 1.95, stake: 10, status: 'pending', notes: '',
  ref: { sport: 'basket', start: inicio, modelo: { fiab: 74, titulo: 'LeBron: más de 24,5 puntos', partido: 'Lakers @ Warriors', cara: { photo: 'https://a.espncdn.com/i/headshots/nba/players/full/1966.png', name: 'LeBron James' } } },
};
const mes = { picks: 15, u: 4.5, yield: 12.3 };
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(hoy);
const semana = { picks: 8, ganadas: 5, perdidas: 2, nulas: 1, u: 4.3, yield: 18.2, acierto: 71.4, apostado: 7, curva: [0, 1, 0, 1.9, 2.9, 1.9, 1.9, 2.8, 4.3] };

// Como enviar() de canal.js: con tarjeta, el GIF va solo y el texto como pie de la tarjeta; sin ella, el texto va en el GIF
// Devuelve los ids de los mensajes, para poder borrarlos después
async function publicar({ gif, tarjeta, texto }) {
  if (!tarjeta) return [(await telegram.animacion(true, flyer(gif), texto)).id];
  const g = await telegram.animacion(true, flyer(gif), '');
  return [g.id, (await telegram.foto(true, await canal.pintar(tarjeta), texto)).id];
}

const MUESTRAS = {
  buenos: () => ({ gif: 'buenos-dias', texto: textos.buenosDias({ n: 3, deportes: ['basket', 'tennis', 'football'], primera: '18:30' }) }),
  pronostico: () => {
    const p = canal.pronosticoDe(apuesta, 10);
    return { gif: p.flyer, tarjeta: p.tarjeta, texto: p.texto };
  },
  acertada: () => {
    const r = canal.resultadoDe({ ...apuesta, status: 'won' }, 10, mes, 'diciembre');
    return { gif: r.flyer, tarjeta: r.tarjeta, texto: r.texto };
  },
  fallada: () => {
    const r = canal.resultadoDe({ ...apuesta, status: 'lost' }, 10, { ...mes, u: 3.4 }, 'diciembre');
    return { gif: r.flyer, tarjeta: r.tarjeta, texto: r.texto };
  },
  dia: () => ({ gif: 'resumen-dia', texto: textos.resumenDia({ picks: 3, ganadas: 2, perdidas: 1, nulas: 0, u: 1.2 }, { picks: 15, u: 3.4, yield: 12.3 }, ymd) }),
  semana: () => ({
    gif: 'resumen-semanal',
    tarjeta: { tipo: 'resumen', datos: { periodo: '8-14 de diciembre', titulo: 'Resumen de la semana', r: semana } },
    texto: textos.resumenPeriodo('📊 *RESUMEN DE LA SEMANA* · 8-14 de diciembre', semana),
  }),
};

// Un pronóstico de cada deporte, con las caras que les pondría la app: fotos y escudos de ESPN, y LoL sin imagen, como en la app
const ESPN = 'https://a.espncdn.com/i';
const de = (sport, league, event, titulo, odds, cara) => ({
  id: `muestra-${sport}`, sport, league, event, market: '', selection: titulo, odds, stake: 10, status: 'pending', notes: '',
  ref: { sport, start: inicio, modelo: { fiab: 70, titulo, partido: event, cara } },
});
const DEPORTES = {
  'pro-baloncesto': de('basket', 'NBA', 'Lakers @ Warriors', 'LeBron: más de 24,5 puntos', 1.95, { photo: `${ESPN}/headshots/nba/players/full/1966.png`, name: 'LeBron James' }),
  'pro-tenis': de('tennis', 'ATP', 'Alcaraz - Sinner', 'Alcaraz gana el partido', 1.72, { photo: `${ESPN}/headshots/tennis/players/full/3782.png`, name: 'Carlos Alcaraz' }),
  'pro-futbol': de('football', 'LaLiga', 'Barcelona - Real Madrid', 'Ambos marcan: Sí', 1.55, { pair: [`${ESPN}/teamlogos/soccer/500/83.png`, `${ESPN}/teamlogos/soccer/500/86.png`] }),
  'pro-mma': de('mma', 'UFC', 'Topuria vs Oliveira', 'Topuria gana por KO', 1.8, { photo: `${ESPN}/headshots/mma/players/full/4350812.png`, name: 'Ilia Topuria' }),
  'pro-lol': de('lol', 'LEC', 'G2 Esports - Fnatic', 'G2 gana el partido', 1.45, null),
  // Una combinada de tres deportes, cada selección con su partido y la cara de su recomendación
  'pro-combinada': {
    id: 'muestra-mix', sport: 'mix', league: 'NBA / LaLiga / ATP', event: 'Combinada', market: '', selection: '',
    odds: 5.2, stake: 10, status: 'pending', notes: '', ref: { sport: 'mix', start: inicio },
    legs: [
      { event: 'Lakers @ Warriors', market: '', selection: 'LeBron: más de 24,5 puntos', odds: 1.95, sport: 'basket', ref: { sport: 'basket', modelo: { titulo: 'LeBron: más de 24,5 puntos', partido: 'Lakers @ Warriors', cara: { photo: `${ESPN}/headshots/nba/players/full/1966.png`, name: 'LeBron James' } } } },
      { event: 'Barcelona - Real Madrid', market: '', selection: 'Ambos marcan: Sí', odds: 1.55, sport: 'football', ref: { sport: 'football', modelo: { titulo: 'Ambos marcan: Sí', partido: 'Barcelona - Real Madrid', cara: { pair: [`${ESPN}/teamlogos/soccer/500/83.png`, `${ESPN}/teamlogos/soccer/500/86.png`] } } } },
      { event: 'Alcaraz - Sinner', market: '', selection: 'Alcaraz gana el partido', odds: 1.72, sport: 'tennis', ref: { sport: 'tennis', modelo: { titulo: 'Alcaraz gana el partido', partido: 'Alcaraz - Sinner', cara: { photo: `${ESPN}/headshots/tennis/players/full/3782.png`, name: 'Carlos Alcaraz' } } } },
    ],
  },
};
for (const [nombre, b] of Object.entries(DEPORTES)) {
  MUESTRAS[nombre] = () => {
    const p = canal.pronosticoDe(b, 10);
    return { gif: p.flyer, tarjeta: p.tarjeta, texto: p.texto };
  };
}

(async () => {
  // «deportes» manda el pronóstico de cada deporte
  const args = process.argv.slice(2).flatMap(a => (a === 'deportes' ? Object.keys(DEPORTES) : [a]));
  const pedidas = args.filter(a => MUESTRAS[a]);
  for (const nombre of pedidas.length ? pedidas : Object.keys(MUESTRAS)) {
    try {
      console.log(`✓ ${nombre} (mensajes ${(await publicar(MUESTRAS[nombre]())).join(', ')})`);
    } catch (e) {
      console.error(`✗ ${nombre}: ${e.message}`);
    }
    await espera(1500); // Telegram limita los envíos seguidos a un mismo canal
  }
  process.exit(0);
})();

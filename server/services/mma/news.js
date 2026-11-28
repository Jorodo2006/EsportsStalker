// Noticias de MMA (lo común en shared/news.js): para enterarse de que un luchador se cae del combate (lesión, sanción, cambio de
// rival) antes de que se mueva la cuota. Fuentes gratuitas; sus robots.txt permiten leerlas:
// - ESPN: las noticias de MMA, que ya traen a los luchadores (categorías athlete con su id, el mismo que el de espn.js)
// - Sherdog, MMA Fighting y The Guardian: RSS; el luchador se busca por su nombre entero
// Aquí no hay equipos: cada luchador hace de equipo (su clave es su id) y de jugador. No se busca por el apellido solo: «Silva» u
// «Oliveira» son de muchos luchadores. No hay RSS de MMA en español que se deje leer (Mundo Deportivo responde 403, Marca no tiene)
const { newsStore } = require('../../shared/news');
const client = require('../../shared/client');

const RSS = [
  { name: 'Sherdog', url: 'https://www.sherdog.com/rss/news.xml' },
  { name: 'MMA Fighting', url: 'https://www.mmafighting.com/rss/index.xml' },
  { name: 'The Guardian', url: 'https://www.theguardian.com/sport/mma/rss' }
];

// upcoming: () => los luchadores de los próximos combates ({ key, id, name, match: { id, date } })
function mmaNews({ upcoming }) {
  let known = new Map();
  const teams = async () => { const list = await upcoming(); known = new Map(list.map(t => [t.key, t])); return list; };
  return newsStore({
    schema: 'mma', rss: RSS, upcoming: teams,
    espn: [{ url: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/news?limit=50', keyOf: id => String(id), athletes: true }],
    playersOf: async keys => keys.map(k => known.get(String(k))).filter(Boolean).map(t => ({ name: t.name, team: t.key })),
    // «A se baja del combate contra B»: lo que dice la frase es de quien va delante (el sujeto), no del rival que sale detrás
    statusOpts: { subject: true },
    onNew: rows => client.call('bets', 'POST', '/internal/alerts/news', {
      sport: 'mma',
      items: rows.map(r => ({
        title: r.title, url: r.url, source: r.source, published: r.published, seen_at: r.seen_at,
        outs: r.outs.map(o => ({ ...o, teamName: '', match: known.get(o.team)?.match || null }))
      }))
    })
  });
}

module.exports = { mmaNews };

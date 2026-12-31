// Noticias de tenis (lo común en shared/news.js), como las de MMA: cada tenista hace de equipo y de jugador. Sirven para enterarse
// de que uno se borra del torneo o llega tocado antes de que se mueva la cuota. Fuentes gratuitas; sus robots.txt permiten leerlas:
// - ESPN: las noticias de la ATP y de la WTA, que ya traen a los tenistas (categorías athlete con su id, el mismo que el de los partidos)
// - Mundo Deportivo, AS, BBC Sport y The Guardian: RSS de tenis; el tenista se busca por su nombre entero
// No se busca por el apellido solo: hay muchos repetidos (los Cerúndolo, los Zverev, las Pliskova, las Williams).
const { newsStore } = require('../../shared/news');
const client = require('../../shared/client');

const RSS = [
  { name: 'Mundo Deportivo', url: 'https://www.mundodeportivo.com/rss/tenis.xml' },
  { name: 'AS', url: 'https://as.com/rss/tenis/portada.xml' },
  { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/tennis/rss.xml' },
  { name: 'The Guardian', url: 'https://www.theguardian.com/sport/tennis/rss' }
];

// La clave de un tenista en las noticias: su id de ESPN o, si no lo tiene (Challenger, previas de LiveScore), su nombre. La misma
// cuenta está en newsKeyOf de src/lib/tennis-news.ts: si cambias una, cambia la otra
const plainName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const newsKeyOf = p => (/^\d{1,12}$/.test(String(p?.id || '')) ? String(p.id) : `n:${plainName(p?.name)}`);
const KEY = /^(\d{1,12}|n:[a-z0-9-]{1,80})$/;

// upcoming: () => los tenistas de los próximos partidos ({ key, name, match: { id, date } })
function tennisNews({ upcoming }) {
  let known = new Map();
  const teams = async () => { const list = await upcoming(); known = new Map(list.map(t => [t.key, t])); return list; };
  return newsStore({
    schema: 'tennis', rss: RSS, upcoming: teams,
    espn: ['atp', 'wta'].map(t => ({ url: `https://site.api.espn.com/apis/site/v2/sports/tennis/${t}/news?limit=50`, keyOf: id => String(id), athletes: true })),
    playersOf: async keys => keys.map(k => known.get(String(k))).filter(Boolean).map(t => ({ name: t.name, team: t.key })),
    // «A se borra del torneo y B entra en el cuadro»: lo que dice la frase es de quien va delante, como en MMA
    statusOpts: { subject: true },
    onNew: rows => client.call('bets', 'POST', '/internal/alerts/news', {
      sport: 'tennis',
      items: rows.map(r => ({
        title: r.title, url: r.url, source: r.source, published: r.published, seen_at: r.seen_at,
        outs: r.outs.map(o => ({ ...o, teamName: '', match: known.get(o.team)?.match || null }))
      }))
    })
  });
}

module.exports = { tennisNews, newsKeyOf, KEY };

'use strict';
// La United Cup (por países, a primeros de enero en Perth y Sídney). ESPN no la trae (ni en 2025, ni en 2026, ni en 2027) y la web de
// la WTA la tiene en su calendario pero sin partidos, así que sale de LiveScore (unitedCup de livescore.js), por decisión de Hugo del
// 31-12-2026 (docs/specs/09-tenis.md). Aquí lo que no necesita red, con pruebas en server/test/united-cup.test.js:
// - la ronda, del nombre de la fase («United Cup: Group A» → «Grupo A»);
// - de qué circuito es cada individual. LiveScore da juntos, en la misma fase, el masculino, el femenino y el dobles mixto, sin decir
//   cuál es cuál: se busca a los dos jugadores en los rankings de la ATP y la WTA (hasta el 1000, listOf de ranking.js). El que está
//   en el de ESPN se queda con su id, su puesto y su bandera: así su ficha, el modelo, las fotos y las recomendaciones funcionan
//   como en cualquier otro torneo. Al que no está en el de ESPN (del 151 en adelante en la ATP, como Rune en 2027) se le busca en el
//   buscador de ESPN (espnFromSearch), una vez por jugador; si tampoco sale, se queda con lo de LiveScore y sin ficha.

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
// Las palabras en cualquier orden: «Zhang Shuai» y «Shuai Zhang»
const sorted = s => norm(s).split(' ').sort().join(' ');

// «Semi Finals» lleva «final»: primero cuartos y semifinales
const ROUNDS = [[/group\s+([a-z])\b/i, m => `Grupo ${m[1].toUpperCase()}`], [/quarter/i, () => 'Cuartos de final'], [/semi/i, () => 'Semifinales'], [/final/i, () => 'Final']];
function cupRound(stage) {
  const s = String(stage || '').replace(/^united cup:\s*/i, '').trim();
  for (const [re, f] of ROUNDS) { const m = s.match(re); if (m) return f(m); }
  return s;
}

// rankings: { atp: [...], wta: [...] } en la forma de listOf de ranking.js (profile es el circuito cuando el id es el de ESPN)
function playersIndex(rankings) {
  const out = {};
  for (const tour of ['atp', 'wta']) {
    const idx = new Map();
    for (const p of rankings[tour] || []) {
      const info = { espnId: p.profile === tour ? String(p.id) : null, rank: p.rank ?? null, flag: p.flag || '', country: p.country || '', short: p.short || '' };
      for (const k of [norm(p.name), sorted(p.name)]) if (k && !idx.has(k)) idx.set(k, info);
    }
    out[tour] = idx;
  }
  return out;
}
const lookup = (idx, name) => (idx && (idx.get(norm(name)) || idx.get(sorted(name)))) || null;

// El jugador de LiveScore con lo que se sabe de él en su circuito. El país, el del ranking: LiveScore pone «England» a quien juega
// por Gran Bretaña
const withInfo = (p, i) => (i ? {
  ...p, ...(i.espnId ? { id: i.espnId } : {}), rank: i.rank, flag: i.flag || p.flag, country: i.country || p.country, ...(i.short ? { short: i.short } : {})
} : p);

// Cada individual a su circuito: el de los rankings en los que están más de los dos. Si no se sabe (ninguno está, o cada uno en uno)
// no sale (skipped): con el circuito equivocado el modelo buscaría al jugador entre los del otro y la placa diría ATP en uno de la WTA
function assignCup(list, index) {
  const out = [], skipped = [];
  for (const m of list) {
    const atp = [lookup(index.atp, m.a.name), lookup(index.atp, m.b.name)], wta = [lookup(index.wta, m.a.name), lookup(index.wta, m.b.name)];
    const n = x => x.filter(Boolean).length;
    const tour = n(atp) > n(wta) ? 'atp' : n(wta) > n(atp) ? 'wta' : null;
    if (!tour) { skipped.push(m); continue; }
    const [ia, ib] = tour === 'atp' ? atp : wta;
    out.push({ ...m, tour, a: withInfo(m.a, ia), b: withInfo(m.b, ib) });
  }
  return { list: out, skipped };
}

// El id de ESPN de un jugador, de la respuesta del buscador de ESPN (site.web.api.espn.com/apis/search/v2): sólo un jugador de tenis
// de ese circuito y con el mismo nombre, en cualquier orden; si no, null (mejor sin ficha que con la de otro)
function espnFromSearch(json, tour, name) {
  const want = [norm(name), sorted(name)];
  for (const g of json?.results || []) {
    if (g.type !== 'player') continue;
    for (const c of g.contents || []) {
      const id = String(c.uid || '').match(/~a:(\d+)$/)?.[1];
      const league = c.defaultLeagueSlug || c.league;
      if (id && c.sport === 'tennis' && league === tour && (want[0] === norm(c.displayName) || want[1] === sorted(c.displayName))) return id;
    }
  }
  return null;
}
// ¿Tiene id de ESPN? (los de LiveScore son «ls…»)
const isEspn = p => /^\d+$/.test(String(p?.id || ''));

module.exports = { cupRound, playersIndex, assignCup, espnFromSearch, isEspn };

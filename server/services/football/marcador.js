// Lo que se lee del marcador y de la ficha de ESPN de un partido: fase, estado en español, goles y tarjetas, la tanda de penaltis, la ida de una
// eliminatoria y el puesto de cada equipo. Puro: pruebas en server/test/futbol-marcador.test.js
const num = v => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

const STAGES = {
  'league-phase': 'Fase de liga', 'knockout-round-playoffs': 'Eliminatoria previa', 'round-of-32': 'Dieciseisavos de final',
  'round-of-16': 'Octavos de final', quarterfinals: 'Cuartos de final', semifinals: 'Semifinales', final: 'Final'
};
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
// Fase o ronda. En las ligas el slug es la temporada ("2026-27-laliga") o «regular-season», y ESPN no da la jornada
function stageOf(slug) {
  const s = String(slug || '').replace(/^playoffs-+/, '');
  if (!s || /^\d{4}/.test(s) || s === 'regular-season') return '';
  if (STAGES[s]) return STAGES[s];
  const m = s.match(/^(\w+)-round$/);
  if (m && ORDINAL.includes(m[1])) return `${ORDINAL.indexOf(m[1]) + 1}.ª ronda`;
  return s.replace(/-+/g, ' ').replace(/^./, c => c.toUpperCase());
}

// Estado en español: el minuto si se está jugando
function statusOf(status) {
  const t = status?.type || {}, n = t.name || '';
  if (/HALFTIME/.test(n)) return 'Descanso';
  if (/POSTPONED/.test(n)) return 'Aplazado';
  if (/CANCEL/.test(n)) return 'Cancelado';
  if (/SUSPENDED|ABANDONED/.test(n)) return 'Suspendido';
  if (/SHOOTOUT/.test(n) && t.state === 'in') return 'Penaltis';
  if (/PEN/.test(n) && t.state === 'post') return 'Final (penaltis)';
  if (/AET/.test(n)) return 'Final (prórroga)';
  if (t.state === 'post') return 'Final';
  if (t.state === 'in') return /EXTRA/.test(n) ? `Prórroga ${status.displayClock || ''}`.trim() : status.displayClock || t.shortDetail || 'En juego';
  return '';
}

// Goles y tarjetas del marcador (la ficha los saca de keyEvents, con los cambios). Un gol es toda jugada que suma (scoringPlay): por el texto se perdían
// los de penalti («Penalty - Scored» no dice «goal»). Los de la tanda no son goles del partido. En propia puerta, ESPN lo da al equipo que suma
function incidents(c) {
  return (c.details || []).flatMap(d => {
    const type = String(d.type?.text || '');
    if (d.shootout) return [];
    const goal = d.scoringPlay ?? /goal|penalty - scored/i.test(type);
    const kind = goal ? (d.ownGoal ? 'owngoal' : d.penaltyKick ? 'penalty' : 'goal') : d.redCard || /red card/i.test(type) ? 'red' : /yellow/i.test(type) ? 'yellow' : null;
    return kind ? [{ kind, minute: d.clock?.displayValue || '', team: String(d.team?.id || ''), player: d.athletesInvolved?.[0]?.displayName || '' }] : [];
  });
}

// La ida de una eliminatoria, con el local de la vuelta primero, o null. Terminada la vuelta, del global de ESPN menos su marcador; antes no, que no se
// sabe si el global ya cuenta los goles de la vuelta: sale del partido de ida entre los últimos de cada equipo (form, de pastGame), por su número
function firstLeg(comp, form) {
  if (Number(comp?.leg?.value) !== 2) return null;
  const home = (comp.competitors || []).find(x => x.homeAway === 'home'), away = (comp.competitors || []).find(x => x.homeAway === 'away');
  if (!home || !away) return null;
  if (comp.status?.type?.state === 'post') {
    const [h, a] = [home, away].map(x => (num(x.aggregateScore) == null || num(x.score) == null ? null : num(x.aggregateScore) - num(x.score)));
    if (h != null && a != null && h >= 0 && a >= 0) return [h, a];
  }
  const events = [].concat(comp.series || []).flatMap(s => s?.events || []).map(e => String(e.id));
  for (const [team, flip] of [[home, false], [away, true]]) {
    const g = (form?.[String(team.team?.id ?? team.id)] || []).find(x => events.includes(x.id) && x.id !== String(comp.id));
    const s = /^(\d+)-(\d+)$/.exec(g?.score || '');
    if (s) return flip ? [Number(s[2]), Number(s[1])] : [Number(s[1]), Number(s[2])];
  }
  return null;
}

// El puesto de unos equipos en la clasificación que trae la propia ficha: { idEquipo: puesto }
function ranksOf(standings, ids) {
  const out = {};
  for (const g of standings?.groups || []) for (const e of g.standings?.entries || []) {
    const rank = num((e.stats || []).find(s => s.name === 'rank')?.value);
    if (ids.includes(String(e.id)) && rank > 0) out[String(e.id)] = rank;
  }
  return out;
}

module.exports = { stageOf, statusOf, incidents, firstLeg, ranksOf };

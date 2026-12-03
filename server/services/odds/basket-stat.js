// De qué estadística es una línea de jugador de baloncesto, por su título, en español o en inglés y en cualquier orden: «Puntos +
// Rebotes», «Points + Assists + Rebounds», «Rebounds Plus Assists». La usan Winamax y Betway (odds.js) y Bet365 (oddspapi-map.js).
// Se mira qué estadísticas aparecen, no una frase con un orden: hasta diciembre de 2026 «Points + Assists + Rebounds» pasaba por
// Pts + Reb (y en Bet365, por Rebotes), y la línea de los tres (30,5) salía como la de los dos (20,5). Los nombres son los de
// BASKET_MARKETS. Una suma que la app no tiene (puntos + robos) da null: mejor sin ella que con otra
const THREES = /\btriples?\b|\b3\s*-?\s*(?:puntos|points?|pt)|tres puntos|\bthree(?:s|\b)(?:\s*-?\s*point\w*)?/gi;
const PARTS = [
  ['P', /puntos|points|\bpts\b/i], ['R', /rebotes|rebounds|\breb\b/i], ['A', /asistencias|assists|\bast\b/i],
  ['S', /robos|steals/i], ['B', /tapones|blocks/i], ['T', /p[eé]rdidas|turnovers/i]
];
const NAME = {
  P: 'Puntos', R: 'Rebotes', A: 'Asistencias', PRA: 'Pts + Reb + Ast', PR: 'Pts + Reb', PA: 'Pts + Ast', RA: 'Reb + Ast',
  S: 'Robos', B: 'Tapones', SB: 'Robos + Tapones', T: 'Pérdidas', 3: 'Triples anotados'
};

function basketStat(title) {
  const t = String(title || '');
  const rest = t.replace(THREES, ' ');
  const key = (rest !== t ? '3' : '') + PARTS.filter(([, re]) => re.test(rest)).map(([k]) => k).join('');
  return NAME[key] || null;
}

module.exports = { basketStat };

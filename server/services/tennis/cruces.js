// Cruces sin jugadores todavía: ESPN publica el cuadro vacío de un torneo días antes («TBD» contra «TBD»). No son partidos que ver ni
// que contar: el 25-12-2026 el botón «Próximos» de tenis llevaba a 64 de ellos. Con uno de los dos ya conocido, el partido sí sale
const unknown = name => !String(name || '').split('/').some(n => n.trim() && !/^(tbd|tba|por determinar|qualifier|bye)$/i.test(n.trim()));
const decided = list => list.filter(m => !(unknown(m.a?.name) && unknown(m.b?.name)));

module.exports = { unknown, decided };

'use strict';
// La hora a la que empieza de verdad un partido de la NBA. La que se anuncia es la de la retransmisión: el salto inicial llega unos 10
// minutos después (96 partidos de nov-dic de 2026, con la hora de la primera jugada de ESPN: de 10,2 a 12,9 en los locales y unos 13 de
// mediana en los de televisión nacional; en la WNBA son 3, y por eso sólo la NBA). Va aparte, en `tip`, y `date` sigue siendo la oficial:
// el modelo la compara con la de los partidos de cada jugador, y cambiándola un partido contaba como anterior a sí mismo
const NBA_DELAY_MIN = 10;

// ESPN corrige a veces la hora al empezar (02:47): una que no cae en múltiplo de 5 ya es la de verdad
function nbaTip(date) {
  const t = Date.parse(date);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return d.getUTCMinutes() % 5 || d.getUTCSeconds() ? null : new Date(t + NBA_DELAY_MIN * 60e3).toISOString();
}

// Cuándo empieza un partido de cualquier deporte: para saber si ha empezado, hasta cuándo valen y se leen las cuotas, y para enseñarla
const tipOf = g => g?.tip || g?.date;

module.exports = { nbaTip, tipOf, NBA_DELAY_MIN };

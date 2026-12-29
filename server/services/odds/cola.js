// Qué lecturas programadas entran en la cola del lector (scheduler.js). Puro, con pruebas en server/test/cola.test.js.
// Caben MAX_QUEUE y el lector hace en torno a una por minuto. Hasta el 29-12-2026 volver a leer los partidos lejanos iba siempre lo
// último: con todo el baloncesto de 24 h leyéndose cada 5 min la cola no se vaciaba nunca, y Tottenham - Brighton o los siete de la
// Premier del día siguiente pasaron más de 20 h sin leerse y sin cuotas. Ahora tienen RESERVE sitios. No son lecturas de más: salen de
// las repeticiones de los cercanos.
const MAX_QUEUE = 10; // unos 10 min de trabajo (cada lectura tarda casi un minuto) y caducan a los 15: así no se pierden y uno cercano entra enseguida
const RESERVE = 3;

// Lo atrasado que va: 1 es que le toca justo ahora; 2, que ha pasado el doble de lo suyo. last: ms de su última lectura
const lateness = (last, minutes, now) => (now - last) / (minutes * 60e3);

// Lo que se pone ahora en la cola, en orden. Las tres listas, sólo con partidos a los que les toca:
// first: los que no se han leído nunca y los cierres de los Challenger; near: volver a leer los cercanos; far: volver a leer los lejanos
// ({ m, late }), que entran del más atrasado al menos. queued: cuántas hay esperando; queuedFar: cuántas de ellas son de far
function fill({ first, near, far, queued, queuedFar }, max = MAX_QUEUE, reserve = RESERVE) {
  const free = Math.max(0, max - queued);
  const late = [...far].sort((x, y) => y.late - x.late).map(x => x.m);
  const out = first.slice(0, free);
  out.push(...late.splice(0, Math.max(0, Math.min(reserve - queuedFar, free - out.length))));
  out.push(...near.slice(0, free - out.length));
  // Si los cercanos no llenan la cola, los lejanos ocupan lo que quede, como antes
  out.push(...late.slice(0, free - out.length));
  return out;
}

module.exports = { fill, lateness, MAX_QUEUE, RESERVE };

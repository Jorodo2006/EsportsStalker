// Cupo de OddsPapi (Administración → Bet365): a este ritmo, cuánto se habrá gastado a fin de mes. El servicio ya reparte lo que
// queda entre los días que faltan (server/services/odds/oddspapi.js); esto es para verlo venir. Puro: pruebas en bet365-quota.test.ts

// Día del mes y días del mes, en hora de España (el cupo de OddsPapi es por mes natural)
function monthDays(now: number) {
  const d = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  const [y, m, day] = d.split('-').map(Number);
  return { day, days: new Date(Date.UTC(y, m, 0)).getUTCDate() };
}

// used: lo gastado este mes; limit: el cupo. Al ritmo de los días que llevamos (con el de hoy como medio día). Los dos primeros días
// del mes no hay ritmo todavía (con una mañana de lecturas salía el doble del cupo): null
export function projectMonth(used: number, limit: number, now = Date.now()) {
  const { day, days } = monthDays(now);
  if (day < 3) return null;
  const elapsed = Math.max(0.5, day - 0.5);
  const projected = Math.round((used / elapsed) * days);
  return { projected, days, day, over: projected > limit };
}

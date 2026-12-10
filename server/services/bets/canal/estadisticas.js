// Las cuentas del canal: unidades, yield y acierto de lo publicado, separados por sello (modelo o equipo). Puro.
// Cada pronóstico va en las unidades de la cuenta de quien lo subió (b.unidad: su «Tamaño de la unidad» de Tu cuenta o, sin él, el
// 1 % de su banca inicial, como useUnit de la app), así que las cifras de cada uno cuadran con sus Mis apuestas.

// Beneficio de una apuesta resuelta, en dinero; null si sigue pendiente. Mismo criterio que Mis apuestas
function beneficio(b) {
  const s = Number(b.stake) || 0, o = Number(b.odds) || 0;
  switch (b.status) {
    case 'won': return s * (o - 1);
    case 'halfwon': return (s / 2) * (o - 1);
    case 'lost': return -s;
    case 'halflost': return -s / 2;
    case 'void': return 0;
    case 'cashout': return (Number(b.cashout) || 0) - s;
    default: return null;
  }
}

// Modelo si salió de una recomendación (ref.modelo, lo pone la app al mandarla al cupón). En una combinada, sólo si todas
// sus selecciones salieron del modelo
function origenDe(b) {
  if (b.legs && b.legs.length > 1) return b.legs.every(l => l.ref && l.ref.modelo) ? 'modelo' : 'equipo';
  return b.ref && b.ref.modelo ? 'modelo' : 'equipo';
}

const vacio = () => ({ picks: 0, ganadas: 0, perdidas: 0, nulas: 0, u: 0, apostado: 0 });
function sumar(acc, b, porDefecto) {
  const g = beneficio(b);
  if (g == null) return;
  const unidad = Number(b.unidad) > 0 ? Number(b.unidad) : porDefecto;
  acc.picks++;
  if (b.status === 'won' || b.status === 'halfwon') acc.ganadas++;
  else if (b.status === 'lost' || b.status === 'halflost') acc.perdidas++;
  else acc.nulas++;
  acc.u += g / unidad;
  if (b.status !== 'void') acc.apostado += (Number(b.stake) || 0) / unidad;
}
const redondo = v => Math.round(v * 100) / 100;
function cerrar(acc) {
  const decididas = acc.ganadas + acc.perdidas;
  return {
    picks: acc.picks, ganadas: acc.ganadas, perdidas: acc.perdidas, nulas: acc.nulas,
    u: redondo(acc.u), apostado: redondo(acc.apostado),
    yield: acc.apostado ? redondo((acc.u / acc.apostado) * 100) : 0,
    acierto: decididas ? redondo((acc.ganadas / decididas) * 100) : 0,
  };
}

/**
 * Resumen de las apuestas resueltas con fecha entre desde y hasta (AAAA-MM-DD, ambos incluidos; la fecha es la del partido).
 * Cada una en su unidad (b.unidad); unidad, la de las que no la traen.
 * Devuelve el total, el de cada sello y la curva de unidades acumuladas en el orden en que se apuntaron (para la tarjeta)
 */
function resumen(bets, desde, hasta, unidad = 1) {
  const u = Number(unidad) > 0 ? Number(unidad) : 1;
  const dentro = bets.filter(b => b.date >= desde && b.date <= hasta && beneficio(b) != null);
  const total = vacio(), modelo = vacio(), equipo = vacio();
  const curva = [0];
  for (const b of dentro) {
    sumar(total, b, u);
    sumar(origenDe(b) === 'modelo' ? modelo : equipo, b, u);
    curva.push(redondo(total.u));
  }
  return { ...cerrar(total), modelo: cerrar(modelo), equipo: cerrar(equipo), curva };
}

// Fechas en hora de Madrid. hoy() → AAAA-MM-DD; la semana va de lunes a domingo, como el resumen semanal de la app
const ymdMadrid = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
function sumarDias(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// La semana anterior completa (lunes a domingo) a una fecha
function semanaAnterior(ymd) {
  const d = new Date(`${ymd}T12:00:00Z`);
  const lunes = sumarDias(ymd, -((d.getUTCDay() + 6) % 7));
  return [sumarDias(lunes, -7), sumarDias(lunes, -1)];
}
// El mes anterior completo a una fecha: [primer día, último día, AAAA-MM]
function mesAnterior(ymd) {
  const primero = `${ymd.slice(0, 7)}-01`;
  const ultimo = sumarDias(primero, -1);
  return [`${ultimo.slice(0, 7)}-01`, ultimo, ultimo.slice(0, 7)];
}

module.exports = { beneficio, origenDe, resumen, ymdMadrid, sumarDias, semanaAnterior, mesAnterior };

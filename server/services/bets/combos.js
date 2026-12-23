'use strict';
// Las valoraciones de «Valorar una combinada» (src/components/plan/ComboCheck.tsx), para medir si el modelo acierta al valorarlas: se
// guardan sin quién las hizo, se resuelven con los mismos resultados que las recomendaciones (settle.js) y el resumen dice, de las
// «buenas», las «ajustadas» y las que «no compensan», cuántas salieron frente a las que decía. No son apuestas de nadie.
const crypto = require('node:crypto');
const { query } = require('../../shared/db');
const { fail } = require('../../shared/service');

const LEVELS = ['good', 'fair', 'bad', 'unknown'];
const SPORTS = ['basket', 'football', 'tennis', 'mma'];
const txt = (v, n) => String(v ?? '').slice(0, n);
const prob = v => (typeof v === 'number' && v >= 0 && v <= 1 ? v : null);

// Lo que llega del navegador → lo que se guarda, o null si no vale. Sólo por jugar: valorar algo ya empezado no mide nada. Pura
function clean(b, now = Date.now()) {
  if (!b || !LEVELS.includes(b.level) || !Array.isArray(b.legs) || b.legs.length < 2 || b.legs.length > 20) return null;
  const legs = b.legs.map(l => {
    const start = Date.parse(l?.start), p = prob(l?.p);
    if (!SPORTS.includes(l?.sport) || !l.match || !l.key || !l.out || p == null || !(start > now) || start > now + 5 * 864e5) return null;
    return { sport: l.sport, match: txt(l.match, 80), key: txt(l.key, 200), out: txt(l.out, 40), selection: txt(l.selection, 120), start: new Date(start).toISOString(),
      event: txt(l.event, 160), title: txt(l.title, 160), p, rel: Math.round(Math.min(100, Math.max(0, Number(l.rel) || 0))), odds: Number(l.odds) > 1 ? Number(l.odds) : null, status: 'pending' };
  });
  const [p, low, high, product] = [b.p, b.low, b.high, b.product].map(prob);
  if (legs.some(l => !l) || [p, low, high, product].some(v => v == null)) return null;
  const odds = Number(b.odds) > 1 && Number(b.odds) < 1e6 ? Number(b.odds) : null;
  const matches = legs.map(l => `${l.sport}|${l.match}`);
  const digest = crypto.createHash('sha256').update(JSON.stringify([odds, legs.map(l => [l.sport, l.match, l.key, l.out, l.selection].join('|')).sort()])).digest('hex').slice(0, 40);
  return { digest, book: txt(b.book, 40), kind: b.kind === 'builder' ? 'builder' : 'combo', level: b.level, p, low, high, product, odds, linked: new Set(matches).size < matches.length, legs,
    starts: legs.reduce((m, l) => (l.start > m ? l.start : m), '') };
}

// replace: la valoración que se acaba de corregir (cambiar una cuota mal leída no puede contar como dos)
async function save(body) {
  const c = clean(body);
  if (!c) throw fail('Esa combinada no se puede guardar para medirla', 400);
  const old = Number(body.replace);
  if (Number.isInteger(old) && old > 0) await query(`DELETE FROM bets.combo_checks WHERE id = $1 AND status = 'pending' AND digest <> $2 AND created_at > now() - interval '1 day'`, [old, c.digest]);
  const { rows: [r] } = await query(`INSERT INTO bets.combo_checks (digest, book, kind, level, p, p_low, p_high, p_product, odds, linked, legs, starts_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    ON CONFLICT (digest) DO UPDATE SET digest = excluded.digest RETURNING id`,
  [c.digest, c.book, c.kind, c.level, c.p, c.low, c.high, c.product, c.odds, c.linked, JSON.stringify(c.legs), c.starts]);
  return { id: Number(r.id) };
}

// Cómo queda la combinada según sus selecciones: una perdida la pierde; con alguna nula ya no es la que se valoró. Pura
function stateOf(legs) {
  if (legs.some(l => l.status === 'lost')) return 'lost';
  if (legs.some(l => l.status === 'pending')) return 'pending';
  return legs.every(l => l.status === 'won') ? 'won' : 'void';
}

// verdictOf: (ref) → { status } o null, de predictions.js
async function settle(verdictOf) {
  const { rows } = await query(`SELECT id, legs, starts_at FROM bets.combo_checks WHERE status = 'pending' AND created_at < now() - interval '1 hour'
    AND (tried_at IS NULL OR tried_at < now() - interval '30 minutes') ORDER BY tried_at NULLS FIRST LIMIT 40`);
  let n = 0;
  for (const r of rows) {
    for (const l of r.legs) {
      if (l.status !== 'pending' || Date.parse(l.start) > Date.now() - 2 * 3600e3) continue;
      const v = await verdictOf(l);
      if (v && ['won', 'lost', 'void'].includes(v.status)) l.status = v.status;
    }
    let status = stateOf(r.legs);
    if (status === 'pending' && Date.now() - +r.starts_at > 4 * 864e5) status = 'unknown';
    await query(`UPDATE bets.combo_checks SET legs = $2, status = $3, tried_at = now(), settled_at = CASE WHEN $3 = 'pending' THEN NULL ELSE now() END WHERE id = $1`, [r.id, JSON.stringify(r.legs), status]);
    if (status !== 'pending') n++;
  }
  return n;
}

// said: las que tenían que salir según el modelo; product: multiplicándolas sin contar con que van ligadas; units: a 1 unidad cada una
async function report() {
  const cols = `count(*)::int AS n, count(*) FILTER (WHERE status = 'won')::int AS won, coalesce(sum(p), 0)::float AS said, coalesce(sum(p_product), 0)::float AS product,
    count(odds)::int AS priced, coalesce(sum(CASE WHEN odds IS NULL THEN 0 WHEN status = 'won' THEN odds - 1 ELSE -1 END), 0)::float AS units`;
  const done = `FROM bets.combo_checks WHERE status IN ('won', 'lost')`;
  const [levels, linked, rest] = await Promise.all([
    query(`SELECT level, ${cols} ${done} GROUP BY level`), query(`SELECT ${cols} ${done} AND linked`),
    query(`SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending, count(*) FILTER (WHERE status IN ('void', 'unknown'))::int AS out FROM bets.combo_checks`)
  ]);
  return { levels: LEVELS.flatMap(k => levels.rows.filter(r => r.level === k)), linked: linked.rows[0], ...rest.rows[0] };
}

module.exports = { clean, save, stateOf, settle, report };

'use strict';
// Fecha de nacimiento de los luchadores (ficha de ESPN), para la edad del día del combate: el marcador de ESPN no la trae. No
// cambia, así que se guarda para siempre en mma.cache («bio:<id>», fuera de la limpieza); si ESPN todavía no la tiene, se vuelve
// a mirar al mes. Sin ella el modelo sigue igual, sólo que sin edad.
const { query } = require('../../shared/db');

const URL_OF = id => `https://sports.core.api.espn.com/v2/sports/mma/athletes/${id}?lang=en`;
const RETRY = 30 * 864e5, FAIL_WAIT = 10 * 60e3;
const YEAR = 365.25 * 864e5;
const mem = new Map(); // id → { dob, t }
const failed = new Map(); // id → hasta cuándo no se vuelve a pedir
const running = new Map();

// Años cumplidos (con decimales) el día del combate. Una fecha imposible en ESPN no cuenta
function ageAt(dob, date) {
  const y = (new Date(date) - new Date(dob)) / YEAR;
  return dob && y > 17 && y < 55 ? y : undefined;
}

async function load(id) {
  const row = (await query('SELECT value, t FROM mma.cache WHERE key = $1', [`bio:${id}`]).catch(() => ({ rows: [] }))).rows[0];
  if (row && (row.value.dob || Date.now() - new Date(row.t) < RETRY)) return { dob: row.value.dob, t: +new Date(row.t) };
  const r = await fetch(URL_OF(id), { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`ESPN respondió ${r.status}`);
  const v = { dob: (await r.json()).dateOfBirth || null };
  await query(`INSERT INTO mma.cache (key, value, t) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t`, [`bio:${id}`, JSON.stringify(v)])
    .catch(e => console.error('mma.cache:', e.message));
  return { ...v, t: Date.now() };
}

// La fecha de nacimiento, o null si no se sabe. Sólo los de ESPN (número): los de WOW traen la edad en su cartelera
async function dobOf(id) {
  if (!/^\d+$/.test(String(id || ''))) return null;
  const hit = mem.get(id);
  if (hit && (hit.dob || Date.now() - hit.t < RETRY)) return hit.dob;
  if (failed.get(id) > Date.now()) return null;
  if (!running.has(id)) running.set(id, load(id)
    .then(v => { mem.set(id, v); return v.dob; }, e => { failed.set(id, Date.now() + FAIL_WAIT); console.error(`[mma] fecha de nacimiento ${id}:`, e.message); return null; })
    .finally(() => running.delete(id)));
  return running.get(id);
}

// El luchador con su edad el día del combate
const withAge = async (fighter, date) => ({ ...fighter, age: ageAt(await dobOf(fighter.id), date) ?? fighter.age });

module.exports = { dobOf, ageAt, withAge };

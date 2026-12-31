'use strict';
// Foto de un tenista por su id de ESPN, para su ficha cuando en Tenis → Jugadores no tiene ninguna (fotos.js manda): el retrato
// recortado de ESPN, que sólo tienen unos cuantos. Las de Wikipedia no, desde el 31-12-2026 (decisión de Hugo): eran fotos de
// partido, cada una con su fondo; sin foto, las iniciales. Se mira sólo al abrir una ficha y se guarda el resultado
const { query } = require('../../shared/db');

const espnUrl = id => `https://a.espncdn.com/i/headshots/tennis/players/full/${id}.png`;
const mem = new Map();

// { url, from } o { url: '', from: '' } si no hay. Lanza si ESPN no ha contestado, para no guardar como "sin foto" lo que sólo ha
// sido un corte
async function resolve(id) {
  const head = await fetch(espnUrl(id), { method: 'HEAD', signal: AbortSignal.timeout(8e3) });
  if (head.ok) return { url: espnUrl(id), from: 'ESPN' };
  if (head.status !== 404 && head.status !== 403) throw new Error(`ESPN respondió ${head.status}`);
  return { url: '', from: '' };
}

async function photoOf(id, name) {
  if (mem.has(id)) return mem.get(id);
  const key = `photo:${id}`;
  const saved = (await query('SELECT value FROM tennis.cache WHERE key = $1', [key]).catch(() => ({ rows: [] }))).rows[0]?.value;
  if (saved) { mem.set(id, saved); return saved; }
  try {
    const v = await resolve(id);
    mem.set(id, v);
    query(`INSERT INTO tennis.cache (key, value, t) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t`, [key, JSON.stringify(v)])
      .catch(e => console.error('tennis.cache:', e.message));
    return v;
  } catch (e) {
    console.error('[tennis] foto:', name, e.message);
    return { url: '', from: '' };
  }
}

module.exports = { photoOf, espnUrl };

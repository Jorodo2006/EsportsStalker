'use strict';
// Foto de un futbolista: la de SofaScore que trajo un administrador (sofascore.js) y, si no, el retrato recortado de ESPN, que casi
// no tiene de futbolistas. Las de Wikipedia no, desde el 31-12-2026 (decisión de Hugo): eran fotos de partido o de evento, cada una
// con su fondo, y desentonaban con las demás; sin foto, las iniciales. ESPN se mira una vez por jugador y se guarda el resultado
const { query } = require('../../shared/db');
const { fotoPropia } = require('./sofascore');

const espnUrl = id => `https://a.espncdn.com/i/headshots/soccer/players/full/${id}.png`;
const mem = new Map();
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// { url, from } o { url: '', from: '' } si no hay. Lanza si ESPN no ha contestado, para no guardar como "sin foto" lo que sólo ha
// sido un corte
async function resolve(id) {
  if (!/^\d+$/.test(id)) return { url: '', from: '' };
  const head = await fetch(espnUrl(id), { method: 'HEAD', signal: AbortSignal.timeout(8e3) });
  if (head.ok) return { url: espnUrl(id), from: 'ESPN' };
  if (head.status !== 404 && head.status !== 403) throw new Error(`ESPN respondió ${head.status}`);
  return { url: '', from: '' };
}

const keyOf = (id, name) => `photo:${id || norm(name)}`;

// La de SofaScore, si un administrador la trajo con el marcador (sofascore.js), manda sobre la de ESPN
const propia = id => { const url = fotoPropia(id); return url ? { url, from: 'SofaScore' } : null; };

async function photoOf(id, name) {
  const mia = propia(id);
  if (mia) return mia;
  const key = keyOf(id, name);
  if (mem.has(key)) return mem.get(key);
  const saved = (await query('SELECT value FROM football.cache WHERE key = $1', [key]).catch(() => ({ rows: [] }))).rows[0]?.value;
  if (saved) { mem.set(key, saved); return saved; }
  try {
    const v = await resolve(String(id || ''));
    mem.set(key, v);
    query(`INSERT INTO football.cache (key, value, t) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, t = EXCLUDED.t`, [key, JSON.stringify(v)])
      .catch(e => console.error('football.cache:', e.message));
    return v;
  } catch (e) {
    console.error('[football] foto:', name, e.message);
    return { url: '', from: '' };
  }
}

// Las fotos de toda una alineación de golpe, sin hacer esperar: devuelve al momento las que ya se conocen ({ id: { url, from } })
// y null en las que faltan, que se miran en ESPN por detrás. La interfaz vuelve a preguntar hasta tenerlas
const pending = new Set();
async function photosOf(list) {
  const players = (Array.isArray(list) ? list : []).slice(0, 60)
    .map(p => ({ id: /^\d+$/.test(String(p?.id || '')) ? String(p.id) : '', name: String(p?.name || '').trim().slice(0, 80) }))
    .filter(p => p.name);
  const keys = players.map(p => keyOf(p.id, p.name));
  const missing = keys.filter(k => !mem.has(k));
  if (missing.length) {
    const { rows } = await query('SELECT key, value FROM football.cache WHERE key = ANY($1)', [missing]).catch(() => ({ rows: [] }));
    for (const r of rows) mem.set(r.key, r.value);
  }
  const out = {};
  players.forEach((p, i) => {
    const mia = propia(p.id);
    if (mia) { out[p.id || p.name] = mia; return; }
    const k = keys[i];
    if (mem.has(k)) { out[p.id || p.name] = mem.get(k); return; }
    out[p.id || p.name] = null;
    if (!pending.has(k)) { pending.add(k); photoOf(p.id, p.name).finally(() => pending.delete(k)); }
  });
  return out;
}

module.exports = { photoOf, photosOf };

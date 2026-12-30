// La cola de lecturas programadas (server/services/odds/cola.js): los lejanos tienen sitio aunque los cercanos la llenen. npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { fill, lateness, MAX_QUEUE } = require('../services/odds/cola');

const list = (p, n) => Array.from({ length: n }, (_, i) => p + i);
const far = (...late) => late.map((l, i) => ({ m: 'f' + i, late: l }));

test('los cercanos llenan la cola menos los sitios reservados, que son para los más atrasados', () => {
  const out = fill({ first: [], near: list('n', 30), far: far(1, 5, 2, 3), queued: 0, queuedFar: 0 });
  assert.equal(out.length, MAX_QUEUE);
  assert.deepEqual(out.filter(x => x[0] === 'f'), ['f1', 'f3', 'f2']);
});

test('con los sitios reservados ya ocupados en la cola, el hueco es para un cercano', () => {
  assert.deepEqual(fill({ first: [], near: list('n', 5), far: far(9), queued: 9, queuedFar: 3 }), ['n0']);
  assert.deepEqual(fill({ first: [], near: list('n', 5), far: far(9), queued: 9, queuedFar: 2 }), ['f0']);
});

test('lo que no se ha leído nunca va antes que todo; sin lejanos atrasados no se pierde ningún sitio', () => {
  assert.deepEqual(fill({ first: list('p', 12), near: ['n'], far: far(9), queued: 0, queuedFar: 0 }), list('p', 10));
  assert.equal(fill({ first: [], near: list('n', 30), far: [], queued: 0, queuedFar: 0 }).length, MAX_QUEUE);
  assert.deepEqual(fill({ first: [], near: ['n0'], far: far(1, 2, 3, 4, 5), queued: 0, queuedFar: 0 }).length, 6);
  assert.deepEqual(fill({ first: ['p'], near: ['n'], far: far(1), queued: 12, queuedFar: 0 }), []);
});

// Como el 29-12-2026: 35 partidos de baloncesto cada 5 min y 10 de fútbol cada 3 h, con una lectura por minuto
function simulate(reserve, hours = 24) {
  const now0 = 0, last = new Map(), queue = [], gaps = new Map(), reads = { n: 0, f: 0 };
  const near = list('n', 35), distant = list('f', 10);
  for (const k of [...near, ...distant]) last.set(k, now0);
  for (let t = 1; t <= hours * 60; t++) {
    const now = t * 60e3, due = (k, min) => !queue.includes(k) && lateness(last.get(k), min, now) >= 1;
    const add = fill({ first: [], near: near.filter(k => due(k, 5)), far: distant.filter(k => due(k, 180)).map(m => ({ m, late: lateness(last.get(m), 180, now) })),
      queued: queue.length, queuedFar: queue.filter(k => k[0] === 'f').length }, MAX_QUEUE, reserve);
    queue.push(...add);
    const k = queue.shift();
    if (!k) continue;
    gaps.set(k, Math.max(gaps.get(k) || 0, now - last.get(k)));
    last.set(k, now); reads[k[0]]++;
  }
  for (const k of [...near, ...distant]) gaps.set(k, Math.max(gaps.get(k) || 0, hours * 3600e3 - last.get(k)));
  return { reads, worst: Math.max(...distant.map(k => gaps.get(k))) / 3600e3 };
}

test('un día como el 29-12-2026: sin reserva el fútbol lejano no se lee; con ella, antes de que caduque (6 h) y sin lecturas de más', () => {
  const before = simulate(0), after = simulate();
  assert.equal(before.reads.f, 0);
  assert.ok(after.worst < 4, `peor hueco: ${after.worst} h`);
  assert.ok(after.reads.n + after.reads.f <= before.reads.n + before.reads.f);
  assert.ok(after.reads.n > 0.9 * before.reads.n, JSON.stringify({ before, after }));
});

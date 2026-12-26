'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../services/bets/en-juego');

const start = '2026-12-26T20:00:00.000Z', t0 = +new Date(start), NOW = t0 + 90 * 60e3;
const live = { match: { a: { name: 'Portland' }, b: { name: 'Washington' }, start, sport: 'basket' }, key: 'moneyline|0||', out: 'a' };
const quote = { sport: 'basket', match: 'nba:1', start, book: 'Winamax', live };
// Un servicio con un partido en ese estado y una lectura de hace `age` ms
const svc = ({ state = 'in', ts = t0 - 5 * 60e3, price = 1.34, now = NOW, asked = true, down = false } = {}) => {
  const calls = [];
  const s = create({
    now: () => now,
    call: async (service, method, path) => {
      calls.push(`${service} ${path}`);
      if (down) throw new Error('no responde');
      if (service === 'odds') return { sources: { Winamax: { ts, ...(asked ? { live: true } : {}) }, Bet365: { ts } }, markets: [{ key: 'moneyline|0||', outcomes: [{ id: 'a', prices: { Winamax: price, Bet365: price } }] }] };
      if (service === 'basket' || service === 'tennis') return [{ id: 'nba:1', state }, { id: 'atp:1', state }];
      if (service === 'football') return { match: { state } };
      if (service === 'mma') return { fight: { state } };
      return { state: undefined, games: [{ state: state === 'pre' ? 'unstarted' : 'inProgress' }] };
    }
  });
  return Object.assign(s, { calls });
};
const rechaza = p => assert.rejects(p, e => e.status === 409 && /ya ha empezado/.test(e.message));

test('una cuota nuestra de antes no se apunta con el partido en juego ni terminado', async () => {
  await rechaza(svc().check({ event: 'POR @ WSH', odds: 1.34, quote }));
  await rechaza(svc({ state: 'post' }).check({ odds: 1.34, quote }));
});

test('antes de empezar, sí; y manda el estado, no la hora prevista', async () => {
  await svc({ state: 'pre', now: t0 - 60e3 }).check({ odds: 1.34, quote });
  await svc({ state: 'pre' }).check({ odds: 1.34, quote }); // va con retraso
  await rechaza(svc({ state: 'in', now: t0 - 10 * 60e3, ts: t0 - 20 * 60e3 }).check({ odds: 1.34, quote })); // ha empezado antes de su hora
});

test('lo escrito a mano pasa siempre, sin preguntar por el partido', async () => {
  const s = svc();
  await s.check({ odds: 1.34, ref: { sport: 'basket', match: 'nba:1', start } });
  await s.check({ legs: [{ odds: 2 }, { odds: 3 }] });
  await s.check(null);
  assert.deepEqual(s.calls, []);
});

test('de directo, sólo si se leyó en juego hace menos de 60 s y es la misma cuota', async () => {
  await svc({ ts: NOW - 30e3 }).check({ odds: 1.34, quote });
  await rechaza(svc({ ts: NOW - 60e3 }).check({ odds: 1.34, quote }));
  await rechaza(svc({ ts: NOW - 30e3, price: 3.1 }).check({ odds: 1.34, quote }));
  await rechaza(svc({ ts: NOW - 30e3 }).check({ odds: 1.34, quote: { ...quote, book: 'Bet365' } }));
  // Leída después de la hora prevista, pero sola: no se sabe si el partido había empezado
  await rechaza(svc({ ts: t0 + 10e3, now: t0 + 20e3, asked: false }).check({ odds: 1.34, quote }));
});

test('una combinada se rechaza si una de sus selecciones ha empezado', async () => {
  await rechaza(svc().check({ legs: [{ odds: 2 }, { event: 'POR @ WSH', odds: 1.34, quote }] }));
});

test('los cinco deportes', async () => {
  for (const [sport, match] of [['basket', 'nba:1'], ['tennis', 'atp:1'], ['football', 'esp.1:1'], ['mma', 'ufc:1'], ['lol', '115']]) {
    const q = { sport, match, start };
    assert.equal(await svc({ now: t0 - 60e3 }).started(q), true, `${sport} en juego`);
    assert.equal(await svc({ state: 'pre' }).started(q), false, `${sport} por jugar`);
  }
});

test('si el servicio no contesta, o no hay partido, decide la hora', async () => {
  assert.equal(await svc({ down: true }).started(quote), true);
  assert.equal(await svc({ down: true, now: t0 - 60e3 }).started(quote), false);
  assert.equal(await svc().started({ sport: 'tennis', start }), true);
  assert.equal(await svc().started({ sport: 'tennis' }), false);
  assert.equal(await svc().started(null), false);
});

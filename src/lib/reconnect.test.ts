import { expect, it } from 'vitest';
import { reconnectWait } from './reconnect';

it('la espera se dobla en cada intento y no pasa de un minuto', () => {
  expect([0, 1, 2, 3, 4, 5, 50].map(n => reconnectWait(n, 0))).toEqual([3000, 6000, 12_000, 24_000, 48_000, 60_000, 60_000]);
});
it('el pico al azar sólo alarga, hasta un 20 %', () => {
  expect(reconnectWait(0, 1)).toBe(3600);
  expect(reconnectWait(9, 1)).toBe(72_000);
});

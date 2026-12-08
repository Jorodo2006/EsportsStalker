import { describe, expect, it } from 'vitest';
import { screenOf, usageBy } from '@/lib/usage';

describe('screenOf', () => {
  it('la ficha de un partido es aparte de la lista', () => {
    expect(screenOf({ view: 'matches' })).toBe('partidos');
    expect(screenOf({ view: 'matches', match: 'laliga:1' })).toBe('ficha');
  });
  it('las pantallas con pestaña en la dirección', () => {
    expect(screenOf({ view: 'surebets', param: 'bet365' })).toBe('bet365');
    expect(screenOf({ view: 'surebets', param: 'lineas' })).toBe('lineas');
    expect(screenOf({ view: 'surebets' })).toBe('surebets');
    expect(screenOf({ view: 'ranking', param: 'hugo' })).toBe('perfil');
  });
});

describe('usageBy', () => {
  it('suma por pantalla y separa las visitas sin cuenta', () => {
    const rows = [
      { day: '2026-12-07', screen: 'partidos', sport: 'football', member: true, n: 10 },
      { day: '2026-12-08', screen: 'partidos', sport: 'basket', member: false, n: 5 },
      { day: '2026-12-08', screen: 'plan', sport: '', member: true, n: 20 }
    ];
    expect(usageBy(rows, r => r.screen)).toEqual([{ key: 'plan', n: 20, guest: 0 }, { key: 'partidos', n: 15, guest: 5 }]);
  });
});

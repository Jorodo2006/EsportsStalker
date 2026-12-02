import { describe, expect, it } from 'vitest';
import { projectMonth } from './bet365-quota';

describe('Cupo de OddsPapi a fin de mes', () => {
  it('al ritmo de los días que llevamos', () => {
    // 10 de diciembre (31 días): 76 gastadas en 9,5 días → 248 a fin de mes
    const r = projectMonth(76, 250, Date.parse('2026-12-10T12:00:00Z'));
    expect(r).toEqual({ projected: 248, days: 31, day: 10, over: false });
  });
  it('avisa si se pasa', () => {
    expect(projectMonth(100, 250, Date.parse('2026-12-10T12:00:00Z'))!.over).toBe(true);
  });
  it('los dos primeros días no hay previsión: con una mañana de lecturas saldría el doble del cupo', () => {
    expect(projectMonth(8, 250, Date.parse('2026-12-01T12:00:00Z'))).toBeNull();
    expect(projectMonth(20, 250, Date.parse('2026-12-02T12:00:00Z'))).toBeNull();
  });
});

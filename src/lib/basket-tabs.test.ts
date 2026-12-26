import { describe, expect, it } from 'vitest';
import { startView, tabOf, tabsFor, viewFor, type GameView } from './basket-tabs';

const views = (s: 'pre' | 'in' | 'post') => tabsFor(s).flatMap(t => t.views.map(([v]) => v));
describe('pestañas del partido de baloncesto', () => {
  it('siempre son cinco', () => { for (const s of ['pre', 'in', 'post'] as const) expect(tabsFor(s)).toHaveLength(5); });
  it('no se pierde ninguna de las de antes', () => {
    expect(views('pre')).toEqual(['picks', 'claves', 'plan', 'odds', 'points', 'lines', 'teams', 'h2h', 'rosters', 'value', 'news']);
    expect(views('in')).toEqual(['claves', 'odds', 'points', 'box', 'teams', 'h2h', 'rosters', 'value', 'news']);
    expect(views('post')).toEqual(['claves', 'points', 'box', 'teams', 'h2h', 'rosters', 'value', 'news']);
  });
  it('cada vista está en su pestaña', () => { for (const t of tabsFor('pre')) for (const [v] of t.views) expect(tabOf(v)).toBe(t.id); });
  it('si el partido empieza con el plan abierto, pasa a las claves', () => {
    expect(viewFor('plan', 'in')).toBe('claves');
    expect(viewFor('picks', 'in')).toBe('claves');
    expect(viewFor('odds', 'post')).toBe('points');
    expect(viewFor('value', 'post')).toBe('value');
  });
  it('con qué se abre', () => {
    const cases: [Parameters<typeof startView>, GameView][] = [
      [['pre', {}], 'claves'], [['pre', { member: true }], 'picks'], [['in', { member: true }], 'box'], [['in', {}], 'box'], [['post', {}], 'box'], [['in', { focus: true }], 'box'], [['pre', { focus: true }], 'teams'],
      [['pre', { pick: 'player' }], 'value'], [['pre', { pick: 'team' }], 'points'], [['pre', { alert: 'player' }], 'value'], [['pre', { alert: 'other' }], 'picks']
    ];
    for (const [a, v] of cases) expect(startView(...a)).toBe(v);
  });
});

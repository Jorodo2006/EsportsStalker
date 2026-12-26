// La tabla de puestos: una casilla por equipo de la liga y los dos escudos encima de la suya. Al entrar, salen del centro y van hasta su
// puesto iluminando las casillas por las que pasan
import { cn } from '@/lib/format';
import type { LadderCell } from '@/lib/football-season';
import type { CSSProperties } from 'react';
import { Crest, type Sides } from './shared';

const BG = { down: '#4a241b', playoff: '#35281f' }, FG = { down: '#ff9d7a', playoff: '#d9b08c' };
// Cuándo pasa el escudo por una casilla: el inverso de su curva (0,5 s de espera y 1,1 s de viaje, frenando al llegar)
const passAt = (dist: number) => 0.5 + 1.1 * (1 - Math.cbrt(1 - Math.min(1, dist)));

export function LeagueLadder({ cells, a, b, sides }: { cells: LadderCell[]; a: number; b: number; sides: Sides }) {
  const n = cells.length, mid = (n - 1) / 2, x = (i: number) => `${(((i + 0.5) / n) * 100).toFixed(3)}cqw`;
  const [l, r] = a < b ? (['a', 'b'] as const) : (['b', 'a'] as const), at = { a, b };
  // Los escudos son más anchos que las casillas: con puestos seguidos se separan, y en los extremos no se salen
  const half = `(${x(at[l])} + ${x(at[r])}) / 2`, edge = 'var(--c) * .36';
  const left = `min(${x(at[l])}, ${half} - var(--c) * .54, 100cqw - ${edge} - var(--c) * 1.08)`;
  const right = `max(${x(at[r])}, ${half} + var(--c) * .54, ${edge} + var(--c) * 1.08)`;
  const pos = { [l]: `max(${edge}, ${left})`, [r]: `min(100cqw - ${edge}, ${right})` } as Record<'a' | 'b', string>;
  const tight = n > 24;
  // Las casillas de los dos son más anchas que las demás si hace falta para que quepa el número (en el móvil), y tampoco se tapan entre sí
  const apart = `max(0px, var(--w) + 1px - ${((Math.abs(a - b) / n) * 100).toFixed(3)}cqw) / 2`;
  const cell = (c: LadderCell, i: number) => {
    const mine = i === a ? 'a' : i === b ? 'b' : null;
    const dist = (k: 'a' | 'b') => { const d = at[k] - mid, v = i - mid; return d && Math.sign(d) === Math.sign(v) && Math.abs(v) < Math.abs(d) ? v / d : null; };
    const by = mine ?? (dist('a') != null ? 'a' : dist('b') != null ? 'b' : null);
    const style: CSSProperties & Record<string, string | undefined> = mine
      ? { background: sides[mine].colors.main, color: sides[mine].colors.onMain, minWidth: 'var(--w)', left: `calc(${mine === l ? '-1 * ' : ''}${apart})`, animationDelay: `${(at[mine] === mid ? 0.5 : passAt(1)).toFixed(2)}s` }
      : { background: c.zone ? BG[c.zone] : '#26262d', color: c.zone ? FG[c.zone] : '#9a9aa8', ...(by ? { '--flash': sides[by].colors.main, animationDelay: `${passAt(dist(by)!).toFixed(2)}s` } : {}) };
    return (
      <div key={i} style={style} className={cn('grid h-9 min-w-0 place-items-center rounded-[4px] font-score tnum sm:h-11', mine ? cn('st-land relative z-[1] w-full justify-self-center text-[13px] font-extrabold', tight ? 'sm:text-base' : 'sm:text-2xl') : 'text-[10px] font-medium sm:text-[13px]', !mine && by && 'st-flash')}>
        <span className={cn(!mine && (tight ? 'max-lg:hidden' : 'max-sm:hidden'))}>{c.n}</span>
      </div>
    );
  };
  return (
    <div role="img" aria-label={`Clasificación: ${sides.a.team.name}, ${cells[a].n}.º; ${sides.b.team.name}, ${cells[b].n}.º de ${n}`} className={cn('[--c:40px] [--w:22px] [container-type:inline-size] sm:[--c:58px]', tight ? 'sm:[--w:27px]' : 'sm:[--w:34px]')}>
      <div className="relative mb-2 h-[var(--c)]">
        {(['a', 'b'] as const).map(k => (
          <div key={k} className="st-go absolute top-0 h-[var(--c)] w-[var(--c)] -translate-x-1/2" style={{ left: pos[k] }}><Crest team={sides[k].team} className="h-full w-full" /></div>
        ))}
      </div>
      <div className={cn('grid', tight ? 'gap-px sm:gap-0.5' : 'gap-[3px] sm:gap-1')} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>{cells.map(cell)}</div>
    </div>
  );
}

// Una barra de un equipo: el escudo, lo que mide (partida en dos si hay part) y la cifra. Empieza en cero; sin dato, «–» y sin barra
import { cn, decimal } from '@/lib/format';
import type { BarGroup, BarRow } from '@/lib/football-season';
import { Crest, Rise, type Sides } from './shared';

const pct = (v: number, max: number) => `${Math.min(100, (v / max) * 100).toFixed(2)}%`;

export function StatBar({ row, group, sides, delay, small, suffix = '' }: { row: BarRow; group: BarGroup; sides: Sides; delay: number; small?: boolean; suffix?: string }) {
  const { team, colors: c } = sides[row.team], v = row.value, part = row.part ?? null, first = part ?? v ?? 0;
  const text = (n: number, show: boolean) => (show && n / group.max > 0.12 ? decimal(n, 1) : '');
  return (
    <div className={cn('group grid items-center gap-3', row.label ? 'grid-cols-[88px_minmax(0,1fr)_52px]' : small ? 'grid-cols-[22px_minmax(0,1fr)_52px]' : 'grid-cols-[32px_minmax(0,1fr)_52px]')}>
      <div className="flex items-center gap-2">
        <Crest team={team} className={cn('transition-transform duration-200 group-hover:scale-110', small ? 'h-5 w-5' : 'h-8 w-8')} />
        {row.label && <span className="text-[13px] text-zinc-300">{row.label}</span>}
      </div>
      {v == null ? <div /> : (
        <div aria-hidden="true" className={cn('overflow-hidden rounded-[4px] bg-[#26262d]', small ? 'h-4' : 'h-[30px]')}>
          <div className="st-sweep flex h-full w-full font-score text-[13px] font-bold leading-[30px] tnum" style={{ animationDelay: `${delay.toFixed(2)}s` }}>
            <div className="shrink-0 overflow-hidden whitespace-nowrap" style={{ width: pct(first, group.max), background: c.main, color: c.onMain }}><span className="pl-2">{text(first, part != null)}</span></div>
            {part != null && <div className="shrink-0 overflow-hidden whitespace-nowrap" style={{ width: pct(Math.max(0, v - part), group.max), background: c.dim, color: c.onDim }}><span className="pl-2">{text(v - part, !!group.rest)}</span></div>}
          </div>
        </div>
      )}
      <div className={cn('text-right font-score font-bold leading-none tnum', small ? 'text-[15px]' : 'text-[22px]')} style={{ color: v == null ? '#9a9aa8' : c.text }}><Rise value={v} digits={group.digits} delay={delay} suffix={suffix} /></div>
    </div>
  );
}

export function StatGroup({ group, sides, start = 0, small, suffix }: { group: BarGroup; sides: Sides; start?: number; small?: boolean; suffix?: string }) {
  return (
    <div>
      {(group.label || group.hint) && <div className="mb-1.5 flex justify-between gap-3 text-[13px] text-zinc-300"><span>{group.label}</span><span className="text-right text-xs leading-5 text-zinc-400">{group.hint}</span></div>}
      <div className={cn('flex flex-col', small ? 'gap-1' : 'gap-2')}>
        {group.rows.map((r, i) => <StatBar key={i} row={r} group={group} sides={sides} delay={0.1 + (start + i) * 0.12} small={small} suffix={suffix} />)}
      </div>
    </div>
  );
}

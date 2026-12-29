// Piezas comunes de la pestaña Estadísticas: el bloque que se anima al llegar, el escudo y la cifra que sube
import { useMemo, useState, type ReactNode } from 'react';
import { cn, decimal } from '@/lib/format';
import { sized } from '@/lib/img';
import { IntroCtx, useReveal, useRise } from '@/lib/stats-intro';
import type { TeamColors } from '@/lib/match-colors';
import type { FootballTeam } from '@/lib/types';
import { panelCls } from '@/components/ui';

export interface Side { team: FootballTeam; colors: TeamColors }
export type Sides = Record<'a' | 'b', Side>;

export function Block({ play, title, label, children, className }: { play: boolean; title?: string; label?: string; children: ReactNode; className?: string }) {
  const { ref, on } = useReveal(play);
  const ctx = useMemo(() => ({ play, on }), [play, on]);
  return (
    <section ref={ref} aria-label={label} data-play={play ? '' : undefined} data-wait={on ? undefined : ''} className={cn(panelCls, 'min-w-0 px-4 py-5 sm:px-6', className)}>
      {title && <h3 className="text-xl font-bold leading-6 text-zinc-50">{title}</h3>}
      <IntroCtx.Provider value={ctx}>{children}</IntroCtx.Provider>
    </section>
  );
}

export function Crest({ team, className, px = 64 }: { team: FootballTeam; className?: string; px?: number }) {
  const [broken, setBroken] = useState(false);
  if (!team.logo || broken) return <span title={team.name} className={cn('grid shrink-0 place-items-center text-[11px] font-semibold text-zinc-300', className)}>{team.abbr || team.name.slice(0, 3)}</span>;
  return <img src={sized(team.logo, px)} alt={team.name} title={team.name} decoding="async" onError={() => setBroken(true)} className={cn('shrink-0 object-contain', className)} />;
}

// La cifra de verdad va aparte para los lectores de pantalla: la que se ve va cambiando mientras sube
export function Rise({ value, digits = 0, delay = 0, suffix = '' }: { value: number | null; digits?: number; delay?: number; suffix?: string }) {
  const shown = useRise(value ?? 0, delay);
  if (value == null) return <span aria-label="sin datos">–</span>;
  return <><span aria-hidden="true">{decimal(shown, digits)}{suffix}</span><span className="sr-only">{decimal(value, digits)}{suffix}</span></>;
}

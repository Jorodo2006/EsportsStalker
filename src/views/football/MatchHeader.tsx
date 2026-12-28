// Cabecera de la ficha del partido de fútbol y lo que comparte con el resumen: marcador tras cada gol, tarjetas y nombres
import { type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { dayTag, goalsOf } from '@/lib/football-card';
import type { FootballDetail, FootballEvent, FootballMatch } from '@/lib/types';
import { esTime } from '@/components/football';
import { panelCls } from '@/components/ui';
import { FavStar } from '@/components/Favorites';
import { FootballBoard, LeagueCard } from './LeagueCard';

export const isGoal = (e: FootballEvent) => e.kind === 'goal' || e.kind === 'penalty' || e.kind === 'owngoal';
export const goalNote = (e: FootballEvent) => (e.kind === 'penalty' ? ' (p.)' : e.kind === 'owngoal' ? ' (p.p.)' : '');

// "Fermín López" → "F. López"; los nombres de una palabra ("Gavi", "Pedri") se quedan igual
export const shortName = (name: string) => {
  const p = name.trim().split(/\s+/);
  return p.length < 2 ? name : `${p[0][0]}. ${p.slice(1).join(' ')}`;
};

// Parte del partido de un minuto de ESPN ("45'+2'", "90'+5'", "105'"): 1 y 2 las partes, 3 la prórroga
const phaseOf = (minute: string) => {
  const base = parseInt(minute, 10);
  if (!isFinite(base)) return 0;
  return base <= 45 ? 1 : base <= 90 ? 2 : 3; // "90'+5'" es base 90: segunda parte
};

// Marcador tras cada gol (en propia puerta, ESPN lo apunta al equipo que se beneficia) y por partes
export function scoreLine(m: FootballMatch, events: FootballEvent[]) {
  let h = 0, a = 0, phase = 1;
  const after: ([number, number] | null)[] = [];
  const phases: number[] = [];
  const atEnd: Record<number, [number, number]> = {};
  for (const e of events) {
    phase = Math.max(phase, phaseOf(e.minute) || phase); // ESPN las da en orden: una parte nunca vuelve atrás
    if (isGoal(e)) { if (e.team === m.home.id) h++; else if (e.team === m.away.id) a++; }
    after.push(isGoal(e) ? [h, a] : null);
    phases.push(phase);
    atEnd[phase] = [h, a];
  }
  // Al descanso: lo que había al acabar la primera parte (o 0-0 si no pasó nada)
  const half = atEnd[1] ?? [0, 0];
  return { after, phases, half };
}

// ---------- cabecera del partido ----------
// La tarjeta de la liga (LeagueCard) en grande, igual de alta en todas las pestañas y estados; debajo, el descanso, el estadio y el público, y las
// pestañas (children). at: cuándo se leyó el marcador. d: la ficha; mientras no llega, lo que ya se sabe de la lista
export function MatchHeader({ m, d, at, children }: { m: FootballMatch; d: FootballDetail | undefined; at: number; children: ReactNode }) {
  const goals = goalsOf(m, d?.timeline, m.incidents), { phases, half } = scoreLine(m, d?.timeline ?? m.incidents);
  const pastHalf = m.state === 'post' || phases.some(p => p >= 2) || /descanso|prórroga|penaltis/i.test(m.status);
  const info = [
    goals && pastHalf && `Al descanso ${half[0]}-${half[1]}`, m.venue && `${m.venue}${m.city ? `, ${m.city}` : ''}`, d?.attendance ? `${d.attendance.toLocaleString('es-ES')} espectadores` : ''
  ].filter(Boolean).join(' · ');
  return (
    <div className={cn(panelCls, 'vt-partido overflow-hidden rounded-[14px]')}>
      <LeagueCard league={m.league} name={m.leagueName} sub={m.stage} tag={dayTag(m.date)}>
        <FootballBoard sheet m={m} time={esTime(m.date)} at={at} mode={d ? 'ficha' : 'lista'} ranks={d?.ranks} goals={goals} events={d?.timeline ?? m.incidents} first={d?.firstLeg}
          star={t => <FavStar name={t.name} logo={t.logo} sport="football" />} />
      </LeagueCard>
      <p className="h-9 truncate px-4 text-center text-xs leading-9 text-zinc-400 tnum" title={info}>{info}</p>
      {children}
    </div>
  );
}

// Tarjeta amarilla o roja
export const Card = ({ red }: { red?: boolean }) => <span aria-hidden className={cn('inline-block h-3 w-2 shrink-0 rounded-[2px]', red ? 'bg-rose-500' : 'bg-yellow-400')} />;

export const EVENT_TEXT: Record<FootballEvent['kind'], string> = {
  goal: 'Gol', penalty: 'Gol de penalti', owngoal: 'Gol en propia puerta', missed: 'Penalti fallado', yellow: 'Amarilla', red: 'Roja', sub: 'Cambio'
};

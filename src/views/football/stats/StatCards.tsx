// Las tarjetas de la temporada (goles, tiros, córners y faltas, tarjetas) y las estadísticas del propio partido, con las mismas barras
import type { ReactNode } from 'react';
import { topOf, type BarGroup, type StatCard } from '@/lib/football-season';
import type { FootballDetail } from '@/lib/types';
import { Block, Crest, type Sides } from './shared';
import { StatGroup } from './StatBar';

function Reds({ reds, sides }: { reds: Record<'a' | 'b', number | null>; sides: Sides }) {
  if (reds.a == null && reds.b == null) return null;
  let k = 0;
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <span className="text-[13px] text-zinc-300">Rojas en la temporada</span>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {(['a', 'b'] as const).map(t => (
          <div key={t} className="flex items-center gap-1.5">
            <Crest team={sides[t].team} className="mr-1 h-8 w-8" />
            <span className="sr-only">{reds[t] ?? 'sin datos'}</span>
            {reds[t] == null ? <span aria-hidden="true" className="text-zinc-400">–</span> : reds[t] === 0 ? <span aria-hidden="true" className="font-score text-[15px] font-bold text-zinc-300">0</span>
              : Array.from({ length: reds[t]! }, (_, i) => <span key={i} aria-hidden="true" className="st-card h-6 w-4 rounded-[3px] bg-[#ec4a3f]" style={{ animationDelay: `${(0.5 + k++ * 0.14).toFixed(2)}s` }} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

// Dos por fila como mucho, una si no caben
const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(300px,40%)),1fr))] gap-3">{children}</div>;

export function StatCards({ cards, reds, sides, play }: { cards: StatCard[]; reds: Record<'a' | 'b', number | null>; sides: Sides; play: boolean }) {
  return (
    <Grid>
      {cards.map(c => (
        <Block key={c.title} title={c.title} play={play}>
          <div className="mt-4 flex flex-col gap-5">{c.groups.map((g, i) => <StatGroup key={i} group={g} sides={sides} start={c.groups.slice(0, i).reduce((s, x) => s + x.rows.length, 0)} />)}</div>
          {c.title === 'Tarjetas' && <Reds reds={reds} sides={sides} />}
        </Block>
      ))}
    </Grid>
  );
}

// Lo del partido en juego o terminado. pct: el dato es un tanto por ciento (scale, por cuánto multiplicarlo) y la barra llega al 100
const STATS: { key: string; label: string; pct?: boolean; scale?: number }[] = [
  { key: 'possessionPct', label: 'Posesión', pct: true }, { key: 'totalShots', label: 'Tiros' }, { key: 'shotsOnTarget', label: 'Tiros a puerta' }, { key: 'wonCorners', label: 'Córners' },
  { key: 'saves', label: 'Paradas' }, { key: 'totalPasses', label: 'Pases' }, { key: 'passPct', label: 'Acierto en el pase', pct: true, scale: 100 }, { key: 'totalCrosses', label: 'Centros' },
  { key: 'offsides', label: 'Fueras de juego' }, { key: 'foulsCommitted', label: 'Faltas' }, { key: 'yellowCards', label: 'Amarillas' }, { key: 'redCards', label: 'Rojas' },
  { key: 'interceptions', label: 'Intercepciones' }, { key: 'totalTackles', label: 'Entradas' }
];
export const hasMatchStats = (d: FootballDetail) => [d.match.home.id, d.match.away.id].some(id => STATS.some(s => d.stats[id]?.[s.key] != null));

export function MatchCard({ d, sides, play }: { d: FootballDetail; sides: Sides; play: boolean }) {
  const of = (id: string, s: typeof STATS[number]) => { const v = d.stats[id]?.[s.key]; return v == null ? null : v * (s.scale ?? 1); };
  const groups = STATS.map(s => {
    const rows: BarGroup['rows'] = [{ team: 'a', value: of(d.match.home.id, s) }, { team: 'b', value: of(d.match.away.id, s) }];
    return { s, g: { label: s.label, digits: 0, max: s.pct ? 100 : topOf(rows), rows } };
  }).filter(x => x.g.rows.some(r => r.value != null));
  return (
    <Block title="Este partido" play={play}>
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-x-10 gap-y-4">
        {groups.map(({ s, g }) => <StatGroup key={s.key} group={g} sides={sides} small suffix={s.pct ? ' %' : ''} />)}
      </div>
    </Block>
  );
}

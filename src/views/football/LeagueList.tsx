// La lista de partidos de un día de fútbol: un bloque por liga con su tema y su fecha y, dentro, en juego, próximos y terminados, cada tanda en sus filas.
// Pulsar la tarjeta abre el partido; pulsar una cuota la añade al cupón. Nada se anima al cargar: hay días con más de 30
import { memo, useLayoutEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { sectionId } from '@/lib/app-context';
import { cn, odd } from '@/lib/format';
import { boxOf, dayTag, foldsPost, hasScore, type LeagueDay } from '@/lib/football-card';
import type { CardSide } from '@/lib/card-odds';
import type { FootballMatch } from '@/lib/types';
import { esTime } from '@/components/football';
import { FootballBoard, LeagueCard } from './LeagueCard';

type Odds = { a: number; b: number; x?: number } | null | undefined;
const FIRST = 6;
const RUN = { in: 'En juego', pre: 'Próximos', post: 'Terminados' };
const aria = (m: FootballMatch) => {
  const b = boxOf(m, esTime(m.date));
  return `${m.home.name} contra ${m.away.name}, ${[hasScore(m) && `${m.home.score} a ${m.away.score}`, b.big, b.sub].filter(Boolean).join(', ')}`;
};

export function LeagueList({ blocks, at, closed, onToggle, shown, onShow, onOpen, oddsOf, noteOf, slipOf, onOdd }: {
  blocks: LeagueDay[]; at: number; closed: string[]; onToggle: (league: string) => void; onOpen: (m: FootballMatch) => void;
  shown: string[]; onShow: (key: string) => void; // los bloques con los terminados desplegados
  oddsOf: (m: FootballMatch) => Odds; noteOf: (m: FootballMatch) => string | null; slipOf: (id: string) => string[]; onOdd: (m: FootballMatch, side: CardSide) => void;
}) {
  // Las tarjetas sólo se repintan si cambia lo suyo (cada 20 s se vuelve a leer el día entero): estas dos no cambian nunca y llaman a las últimas
  const last = useRef({ onOpen, onOdd }), act = useRef({ open: (m: FootballMatch) => last.current.onOpen(m), odd: (m: FootballMatch, s: CardSide) => last.current.onOdd(m, s) }).current;
  useLayoutEffect(() => { last.current = { onOpen, onOdd }; });
  const firstLive = blocks.flatMap(x => x.runs).find(r => r.run === 'in')?.games[0].id;
  // Los que caben en la primera pantalla cargan sus escudos enseguida; los demás, al bajar
  const seen = (x: LeagueDay, run: string) => !closed.includes(x.league) && (run !== 'post' || !foldsPost(x) || shown.includes(x.key));
  const first = new Set(blocks.flatMap(x => x.runs.flatMap(r => (seen(x, r.run) ? r.games : []))).slice(0, FIRST).map(g => g.id));
  return (
    <div className="flex min-w-0 flex-col gap-7">
      {blocks.map(x => (
        <LeagueCard key={x.key} id={sectionId(x.name)} league={x.league} name={x.name} tag={dayTag(x.day)} open={!closed.includes(x.league)} onToggle={() => onToggle(x.league)}
          sub={[x.stage, `${x.count} ${x.count === 1 ? 'partido' : 'partidos'}`, x.live && `${x.live} en juego`].filter(Boolean).join(' · ')}>
          <div className="lc-lista">
            {x.runs.map(({ run, games }) => {
              // Si alguno de la tanda ya tiene cuotas, los demás dicen desde cuándo las habrá: si no, quedaría un hueco en su fila
              const some = run === 'pre' && games.some(g => oddsOf(g));
              const fold = run === 'post' && foldsPost(x), open = seen(x, run);
              return (
                <div key={run}>
                {fold && <button type="button" className="lc-ver" aria-expanded={open} onClick={() => onShow(x.key)}>{open ? 'Ocultar' : 'Ver'} {games.length} {games.length === 1 ? 'terminado' : 'terminados'}<ChevronDown size={16} aria-hidden className={cn(open && 'rotate-180')} /></button>}
                {open && <div role="group" aria-label={RUN[run]} className="lc-dos">
                  {games.map(g => <Cell key={g.id} m={g} eager={first.has(g.id)} at={g.state === 'in' ? at : 0} id={g.id === firstLive ? 'comp-en-directo' : undefined} onOpen={act.open} onOdd={act.odd}
                    odds={some ? oddsOf(g) : null} note={some ? noteOf(g) || 'Sin cuotas todavía' : null} inSlip={some ? slipOf(g.id).join() : ''} />)}
                </div>}
                </div>
              );
            })}
          </div>
        </LeagueCard>
      ))}
    </div>
  );
}

const Cell = memo(function Cell({ m, at, eager, id, odds, note, inSlip, onOpen, onOdd }: {
  m: FootballMatch; at: number; eager: boolean; id?: string; odds: Odds; note: string | null; inSlip: string; onOpen: (m: FootballMatch) => void; onOdd: (m: FootballMatch, s: CardSide) => void;
}) {
  const list: [CardSide, string, string, number][] = odds ? [['a', '1', m.home.name, odds.a], ['x', 'X', 'Empate', odds.x ?? 0], ['b', '2', m.away.name, odds.b]] : [];
  const best = Math.min(...list.map(o => o[3] || 99));
  return (
    <div id={id} className="lc-cel scroll-mt-4">
      <button type="button" data-partido onClick={() => onOpen(m)} aria-label={aria(m)}><FootballBoard m={m} time={esTime(m.date)} at={at} eager={eager} /></button>
      {odds ? (
        <div className="lc-cu">
          {list.map(([s, tag, who, o]) => {
            const on = inSlip.split(',').includes(s);
            return <button key={s} type="button" disabled={!o} onClick={() => onOdd(m, s)} aria-pressed={on} aria-label={`${on ? 'Quitar del' : 'Añadir al'} cupón: ${who} a ${odd(o)}`} title={`${who}${o === best ? ' · la del favorito' : ''}`} className={cn(on ? 'on' : o === best && 'fav')}><span>{tag}</span><b>{o ? odd(o) : '–'}</b></button>;
          })}
        </div>
      ) : note && <div className="lc-cu"><p>{note}</p></div>}
    </div>
  );
});

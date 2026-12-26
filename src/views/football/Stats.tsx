// Pestaña Estadísticas de la ficha de fútbol. En juego o terminado, primero las del propio partido; y siempre los dos equipos frente a frente
// en la temporada: la tabla de puestos, el balance de cada uno y sus medias por partido. Las piezas están en stats/
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { compareTeams, ladderOf } from '@/lib/football-season';
import { useIntro } from '@/lib/stats-intro';
import { matchColors } from '@/lib/match-colors';
import type { FootballDetail } from '@/lib/types';
import { Empty, ErrorBox, Loading } from '@/components/ui';
import { LeagueLadder } from './stats/LeagueLadder';
import { MatchCard, StatCards, hasMatchStats } from './stats/StatCards';
import { TeamBalance } from './stats/TeamBalance';
import { Block, type Sides } from './stats/shared';

function Season({ d, sides, play, extra }: { d: FootballDetail; sides: Sides; play: boolean; extra: boolean }) {
  const { match: m } = d;
  const stats = useQuery({ queryKey: ['football', 'season', m.league], queryFn: () => window.api.football.seasonStats(m.league), staleTime: 10 * 60e3 });
  const table = useQuery({ queryKey: ['football', 'standings', m.league], queryFn: () => window.api.football.standings(m.league), staleTime: 15 * 60e3, enabled: d.hasStandings, retry: false });
  if (stats.isLoading || table.isLoading) return <Loading label="Cargando las estadísticas de los dos equipos…" />;
  const c = compareTeams(stats.data, table.data, m.home.id, m.away.id), ladder = ladderOf(table.data, m.home.id, m.away.id);
  const form = { a: d.form[m.home.id] ?? [], b: d.form[m.away.id] ?? [] };
  const hasTable = !!(c.stand.a || c.stand.b), hasForm = !!(form.a.length || form.b.length);
  if (!hasTable && !hasForm && !c.cards.length) return extra ? null : stats.error ? <ErrorBox error={stats.error} /> : <Empty>Todavía no hay estadísticas de estos equipos en esta competición.</Empty>;
  const season = stats.data?.season.match(/^\d{4}(-\d{2,4})?/)?.[0] ?? stats.data?.season, { a, b } = c.games;
  const names = [[a, m.home], [b, m.away]] as const, played = names.filter(([n]) => n > 0).map(([n, t], i) => `${n}${i ? '' : n === 1 ? ' partido' : ' partidos'} de ${t.short || t.name}`);
  const averages = !played.length ? '' : a === b ? `medias de ${a} ${a === 1 ? 'partido' : 'partidos'}` : `medias de ${played.join(' y ')}`;
  return (
    <>
      {(hasTable || hasForm) && (
        <Block play={play} label="Clasificación y balance">
          {ladder && <div className="mb-8"><LeagueLadder {...ladder} sides={sides} /></div>}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-x-12 gap-y-8">
            {(['a', 'b'] as const).map(k => <TeamBalance key={k} side={sides[k]} stand={c.stand[k]} form={form[k]} table={hasTable} />)}
          </div>
        </Block>
      )}
      <StatCards cards={c.cards} reds={c.reds} sides={sides} play={play} />
      <p className="px-1 text-xs leading-5 text-zinc-400">
        {[[m.leagueName, season].filter(Boolean).join(' '), averages].filter(Boolean).join(', ')}. Últimos 5: todas las competiciones, el más reciente primero.
        {stats.data?.missing ? ` Faltan ${stats.data.missing} partidos por cargar: se completan solos.` : ''}
      </p>
    </>
  );
}

export function Stats({ d }: { d: FootballDetail }) {
  const { match: m } = d;
  const play = useIntro(m.id), own = m.state !== 'pre' && hasMatchStats(d);
  const sides = useMemo<Sides>(() => { const c = matchColors(m.home, m.away); return { a: { team: m.home, colors: c.a }, b: { team: m.away, colors: c.b } }; }, [m.home, m.away]);
  return (
    <div className="flex flex-col gap-3">
      {own && <MatchCard d={d} sides={sides} play={play} />}
      {m.state !== 'pre' && !own && <Empty>ESPN no tiene estadísticas de este partido. Debajo, las de la temporada.</Empty>}
      <Season d={d} sides={sides} play={play} extra={m.state !== 'pre'} />
    </div>
  );
}

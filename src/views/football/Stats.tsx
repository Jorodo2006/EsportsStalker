// Estadísticas del partido de fútbol, una barra por dato. Antes de empezar, las de la temporada de los dos equipos, como en la NBA.





import { useQuery } from '@tanstack/react-query';
import { compareTeams, type CompareRow } from '@/lib/football-season';
import { decimal } from '@/lib/format';
import type { FootballDetail, FootballPastGame } from '@/lib/types';
import { themeOf } from '@/components/football';
import { Empty, ErrorBox, Loading } from '@/components/ui';
import { Panel, TvBand, TvRow } from '@/components/viz';




// Estadísticas del partido, una barra por dato hacia quien va por delante
const STATS: { key: string; label: string; fmt?: (v: number) => string; better?: 'low'; spread: number }[] = [
  { key: 'possessionPct', label: 'Posesión', fmt: v => `${Math.round(v)} %`, spread: 30 },
  { key: 'totalShots', label: 'Tiros', spread: 10 },
  { key: 'shotsOnTarget', label: 'Tiros a puerta', spread: 5 },
  { key: 'wonCorners', label: 'Córners', spread: 6 },
  { key: 'saves', label: 'Paradas', spread: 4 },
  { key: 'totalPasses', label: 'Pases', spread: 250 },
  { key: 'passPct', label: 'Acierto en el pase', fmt: v => `${Math.round(v * 100)} %`, spread: 0.15 },
  { key: 'totalCrosses', label: 'Centros', spread: 10 },
  { key: 'offsides', label: 'Fueras de juego', better: 'low', spread: 4 },
  { key: 'foulsCommitted', label: 'Faltas', better: 'low', spread: 8 },
  { key: 'yellowCards', label: 'Amarillas', better: 'low', spread: 3 },
  { key: 'redCards', label: 'Rojas', better: 'low', spread: 1 },
  { key: 'interceptions', label: 'Intercepciones', spread: 8 },
  { key: 'totalTackles', label: 'Entradas', spread: 10 }
];

// Los dos equipos frente a frente: la clasificación, las medias por partido de la temporada en esta competición (season.js) y la forma
function SeasonCompare({ d }: { d: FootballDetail }) {
  const { match: m } = d;
  const stats = useQuery({ queryKey: ['football', 'season', m.league], queryFn: () => window.api.football.seasonStats(m.league), staleTime: 10 * 60e3 });
  const table = useQuery({ queryKey: ['football', 'standings', m.league], queryFn: () => window.api.football.standings(m.league), staleTime: 15 * 60e3, enabled: d.hasStandings, retry: false });
  if (stats.isLoading || table.isLoading) return <Loading label="Cargando las estadísticas de los dos equipos…" />;
  if (stats.error && !table.data) return <ErrorBox error={stats.error} />;
  const c = compareTeams(stats.data, table.data, m.home.id, m.away.id);
  const form = (id: string) => d.form[id] ?? [];
  const tally = (l: FootballPastGame[]) => (l.length ? ['G', 'E', 'P'].map(r => l.filter(g => g.result === r).length).join('-') : '–');
  const wdl = (r: typeof c.standA) => (r ? `${r.won}-${r.drawn}-${r.lost}` : '–');
  const marks = { aMark: themeOf(m.home)?.mark, bMark: themeOf(m.away)?.mark };
  const show = (v: number | null, r: CompareRow) => (v == null ? '–' : decimal(v, r.digits));
  const bars = (l: CompareRow[]) => l.map(r => <TvRow key={r.label} label={r.label} a={r.a} b={r.b} aText={show(r.a, r)} bText={show(r.b, r)} better={r.better} spread={r.spread} {...marks} />);
  const hasForm = !!(form(m.home.id).length || form(m.away.id).length);
  if (!c.season.length && !c.perGame.length && !hasForm) return <Empty>Todavía no hay estadísticas de estos equipos en esta competición.</Empty>;
  return (
    <Panel title={<span className="flex items-center justify-between gap-3"><span className="truncate">{m.home.name}</span><span className="truncate text-right">{m.away.name}</span></span>}>
      {!!c.season.length && <><TvBand>Clasificación</TvBand><div className="pb-1.5">{bars(c.season)}<TvRow label="Balance (G-E-P)" a={null} b={null} aText={wdl(c.standA)} bText={wdl(c.standB)} /></div></>}
      {!!c.perGame.length && <><TvBand>Por partido</TvBand><div className="pb-1.5">{bars(c.perGame)}<TvRow label="Partidos con datos" a={null} b={null} aText={String(c.gamesA)} bText={String(c.gamesB)} /></div></>}
      {hasForm && <><TvBand>Forma</TvBand><div className="pb-1.5"><TvRow label="Últimos partidos (G-E-P)" a={null} b={null} aText={tally(form(m.home.id))} bText={tally(form(m.away.id))} /></div></>}
      <p className="border-t border-white/10 px-4 py-2 text-nota text-zinc-500">
        {[m.leagueName, stats.data?.season.match(/^\d{4}(-\d{2,4})?/)?.[0] ?? stats.data?.season].filter(Boolean).join(' · ')}. La forma cuenta todas las competiciones.{stats.data?.missing ? ` Faltan ${stats.data.missing} partidos por cargar: las medias pueden cambiar un poco.` : ''} Al empezar, aquí salen las del partido.
      </p>
    </Panel>
  );
}

export function Stats({ d }: { d: FootballDetail }) {
  const { match: m } = d;
  const a = d.stats[m.home.id], b = d.stats[m.away.id];
  if (!a || !b || !Object.keys(a).length) return m.state === 'pre' ? <SeasonCompare d={d} /> : <Empty>ESPN no tiene estadísticas de este partido.</Empty>;
  const marks = { aMark: themeOf(m.home)?.mark, bMark: themeOf(m.away)?.mark };
  return (
    <Panel title={<span className="flex items-center justify-between gap-3"><span className="truncate">{m.home.name}</span><span className="truncate text-right">{m.away.name}</span></span>}>
      <div className="pb-1.5">
        {STATS.filter(s => a[s.key] != null && b[s.key] != null).map(s => (
          <TvRow key={s.key} label={s.label} a={a[s.key]!} b={b[s.key]!} aText={s.fmt ? s.fmt(a[s.key]!) : String(a[s.key])} bText={s.fmt ? s.fmt(b[s.key]!) : String(b[s.key])}
            better={s.better} spread={s.spread} {...marks} />
        ))}
      </div>
    </Panel>
  );
}

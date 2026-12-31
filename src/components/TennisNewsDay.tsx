// Noticias de tenis (server/services/tennis/news.js, lib/tennis-news.ts): las de los dos jugadores de cada partido, para enterarse de
// que uno se borra del torneo o llega tocado antes de que se mueva la cuota. Como en MMA, cada tenista hace de equipo. Hay días con
// más de 100 partidos (Challenger y previas): la pantalla pide de una vez las de todo el día y sólo enseña los partidos que tienen
// alguna, cada uno con la cabecera de su pista (TennisNewsHead). Sin los dobles: una pareja no es una persona y no casa con nada
import type { TennisMatch } from '@/lib/types';
import { tennisNewsKey, tennisNewsSide } from '@/lib/tennis-news';
import { MatchNews, NewsDay, useTeamNews } from './MatchNews';
import { TennisNewsHead } from './TennisNewsHead';
import { playersOf, type TennisPhotoOf } from './TennisList';
import { useTennisPhotos } from './Faces';
import { GamesSkeleton } from './Skeletons';
import { Empty, ErrorBox } from './ui';

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const sidesOf = (m: TennisMatch, photoOf: TennisPhotoOf) => (['a', 'b'] as const).map(k => tennisNewsSide(m[k], photoOf({ tour: m.tour, name: m[k].name, id: m[k].id })));

export function TennisNewsDay({ games, loading, error }: { games: TennisMatch[]; loading?: boolean; error?: unknown }) {
  const singles = games.filter(g => !g.doubles);
  const photoOf = useTennisPhotos(playersOf(singles));
  const news = useTeamNews('tennis', singles.flatMap(g => [tennisNewsKey(g.a), tennisNewsKey(g.b)]), singles.length > 0);
  if (loading) return <GamesSkeleton app="tennis" />;
  if (error) return <ErrorBox error={error} />;
  if (!singles.length) return <p className="text-[13px] text-zinc-400">No hay partidos este día.</p>;
  if (news.isLoading && !news.data) return <GamesSkeleton app="tennis" />;
  if (news.error && !news.data) return <ErrorBox error={news.error} />;
  const keys = (g: TennisMatch) => [tennisNewsKey(g.a), tennisNewsKey(g.b)];
  const shown = singles.filter(g => (news.data ?? []).some(n => keys(g).some(k => n.teams.includes(k))));
  if (!shown.length) {
    return <Empty>Ningún jugador de los {singles.length} partidos de este día sale en las noticias de los últimos días. Se leen cada pocos minutos de ESPN, Mundo Deportivo, AS, BBC Sport y The Guardian.</Empty>;
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p className="text-[13px] text-zinc-400">{shown.length === singles.length ? `Los ${singles.length} partidos del día` : `${shown.length} de los ${singles.length} partidos del día`} con noticias de alguno de sus jugadores.</p>
      <NewsDay sport="tennis" cards head={id => { const g = shown.find(x => x.id === id); return g ? <TennisNewsHead m={g} photoOf={photoOf} /> : null; }}
        games={shown.map(g => ({ id: g.id, title: `${g.a.name} - ${g.b.name}`, when: [g.tournament, g.round, hhmm(g.date)].filter(Boolean).join(' · '), teams: sidesOf(g, photoOf) }))} />
    </div>
  );
}

// La pestaña Noticias de la ficha del partido
export function TennisMatchNews({ m, photoOf }: { m: TennisMatch; photoOf: TennisPhotoOf }) {
  return <MatchNews sport="tennis" cards teams={sidesOf(m, photoOf)} />;
}

// Noticias de los dos equipos en la ficha del partido (fútbol y baloncesto; server/shared/news.js), lo más nuevo primero. Las
// que hablan de bajas, dudas o sanciones salen marcadas y se pueden dejar solas: son las que pueden mover el partido antes de
// que lo haga la cuota. useTeamNews es la misma consulta que usan las recomendaciones (NewsHint)
import { useState, type ReactNode } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ExternalLink, Newspaper, UserCheck } from 'lucide-react';
import { cn } from '@/lib/format';
import { KEY_TAGS, NEWS_PENALTY, NEWS_TAG, PLAYER_STATUS, backsFromNews, newsRisk, outsFromNews, type KeyNews } from '@/lib/news';
import { ageOf } from '@/lib/slip-live';
import type { NewsItem } from '@/lib/types';
import { Badge, Empty, ErrorBox, Loading, TeamLogo, chip } from './ui';
import { PickAvatar } from './PickParts';
import { Panel } from './viz';

export type NewsSport = 'football' | 'basket' | 'mma' | 'tennis';
export interface NewsTeam { key: string; name: string; logo?: string }

const SOURCES: Record<NewsSport, string> = {
  football: 'ESPN, Mundo Deportivo, BBC Sport y The Guardian',
  basket: 'ESPN, Mundo Deportivo, The Guardian y Gigantes del Basket',
  mma: 'ESPN, Sherdog, MMA Fighting y The Guardian',
  tennis: 'ESPN, Mundo Deportivo, AS, BBC Sport y The Guardian'
};

// De quién son las noticias: en MMA y en tenis cada luchador o tenista hace de equipo
const PEOPLE: Record<NewsSport, string> = { football: 'equipos', basket: 'equipos', mma: 'luchadores', tennis: 'jugadores' };
// El filtro de lo importante: en MMA y en tenis no hay alineaciones
const KEY_LABEL: Record<NewsSport, string> = { football: 'Bajas y alineaciones', basket: 'Bajas y alineaciones', mma: 'Bajas y dudas', tennis: 'Bajas y dudas' };

// Las de unos equipos (los de un partido o los de un día). Se renuevan cada 5 min, como se leen en el servidor. El servidor
// admite 40 equipos por petición: los de un sábado de fútbol van en varias
export function useTeamNews(sport: NewsSport, keys: string[], enabled = true) {
  const sorted = [...new Set(keys)].sort();
  const chunks: string[][] = [];
  for (let i = 0; i < sorted.length; i += 40) chunks.push(sorted.slice(i, i + 40));
  return useQueries({
    queries: chunks.map(c => ({
      queryKey: ['news', sport, ...c], enabled, staleTime: 2 * 60e3, refetchInterval: 5 * 60e3,
      queryFn: () => window.api[sport].news(c)
    })),
    combine: rs => ({
      data: rs.length && rs.every(r => r.data) ? rs.flatMap(r => r.data!) : rs.some(r => r.data) ? rs.flatMap(r => r.data ?? []) : undefined,
      isLoading: rs.some(r => r.isLoading), error: rs.find(r => r.error)?.error ?? null
    })
  });
}

// card: cada noticia en su tarjeta, con el escudo grande (ficha de baloncesto)
function NewsRow({ n, teams, card }: { n: NewsItem; teams: NewsTeam[]; card?: boolean }) {
  const mine = teams.filter(t => n.teams.includes(t.key));
  const fresh = Date.now() - +new Date(n.published) < 3 * 3600e3;
  return (
    <a href={n.url} target="_blank" rel="noopener noreferrer nofollow"
      className={card ? 'bk-lift group flex items-center gap-3.5 rounded-[14px] bg-surface px-4 py-4 sm:gap-[18px] sm:px-[22px]' : 'group flex gap-3 border-b border-zinc-800/70 px-4 py-3 last:border-0 hover:bg-zinc-900/60'}>
      <div className="flex shrink-0 flex-col gap-1 pt-0.5">
        {mine.map(t => <TeamLogo key={t.key} src={t.logo} name={t.name} size={card ? (mine.length > 1 ? 30 : 48) : 20} />)}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {fresh && <Badge tone="live">Nueva</Badge>}
          {n.tags.map(t => NEWS_TAG[t] && <Badge key={t} tone={NEWS_TAG[t].tone}>{NEWS_TAG[t].label}</Badge>)}
        </div>
        <div className={cn('leading-snug text-zinc-100 group-hover:underline', card ? 'text-base font-semibold sm:text-[18px]' : 'text-[14px] font-medium')}>{n.title}</div>
        {n.summary && <div className="line-clamp-2 text-[13px] text-zinc-400">{n.summary}</div>}
        {!!n.outs?.length && <div className="flex flex-wrap gap-1.5">{n.outs.map(o => <Badge key={o.name} tone={o.past ? 'neutral' : PLAYER_STATUS[o.status].tone}>{o.name}: {PLAYER_STATUS[o.status].label}{o.past ? ' (partido ya jugado)' : ''}</Badge>)}</div>}
        {!!n.players.length && !n.outs?.length && <div className="text-xs text-zinc-500">{n.players.join(', ')}</div>}
        <div className="flex items-center gap-1.5 text-xs text-zinc-500">
          <span>{n.source}</span><span>·</span><span title={new Date(n.published).toLocaleString('es-ES')}>{ageOf(+new Date(n.published))}</span>
          <ExternalLink size={12} className="ml-0.5 opacity-60" />
        </div>
      </div>
    </a>
  );
}

export function MatchNews({ sport, teams, cards }: { sport: NewsSport; teams: NewsTeam[]; cards?: boolean }) {
  const [only, setOnly] = useState(false);
  const q = useTeamNews(sport, teams.map(t => t.key));
  if (q.isLoading) return <Loading label="Buscando noticias…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const all = q.data ?? [];
  const key = all.filter(n => n.tags.some(t => KEY_TAGS.includes(t)));
  const list = only ? key : all;
  if (cards && list.length) return (
    <div className="flex flex-col gap-3">
      <div className="flex"><button type="button" onClick={() => setOnly(!only)} className={cn(chip(only), 'text-xs')} aria-pressed={only}>{KEY_LABEL[sport]}{key.length ? ` (${key.length})` : ''}</button></div>
      {list.map(n => <NewsRow key={n.id} n={n} teams={teams} card />)}
      <p className="px-1 text-xs text-zinc-400">Las etiquetas salen de las palabras del titular: léela antes de apostar. Sharpex no escribe estas noticias; el enlace lleva a su fuente.</p>
    </div>
  );
  return (
    <Panel title={`Noticias de los dos ${PEOPLE[sport]}`} aside={
      <button type="button" onClick={() => setOnly(!only)} className={cn(chip(only), 'text-xs')} aria-pressed={only}>
        {KEY_LABEL[sport]}{key.length ? ` (${key.length})` : ''}
      </button>
    }>
      {!list.length
        ? <Empty>{only ? (sport === 'mma' || sport === 'tennis' ? 'Ninguna noticia de bajas ni dudas.' : 'Ninguna noticia de bajas, dudas ni alineaciones.') : `Todavía no hay noticias de estos ${PEOPLE[sport]}.`} Se leen cada pocos minutos de {SOURCES[sport]}.</Empty>
        : list.map(n => <NewsRow key={n.id} n={n} teams={teams} />)}
      <div className="border-t border-zinc-800/70 px-4 py-2 text-[11px] text-zinc-600">
        Las etiquetas salen de las palabras del titular: léela antes de apostar. Sharpex no escribe estas noticias; el enlace lleva a su fuente.
      </div>
    </Panel>
  );
}

// Bajo una recomendación: la noticia que puede cambiarla (la que dice cómo está su jugador, si la hay). «Basada en la noticia»
// cuando la ha cambiado (le ha bajado la fiabilidad, newsRisk); si no, es sólo para leer
export function NewsHint({ k, className }: { k: KeyNews | null; className?: string }) {
  if (!k) return null;
  const based = newsRisk(k);
  const what = k.status && k.name ? `${k.name}: ${PLAYER_STATUS[k.status].label}` : null;
  return (
    <a href={k.top.url} target="_blank" rel="noopener noreferrer nofollow" onClick={e => e.stopPropagation()}
      title={`${k.top.source} · ${new Date(k.top.published).toLocaleString('es-ES')}`}
      className={cn('flex min-w-0 items-start gap-1.5 text-xs hover:underline', based ? 'text-amber-300' : 'text-zinc-400', className)}>
      <Newspaper size={13} className="mt-0.5 shrink-0" />
      <span className="min-w-0">
        <span className="font-medium">{based ? 'Basada en la noticia' : k.player ? 'Noticia del jugador' : 'Noticia del equipo'}</span>
        {what ? <> ({what})</> : k.top.tags.length > 0 && <> ({k.top.tags.map(t => NEWS_TAG[t]?.label.toLowerCase()).filter(Boolean).join(', ')})</>}: {k.top.title}
        <span className="text-zinc-500"> · {k.top.source}, {ageOf(+new Date(k.top.published))}{based ? ` · fiabilidad −${NEWS_PENALTY}` : ''}{k.n > 1 ? ` · ${k.n - 1} más en Noticias` : ''}</span>
      </span>
    </a>
  );
}

// El apartado Noticias y bajas de cada deporte (tercer botón junto a Partidos y Recomendaciones). Arriba, «Vuelven»: quién vuelve hoy
// de una lesión o sanción, de todos los partidos del día (antes sólo salía dentro de las recomendaciones de baloncesto, y sólo si
// tenía una línea con valor: nadie lo encontraba). Sale de dos sitios: los partidos de cada jugador (backs: en baloncesto, el que
// se ha perdido 3 o más partidos de su equipo y las casas ya le ponen líneas) y las noticias que dicen que vuelve (backsFromNews).
// Debajo, cada partido con quién vuelve, sus bajas (con la foto del jugador, en el baloncesto) y las noticias de sus dos equipos
export interface DayBack { name: string; team: string; why: string; photo?: string | null; url?: string }
export interface NewsDayGame { id: string; title: string; when: string; teams: NewsTeam[]; outs?: { name: string; team: string; status: string; detail: string; photo: string | null }[]; backs?: DayBack[] }
const sameName = (a: string, b: string) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x === y || x.split(' ').at(-1) === y.split(' ').at(-1) && (x.includes(y.split(' ')[0]) || y.includes(x.split(' ')[0])); };

function BackChip({ b }: { b: DayBack }) {
  const body = <>
    <PickAvatar photo={b.photo ?? null} name={b.name} />
    <span className="min-w-0"><span className="block text-[13px] font-medium text-zinc-100">{b.name}</span><span className="line-clamp-2 text-[11px] text-emerald-400">{b.why}{b.team ? ` · ${b.team}` : ''}</span></span>
  </>;
  const cls = 'ui-persona flex max-w-full items-center gap-2 rounded-lg bg-zinc-900 py-1 pl-1 pr-2.5 ring-1 ring-inset ring-emerald-500/30';
  return b.url ? <a href={b.url} target="_blank" rel="noopener noreferrer nofollow" className={cn(cls, 'hover:bg-zinc-800')}>{body}</a> : <span className={cls}>{body}</span>;
}

// head: la cabecera de cada partido, si el deporte tiene la suya (la de baloncesto, con los colores de los equipos); cards: cada noticia en su tarjeta
export function NewsDay({ sport, games, backsLoading, head, cards }: { sport: NewsSport; games: NewsDayGame[]; backsLoading?: boolean; head?: (id: string) => ReactNode; cards?: boolean }) {
  const news = useTeamNews(sport, games.flatMap(g => g.teams.map(t => t.key)), games.length > 0);
  const [now] = useState(() => Date.now());
  if (!games.length) return <p className="text-[13px] text-zinc-400">No hay {sport === 'mma' ? 'combates' : 'partidos'} este día.</p>;
  // Los de los partidos de cada jugador primero (dicen tras cuántos partidos); los de las noticias, si no están ya
  const backsOf = (g: NewsDayGame): DayBack[] => {
    const own = g.backs ?? [];
    const fromNews = backsFromNews(news.data ?? [], g.teams.map(t => t.key), now)
      .filter(b => !own.some(o => sameName(o.name, b.name)))
      .map(b => ({ name: b.name, team: g.teams.find(t => t.key === b.team)?.name ?? '', why: `según ${b.source}: ${b.title}`, url: b.url }));
    return [...own, ...fromNews];
  };
  // Las bajas del parte (ESPN, en la NBA) y, de quien no esté ya, las que dan las noticias: en fútbol y MMA son las únicas
  const outsOf = (g: NewsDayGame): NonNullable<NewsDayGame['outs']> => {
    const own = g.outs ?? [];
    const fromNews = outsFromNews(news.data ?? [], g.teams.map(t => t.key), now)
      .filter(b => !own.some(o => sameName(o.name, b.name)))
      .map(b => ({ name: b.name, team: g.teams.find(t => t.key === b.team)?.name ?? '', status: PLAYER_STATUS[b.status].label, detail: `${b.source}: ${b.title}`, photo: null }));
    return [...own, ...fromNews];
  };
  const day = games.map(g => ({ g, backs: backsOf(g), outs: outsOf(g) }));
  const total = day.reduce((t, x) => t + x.backs.length, 0);
  const who = sport === 'mma' ? 'luchador' : 'jugador';
  return (
    <div className="flex flex-col gap-5">
      <Panel title={<span className="inline-flex items-center gap-2"><UserCheck size={16} className="text-emerald-400" />Vuelven</span>} aside={total ? <span className="tnum text-zinc-400">{total}</span> : undefined}>
        {total ? (
          <div className="flex flex-col divide-y divide-zinc-800/70">
            {day.filter(x => x.backs.length).map(({ g, backs }) => (
              <div key={g.id} className="flex flex-col gap-2 px-4 py-3">
                <a href={`#noticias-${g.id}`} className="text-xs text-zinc-400 hover:text-zinc-100">{g.title} · {g.when}</a>
                <div className="flex flex-wrap gap-2">{backs.map(b => <BackChip key={b.name} b={b} />)}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-4 py-3 text-[13px] text-zinc-400">
            {backsLoading || news.isLoading ? 'Buscando quién vuelve…' : `Ningún ${who} de estos ${sport === 'mma' ? 'combates' : 'partidos'} vuelve de una lesión o sanción, según ${sport === 'basket' ? 'sus partidos y ' : ''}las noticias.`}
          </p>
        )}
        <p className="border-t border-zinc-800/70 px-4 py-2 text-[11px] text-zinc-500">
          {sport === 'basket' ? 'Vuelve quien se ha perdido 3 partidos o más de su equipo y ya tiene líneas en las casas, o quien una noticia de los últimos días da por recuperado. ' : 'Quien una noticia de los últimos días da por recuperado o con la sanción cumplida. '}
          En su primer partido suelen jugar menos minutos: compruébalo antes de apostar.
        </p>
      </Panel>
      {day.map(({ g, backs, outs }) => (
        <section key={g.id} id={`noticias-${g.id}`} className="flex scroll-mt-24 flex-col gap-2">
          {head ? head(g.id) : <div className="flex items-baseline justify-between gap-3"><h3 className="text-[15px] font-semibold text-zinc-50">{g.title}</h3><span className="shrink-0 text-xs text-zinc-500">{g.when}</span></div>}
          {!!backs.length && (
            <div className="flex flex-col gap-1.5">
              <div className="ui-persona-t text-[11px] font-medium text-emerald-400">Vuelven</div>
              <div className="flex flex-wrap gap-2">{backs.map(b => <BackChip key={b.name} b={b} />)}</div>
            </div>
          )}
          {!!outs.length && (
            <div className="flex flex-col gap-1.5">
              <div className="ui-persona-t text-[11px] font-medium text-rose-300">Bajas</div>
              <div className="flex flex-wrap gap-2">
                {outs.map(o => (
                  <span key={o.name} title={o.detail} className="ui-persona flex items-center gap-2 rounded-lg bg-zinc-900 py-1 pl-1 pr-2.5 ring-1 ring-inset ring-zinc-800">
                    <PickAvatar photo={o.photo} name={o.name} />
                    <span className="min-w-0"><span className="block text-[13px] font-medium text-zinc-100">{o.name}</span><span className="block text-[11px] text-rose-300">{o.status}{o.team ? ` · ${o.team}` : ''}</span></span>
                  </span>
                ))}
              </div>
            </div>
          )}
          <MatchNews sport={sport} teams={g.teams} cards={cards} />
        </section>
      ))}
    </div>
  );
}

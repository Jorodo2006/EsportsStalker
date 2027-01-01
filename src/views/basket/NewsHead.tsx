// La cabecera de cada partido en Noticias de baloncesto: el marcador en pequeño (moderno.css), con los colores de los dos equipos fundidos,
// sus escudos y la hora o, si ya ha empezado, los puntos. Los colores, los de la lista y la ficha (lib/basket-colors.ts)
import { useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { teamLabel, teamName } from '@/lib/basket-list';
import { esTime, tipOf } from '@/lib/basket-names';
import { crestBox } from '@/lib/crest-box';
import type { GameColor } from '@/lib/basket-colors';
import { sized } from '@/lib/img';
import type { BasketGame, BasketLeagueId, BasketSide } from '@/lib/types';
import { Crest, Logo } from './shared';
import './moderno.css';

export function NewsHead({ game: g, colors }: { game: BasketGame; colors: { a: GameColor; b: GameColor } }) {
  // De fondo, el escudo de cada uno, entero y a un lado; sobre negro o gris se suma en claro, como en el marcador
  const giant = (t: BasketSide, c: GameColor, side: 'l' | 'r') => {
    const box = crestBox(g.league, t.id);
    return <span className={cn('bk-nh-gig', side, c.neutral && 'claro')} style={{ aspectRatio: box.ratio, opacity: box.opacity } as CSSProperties}><span><Logo team={t} px={120} ghost lazy style={box.img} /></span></span>;
  };
  const team = (t: BasketSide, side: 'l' | 'r') => (
    <span className={cn('bk-nh-eq', side)}>
      <span className="bk-nh-esc"><Crest game={g} team={t} px={48} lazy zoom={crestBox(g.league, t.id).zoom} /></span>
      <span className="bk-nh-nom">{teamLabel(g, t)}</span>
    </span>
  );
  const middle = g.state === 'pre' || g.away.score == null ? esTime(tipOf(g)) : `${g.away.score}-${g.home.score}`;
  return (
    <div className="bk-nh-caja">
      <h3 className="bk-nh" style={{ background: colors.b.bg }} aria-label={`${teamLabel(g, g.away)} contra ${teamLabel(g, g.home)}, ${middle}`}>
        <span aria-hidden className="bk-nh-fondo">
          <span className="bk-nh-lado" style={{ background: colors.a.bg }} />
          {giant(g.away, colors.a, 'l')}{giant(g.home, colors.b, 'r')}
        </span>
        {team(g.away, 'l')}
        <span className="bk-nh-hora">{middle}</span>
        {team(g.home, 'r')}
      </h3>
    </div>
  );
}

// La de la plantilla de un equipo (Jugadores, y en la ficha Plantillas y Estadísticas): su color, su escudo entero de fondo, el nombre (o title)
// con sub debajo y, al lado, aside (si es local o visitante)
export function TeamHead({ game: g, team: t, color, title, sub, aside }: { game: Pick<BasketGame, 'league'>; team: BasketSide; color: GameColor; title?: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  const box = crestBox(g.league, t.id);
  return (
    <div className="bk-nh-caja">
      <div className="bk-th" style={{ background: color.bg }}>
        <span aria-hidden className="bk-nh-fondo">
          <span className={cn('bk-nh-gig r', color.neutral && 'claro')} style={{ aspectRatio: box.ratio, opacity: box.opacity } as CSSProperties}><span><Logo team={t} px={120} ghost lazy style={box.img} /></span></span>
        </span>
        <span className="bk-nh-eq">
          <span className="bk-nh-esc"><Crest game={g} team={t} px={48} lazy zoom={box.zoom} /></span>
          <span className="bk-th-txt"><span className="bk-nh-nom">{title ?? teamName(g.league, t)}</span>{sub && <span className="bk-th-sub">{sub}</span>}</span>
        </span>
        {aside && <span className="bk-th-lado">{aside}</span>}
      </div>
    </div>
  );
}

export interface HeroStat { label: string; value: ReactNode; sub?: ReactNode; title?: string }
// La de la ficha de un equipo y la del análisis de un jugador: como TeamHead, más alta. Con face, la foto del jugador, recortada y apoyada
// en la franja de las cifras (stats, más oscura); sin ella, el escudo. badge va junto al nombre y aside, a la derecha (la forma del equipo)
export function HeroHead({ league, team: t, color, face, title, badge, sub, aside, stats }: {
  league: BasketLeagueId; team: BasketSide; color: GameColor; face?: string; title: ReactNode; badge?: ReactNode; sub?: ReactNode; aside?: ReactNode; stats?: HeroStat[];
}) {
  const box = crestBox(league, t.id), [noFace, setNoFace] = useState(false), photo = !!face && !noFace;
  return (
    <div className="bk-nh-caja">
      <section className="bk-hero" style={{ background: color.bg }}>
        <span aria-hidden className="bk-nh-fondo">
          <span className={cn('bk-nh-gig r', color.neutral && 'claro')} style={{ aspectRatio: box.ratio, opacity: box.opacity } as CSSProperties}><span><Logo team={t} px={200} ghost style={box.img} /></span></span>
        </span>
        <div className={cn('bk-hero-top', photo && 'con-cara')}>
          {photo ? <img className="bk-hero-cara" src={sized(face, 120)} alt="" decoding="async" onError={() => setNoFace(true)} />
            : <span className="bk-hero-esc"><Crest game={{ league }} team={t} px={72} zoom={box.zoom} /></span>}
          <div className="bk-hero-txt">
            <h2 className="bk-hero-nom"><span>{title}</span>{badge}</h2>
            {sub && <div className="bk-hero-sub">{sub}</div>}
          </div>
          {aside && <div className="bk-hero-lado">{aside}</div>}
        </div>
        {!!stats?.length && (
          <div className="bk-hero-pie" style={{ '--n': stats.length, '--n-sm': stats.length > 5 ? 3 : stats.length } as CSSProperties}>
            {stats.map(s => <div key={s.label} className="bk-hero-dato" title={s.title}><small>{s.label}</small><b>{s.value}</b>{s.sub != null && s.sub !== '' && <small>{s.sub}</small>}</div>)}
          </div>
        )}
      </section>
    </div>
  );
}

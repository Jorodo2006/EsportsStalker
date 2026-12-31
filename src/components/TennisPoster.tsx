// El cartel de un partido de tenis (tenis.css): la pista vista desde arriba, del color de su superficie (dura, tierra o hierba; sin saberla, gris),
// con la red en medio y cada jugador en su campo, frente a frente. En la cápsula de la red, la hora o los sets; en la franja de abajo, la bandera,
// el apellido, el puesto y los juegos de cada set. Una sola pieza para la columna del partido elegido y, con big, la cabecera de la ficha. Se
// adapta a su caja (consultas de contenedor), no a la pantalla. Las fotos son de fuentes distintas (ESPN, SofaScore, subidas a mano): por eso
// van en un círculo oscuro, como en la tarjeta de Telegram, y no recortadas como en MMA. Sin foto, las iniciales; los dobles, las banderas de la pareja
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { sized } from '@/lib/img';
import { initialsOf } from '@/lib/initials';
import type { TennisMatch, TennisPlayer, TennisSurface } from '@/lib/types';
import type { TennisPhotoOf } from './TennisList';
import './tenis.css';

type Side = 'a' | 'b';
const SUELO: Record<TennisSurface, string> = { Hard: 'tc-dura', Clay: 'tc-tierra', Grass: 'tc-hierba' };
const setsWon = (p: TennisPlayer) => p.setWins.filter(Boolean).length;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');

// El apellido: el nombre corto sin las iniciales («C. Alcaraz» → «Alcaraz»). Las parejas, sus dos apellidos
export const surnameOf = (p: TennisPlayer) => (p.players ? p.short : p.short?.replace(/^(?:\p{Lu}\.[\s-]*)+/u, '').trim() || p.name.split(' ').pop() || p.name);
const givenOf = (p: TennisPlayer) => { const s = surnameOf(p); return p.name.endsWith(s) ? p.name.slice(0, -s.length).trim() : ''; };

// Lo que va en la cápsula: antes, la hora y el día; después, los sets y cómo acabó; en juego, los sets y los puntos del juego
export function posterCap(m: TennisMatch): { big: string; sub: string } {
  if (m.state === 'pre') return { big: hhmm(m.date), sub: shortDay(m.date) };
  const sets = `${setsWon(m.a)} – ${setsWon(m.b)}`;
  if (m.state === 'post') return { big: sets, sub: m.status && m.status !== 'Final' ? m.status : 'Final' };
  const pts = m.points;
  return { big: sets, sub: pts ? `${pts.tiebreak ? 'Tie-break ' : ''}${pts.a}-${pts.b}` : m.status || 'En juego' };
}

function Cara({ m, p, k, photoOf, lose, lazy }: { m: TennisMatch; p: TennisPlayer; k: Side; photoOf: TennisPhotoOf; lose: boolean; lazy?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (p.players) {
    return <span className={cn('tc-cara pareja', k, lose && 'pierde')}>{p.players.map((x, i) => (x.flag ? <img key={i} src={sized(x.flag, 40)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" /> : <i key={i}>{initialsOf(x.name)}</i>))}</span>;
  }
  const src = photoOf({ tour: m.tour, name: p.name, id: p.id });
  return (
    <span className={cn('tc-cara', k, lose && 'pierde')}>
      {src && !broken ? <img src={sized(src, 160)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" onError={() => setBroken(true)} /> : <i>{initialsOf(p.name)}</i>}
    </span>
  );
}

// top: el torneo y la ronda (arriba a la izquierda); badge: el circuito (arriba a la derecha); corner: lo que va junto a cada cara (la estrella de
// favoritos; en la franja no cabía con los juegos de cada set)
export function TennisPoster({ m, surface, photoOf, top, badge, corner, big, lazy, className }: {
  m: TennisMatch; surface: TennisSurface | null; photoOf: TennisPhotoOf; top?: ReactNode; badge?: ReactNode; corner?: (side: Side) => ReactNode;
  big?: boolean; lazy?: boolean; className?: string;
}) {
  const cap = posterCap(m), live = m.state === 'in', post = m.state === 'post';
  const won: Side | null = post ? (m.a.winner ? 'a' : m.b.winner ? 'b' : null) : null;
  const lost = (k: Side) => !!won && won !== k;
  const n = Math.max(m.a.sets.length, m.b.sets.length), pts = live ? m.points ?? null : null;
  const side = (k: Side) => {
    const p = m[k], o = m[k === 'a' ? 'b' : 'a'];
    const small = p.players ? '' : [givenOf(p), p.rank ? `n.º ${p.rank}` : '', p.seed ? `(${p.seed})` : ''].filter(Boolean).join(' · ');
    return (
      <span className={cn('tc-lado', k, lost(k) && 'pierde')}>
        {!p.players && p.flag && <img className="tc-band" src={sized(p.flag, 24)} alt="" loading={lazy ? 'lazy' : undefined} decoding="async" />}
        <span className="tc-nom"><b className={cn(p.players && 'pareja')} title={p.name}>{surnameOf(p)}</b>{small && <small>{small}</small>}</span>
        {pts?.server === k && <i className="tc-saca" title="Saca" aria-label="Saca" />}
        {n > 0 && (
          <span className="tc-juegos" aria-label={`Juegos: ${p.sets.join(', ')}`}>
            {Array.from({ length: n }, (_, i) => (
              <span key={i} className={cn(p.setWins[i] && 'gana', o.setWins[i] && 'pierde', live && i === n - 1 && 'ahora')}>
                {p.sets[i] ?? ''}{p.tiebreaks[i] != null && <sup>{p.tiebreaks[i]}</sup>}
              </span>
            ))}
          </span>
        )}
        {won === k && <span className="tc-gana">Gana</span>}
      </span>
    );
  };
  return (
    <span className={cn('tc', surface ? SUELO[surface] : 'tc-nada', big && 'tc-big', className)}>
      <span className="tc-caja">
        <span className="tc-campo">
          <svg className="tc-pista" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <rect className="tc-suelo" x="5" y="9" width="90" height="82" />
            <g className="tc-lineas">
              <rect x="5" y="9" width="90" height="82" />
              <line x1="5" y1="19.25" x2="95" y2="19.25" /><line x1="5" y1="80.75" x2="95" y2="80.75" />
              <line x1="25.8" y1="19.25" x2="25.8" y2="80.75" /><line x1="74.2" y1="19.25" x2="74.2" y2="80.75" />
              <line x1="25.8" y1="50" x2="74.2" y2="50" />
              <line x1="5" y1="50" x2="6.4" y2="50" /><line x1="93.6" y1="50" x2="95" y2="50" />
            </g>
            <line className="tc-sombra" x1="50.6" y1="4" x2="50.6" y2="96" />
            <line className="tc-red" x1="50" y1="4" x2="50" y2="96" />
          </svg>
          <Cara m={m} p={m.a} k="a" photoOf={photoOf} lose={lost('a')} lazy={lazy} />
          <Cara m={m} p={m.b} k="b" photoOf={photoOf} lose={lost('b')} lazy={lazy} />
          {corner && (['a', 'b'] as const).map(k => { const c = corner(k); return c ? <span key={k} className={cn('tc-fav', k)}>{c}</span> : null; })}
          {(top || badge) && <span className="tc-arriba"><span className="tc-ev">{top}</span>{badge && <span className="tc-circ">{badge}</span>}</span>}
          <span className="tc-mz">
            <span className="tc-cap">
              {live && <i className="tc-roja" />}
              <span className={cn('tc-cl', /\d/.test(cap.big) ? 'nu' : 'tx')}>{cap.big}</span>
              {cap.sub && <span className="tc-sub">{cap.sub}</span>}
            </span>
          </span>
        </span>
        <span className="tc-pie">{side('a')}{side('b')}</span>
      </span>
    </span>
  );
}

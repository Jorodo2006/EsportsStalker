// Las tarjetas de esports con el tema de su juego (esports-card.css): la cabecera de cada liga y, debajo, cada serie en su tarjeta, con los escudos
// frente a frente, el escudo de cada equipo en grande y apagado de fondo y, en medio, la hora o cómo va la serie. No tenemos los colores de los
// equipos (las imágenes de lolesports no se dejan leer desde el navegador): el color de cada mitad lo pone su escudo de fondo y el del juego va en
// la cabecera y la diagonal. La de la lista y la cabecera de la ficha (sheet) son la misma pieza
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn, fmtTime } from '@/lib/format';
import { sized } from '@/lib/img';
import type { EsportGame, MatchEvent, MatchTeam } from '@/lib/types';
import { FitName } from './sport';
import './esports-card.css';

const THEME: Record<EsportGame, string> = { lol: 'ec-lol', cs2: 'ec-cs2', valorant: 'ec-val', dota2: 'ec-dota' };
export const esTag = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '').replace(/^./, c => c.toUpperCase());

// Una imagen que, si no carga reducida, prueba la original y, si tampoco, deja su sitio a lo que se le pase (las iniciales)
function Img({ src, px, className, lazy, fallback = null }: { src?: string; px: number; className?: string; lazy?: boolean; fallback?: ReactNode }) {
  const [failed, setFailed] = useState<string[]>([]);
  const url = [sized(src, px), src].find(u => u && !failed.includes(u));
  if (!url) return <>{fallback}</>;
  return <img src={url} alt="" className={className} loading={lazy ? 'lazy' : undefined} decoding="async" onError={() => setFailed(l => [...l, url])} />;
}

// La liga con sus partidos debajo. sub: la fase y cuántos hay; tag: el día. onToggle: se pliega
export function EsportsLeague({ game, name, logo, sub, tag, id, open = true, onToggle, children }: {
  game: EsportGame; name: string; logo?: string; sub?: ReactNode; tag: string; id?: string; open?: boolean; onToggle?: () => void; children: ReactNode;
}) {
  return (
    <section id={id} className={cn('ec scroll-mt-4', THEME[game])}>
      <header className="ec-hd">
        <Img src={logo} px={64} className="ec-hd-logo" fallback={<span className="ec-hd-ini" aria-hidden>{name.slice(0, 2).toUpperCase()}</span>} />
        <h2><span>{name}</span>{sub && <small>{sub}</small>}</h2>
        <span className="ec-tag">{tag}</span>
        {onToggle && <><span aria-hidden className="ec-fl"><ChevronDown size={18} className={cn('transition-transform', !open && '-rotate-90')} /></span><button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${name}, ${tag}`} /></>}
      </header>
      {open && children}
    </section>
  );
}

export const esState = (m: MatchEvent) => (m.state === 'inProgress' ? 'in' : m.state === 'completed' ? 'post' : 'pre');
// Lo que dice la caja del centro: la hora o cómo va, y la serie («Bo5»: «al mejor de 5» no cabía entre los dos números en el móvil)
export function esBox(m: MatchEvent) {
  const st = esState(m), bo = m.bestOf ? `Bo${m.bestOf}` : '';
  if (st === 'pre') return { big: fmtTime(m.startTime), sub: bo };
  return { big: st === 'in' ? 'En juego' : 'Final', sub: bo };
}

// La tarjeta. game: el tema (sólo hace falta fuera de una liga, en la ficha). top: la liga y la fase, arriba (la ficha); star: la estrella de favorito
// de cada equipo (la ficha); eager: los escudos de la primera pantalla, enseguida
export function EsportsBoard({ m, game, sheet, top, star, eager }: {
  m: MatchEvent; game?: EsportGame; sheet?: boolean; top?: ReactNode; star?: (t: MatchTeam) => ReactNode; eager?: boolean;
}) {
  const st = esState(m), [a, b] = m.teams, box = esBox(m), scored = st !== 'pre';
  const side = (t: MatchTeam, pos: 'l' | 'r') => {
    const lose = st === 'post' && t.outcome === 'loss';
    return (
      <div>
        <div className={cn('ec-eq', pos, lose && 'pierde')}>
          <span className="ec-logo"><Img src={t.image} px={sheet ? 192 : 112} lazy={!eager} fallback={<i aria-hidden>{(t.code || t.name).slice(0, 3).toUpperCase()}</i>} /></span>
          <FitName name={t.name} alt={t.code || undefined} className="ec-nom block" />
          {star && <span className="ec-fav">{star(t)}</span>}
        </div>
        {scored && <div className={cn('ec-num', pos, lose && 'pierde')}>{t.wins ?? 0}</div>}
      </div>
    );
  };
  return (
    <div className={cn('ec-pt', game && THEME[game], sheet ? 'ec-big' : 'ec-mini', !scored && 'ec-solo')}>
      <div className="ec-mt"><Img src={a.image} px={320} className="ec-gig l" lazy={!eager} /></div>
      <div className="ec-mt r"><Img src={b.image} px={320} className="ec-gig r" lazy={!eager} /></div>
      <i aria-hidden className="ec-fr f1" /><i aria-hidden className="ec-fr f2" /><i aria-hidden className="ec-fr f3" />
      {top && <div className="ec-arriba">{top}</div>}
      {side(a, 'l')}{side(b, 'r')}
      <div className="ec-cz">
        <div className={cn('ec-caja', st === 'in' && 'vivo', !/\d/.test(box.big) && 'tx')}><b>{box.big}</b>{box.sub && <span>{box.sub}</span>}</div>
      </div>
    </div>
  );
}

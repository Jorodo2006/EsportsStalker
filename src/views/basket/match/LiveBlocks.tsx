// Lo que cuenta el boxscore de un partido en juego o terminado: quién tira del partido, cómo tiran, el partido en números y de dónde salen
// los puntos. Si la liga no da un dato, su bloque no sale. Medidas y movimiento, en blocks.css
import { useState, type ReactNode } from 'react';
import { teamLabel } from '@/lib/basket-list';
import { alsoOf, duelsOf, leadersOf, shotsOf, madeOf, sourcesOf } from '@/lib/basket-live';
import { cn } from '@/lib/format';
import { sized } from '@/lib/img';
import { reducedMotion } from '@/lib/score-fx';
import { useBasketPhotos } from '@/components/Faces';
import { initialsOf } from '@/components/PickParts';
import type { BasketGame, BoxTeam } from '@/lib/types';
import { Reveal } from '../shared';
import { Late, Logo, LogoTile, type Colors } from './parts';
import './blocks.css';

const K = ['a', 'b'] as const;
type Player = BoxTeam['players'][number];
type Props = { game: BasketGame; teams: [BoxTeam, BoxTeam]; colors: Colors; block: (title: string, children: ReactNode) => ReactNode };
const BEST = '#ffffff', REST = '#a9a9b4';
const at = (s: number) => ({ animationDelay: `${s.toFixed(2)}s` });

export function LiveBlocks({ onPlayer, late, ...p }: Omit<Props, 'block'> & { late: number | null; onPlayer: (team: BoxTeam, p: Player) => void }) {
  const [play] = useState(() => !reducedMotion());
  const block: Props['block'] = (title, children) => <Reveal play={play} aria-label={title}><div className="bl-tit"><h2>{title}</h2><Late at={late} /></div>{children}</Reveal>;
  return <div className="bl my-2"><Leaders {...p} block={block} onPlayer={onPlayer} /><Shooting {...p} block={block} /><Numbers {...p} block={block} /><Points {...p} block={block} /></div>;
}

function Leaders({ game, teams, colors, block, onPlayer }: Props & { onPlayer: (team: BoxTeam, p: Player) => void }) {
  const photoOf = useBasketPhotos(teams.map(t => ({ league: game.league, id: t.id })));
  const list = teams.flatMap((t, i) => leadersOf(t).map(p => ({ p, t, side: i ? game.home : game.away, color: colors[K[i]].bar, part: t.totals.pts ? Math.round((p.pts / t.totals.pts) * 100) : null })));
  if (!list.length) return null;
  return block(game.state === 'post' ? 'Los que tiraron del partido' : 'Los que tiran del partido', (
    <div className="bl-jgs">{list.map(({ p, t, side, color, part }, i) => (
      <button key={`${t.side}${p.id || p.name}`} type="button" onClick={() => onPlayer(t, p)} aria-label={`${p.name}, ${p.pts} puntos${part == null ? '' : `, ${part} % de los de su equipo`}. Ver su partido`}
        className="bl-pn bl-jg" style={{ background: `linear-gradient(120deg, ${color}1f, transparent 55%), var(--color-surface)` }}>
        <span className="bl-ft"><Face src={photoOf(game.league, p)?.photo} name={p.name} /><span className="bl-mi"><Logo team={side} px={26} /></span></span>
        <span className={cn('bl-jn', p.name.split(/[\s-]/).some(w => w.length > 9) && 'largo')} title={p.name}>{p.name}</span>
        <span className="bl-js"><span><b>{p.pts}</b>PTS</span>{alsoOf(p).map(x => <span key={x.label}><b>{x.value}</b>{x.label}</span>)}</span>
        {part != null && <span className="bl-jb"><span className="bl-br"><i className="bk-sx" style={{ width: `${part}%`, background: color, ...at(0.1 + i * 0.08) }} /></span>{part} % del equipo</span>}
      </button>
    ))}</div>
  ));
}
function Face({ src, name }: { src?: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  return <span className="bl-ci">{src && !broken ? <img src={sized(src, 96)} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} /> : initialsOf(name)}</span>;
}

function Shooting({ game, teams, colors, block }: Props) {
  const groups = ([['Tiros de campo', 'fg'], ['Triples', 'fg3'], ['Tiros libres', 'ft']] as const).map(([label, k]) => ({ label, rows: teams.map(t => shotsOf(t.totals[k])) })).filter(g => g.rows.every(r => r));
  // Recién empezado, los tres con «0 de 0»: si no, el panel cambiaba de forma con el primer triple
  if (!groups.some(g => g.rows.some(r => r!.att > 0))) return null;
  return block(game.state === 'post' ? 'Cómo tiraron' : 'Cómo están tirando', (
    <div className="bl-pn bl-tcs">{groups.map((g, n) => {
      const pct = g.rows.map(r => (r!.att ? Math.round((r!.made / r!.att) * 100) : null)), best = Math.max(...pct.map(p => p ?? -1));
      return (
        <div key={g.label} className="bl-tc">
          <h3>{g.label}</h3>
          {g.rows.map((r, i) => {
            const team = i ? game.home : game.away, p = pct[i];
            return (
              <div key={K[i]} role="img" aria-label={`${teamLabel(game, team)}: ${r!.made} de ${r!.att}${p == null ? '' : `, ${p} %`}`} className="bl-tr">
                <LogoTile team={team} className="h-[26px] w-[26px] rounded-[7px]" />
                <b style={{ color: p != null && p === best ? BEST : REST }}>{p == null ? '–' : `${p} %`}</b>
                <span className="bl-br gd"><i className="bk-sx" style={{ width: `${p ?? 0}%`, background: colors[K[i]].bar, ...at(0.1 + n * 0.1 + i * 0.08) }} /></span>
                <span>{r!.made} de {r!.att}</span>
              </div>
            );
          })}
        </div>
      );
    })}</div>
  ));
}

// Cada barra se reparte entre los dos; el que pierde, apagado
function Numbers({ game, teams, colors, block }: Props) {
  return block('El partido en números', (
    <div className="bl-dus">{duelsOf(teams[0], teams[1]).map((r, n) => (
      <div key={r.label} role="img" aria-label={`${r.label}: ${teamLabel(game, game.away)} ${r.a}, ${teamLabel(game, game.home)} ${r.b}`} className="bl-pn bl-du">
        <h3>{r.label}</h3>
        <div className="bl-dn">{K.map(k => <b key={k} style={{ color: !r.win || r.win === k ? BEST : REST }}>{r[k]}</b>)}</div>
        <div className={cn('bl-db', !(r.a + r.b) && 'cero')} style={{ gap: r.a && r.b ? 4 : 0 }}>
          {K.map(k => <i key={k} className="bk-sx" style={{ flexGrow: r[k], background: colors[k].bar, opacity: !r.win || r.win === k ? 1 : 0.5, ...at(0.1 + n * 0.06) }} />)}
        </div>
      </div>
    ))}</div>
  ));
}

const TONE = [1, 0.72, 0.48];
function Points({ game, teams, colors, block }: Props) {
  const rows = teams.map(sourcesOf);
  // Si no cuadran con el marcador del boxscore, el bloque no sale
  if (rows.some(r => !r)) return null;
  return block('De dónde salen los puntos', (
    <div className="bl-pn bl-pts">{rows.map((r, i) => {
      const parts = (['two', 'three', 'free'] as const).map((k, j) => ({ k, j, v: r![k], ...madeOf(k, r![k]) })).filter(p => p.v > 0), t = i ? game.home : game.away;
      return (
        <div key={K[i]} className="bl-pr">
          <LogoTile team={t} className="h-9 w-9 rounded-[9px]" />
          <div role="img" aria-label={`${teamLabel(game, t)}: ${parts.map(p => p.say).join(', ')}`} className="bl-pb">
            {parts.map(({ k, j, v, pts, made }) => <div key={k} style={{ flexGrow: v }}><i className="bk-sx" style={{ background: colors[K[i]].bar, opacity: TONE[j], ...at(0.1 + i * 0.1 + j * 0.08) }} /><b>{pts}</b><span>{made}</span></div>)}
          </div>
        </div>
      );
    })}</div>
  ));
}

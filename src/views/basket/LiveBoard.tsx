// El marcador de un partido: la cabecera de la ficha antes, durante y después, y (compact) todas las tarjetas de la lista. Los colores de los dos
// se funden en el centro, con la mezcla un poco hacia quien gana. Al anotar, una vez: la luz del equipo, la cifra que entra y «+3». Los
// estilos, en board.css
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/format';
import { teamLabel, teamName } from '@/lib/basket-list';
import { LEAGUE_NAME, esTime, tipOf } from '@/lib/basket-names';
import { capOf, leanOf, type Clock, type Run } from '@/lib/basket-live';
import { crestBox } from '@/lib/crest-box';
import { reducedMotion, useScoreFx } from '@/lib/score-fx';
import type { BasketGame } from '@/lib/types';
import type { GameColor } from '@/lib/basket-colors';
import type { Colors } from './match/parts';
import { Crest, Logo } from './shared';
import './board.css';

const FX: Record<string, [Keyframe[], number]> = {
  fogo: [[{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0 }], 1100],
  num: [[{ transform: 'translateY(46%)', opacity: 0 }, { transform: 'translateY(-5%)', opacity: 1, offset: 0.55 }, { transform: 'none' }], 550],
  mas: [[{ transform: 'translateY(20px)', opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1, offset: 0.7 }, { transform: 'translateY(-26px)', opacity: 0 }], 1300]
};
const LOGOS: Partial<Record<BasketGame['league'], string>> = { nba: '/ligas/nba.png', wnba: '/ligas/wnba.png', nbl: '/ligas/nbl.png' };
const solid = (c: string) => c.slice(0, 7);

// El escudo de fondo, gigante y entero, sin apagarse: se sale por el borde y roza las cifras, que van siempre encima. Sobre negro o gris se
// suma en claro: si no, lo negro del escudo sería un agujero
function Giant({ game, side, color, px, lazy }: { game: BasketGame; side: 'a' | 'b'; color: GameColor; px: number; lazy?: boolean }) {
  const team = side === 'a' ? game.away : game.home, { ratio, opacity, img } = crestBox(game.league, team.id);
  return (
    <span className={cn('mk-gig', side === 'a' ? 'l' : 'r', color.neutral && 'claro')} style={{ '--r': Math.max(0.7, ratio), aspectRatio: ratio, opacity } as CSSProperties}>
      <span><Logo team={team} px={px} ghost lazy={lazy} style={img} /></span>
    </span>
  );
}

// info: balance y puesto; pos: el puesto, que antes de empezar va en el sitio de los puntos. En la lista (compact) no va: sin puntos, el escudo y el
// nombre se agrandan y se centran en su mitad (mk-solo). big: la tarjeta destacada; eager: de las primeras, sus escudos cargan sin esperar
export function LiveBoard({ game: g, colors, a, b, clock, at, mode, run, phase, info, pos, corner, compact, big, eager, className }: {
  game: BasketGame; colors: Colors; a: number | null; b: number | null; clock: Clock; at: number; mode?: string; run?: Run | null; phase?: string;
  info?: { a: string; b: string }; pos?: { a?: number | null; b?: number | null }; corner?: (side: 'a' | 'b') => ReactNode; compact?: boolean; big?: boolean; eager?: boolean; className?: string;
}) {
  const fx = useScoreFx(a, b, at, mode), root = useRef<HTMLSpanElement>(null), pre = g.state === 'pre', cap = capOf(clock, g.state, tipOf(g));
  // Un aplazado tampoco tiene puntos. El de fondo y el de delante piden la misma imagen en la lista: una descarga por equipo
  const solo = compact && (pre || (g.state === 'post' && !!g.status && !/final/i.test(g.status))), px = compact && !big ? 160 : 250;
  useLayoutEffect(() => {
    if (!fx.n || !root.current || reducedMotion()) return;
    for (const [side, d] of [['a', fx.da], ['b', fx.db]] as const) {
      if (d <= 0) continue;
      for (const [k, [frames, duration]] of Object.entries(FX)) root.current.querySelector(`[data-fx="${side}-${k}"]`)?.animate(frames, { duration, easing: 'ease-out' });
    }
  }, [fx.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const { a: A, b: B } = colors;
  const team = (k: 'a' | 'b') => {
    const t = k === 'a' ? g.away : g.home, name = teamLabel(g, t);
    return (
      <span className={cn('mk-q', k === 'a' ? 'l' : 'r')}>
        <span className="mk-esc"><Crest game={g} team={t} px={compact ? px : 80} lazy={compact && !eager} zoom={crestBox(g.league, t.id).zoom} /></span>
        <span className={cn('mk-nom', name.length > 10 && 'largo')} title={name}>{name}</span>
        {!compact && <span className="mk-inf tnum">{info?.[k] || ' '}</span>}
      </span>
    );
  };
  const num = (k: 'a' | 'b') => {
    const mine = k === 'a' ? a : b, other = k === 'a' ? b : a, text = pre ? pos?.[k] ?? '' : `${mine ?? '–'}`;
    // El tamaño lo manda el más largo de los dos: 124-99 con cifras de dos tamaños parecía un fallo
    const long = pre || (a ?? 0) > 99 || (b ?? 0) > 99;
    return (
      <span className={cn('mk-num', k === 'a' ? 'l' : 'r', long && 'tr', g.state === 'post' && mode !== 'repite' && !mode?.startsWith('parado') && mine != null && other != null && mine < other && 'pierde')}>
        <b data-fx={`${k}-num`}>{text}{pre && text !== '' && <small>.º</small>}</b>
        <span data-fx={`${k}-mas`} className="mk-mas">+{k === 'a' ? fx.da : fx.db}</span>
      </span>
    );
  };
  const said = pre ? `${teamName(g.league, g.away)} contra ${teamName(g.league, g.home)}, a las ${cap.big}`
    : `${teamName(g.league, g.away)} ${a ?? 'sin marcador'}, ${teamName(g.league, g.home)} ${b ?? 'sin marcador'}. ${cap.big} ${cap.sub}`;
  return (
    <span ref={root} className={cn('mk', compact ? 'mk-comp' : 'mk-cristal mk-entra', solo && 'mk-solo', big && 'mk-big', fx.smooth && 'mk-suave', className)}>
      <span className="sr-only">{said}</span>
      <span className="mk-caja" style={{ background: B.bg }}>
        <span aria-hidden>
          <span className="mk-lado" style={{ background: A.bg, '--va': pre ? 0 : leanOf(a, b) } as CSSProperties}>
            <span className="mk-capa" style={{ background: `radial-gradient(39.2% 90% at 7.6% 112%, ${A.lights[0]}, transparent 70%), radial-gradient(29% 70% at 69% -10%, ${A.lights[1]}, transparent 72%)` }} />
          </span>
          <span className="mk-luz" style={{ background: `radial-gradient(30% 90% at 100% 110%, ${B.lights[0]}, transparent 70%), radial-gradient(26% 60% at 62% -14%, ${B.lights[1]}, transparent 72%)` }} />
          <Giant game={g} side="a" color={A} px={px} lazy={compact && !eager} /><Giant game={g} side="b" color={B} px={px} lazy={compact && !eager} />
          {g.state === 'in' && (['a', 'b'] as const).map(k => <span key={k} data-fx={`${k}-fogo`} className="mk-fogo" style={{ background: `radial-gradient(60% 120% at ${k === 'a' ? 22 : 78}% 50%, ${solid(colors[k].lights[1])}80, transparent 70%)` }} />)}
          {(['a', 'b'] as const).map(k => <span key={k} className={cn('mk-fj', k === 'a' ? 'l' : 'r')}>{colors[k].strip.map((c, i) => <i key={i} style={{ background: c }} />)}</span>)}
        </span>
        <span aria-hidden className="mk-red">
          {team('a')}{!solo && num('a')}
          <span className="mk-mz">
            <span className="mk-cap">
              {cap.live && <i className="mk-roja" />}
              <span className={cn('mk-cl', cap.word ? 'tx' : 'nu')}>{cap.big}</span>
              {/* La anunciada es 10 min antes que el salto inicial: en la ficha se dicen las dos, que las casas ponen la anunciada */}
              {(cap.sub || (pre && !compact && g.tip)) && <span className="mk-sub">{cap.sub || `Anunciado ${esTime(g.date)}`}</span>}
            </span>
          </span>
          {!solo && num('b')}{team('b')}
        </span>
        {!compact && <span aria-hidden className="mk-chp">{LOGOS[g.league] ? <img src={LOGOS[g.league]} alt="" /> : <b>{LEAGUE_NAME[g.league]}</b>}<span>{phase}</span></span>}
        {run && <span aria-hidden className="mk-parcial tnum">Parcial {run.pts}-0</span>}
        {corner && <>{corner('a')}{corner('b')}</>}
      </span>
    </span>
  );
}

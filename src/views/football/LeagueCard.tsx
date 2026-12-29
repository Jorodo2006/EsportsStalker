// La tarjeta de un partido de fútbol con el tema de su liga: la cabecera de la ficha (sheet) y las de la lista, más bajas, son la misma pieza. Las
// franjas del centro son un solo dibujo para todas las ligas: cambian los colores del tema (league-card.css) y los tonos de cada equipo. Al marcar,
// una vez: dos franjas de la liga cruzan la tarjeta, sale «GOL» y entra el número nuevo
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/format';
import { ownCrest, sized } from '@/lib/img';
import { sideColors } from '@/lib/football-colors';
import { boxOf, hasScore, redsOf, scorersOf } from '@/lib/football-card';
import { reducedMotion, useScoreFx } from '@/lib/score-fx';
import type { FootballEvent, FootballLeagueId, FootballMatch, FootballTeam } from '@/lib/types';
import './league-card.css';

// Las que tienen tema propio; las demás, el neutro. logo: sólo el símbolo; null, sólo el nombre (los de la Serie A y la Ligue 1 de ESPN son antiguos)
const ESPN = (id: number) => sized(`https://a.espncdn.com/i/leaguelogos/soccer/500/${id}.png`, 48) ?? null;
const THEME: Partial<Record<FootballLeagueId, { css: string; logo: string | null }>> = {
  premier: { css: 'lc-pl', logo: '/ligas/premier.png' }, laliga: { css: 'lc-ll', logo: ESPN(15) }, seriea: { css: 'lc-sa', logo: null },
  bundesliga: { css: 'lc-bl', logo: ESPN(10) }, ligue1: { css: 'lc-l1', logo: null }, champions: { css: 'lc-cl', logo: '/ligas/champions.png' }
};

// La cabecera de la liga con sus partidos debajo. sub: la fase o cuántos hay; tag: el día. onToggle: se pliega (en la lista)
export function LeagueCard({ league, name, sub, tag, id, open = true, onToggle, children }: {
  league: FootballLeagueId; name: string; sub?: ReactNode; tag: string; id?: string; open?: boolean; onToggle?: () => void; children: ReactNode;
}) {
  const t = THEME[league];
  return (
    <section id={id} className={cn('lc scroll-mt-4', t?.css ?? 'lc-base')}>
      <header className="lc-hd">
        <span aria-hidden className="lc-dib" />
        {t?.logo && <img src={t.logo} alt="" decoding="async" />}
        <h2><span className={cn(name.length > 20 && 'largo')}>{name}</span>{sub && <small>{sub}</small>}</h2>
        <span className="lc-tag">{tag}</span>
        {onToggle && <><span aria-hidden className="lc-fl"><ChevronDown size={18} className={cn(!open && '-rotate-90')} /></span><button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${name}, ${tag}`} /></>}
      </header>
      {open && children}
    </section>
  );
}

// Las franjas: cinco capas, para que entren escalonadas. Los identificadores de los degradados son de cada tarjeta: en la lista hay muchas a la vez
const STARS = Array.from({ length: 40 }, (_, i) => ({ cx: 310 + (i * 137) % 374, cy: 4 + (i * 61) % 236, r: 1 + (i % 3) * .6 }));
const L = 'var(--sa)', R = 'var(--sb)';
function Stripes() {
  const id = useId().replace(/\W/g, '');
  const p = (points: string, fill: string, opacity = 1) => <polygon key={points} points={points} fill={fill} opacity={opacity} />;
  return (
    <svg className="lc-fr" viewBox="0 0 1000 240" aria-hidden>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--f1)" /><stop offset="1" stopColor={L} stopOpacity=".55" /></linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={R} stopOpacity=".75" /><stop offset="1" stopColor={R} stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}l`} x1="1" y1="0" x2="0" y2="0"><stop offset="0" stopColor={L} stopOpacity=".8" /><stop offset="1" stopColor={L} stopOpacity="0" /></linearGradient>
      </defs>
      <g className="baja">{p('416.8,0 512.8,0 448,240 352,240', `url(#${id}l)`)}{p('542.8,0 692.8,0 628,240 478,240', `url(#${id}r)`)}</g>
      <g className="baja d1">{p('510.8,0 534.8,0 470,240 446,240', L, .55)}{p('560.8,0 582.8,0 518,240 496,240', R, .6)}{p('590.8,0 602.8,0 538,240 526,240', R, .35)}</g>
      <g className="sube d2">{p('512.8,0 558.8,0 542.2,61.5 486.9,96', `url(#${id}g)`)}{p('470.3,150 518.4,120 486,240 446,240', 'var(--f2)')}{p('542.4,46 566.4,31 510,240 490,240', 'var(--f3)', .85)}</g>
      <g className="baja d3">
        {p('553.8,0 557.8,0 493,240 489,240', 'var(--filo)')}{p('488.8,0 497.8,0 456.4,120', L)}{p('565.9,70 573.9,70 530.8,200', 'var(--f2)')}
        {p('464.9,170 446,240 436,240', 'var(--f1)', .9)}{p('545.3,150 521,240 512,240', 'var(--f1)', .9)}
      </g>
      <g className="sube d4">
        {p('364.8,0 370.8,0 329.7,130', L, .8)}{p('380.8,0 385.8,0 359.2,80', L, .6)}{p('305.1,110 270,240 262,240', L, .8)}{p('312.3,150 288,240 284,240', L, .6)}
        {p('704.8,0 711.8,0 669.7,130', R, .9)}{p('722.8,0 726.8,0 701.2,80', R, .7)}{p('644.4,120 612,240 604,240', R, .9)}{p('651.6,160 630,240 626,240', R, .6)}
      </g>
    </svg>
  );
}

// La curva va en cada tramo, no en todo el recorrido: así tapan la tarjeta antes de que salga «GOL»
const CUT = 'cubic-bezier(.65,0,.35,1)';
const FX = {
  barra: [{ transform: 'translateX(-130%) skewX(-15deg)', easing: CUT }, { transform: 'translateX(0) skewX(-15deg)', offset: .3 }, { transform: 'translateX(0) skewX(-15deg)', offset: .66, easing: CUT }, { transform: 'translateX(130%) skewX(-15deg)' }],
  gol: [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none', offset: .14 }, { opacity: 1, offset: .62 }, { opacity: 0, offset: .8 }, { opacity: 0 }],
  nuevo: [{ transform: 'translateY(60%)', opacity: 0 }, { transform: 'translateY(-6%)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }],
  viejo: [{ opacity: 1 }, { opacity: 1, offset: .95 }, { opacity: 0 }]
};

// Escudos del mismo color que el fondo de su equipo: van en blanco. Por id de ESPN
const WHITE_CREST = new Set(['133', '2950']);

// El escudo, de nuestro servidor. Sin él, las iniciales; el gigante de fondo (big), nada. eager: los de la primera pantalla, enseguida; los demás, al bajar
function Crest({ t, dark, big, eager }: { t: FootballTeam; dark: boolean; big?: string; eager?: boolean }) {
  const [broken, setBroken] = useState<string | null>(null), logo = dark ? t.logo : t.logo.replace('/500/', '/500-dark/');
  if (!logo || broken === logo) return big != null ? null : <i className="lc-ini" aria-hidden>{(t.abbr || t.short || t.name).slice(0, 3).toUpperCase()}</i>;
  return <img className={cn(big, !dark && WHITE_CREST.has(t.id) && 'blanco')} alt="" decoding="async" loading={eager ? undefined : 'lazy'} fetchPriority={eager && big == null ? 'high' : undefined} src={ownCrest(logo, 320, true) ?? logo} onError={() => setBroken(logo)} />;
}

// time: la hora; at: cuándo se leyó el marcador; mode: de dónde sale (al cambiar de la lista a la ficha no hay gol que celebrar).
// sheet: la cabecera de la ficha, alta, con las franjas que entran, las estrellas que parpadean y lo que sólo se ve ahí: los puestos (ranks), los
// goleadores (goals; null, no cuadran con el marcador y no se enseñan), las rojas (events), la ida (first) y la estrella de favorito (star)
export function FootballBoard({ m, time, at, mode, sheet, eager, ranks, goals, events, first, star }: {
  m: FootballMatch; time: string; at: number; mode?: string; sheet?: boolean; eager?: boolean; ranks?: Record<string, number>; goals?: FootballEvent[] | null; events?: FootballEvent[];
  first?: [number, number] | null; star?: (t: FootballTeam) => ReactNode;
}) {
  const scored = hasScore(m), a = scored ? m.home.score : null, b = scored ? m.away.score : null, box = boxOf(m, time);
  const fx = useScoreFx(a, b, at, mode, true), root = useRef<HTMLDivElement>(null), { a: A, b: B } = sideColors(m.home, m.away);
  useLayoutEffect(() => {
    if (!fx.n || !root.current || reducedMotion()) return;
    const run = (sel: string, f: Keyframe[], duration: number, delay: number, easing = 'linear') => root.current?.querySelector(sel)?.animate(f, { duration, delay, easing, fill: 'backwards' });
    run('.lc-b1', FX.barra, 1600, 0); run('.lc-b2', FX.barra, 1600, 100); run('.lc-gol', FX.gol, 1500, 150);
    for (const [k, d] of [['a', fx.da], ['b', fx.db]] as const) if (d > 0) { run(`[data-n="${k}"]`, FX.nuevo, 600, 750, 'ease-out'); run(`[data-v="${k}"]`, FX.viejo, 500, 0); }
  }, [fx.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const now = sheet || eager;
  const side = (k: 'a' | 'b') => {
    const t = k === 'a' ? m.home : m.away, c = k === 'a' ? A : B, mine = k === 'a' ? a : b, other = k === 'a' ? b : a, d = k === 'a' ? fx.da : fx.db;
    const name = t.short || t.name, pos = k === 'a' ? 'l' : 'r', reds = sheet ? redsOf(events, t.id) : [], g = sheet && goals ? scorersOf(goals, t.id) : null, rank = sheet ? ranks?.[t.id] : null;
    return (
      <div style={{ color: c.ink }}>
        <div className={`lc-eq ${pos}`}>
          <Crest t={t} dark={c.dark} eager={now} /><b className={cn(name.length > 10 && 'largo', name.length > 13 && 'muy')} title={t.name}>{name}</b>
          {(!!rank || !!reds.length) && (
            <span>{rank ? `${rank}.º` : ''}{!!reds.length && <em title={reds.map(e => `Roja a ${e.player || 'un jugador'} (${e.minute})`).join(', ')} aria-label={`${reds.length} ${reds.length === 1 ? 'roja' : 'rojas'}`}>{reds.map((_, i) => <i key={i} />)}{reds.length < 3 && reds.map(e => e.minute).join(', ')}</em>}</span>
          )}
          {star && <div className="lc-fav">{star(t)}</div>}
        </div>
        {mine != null && (
          <div className={cn('lc-num', pos, m.state === 'post' && !m.off && other != null && mine < other && 'pierde', mine > 9 && 'dos')}>
            <span data-n={k}>{mine}</span>{fx.n > 0 && d > 0 && <span key={fx.n} data-v={k} aria-hidden>{mine - d}</span>}
          </div>
        )}
        {!!g?.text && <div className={`lc-gl ${pos}`} title={g.all}>{g.text}{g.more > 0 && <b>{' '}+{g.more}</b>}</div>}
      </div>
    );
  };
  return (
    <div ref={root} className={cn('lc-pt', sheet ? 'lc-entra' : 'lc-mini', !scored && 'lc-solo')} style={{ '--sa': A.stripe, '--sb': B.stripe } as CSSProperties}>
      <div className="lc-mt" style={{ background: A.bg }}><Crest t={m.home} dark={A.dark} big={`lc-gig l${A.dark ? ' os' : ''}`} eager={now} /></div>
      <div className="lc-mt r" style={{ background: B.bg }}><Crest t={m.away} dark={B.dark} big={`lc-gig r${B.dark ? ' os' : ''}`} eager={now} /></div>
      <Stripes />
      {m.league === 'champions' && [0, 1, 2].map(k => <svg key={k} className={`lc-fr lc-est e${k}`} viewBox="0 0 1000 240" aria-hidden>{STARS.filter((_, i) => i % 3 === k).map(s => <circle key={s.cx} {...s} fill="#fff" />)}</svg>)}
      {side('a')}{side('b')}
      <div className="lc-cz">
        <div className={cn('lc-caja', box.live && box.sub && 'vivo', (!/\d/.test(box.big) || box.big.length > 6) && 'tx', box.big.length > 8 && 'muy')}><i className="k0" /><i className="k1" /><i className="k2" /><b>{box.big}</b>{box.sub && <span>{box.sub}</span>}</div>
        {sheet && first && <p className="lc-ida" title={`Partido de ida: ${m.home.name} ${first[0]}, ${m.away.name} ${first[1]}`}>Ida {first[0]}-{first[1]}</p>}
      </div>
      {m.state === 'in' && <><div aria-hidden className="lc-b1" /><div aria-hidden className="lc-b2" /><div aria-hidden className="lc-gol">GOL</div></>}
    </div>
  );
}

// Cómo va (o cómo fue) el partido: la ventaja en cada momento, los puntos por cuarto debajo de su trozo de gráfico y la repetición. Sin
// jugada a jugada (Euroliga y EuroCup), sólo quién gana y los cuartos
import { useId, useLayoutEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/format';
import { teamLabel } from '@/lib/basket-list';
import { MID, chartOf, factsOf, perShort, type Run } from '@/lib/basket-live';
import { reducedMotion, useScoreFx } from '@/lib/score-fx';
import type { LiveGame } from '@/lib/use-live-game';
import type { BasketGame } from '@/lib/types';
import { Button } from '@/components/ui';
import { Late, type Colors } from './parts';

export function LiveFlow({ game, colors, live }: { game: BasketGame; colors: Colors; live: LiveGame }) {
  const { a, b, points, i, len, periods, quarters, replay } = live, post = game.state === 'post', A = game.away.abbr, B = game.home.abbr;
  const id = useId(), dot = useRef<HTMLSpanElement>(null), fx = useScoreFx(a, b, live.at, live.mode);
  // La onda, una vez por canasta
  useLayoutEffect(() => {
    if (fx.n && !reducedMotion()) dot.current?.animate([{ boxShadow: '0 0 0 0 rgba(255,255,255,.55)' }, { boxShadow: '0 0 0 16px rgba(255,255,255,0)' }], { duration: 900, easing: 'ease-out' });
  }, [fx.n]);
  const chart = points.length > 1, facts = useMemo(() => factsOf(points.slice(0, i + 1)), [points, i]);
  // La escala es la del partido entero: al repetirlo no cambia
  const max = useMemo(() => { const f = factsOf(points).maxLead; return Math.max(20, f.a, f.b); }, [points]);
  const c = useMemo(() => (chart ? chartOf(points.slice(0, i + 1), periods, len, max) : null), [points, i, periods, len, max, chart]);
  const d = (a ?? 0) - (b ?? 0), who = teamLabel(game, d > 0 ? game.away : game.home), over = post && !replay.active;
  const best = (r: Run | null, abbr: string) => (r ? `${abbr} ${r.pts}-0 (${perShort(r.per)})` : '');
  const list: [string, string[]][] = chart ? [
    ['Mayor ventaja', [`${A} ${facts.maxLead.a}`, `${B} ${facts.maxLead.b}`]], ['Mayor parcial', [best(facts.best.a, A), best(facts.best.b, B)].filter(Boolean)],
    ['Cambios de líder', [String(facts.leadChanges)]], ['Empates', [String(facts.ties)]]
  ] : [];
  const move = fx.smooth ? 'left .4s linear, top .4s linear' : 'none', many = periods > 4;
  return (
    <section aria-label={post ? 'Cómo fue el partido' : 'Cómo va el partido'} className="min-w-0 rounded-[14px] bg-surface px-4 pb-4 pt-[18px] sm:px-6">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1.5">
        <h2 className="text-xl font-bold leading-7 text-zinc-50 sm:text-[22px]">{d === 0 ? 'Empate' : over ? `Victoria de ${who} por ${Math.abs(d)}` : `${who}, ${Math.abs(d)} arriba`}</h2>
        <Late at={live.late('plays') ?? live.late('head')} />
      </div>
      {!!list.length && <dl className="mb-3 grid grid-cols-2 gap-x-5 gap-y-1.5 text-sm sm:flex sm:flex-wrap">{list.map(([l, v]) => <div key={l} className="min-w-0 sm:flex sm:gap-1.5"><dt className="text-zinc-400">{l}</dt><dd className="font-semibold text-zinc-100 tnum">{v.length ? v.map((x, n) => <span key={n}><span className="whitespace-nowrap">{x}{n < v.length - 1 && ','}</span> </span>) : '–'}</dd></div>)}</dl>}
      {c && (
        <div className="relative h-[132px]">
          <svg viewBox="0 0 1000 132" preserveAspectRatio="none" role="img" aria-label={`Ventaja durante el partido: arriba ${A}, abajo ${B}`} className="absolute inset-0 h-full w-full">
            <defs><clipPath id={`${id}a`}><rect width="1000" height={MID} /></clipPath><clipPath id={`${id}b`}><rect y={MID} width="1000" height={MID} /></clipPath></defs>
            <g stroke="#34343d">{Array.from({ length: periods - 1 }, (_, k) => <line key={k} x1={(1000 / periods) * (k + 1)} x2={(1000 / periods) * (k + 1)} y1="0" y2="132" vectorEffect="non-scaling-stroke" />)}</g>
            <path d={c.d} fill={colors.a.bar} clipPath={`url(#${id}a)`} /><path d={c.d} fill={colors.b.bar} clipPath={`url(#${id}b)`} />
            <line x1="0" x2="1000" y1={MID} y2={MID} stroke="#6a6a76" vectorEffect="non-scaling-stroke" />
          </svg>
          <span aria-hidden className="absolute left-0 top-0 text-[13px] font-semibold leading-none" style={{ color: colors.a.bar }}>{A}</span>
          <span aria-hidden className="absolute bottom-0 left-0 text-[13px] font-semibold leading-none" style={{ color: colors.b.bar }}>{B}</span>
          {!over && <span ref={dot} aria-hidden className="absolute -ml-[7px] -mt-[7px] h-3.5 w-3.5 rounded-full bg-white" style={{ left: `${c.x}%`, top: `${c.y}%`, transition: move }} />}
        </div>
      )}
      <div className="mt-2 grid text-center" style={{ gridTemplateColumns: `repeat(${periods}, minmax(0, 1fr))` }}>
        {Array.from({ length: periods }, (_, k) => {
          const q = quarters[k], has = q?.a != null && q.b != null, win = has && q.a !== q.b ? (q.a! > q.b! ? 'a' : 'b') : null;
          return (
            <div key={k} className="min-w-0">
              <div className="text-[13px] text-zinc-400 sm:text-sm">{perShort(k + 1)}</div>
              <div className={cn('whitespace-nowrap font-bold leading-tight tnum', many ? 'text-[15px] sm:text-[22px]' : 'text-lg sm:text-[26px]', !has ? 'text-zinc-600' : 'text-zinc-50')} style={win ? { color: colors[win].bar } : undefined}>{has ? `${q.a}-${q.b}` : '–'}</div>
            </div>
          );
        })}
      </div>
      {chart && (
        <div className="mt-3.5 flex flex-wrap items-center gap-x-3.5 gap-y-2">
          {!reducedMotion() && <Button variant="secondary" className="min-h-11 px-[18px]" onClick={replay.on ? replay.stop : replay.play}>{replay.on ? 'Parar' : replay.active ? 'Seguir' : 'Repetir el partido'}</Button>}
          {replay.active && <Button variant="secondary" className="min-h-11 px-[18px]" onClick={replay.exit}>{post ? 'Volver al final' : 'Volver al directo'}</Button>}
          <input type="range" min={0} max={points.length - 1} value={i} onChange={e => replay.seek(Number(e.target.value))} aria-label="Recorrer el partido" aria-valuetext={`${live.clock.sub} ${live.clock.big}, ${a} a ${b}`} className="h-11 min-w-[140px] flex-1 cursor-pointer accent-white" />
        </div>
      )}
    </section>
  );
}

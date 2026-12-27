// Piezas comunes del análisis de valor (LoL y NBA): veredicto, fiabilidad y panel con probabilidades,
// valor esperado, ventaja y stake. Mismo aspecto en las dos secciones; las marcas ui-* son para el aspecto del baloncesto (moderno.css),
// que fuera de él no cambian nada
import { AlertTriangle, Plus } from 'lucide-react';
import { useCurrency } from '@/lib/app-context';
import { cn, decEs, money, odd, pct } from '@/lib/format';
import { LEAN_EV, SIDE_LABEL, booksApart, fairOdds, VERDICT_LABEL, type Reliability, type Side, type SideValue, type ValueData, type VerdictCode } from '@/lib/value';
import { Button } from './ui';
import { BookTag } from './BookIcon';

const VERDICT_TONE: Record<VerdictCode, string> = {
  BET: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  LEAN: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  PASS: 'border-zinc-700 bg-zinc-800/60 text-zinc-400',
  NOODDS: 'border-zinc-700 bg-zinc-800/60 text-zinc-400'
};

export function VerdictBadge({ code, className }: { code: VerdictCode; className?: string }) {
  return <span className={cn('inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold', VERDICT_TONE[code], className)}>{VERDICT_LABEL[code]}</span>;
}

const relColor = (s: number) => (s >= 70 ? 'bg-emerald-400' : s >= 50 ? 'bg-amber-400' : 'bg-rose-400');

// Barra de fiabilidad 0-100; compacta para las tablas
export function ReliabilityMeter({ rel, compact }: { rel: Reliability; compact?: boolean }) {
  const tip = [...rel.factors.map(f => `${f.label}: ${f.score.toFixed(0)}/${f.max} (${f.note})`), ...rel.warnings.map(w => `⚠ ${w}`)].join('\n');
  return (
    <div className={cn('flex items-center gap-2', compact && 'justify-center')} title={tip}>
      <div className={cn('h-1.5 overflow-hidden rounded-full bg-zinc-800', compact ? 'w-10' : 'w-full')}>
        <div className={cn('h-full', relColor(rel.score))} style={{ width: `${rel.score}%` }} />
      </div>
      <span className="font-mono text-[11px] tabular-nums text-zinc-300">{rel.score}</span>
    </div>
  );
}

// Panel completo. onSlip (u onBet) añade el lado elegido al cupón, donde se pone el stake y se registra.
// side y onSide: el lado elegido (Más o Menos), que se marca y se elige pulsando su tarjeta; la gráfica de la ficha lo sigue
export function ValuePanel({ v, bank, onBet, onSlip, side: chosen, onSide }: {
  v: ValueData; bank?: number; onBet?: (s: SideValue) => void; onSlip?: (s: SideValue) => void; side?: Side; onSide?: (s: Side) => void;
}) {
  const cur = useCurrency();
  const { verdict: vd } = v;
  const best = vd.best;
  const stake = best && (vd.code === 'BET' || vd.code === 'LEAN') ? best.kelly : 0;
  const lineEs = String(v.line).replace('.', ',');
  return (
    <div className="flex flex-col gap-4">
      <div data-code={vd.code} className={cn('ui-veredicto flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3', VERDICT_TONE[vd.code])}>
        <div className="min-w-0 flex-1">
          <div className="ui-ver-k label-data font-bold opacity-90">{VERDICT_LABEL[vd.code]}</div>
          <div className="ui-ver-t text-lg font-bold text-zinc-50">{vd.title}</div>
          <div className="ui-ver-x text-sm text-zinc-400">{vd.text}</div>
          {vd.far && <div className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-300"><AlertTriangle size={13} className="mt-px shrink-0" />{vd.far}</div>}
        </div>
        {stake > 0 && (
          <div className="text-right">
            <div className="label-data text-zinc-400">Stake orientativo (¼ Kelly)</div>
            <div className="ui-stake-n font-mono text-lg font-bold tabular-nums text-zinc-50">{pct(stake)} del bank</div>
            {!!bank && bank > 0 && <div className="text-xs text-zinc-400">{money(bank * stake, cur)}</div>}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {(['over', 'under'] as Side[]).map(side => {
          const s = v.sides.find(x => x.side === side);
          // La cifra grande es la que usa el valor: con cuota, el modelo mezclado con las casas (si el deporte lo mezcla); sin ella, el modelo
          const pModel = side === 'over' ? v.pOver : v.pUnder, fairModel = side === 'over' ? v.fairOver : v.fairUnder;
          const p = s?.p ?? pModel, fair = s ? fairOdds(s.p, v.pPush) : fairModel;
          const mixed = !!s && s.edge != null && s.weight != null && s.weight < 1;
          const good = !!s && !(vd.far && best?.side === side) && !booksApart(v.gap) && !v.cheap && s.ev >= (v.minEv ?? LEAN_EV);
          return (
            <div key={side} role={onSide ? 'button' : undefined} tabIndex={onSide ? 0 : undefined} aria-pressed={onSide ? chosen === side : undefined}
              title={onSide ? `Ver ${SIDE_LABEL[side].toLowerCase()} de ${lineEs} en la gráfica` : undefined}
              onClick={onSide ? () => onSide(side) : undefined} onKeyDown={onSide ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSide(side); } } : undefined}
              className={cn('ui-lado rounded-xl border bg-surface p-3', good ? 'is-good border-emerald-500/50' : 'border-zinc-700/80', onSide && 'cursor-pointer transition hover:bg-zinc-900',
                onSide && chosen === side && 'ring-2 ring-amber-500/70')}>
              <div className="ui-lado-cab">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="ui-lado-t text-sm font-semibold">{SIDE_LABEL[side]} de {lineEs}</span>
                  <span className="ui-lado-p font-mono text-xl font-bold tabular-nums">{pct(p)}</span>
                </div>
                <div className="ui-lado-justa mt-1 font-mono text-[11px] text-zinc-500">Cuota justa <span className="tabular-nums text-zinc-200">{odd(fair)}</span></div>
              </div>
              <div className="ui-lado-cuerpo">
              {mixed && (
                <dl className="ui-lado-dl mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-2.5 gap-y-0.5 border-t border-zinc-800 pt-2 text-[11px] text-zinc-500">
                  <dt title="Lo que sale sólo de sus partidos">Modelo</dt><dd className="text-right tabular-nums text-zinc-300">{pct(pModel)}</dd><dd className="text-right tabular-nums">{odd(fairModel)}</dd>
                  <dt title="El modelo mezclado con lo que dicen las casas sin su margen. Con ella se calcula el valor">Modelo + casas</dt><dd className="text-right font-semibold tabular-nums text-zinc-100">{pct(p)}</dd><dd className="text-right tabular-nums text-zinc-300">{odd(fair)}</dd>
                </dl>
              )}
              {s ? <>
                <div className="ui-lado-nums mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div><div className="flex items-center gap-1 text-zinc-500">Cuota{s.book && <BookTag name={s.book} size={11} />}</div><div className="font-semibold tabular-nums">{odd(s.price)}</div></div>
                  <div><div className="text-zinc-500">Valor (EV)</div><div className={cn('font-semibold tabular-nums', good ? 'text-emerald-400' : s.ev < 0 ? 'text-rose-400' : 'text-zinc-300')}>{s.ev > 0 ? '+' : ''}{pct(s.ev)}</div></div>
                  <div title="Probabilidad estimada menos la de la casa sin margen"><div className="text-zinc-500">Ventaja</div><div className="font-semibold tabular-nums">{s.edge == null ? '–' : `${s.edge > 0 ? '+' : ''}${pct(s.edge)}`}</div></div>
                </div>
                {(onBet || onSlip) && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" className="ui-add" variant={good ? 'primary' : 'secondary'} onClick={e => { e.stopPropagation(); (onSlip ?? onBet)!(s); }}><Plus size={13} />Añadir al cupón</Button>
                  </div>
                )}
              </> : <div className="mt-2 text-xs text-zinc-600">Sin cuota</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-xs text-zinc-500">
        {v.pPush > 0.001 && <>Nula (línea exacta): {pct(v.pPush)} · </>}
        {v.margin != null && <>Margen de la casa {pct(v.margin)} ({v.exact ? 'exacto, con las dos cuotas' : 'estimado, sólo hay una cuota'})</>}
      </div>

      <div className="ui-tarjeta rounded-xl border border-zinc-800 bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="ui-rel-t label-data text-zinc-400">Índice de fiabilidad</span>
          <span className="text-sm"><span className="ui-rel-n font-mono text-xl font-bold tabular-nums">{v.rel.score}</span><span className="text-zinc-500">/100 · {v.rel.label}</span></span>
        </div>
        <div className="flex flex-col gap-2">
          {v.rel.factors.map(f => (
            <div key={f.label} className="ui-rel-fila grid grid-cols-[150px_1fr_48px] items-center gap-3 text-xs" title={f.note}>
              <span className="text-zinc-400">{f.label}</span>
              <div className="ui-rel-barra h-1.5 overflow-hidden rounded-full bg-zinc-800"><div className={cn('h-full', relColor((f.score / f.max) * 100))} style={{ width: `${(f.score / f.max) * 100}%` }} /></div>
              <span className="text-right font-mono tabular-nums text-zinc-500">{f.score.toFixed(0)}/{f.max}</span>
            </div>
          ))}
        </div>
        {!!v.rel.warnings.length && (
          <div className="mt-3 flex flex-col gap-1">
            {v.rel.warnings.map(w => <div key={w} className="flex items-center gap-2 text-xs text-amber-300"><AlertTriangle size={12} className="shrink-0" />{decEs(w)}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}

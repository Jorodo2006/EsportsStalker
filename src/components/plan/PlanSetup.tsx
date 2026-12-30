// Lo que elige el usuario para el plan, en pasos cortos: cuánto, cómo (combinada, sencilla o personalizada: cuántas selecciones y a
// qué cuota cada una), a qué cuota, cuándo empiezan los partidos, qué deportes (y qué competiciones de cada uno) y en qué casa. Cada
// paso enseña al momento qué supone lo elegido. En el móvil (compact) los tres primeros van apretados y los demás, plegados en «Más
// ajustes», para que la mejor apuesta salga en la primera pantalla
import { useState, type ReactNode } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useCurrency } from '@/lib/app-context';
import { cn, money, odd } from '@/lib/format';
import { leagueKey, MAX_LEGS, parseOdds, WINDOWS, type PlanMode, type PlanSport } from '@/lib/plan';
import { chip, Input, panelCls, seg, segWrap } from '@/components/ui';
import { PICK_BOOKS, type PickBook } from '@/lib/basket-picks';

// book: la casa en la que se va a apostar ('all': cualquiera; cada combinada sale entera de una sola)
// legs, legMin, legMax y minRel: los de la personalizada (cuántas selecciones, la cuota de cada una y la fiabilidad mínima)
export interface PlanInputs {
  budget: string; odds: string; mode: PlanMode; sports: PlanSport[]; hours: number; skipLeagues: string[]; book: PickBook;
  legs: number; legMin: string; legMax: string; minRel: number;
}

export const PLAN_SPORTS: { id: PlanSport; label: string }[] = [
  { id: 'basket', label: 'Baloncesto' }, { id: 'tennis', label: 'Tenis' }, { id: 'football', label: 'Fútbol' }, { id: 'mma', label: 'MMA' }
];
// Cuotas de un toque; «Otra» deja escribirla
export const QUICK_ODDS = [1.5, 1.75, 2, 3];
const QUICK_MONEY = [10, 20, 50, 100];
const MODES: { value: PlanMode; label: string; hint: string }[] = [
  { value: 'combo', label: 'Combinada', hint: 'Varios partidos en una apuesta: la más probable de las que llegan a la cuota.' },
  { value: 'single', label: 'Simple', hint: 'Un solo partido: la apuesta más probable que paga la cuota o más.' },
  { value: 'custom', label: 'Personalizada', hint: 'Tú eliges cuántas selecciones y a qué cuota cada una: «5 de 1,20» o «2 de 1,75».' }
];
// Cuota de cada selección de un toque: el rango es esa cuota ± 4 % («1,20» es de 1,15 a 1,25), porque casi ninguna paga justo eso
export const LEG_ODDS = [1.2, 1.35, 1.5, 1.75, 2];
const comma = (v: number) => v.toFixed(2).replace('.', ',');
export const legRange = (c: number) => ({ legMin: comma(Math.round(c * 0.96 * 100) / 100), legMax: comma(Math.round(c * 1.04 * 100) / 100) });
export const MIN_RELS = [{ value: 45, label: 'Cualquiera' }, { value: 60, label: 'Media' }, { value: 70, label: 'Alta' }];
const LEG_COUNTS = Array.from({ length: MAX_LEGS - 1 }, (_, i) => i + 2);
const hoursLabel = (h: number) => (h === 48 ? '48 h' : h === 24 ? '24 h' : `${h} h`);

function Step({ n, title, children, aside, tight }: { n: number; title: string; children: ReactNode; aside?: ReactNode; tight?: boolean }) {
  return (
    <section className={cn('flex flex-col px-4', tight ? 'gap-2 py-3' : 'gap-2.5 py-4')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-semibold text-zinc-100"><span className="mr-1.5 text-zinc-500 tnum">{n}</span>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function PlanSetup({ inp, set, custom, setCustom, balance, target, toReturn, counts, leagues, loading, compact, className }: {
  inp: PlanInputs;
  set: (p: Partial<PlanInputs>) => void;
  custom: boolean; setCustom: (v: boolean) => void;
  balance: number;
  target: number | null; toReturn: number | null;
  // Cuántos partidos hay de cada deporte elegido en la ventana, y sus competiciones
  counts: Record<PlanSport, { matches: number; picks: number }>;
  leagues: Record<PlanSport, { league: string; picks: number; matches: number }[]>;
  loading: Record<PlanSport, boolean>;
  compact?: boolean;
  className?: string;
}) {
  const cur = useCurrency();
  const budgetNum = Number(inp.budget.replace(',', '.'));
  const badBudget = !!inp.budget.trim() && !(budgetNum > 0);
  const oddsNum = Number(inp.odds.replace(',', '.'));
  const badOdds = custom && !!inp.odds.trim() && !(oddsNum > 1 && oddsNum <= 50);

  const legLo = parseOdds(inp.legMin), legHi = parseOdds(inp.legMax);
  const badLegs = inp.mode === 'custom' && (!legLo || !legHi || legLo > legHi);
  const quickLeg = LEG_ODDS.find(c => { const r = legRange(c); return r.legMin === inp.legMin && r.legMax === inp.legMax; });
  const [otherLeg, setOtherLeg] = useState(() => quickLeg === undefined);

  const toggleSport = (id: PlanSport) => {
    const on = inp.sports.includes(id);
    if (on && inp.sports.length === 1) return; // al menos uno
    set({ sports: on ? inp.sports.filter(s => s !== id) : PLAN_SPORTS.map(s => s.id).filter(s => s === id || inp.sports.includes(s)) });
  };
  // Las competiciones se quitan (skipLeagues): así una nueva entra sola. Con todas puestas, tocar una deja sólo esa (un toque en
  // «NBA» y es sólo NBA); luego cada toque pone o quita, sin quedarse en ninguna. «Todas» lo deja como al principio
  const offOf = (sport: PlanSport) => inp.skipLeagues.filter(k => k.startsWith(`${sport}:`));
  const toggleLeague = (sport: PlanSport, league: string) => {
    const k = leagueKey({ sport, league });
    const off = inp.skipLeagues.includes(k);
    if (!offOf(sport).length) {
      set({ skipLeagues: [...inp.skipLeagues, ...leagues[sport].filter(l => l.league !== league).map(l => leagueKey({ sport, league: l.league }))] });
      return;
    }
    if (!off && leagues[sport].filter(l => !inp.skipLeagues.includes(leagueKey({ sport, league: l.league }))).length === 1) return;
    set({ skipLeagues: off ? inp.skipLeagues.filter(x => x !== k) : [...inp.skipLeagues, k] });
  };
  const allLeagues = (sport: PlanSport) => set({ skipLeagues: inp.skipLeagues.filter(k => !k.startsWith(`${sport}:`)) });

  const chosen = PLAN_SPORTS.filter(s => inp.sports.includes(s.id));
  const anyLoading = chosen.some(s => loading[s.id]);
  const total = chosen.reduce((a, s) => a + counts[s.id].matches, 0);
  const [more, setMore] = useState(false);
  const moreSummary = [
    `${hoursLabel(inp.hours)}${anyLoading ? '' : `, ${total} partido${total === 1 ? '' : 's'}`}`,
    chosen.length === PLAN_SPORTS.length ? 'todos los deportes' : chosen.map(s => s.label).join(', '),
    inp.book === 'all' ? 'todas las casas' : inp.book
  ].join(' · ');

  return (
    <div className={cn(panelCls, 'pg-pasos flex flex-col divide-y divide-zinc-800/80', className)}>
      <Step n={1} title="Cuánto apuestas" tight={compact} aside={compact && balance > 0 && (
        <button type="button" className="cursor-pointer text-xs font-medium text-amber-300 hover:text-amber-200" onClick={() => set({ budget: String(Math.floor(balance * 100) / 100) })}>Mi cartera</button>
      )}>
        <div className={cn(compact && 'flex items-center gap-2')}>
          <div className={cn('relative', compact && 'w-[7.5rem] shrink-0')}>
            <Input inputMode="decimal" value={inp.budget} onChange={e => set({ budget: e.target.value })} placeholder="20" autoComplete="off"
              aria-label={`Dinero (${cur})`} aria-invalid={badBudget} className="pr-9 text-lg font-semibold tnum lg:text-base" />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-500">{cur}</span>
          </div>
          <div className={cn('flex gap-1.5', compact ? 'min-w-0 flex-1' : 'mt-2.5 flex-wrap')}>
            {QUICK_MONEY.map(v => <button key={v} type="button" className={cn(chip(budgetNum === v), compact && 'flex-1 justify-center px-0')} aria-pressed={budgetNum === v} onClick={() => set({ budget: String(v) })}>{compact ? v : `${v} ${cur}`}</button>)}
            {!compact && balance > 0 && <button type="button" className={chip(false)} onClick={() => set({ budget: String(Math.floor(balance * 100) / 100) })}>Mi cartera</button>}
          </div>
        </div>
        {badBudget && <span className="text-xs text-rose-300" role="alert">Pon una cantidad mayor que 0, con 2 decimales como mucho.</span>}
        {budgetNum > 0 && balance > 0 && budgetNum > balance && <span className="text-xs text-amber-300">Es más de lo que tienes en la cartera ({money(balance, cur)}).</span>}
      </Step>

      <Step n={2} title="Cómo" tight={compact}>
        <div className={cn(segWrap, 'w-full')}>
          {MODES.map(m => <button key={m.value} type="button" aria-pressed={inp.mode === m.value} className={cn(seg(inp.mode === m.value), 'flex-1')} onClick={() => set({ mode: m.value })}>{m.label}</button>)}
        </div>
        {!compact && <p className="text-xs text-zinc-500">{MODES.find(m => m.value === inp.mode)!.hint}</p>}
      </Step>

      {inp.mode === 'custom' ? (
      <Step n={3} title="Selecciones y cuota de cada una" tight={compact}>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Cuántas selecciones</span>
          <div className={cn(segWrap, 'w-full')}>
            {LEG_COUNTS.map(n => <button key={n} type="button" aria-pressed={inp.legs === n} className={cn(seg(inp.legs === n), 'flex-1 px-1')} onClick={() => set({ legs: n })}>{n}</button>)}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Cuota de cada una</span>
          <div className={cn(segWrap, 'w-full')}>
            {LEG_ODDS.map(c => {
              const on = !otherLeg && quickLeg === c;
              return <button key={c} type="button" aria-pressed={on} className={cn(seg(on), 'flex-1 px-1')} onClick={() => { setOtherLeg(false); set(legRange(c)); }}>{odd(c)}</button>;
            })}
            <button type="button" aria-pressed={otherLeg} className={cn(seg(otherLeg), 'flex-1 px-1')} onClick={() => setOtherLeg(true)}>Otra</button>
          </div>
          {otherLeg ? (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              desde<Input inputMode="decimal" value={inp.legMin} onChange={e => set({ legMin: e.target.value })} placeholder="1,15" autoComplete="off" aria-label="Cuota mínima de cada selección" aria-invalid={badLegs} className="w-20 text-center" />
              hasta<Input inputMode="decimal" value={inp.legMax} onChange={e => set({ legMax: e.target.value })} placeholder="1,25" autoComplete="off" aria-label="Cuota máxima de cada selección" aria-invalid={badLegs} className="w-20 text-center" />
            </div>
          ) : quickLeg !== undefined && <p className="text-xs text-zinc-500">Cada una entre {inp.legMin} y {inp.legMax}.</p>}
          {badLegs && <span className="text-xs text-rose-300" role="alert">Pon dos cuotas mayores que 1, la primera menor o igual que la segunda.</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Fiabilidad mínima de cada una</span>
          <div className={cn(segWrap, 'w-full')}>
            {MIN_RELS.map(r => <button key={r.value} type="button" aria-pressed={inp.minRel === r.value} className={cn(seg(inp.minRel === r.value), 'flex-1 px-1')} onClick={() => set({ minRel: r.value })}>{r.label}</button>)}
          </div>
          <p className="text-xs text-zinc-500">{inp.minRel === 45 ? 'Entran todas las que entran en el plan.' : `Sólo selecciones con una fiabilidad del cálculo de ${inp.minRel} o más: salen menos, con mejores datos.`}</p>
        </div>
        {!badLegs && legLo && legHi && budgetNum > 0 && (
          <p className="text-xs text-zinc-400">Cuota total entre <span className="font-semibold text-zinc-100 tnum">{odd(legLo ** inp.legs)}</span> y <span className="font-semibold text-zinc-100 tnum">{odd(legHi ** inp.legs)}</span>: si salen todas, cobras de <span className="text-emerald-400 tnum">{money(budgetNum * legLo ** inp.legs, cur)}</span> a <span className="text-emerald-400 tnum">{money(budgetNum * legHi ** inp.legs, cur)}</span>.</p>
        )}
      </Step>
      ) : (
      <Step n={3} title="A qué cuota quieres llegar" tight={compact} aside={compact && toReturn !== null && (
        <span className="text-xs text-zinc-400">cobras <span className="font-semibold text-emerald-400 tnum">{money(toReturn, cur)}</span></span>
      )}>
        <div className={cn(segWrap, 'w-full')}>
          {QUICK_ODDS.map(o => {
            const on = !custom && oddsNum === o;
            return <button key={o} type="button" aria-pressed={on} className={cn(seg(on), 'flex-1')} onClick={() => { setCustom(false); set({ odds: String(o) }); }}>{odd(o)}</button>;
          })}
          <button type="button" aria-pressed={custom} className={cn(seg(custom), 'flex-1')} onClick={() => setCustom(true)}>Otra</button>
        </div>
        {custom && <Input inputMode="decimal" value={inp.odds} onChange={e => set({ odds: e.target.value })} placeholder="2,50" autoComplete="off" aria-label="Cuota" aria-invalid={badOdds} />}
        {badOdds && <span className="text-xs text-rose-300" role="alert">Pon una cuota mayor que 1 (como mucho 50).</span>}
        {!compact && target !== null && toReturn !== null && (
          <p className="text-xs text-zinc-400">Si sale, cobras <span className="font-semibold text-zinc-100 tnum">{money(toReturn, cur)}</span> <span className="text-emerald-400 tnum">(+{money(target, cur)})</span></p>
        )}
      </Step>
      )}

      {compact && (
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more}
          className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-3 text-left text-[13px] transition hover:bg-white/[.03]">
          <SlidersHorizontal size={15} className="shrink-0 text-zinc-400" />
          <span className="shrink-0 font-semibold text-zinc-100">Más ajustes</span>
          <span className="min-w-0 flex-1 truncate text-xs text-zinc-500">{moreSummary}</span>
          <ChevronDown size={16} className={cn('shrink-0 text-zinc-500 transition', more && 'rotate-180')} />
        </button>
      )}

      {(!compact || more) && <>
      <Step n={4} title="Cuándo empiezan" aside={<span className="text-[11px] text-zinc-500">{anyLoading ? 'buscando…' : `${total} partido${total === 1 ? '' : 's'}`}</span>}>
        <div className={cn(segWrap, 'w-full')}>
          {WINDOWS.map(h => <button key={h} type="button" aria-pressed={inp.hours === h} className={cn(seg(inp.hours === h), 'flex-1')} onClick={() => set({ hours: h })}>{hoursLabel(h)}</button>)}
        </div>
        <p className="text-xs text-zinc-500">Partidos que empiezan en las próximas {inp.hours} horas. {inp.hours === 48 ? 'Más allá todavía no hay cuotas.' : 'Cuanto menos tiempo, más al día van las cuotas.'}</p>
      </Step>

      <Step n={5} title="Deportes y competiciones">
        <div className="flex flex-wrap gap-1.5">
          {PLAN_SPORTS.map(s => {
            const on = inp.sports.includes(s.id);
            const n = counts[s.id].matches;
            return (
              <button key={s.id} type="button" className={chip(on)} aria-pressed={on} onClick={() => toggleSport(s.id)}>
                {s.label}{on && <span className={cn('tnum', n ? 'text-amber-200/80' : 'text-zinc-500')}>{loading[s.id] ? '…' : n}</span>}
              </button>
            );
          })}
        </div>
        {chosen.filter(s => leagues[s.id].length > 1).map(s => (
          <div key={s.id} className="flex flex-col gap-1.5 rounded-lg bg-zinc-900/60 px-3 py-2.5">
            <div className="text-[11px] text-zinc-400">{s.label}{offOf(s.id).length ? '' : ': toca una para quedarte sólo con ella'}</div>
            <div className="flex flex-wrap gap-1.5">
              {leagues[s.id].map(l => {
                const on = !!offOf(s.id).length && !inp.skipLeagues.includes(leagueKey({ sport: s.id, league: l.league }));
                return (
                  <button key={l.league} type="button" className={cn(chip(on), 'h-8 sm:h-7')} aria-pressed={on} onClick={() => toggleLeague(s.id, l.league)}>
                    {l.league}<span className="text-zinc-500 tnum" title={`${l.matches} ${l.matches === 1 ? 'partido' : 'partidos'} con ${l.picks} líneas`}>{l.matches}</span>
                  </button>
                );
              })}
              <button type="button" className={cn(chip(!offOf(s.id).length), 'h-8 sm:h-7')} aria-pressed={!offOf(s.id).length} onClick={() => allLeagues(s.id)}>Todas</button>
            </div>
          </div>
        ))}
      </Step>

      <Step n={6} title="Dónde apuestas">
        <div className={cn(segWrap, 'w-full')}>
          {PICK_BOOKS.map(b => <button key={b.value} type="button" aria-pressed={inp.book === b.value} className={cn(seg(inp.book === b.value), 'flex-1 px-1')} onClick={() => set({ book: b.value })}>{b.label}</button>)}
        </div>
        <p className="text-xs text-zinc-500">{inp.book === 'all'
          ? 'Con la mejor cuota de cada casa. Una combinada sale entera de una sola casa: no se pueden mezclar casas en el mismo boleto.'
          : `Sólo con las cuotas de ${inp.book}, calculado con ellas: la probabilidad y el valor se pueden comprobar en su web.`}</p>
      </Step>
      </>}
    </div>
  );
}

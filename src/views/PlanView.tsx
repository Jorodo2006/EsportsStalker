import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp, useCurrency, useWallet } from '@/lib/app-context';
import { buildPlan, leagueKey, MAX_LEGS, leaguesOf, MAX_OPTIONS, MORE_STEP, mixToggle, MAX_MIX, parseEuros, parseOdds, poolStats, targetOf, veryReliable, VERY_RELIABLE, WINDOWS, type Ticket, type Join, type PlanMode, type PlanPick, type PlanSport } from '@/lib/plan';
import { money, odd, pct } from '@/lib/format';
import { Button, Empty, Loading, PageHeader, panelCls, PlayNotice } from '@/components/ui';
import { usePlanPool } from '@/components/plan/usePlanPool';
import { legRange, MIN_RELS, PlanSetup, PLAN_SPORTS, QUICK_ODDS, type PlanInputs } from '@/components/plan/PlanSetup';
import { BestCard, MixCard, MixContext, OptionCard, type Mix } from '@/components/plan/OptionCard';
import { PICK_BOOKS } from '@/lib/basket-picks';
import { useUser } from '@/components/AuthGate';
import { ComboCheck } from '@/components/plan/ComboCheck';
import { useMedia } from '@/lib/use-media';
import '@/views/basket/moderno.css';
import '@/views/paginas.css';

const KEY = 'plan-inputs';
const MODES: PlanMode[] = ['combo', 'single', 'custom'];
const DEFAULTS: PlanInputs = { budget: '', odds: '2', mode: 'combo', sports: PLAN_SPORTS.map(s => s.id), hours: 48, skipLeagues: [], book: 'all', legs: 3, ...legRange(1.2), minRel: 45 };

// Las muy fiables juntas: cuánto sube la cuota y cuánto baja la probabilidad, para que el usuario lo vea antes de probarlo
function JoinCard({ join }: { join: Join }) {
  const cur = useCurrency();
  const n = join.of.map(i => i + 1);
  const names = `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
  const t = join.ticket;
  return (
    <section className={`${panelCls} flex flex-col gap-2 p-4`} aria-label="Juntar las muy fiables">
      <h3 className="text-sm font-semibold text-zinc-100">Las opciones {names} son muy fiables</h3>
      <p className="text-[13px] text-zinc-300">
        Todas sus selecciones tienen una fiabilidad de {VERY_RELIABLE} o más. Juntas en una combinada de {t.legs.length}, la cuota sube a <span className="font-medium text-zinc-50 tnum">{odd(t.price)}</span> (se cobrarían {money(t.toReturn, cur)}), pero la probabilidad baja a <span className="font-medium text-zinc-50 tnum">{pct(t.p)}</span>: tienen que salir todas a la vez.
      </p>
      <p className="text-xs text-zinc-500">Fiable quiere decir que el cálculo tiene buenos datos, no que vaya a salir.</p>
    </section>
  );
}

// Lo último que se eligió, sólo en este navegador
function saved(): PlanInputs {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    const sports = Array.isArray(o.sports) ? PLAN_SPORTS.map(s => s.id).filter(id => o.sports.includes(id)) : [];
    return {
      budget: typeof o.budget === 'string' ? o.budget : '',
      odds: typeof o.odds === 'string' ? o.odds : DEFAULTS.odds,
      mode: MODES.includes(o.mode) ? o.mode : DEFAULTS.mode,
      sports: sports.length ? sports : DEFAULTS.sports,
      hours: (WINDOWS as readonly number[]).includes(o.hours) ? o.hours : DEFAULTS.hours,
      skipLeagues: Array.isArray(o.skipLeagues) ? o.skipLeagues.filter((x: unknown) => typeof x === 'string').slice(0, 60) : [],
      book: PICK_BOOKS.some(b => b.value === o.book) ? o.book : 'all',
      legs: Number.isInteger(o.legs) && o.legs >= 2 && o.legs <= MAX_LEGS ? o.legs : DEFAULTS.legs,
      legMin: typeof o.legMin === 'string' ? o.legMin : DEFAULTS.legMin,
      legMax: typeof o.legMax === 'string' ? o.legMax : DEFAULTS.legMax,
      minRel: MIN_RELS.some(r => r.value === o.minRel) ? o.minRel : DEFAULTS.minRel
    };
  } catch { return DEFAULTS; }
}

// Plan por objetivo: cuánto, a qué cuota, cuándo empiezan los partidos, qué deportes y competiciones, y combinada o sencilla →
// la apuesta más probable para llegar, otras opciones y su riesgo. Es una pantalla de cálculo: no apunta apuestas ni lee cuotas
// (se pueden llevar al cupón, y allí se apuntan)
// Al pulsar una selección se va a su análisis (OptionCard.tsx) y al volver la pantalla se monta de nuevo: tu combinada y cuántas
// opciones se veían se recuerdan aquí, en memoria, hasta que se recarga la página (no se guardan en ningún sitio)
let back: { sig: string; max: number; mixed: PlanPick[] } | null = null;

export default function PlanView() {
  const wallet = useWallet();
  const [inp, setInp] = useState(saved);
  // Por debajo de xl va todo en una columna: los pasos, apretados y con lo menos usado plegado, y la mejor apuesta justo debajo
  const wide = useMedia('(min-width: 1280px)');
  const phone = !useMedia('(min-width: 640px)');
  const [custom, setCustom] = useState(() => !QUICK_ODDS.some(o => String(o) === inp.odds));
  const { pool, sports, updatedAt } = usePlanPool(inp.sports, inp.book);
  const [now] = useState(() => Date.now());

  const set = (patch: Partial<PlanInputs>) => setInp(prev => {
    const next = { ...prev, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
    return next;
  });
  const budget = parseEuros(inp.budget);
  const odds = parseOdds(inp.odds);
  // En la personalizada, el objetivo es la cuota de cada una elevada al número de selecciones (la más baja del rango)
  const legLo = parseOdds(inp.legMin), legHi = parseOdds(inp.legMax);
  const customOk = inp.mode === 'custom' && !!legLo && !!legHi && legLo <= legHi;
  const target = !budget ? null : inp.mode === 'custom' ? (customOk ? targetOf(budget, legLo! ** inp.legs) : null) : odds ? targetOf(budget, odds) : null;
  // Recuentos y competiciones de la ventana elegida, sin las competiciones quitadas (para los números de cada deporte)
  const kept = useMemo(() => pool.filter(p => !inp.skipLeagues.includes(leagueKey(p))), [pool, inp.skipLeagues]);
  const counts = useMemo(() => poolStats(kept, now, inp.hours), [kept, now, inp.hours]);
  const leagues = useMemo(() => leaguesOf(pool, now, inp.hours), [pool, now, inp.hours]);
  // «Ver más opciones» busca 5 más; al cambiar lo elegido se vuelve a las 5 de entrada
  const sig = JSON.stringify([budget, odds, inp.mode, inp.sports, inp.hours, inp.skipLeagues, inp.book, inp.legs, inp.legMin, inp.legMax, inp.minRel]);
  const [max, setMax] = useState(() => (back?.sig === sig ? back.max : MAX_OPTIONS));
  const lastSig = useRef(sig);
  useEffect(() => { if (lastSig.current !== sig) { lastSig.current = sig; setMax(MAX_OPTIONS); } }, [sig]);
  const plan = useMemo(() => (budget && target ? buildPlan(pool, budget, target, Date.now(), {
    mode: inp.mode, sports: inp.sports, odds: odds ?? undefined, hours: inp.hours, skipLeagues: inp.skipLeagues, max,
    ...(inp.mode === 'custom' ? { legs: inp.legs, legMin: legLo!, legMax: legHi!, minRel: inp.minRel } : {})
  }) : null), [pool, budget, target, odds, inp.mode, inp.sports, inp.hours, inp.skipLeagues, max, inp.legs, legLo, legHi, inp.minRel]);
  const isAdmin = !!useUser().data?.isAdmin;
  // Tu combinada: selecciones juntadas a mano de opciones distintas. Sólo en esta pantalla: no se guarda (las cuotas cambian)
  const { toast } = useApp();
  const [mixed, setMixed] = useState<PlanPick[]>(() => back?.mixed ?? []);
  useEffect(() => { back = { sig, max, mixed }; }, [sig, max, mixed]);
  const mix = useMemo<Mix>(() => ({
    has: id => mixed.some(l => l.id === id),
    toggle: pick => {
      const r = mixToggle(mixed, pick);
      if (r.full) { toast(`Tu combinada ya tiene ${MAX_MIX} selecciones`); return; }
      setMixed(r.mix);
      if (r.replaced) toast(`Cambiada «${r.replaced.title}» por esta: es del mismo partido`);
      else if (r.mix.length > mixed.length) toast(`En tu combinada (${r.mix.length}), arriba del resultado`);
    }
  }), [mixed, toast]);
  // Las que vienen detrás de las que no comparten partido repiten alguno de una opción de antes: se dice cuál
  const sharesWith = (t: Ticket, i: number) => {
    if (!plan || i < plan.distinct) return undefined;
    const mine = new Set(t.legs.map(l => l.match));
    const j = plan.options.slice(0, i).findIndex(o => o.legs.some(l => mine.has(l.match)));
    return j < 0 ? undefined : j === 0 ? 'Repite partido con la mejor' : `Repite partido con la ${j + 1}`;
  };
  const loading = Object.fromEntries(PLAN_SPORTS.map(s => [s.id, inp.sports.includes(s.id) && sports[s.id].loading])) as Record<PlanSport, boolean>;
  const anyLoading = Object.values(loading).some(Boolean);
  const mins = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 60_000)) : null;
  const errors = PLAN_SPORTS.filter(s => inp.sports.includes(s.id) && sports[s.id].error).map(s => s.label);

  const result = !plan ? (
    <Empty>{inp.mode === 'custom' && budget ? 'Pon la cuota de cada selección (desde y hasta) para ver las combinadas.' : 'Pon cuánto quieres apostar y verás aquí la apuesta más probable para llegar a la cuota.'}</Empty>
  ) : anyLoading && !pool.length ? (
    <Loading label="Buscando apuestas…" />
  ) : plan.options.length ? (
    <>
      <BestCard plan={plan} ticket={plan.options[0]} tag={veryReliable(plan.options[0]) ? 'Muy fiable' : undefined} />
      {plan.options.length > 1 && (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Otras opciones</h2>
            <p className="text-xs text-zinc-500">Alternativas a la de arriba, de más a menos probable: elige una, no las juegues todas.{plan.options.length > plan.distinct ? ` Las ${plan.distinct} primeras no tienen partidos en común; las demás repiten alguno, y si sale mal ese partido fallan las dos.` : ' No tienen partidos en común.'}</p>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {plan.options.slice(1).map((t, i) => <OptionCard key={t.legs.map(l => l.id).join('+')} ticket={t} index={i + 1} tag={sharesWith(t, i + 1) ?? (veryReliable(t) ? 'Muy fiable' : undefined)} tagTone={sharesWith(t, i + 1) ? 'warning' : 'success'} />)}
          </div>
        </div>
      )}
      {plan.more ? (
        <Button variant="secondary" className="self-center" onClick={() => setMax(m => m + MORE_STEP)}><Plus size={15} />Ver más opciones</Button>
      ) : max > MAX_OPTIONS && <p className="text-center text-xs text-zinc-500">No hay más opciones que lleguen a esa cuota con lo elegido.</p>}
      {plan.join && <JoinCard join={plan.join} />}
    </>
  ) : (
    <Empty>
      <span>{plan.warnings[0] ?? 'No hay apuestas para armar un plan ahora mismo.'}</span>
      <span className="mt-1 block text-xs text-zinc-500">Entran partidos con cuotas leídas, fiabilidad suficiente y cuota entre 1,10 y 15. Prueba con más horas, otra cuota u otro deporte{inp.book !== 'all' ? `, o elige «Todas» en Dónde apuestas: ahora sólo cuentan las cuotas de ${inp.book}` : ''}.</span>
    </Empty>
  );

  const source = (
    <p className="px-1 text-[11px] text-zinc-500">
      Con las cuotas ya leídas{inp.book !== 'all' ? ` de ${inp.book}` : ''}{mins !== null ? `, de hace ${mins} min` : ''}. Esports no entra: no tiene recomendaciones.{errors.length ? ` No se pudo cargar: ${errors.join(', ')}.` : ''}
    </p>
  );

  return (
    <div className="bk-moderno pg flex flex-col gap-4 xl:gap-5">
      <PageHeader title="Plan" subtitle={phone ? undefined : 'Elige cuánto, a qué cuota y cuándo: te damos la apuesta más probable para llegar.'} className="max-xl:mb-0" />
      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start xl:gap-5">
        <div className="flex min-w-0 flex-col gap-2">
          <PlanSetup inp={inp} set={set} custom={custom} setCustom={setCustom} balance={wallet.balance} compact={!wide}
            target={target} toReturn={budget && target !== null ? budget + target : null} counts={counts} leagues={leagues} loading={loading} />
          {wide && source}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {mixed.length > 0 && <MixContext.Provider value={mix}><MixCard legs={mixed} budget={budget ?? 0} onClear={() => setMixed([])} /></MixContext.Provider>}
          <MixContext.Provider value={mix}>{result}</MixContext.Provider>
          {!wide && source}
          <PlayNotice />
          {isAdmin && <ComboCheck />}
        </div>
      </div>
    </div>
  );
}

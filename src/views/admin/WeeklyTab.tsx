// Resumen semanal (Administración → Resumen semanal, /admin/semanal): cómo progresa el modelo semana a semana frente a sus cuatro
// objetivos (GOALS de src/lib/model-progress.ts), en sencillo de entrada (los objetivos de la semana, cuántos se cumplen cada semana y
// el beneficio) y, con «Ver más detalle», el beneficio acumulado, la calibración, la ventaja frente a la casa, la cuota de cierre y la
// tabla de todas las semanas. Mismos datos que Acierto del modelo (/api/admin/predictions), sólo de administradores
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Charts } from '@/components/Charts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Minus, X } from 'lucide-react';
import { useDraw } from '@/lib/motion';
import { cn, decimal, pct, tone } from '@/lib/format';
import { calibration, CLV_MATCHES, clvBySport, GOALS, rowsOfWeek, streak, weeklyProgress, type Goal, type GoalState, type WeekProgress } from '@/lib/model-progress';
import type { PredictionRow } from '@/lib/types';
import { FOCUS, focusAt, focusName, nextMonday, type Focus, type FocusPlan } from '@/lib/focus';
import { Badge, Button, Empty, ErrorBox, Loading, seg, segWrap } from '@/components/ui';
import { Panel } from '@/components/viz';

const WEEKS = 12;
const SPORT_NAME: Record<string, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'Esports' };
// Colores de los gráficos: los de Acierto del modelo (rejilla y ejes apagados, el acento para la serie principal)
const GRID = '#2b3034', AXIS = '#85948f', ACC = 'var(--acc-400)', POS = 'var(--color-emerald-400)', NEG = 'var(--color-rose-400)';
const TIP = { contentStyle: { background: '#18181b', border: '1px solid #3f3f46', borderRadius: 6, fontSize: 12 }, labelStyle: { color: '#d4d4d8' } };

const units = (v: number) => `${v > 0 ? '+' : ''}${decimal(v, 2)} u`;
const signedPct = (v: number) => `${v > 0 ? '+' : ''}${pct(v)}`;
// Marcas del eje: con un decimal si hace falta (con cero decimales, un eje de −1 a 1 salía «−1, −0, 0, 0, 1»)
const tick = (v: unknown) => Number(v).toLocaleString('es-ES', { maximumFractionDigits: 1 });
const shortWeek = (w: string) => new Date(`${w}T12:00:00Z`).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
function weekLabel(w: string) {
  const a = new Date(`${w}T12:00:00Z`), b = new Date(a.getTime() + 6 * 864e5);
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('es-ES', { timeZone: 'UTC', ...o });
  return a.getUTCMonth() === b.getUTCMonth() ? `${f(a, { day: 'numeric' })}-${f(b, { day: 'numeric', month: 'long' })}` : `${f(a, { day: 'numeric', month: 'short' })}-${f(b, { day: 'numeric', month: 'short' })}`;
}
// El valor de un objetivo como se lee
function goalValue(g: Goal, v: number | null) {
  if (v == null) return '–';
  if (g.unit === 'pct') return signedPct(v);
  if (g.unit === 'pts') return `${decimal(v * 100)} puntos`;
  return `${v > 0 ? '+' : ''}${decimal(v)} milésimas`;
}
// Lo que hay debajo de cada cifra, en palabras
function goalSub(g: Goal, w: WeekProgress) {
  if (g.id === 'roi') return `${units(w.picks.pl)} en ${w.picks.n} recomendaciones`;
  if (g.id === 'calib') return w.lines.hit == null ? 'sin líneas resueltas' : `acierta ${pct(w.lines.hit)}, decía ${pct(w.lines.said!)}`;
  if (g.id === 'market') return w.lines.nMarket ? `en ${w.lines.nMarket.toLocaleString('es-ES')} líneas con la casa` : 'sin líneas con la casa';
  return `${w.picks.clvN} con cuota de cierre`;
}

// Cumplido, no cumplido o poca muestra: con icono y palabra, nunca sólo el color
function Status({ s }: { s: GoalState }) {
  if (s.ok === true) return <Badge tone="success"><Check size={12} /> Cumplido</Badge>;
  if (s.ok === false) return <Badge tone="danger"><X size={12} /> No cumplido</Badge>;
  return <Badge><Minus size={12} /> Poca muestra</Badge>;
}

export default function WeeklyTab() {
  const q = useQuery({ queryKey: ['admin', 'predictions'], queryFn: () => window.api.admin.predictions(), staleTime: 60e3 });
  const s = useQuery({ queryKey: ['settings'], queryFn: () => window.api.settings.get(), staleTime: 60e3 });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const plan = (s.data?.modelFocus ?? {}) as FocusPlan;
  if (!q.data?.rows.length) return <div className="space-y-4"><FocusPanel plan={plan} /><Empty>Todavía no hay recomendaciones resueltas.</Empty></div>;
  return <Weekly rows={q.data.rows} plan={plan} />;
}

// Foco de las recomendaciones (src/lib/focus.ts, server/shared/focus.js): el de esta semana y el que se pide para la siguiente, que
// entra el lunes. «Aplicar ya» lo pone también en esta semana. Es un ajuste común: sólo lo guardan los administradores
function FocusPanel({ plan }: { plan: FocusPlan }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  const monday = new Date(Date.parse(`${nextMonday(today)}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10), next = nextMonday(today);
  const now = focusAt(plan, today), planned = focusAt(plan, next);
  const [choice, setChoice] = useState<Focus>(planned);
  // Los ajustes llegan después de pintarse: lo elegido sigue a lo guardado cuando cambia
  useEffect(() => setChoice(planned), [planned]);
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (weeks: string[]) => window.api.settings.set({ modelFocus: { ...plan, ...Object.fromEntries(weeks.map(w => [w, choice])) } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); qc.invalidateQueries({ queryKey: ['bets', 'model-weights'] }); }
  });
  const text = FOCUS.find(f => f.value === choice)?.text;
  return (
    <Panel title="Foco de las recomendaciones" aside={`esta semana: ${focusName(now)}`}>
      <div className="space-y-3 px-4 py-3">
        <p className="text-fila text-zinc-300">
          Qué se prioriza al elegir la mejor opción de cada partido y el orden de las listas, en los cuatro deportes. No cambia las
          probabilidades ni el valor: sólo qué sale arriba. Lo que elijas vale desde el lunes {shortWeek(next)}.
        </p>
        <div className={segWrap} role="radiogroup" aria-label="Foco de la semana que viene">
          {FOCUS.map(f => <button key={f.value} type="button" role="radio" aria-checked={choice === f.value} className={seg(choice === f.value)} onClick={() => setChoice(f.value)}>{f.label}</button>)}
        </div>
        <p className="text-nota leading-4 text-zinc-400">{text}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => save.mutate([next])} disabled={save.isPending || choice === planned}>Guardar para la semana que viene</Button>
          {choice !== now && <button type="button" className="rounded-md px-3 py-2 text-fila text-zinc-300 hover:bg-zinc-800 disabled:opacity-40" disabled={save.isPending} onClick={() => save.mutate([monday, next])}>Aplicar ya, también esta semana</button>}
          {save.isSuccess && <span className="text-nota text-emerald-300" role="status">Guardado</span>}
          {save.error && <span className="text-nota text-rose-300" role="alert">{(save.error as Error).message}</span>}
        </div>
        {planned !== now && <p className="text-nota text-zinc-500">Desde el lunes {shortWeek(next)}: {focusName(planned)}.</p>}
      </div>
    </Panel>
  );
}

function Weekly({ rows, plan }: { rows: PredictionRow[]; plan: FocusPlan }) {
  const draw = useDraw();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  const ws = useMemo(() => weeklyProgress(rows, today, WEEKS), [rows, today]);
  // De entrada, la última semana terminada con algo resuelto (la de hoy está a medias); si no hay, la de hoy
  const [pick, setPick] = useState(() => {
    const i = ws.map((w, k) => (!w.current && w.lines.n ? k : -1)).filter(k => k >= 0).pop();
    return i ?? ws.length - 1;
  });
  const [detail, setDetail] = useState(() => { try { return localStorage.getItem('weekly-detail') === '1'; } catch { return false; } });
  const setDetailSaved = (v: boolean) => { setDetail(v); try { localStorage.setItem('weekly-detail', v ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  const w = ws[pick];
  const run = streak(ws);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Semana anterior" disabled={pick === 0} onClick={() => setPick(pick - 1)} className="grid h-9 w-9 place-items-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"><ChevronLeft size={18} /></button>
          <div className="min-w-[9.5rem] text-center">
            <div className="text-fila font-semibold text-zinc-50">{weekLabel(w.week)}</div>
            <div className="text-nota text-zinc-500">{w.current ? 'semana en curso' : 'semana terminada'}</div>
          </div>
          <button type="button" aria-label="Semana siguiente" disabled={pick === ws.length - 1} onClick={() => setPick(pick + 1)} className="grid h-9 w-9 place-items-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"><ChevronRight size={18} /></button>
        </div>
        <div className="flex-1 text-fila text-zinc-300">
          {w.judged ? <><span className="font-semibold text-zinc-50">{w.met} de {w.judged}</span> objetivos cumplidos{w.judged < GOALS.length ? ` (${GOALS.length - w.judged} sin muestra)` : ''}</> : 'Sin muestra para juzgar esta semana'}
          <span className="text-zinc-500"> · foco: {focusName(focusAt(plan, w.week))}</span>
          {run > 0 && <span className="text-zinc-500"> · {run} semana{run > 1 ? 's' : ''} seguida{run > 1 ? 's' : ''} cumpliéndolo todo</span>}
        </div>
        <div className={segWrap} role="tablist" aria-label="Cuánto detalle">
          <button type="button" role="tab" aria-selected={!detail} className={seg(!detail)} onClick={() => setDetailSaved(false)}>Sencillo</button>
          <button type="button" role="tab" aria-selected={detail} className={seg(detail)} onClick={() => setDetailSaved(true)}>Ver más detalle</button>
        </div>
      </div>

      <FocusPanel plan={plan} />

      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {GOALS.map(g => <GoalCard key={g.id} g={g} w={w} ws={ws} onPick={k => setPick(k)} />)}
      </div>

      <div className="grid gap-4 2xl:grid-cols-2">
        <ChartPanel title="Objetivos cumplidos cada semana" aside={`de ${GOALS.length}`}>
          <Charts>{({ Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ws.map((x, k) => ({ k, d: shortWeek(x.week), met: x.met, judged: x.judged }))} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
              onClick={e => { const k = Number(e?.activeTooltipIndex); if (Number.isFinite(k)) setPick(k); }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} minTickGap={8} />
              <YAxis domain={[0, GOALS.length]} allowDecimals={false} stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} width={36} />
              <Tooltip {...TIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v, _n, it) => [`${v} de ${(it.payload as { judged: number }).judged} con muestra`, 'Cumplidos']} />
              <Bar dataKey="met" radius={[4, 4, 0, 0]} maxBarSize={28} {...draw}>
                {ws.map((_, k) => <Cell key={k} fill={ACC} fillOpacity={k === pick ? 1 : 0.45} cursor="pointer" />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>

        <ChartPanel title="Beneficio de las recomendaciones" aside="1 unidad cada una">
          <Charts>{({ Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ws.map(x => ({ d: shortWeek(x.week), pl: x.picks.pl, n: x.picks.n }))} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              onClick={e => { const k = Number(e?.activeTooltipIndex); if (Number.isFinite(k)) setPick(k); }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} minTickGap={8} />
              <YAxis stroke={AXIS} fontSize={11} tickLine={false} axisLine={false} width={48} tickFormatter={v => decimal(Number(v), 0)} />
              <ReferenceLine y={0} stroke="#52525b" />
              <Tooltip {...TIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v, _n, it) => [`${units(Number(v))} en ${(it.payload as { n: number }).n}`, 'Beneficio']} />
              <Bar dataKey="pl" radius={2} maxBarSize={28} {...draw}>
                {ws.map((x, k) => <Cell key={k} fill={x.picks.pl >= 0 ? POS : NEG} fillOpacity={k === pick ? 1 : 0.5} cursor="pointer" />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>
      </div>

      <ClvPanel rows={rows} />

      <SportsTable w={w} />

      {detail && <Detail rows={rows} ws={ws} w={w} plan={plan} />}

      <p className="text-nota leading-5 text-zinc-500">
        El beneficio y la cuota de cierre son de lo que la app recomienda (en baloncesto, las líneas con valor). Calibrado y «mejor que la
        casa» miden todas las líneas resueltas, también las que no se recomiendan, para que no salgan sesgados. Una semana con pocos casos no
        se juzga: con 20 apuestas, ganar o perder es casi todo suerte.
      </p>
    </div>
  );
}

function ChartPanel({ title, aside, children, h = 'h-52' }: { title: ReactNode; aside?: ReactNode; children: ReactNode; h?: string }) {
  return (
    <Panel title={title} aside={aside}>
      <div className={cn(h, 'px-2 pb-3 pt-2')}>{children}</div>
    </Panel>
  );
}

// Un objetivo: la cifra de la semana elegida, si se cumple y su evolución en las últimas semanas con la raya del objetivo
function GoalCard({ g, w, ws, onPick }: { g: Goal; w: WeekProgress; ws: WeekProgress[]; onPick: (k: number) => void }) {
  const draw = useDraw();
  const s = w.goals[g.id];
  const scale = g.unit === 'mil' ? 1 : 100;
  const data = ws.map((x, k) => ({ k, d: shortWeek(x.week), v: x.goals[g.id].value == null || x.goals[g.id].ok == null ? null : x.goals[g.id].value! * scale }));
  return (
    <section className="rounded-xl border border-zinc-800 bg-[var(--tv-bg)] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="text-fila font-semibold text-zinc-50">{g.label}</div>
        <Status s={s} />
      </div>
      <div className={cn('mt-1 font-score text-2xl font-semibold tnum', s.ok == null ? 'text-zinc-400' : 'text-zinc-50')}>{goalValue(g, s.value)}</div>
      <div className="text-nota text-zinc-500 tnum">{goalSub(g, w)}</div>
      <div className="mt-2 h-12" aria-hidden>
        <Charts>{({ Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip }) => <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 4, left: 4, bottom: 0 }} onClick={e => { const k = Number(e?.activeTooltipIndex); if (Number.isFinite(k)) onPick(k); }}>
            <ReferenceLine y={g.target * scale} stroke={AXIS} strokeDasharray="3 3" />
            <Line dataKey="v" type="monotone" stroke={ACC} strokeWidth={2} dot={{ r: 2, fill: ACC }} connectNulls {...draw} />
            <Tooltip {...TIP} formatter={v => [goalValue(g, Number(v) / scale), g.label]} />
          </LineChart>
        </ResponsiveContainer>}</Charts>
      </div>
      <div className="mt-1 text-nota leading-4 text-zinc-400">Objetivo: {g.text}</div>
    </section>
  );
}

// El objetivo principal, por deporte y con todas las semanas juntas: ¿el mercado va hacia lo que se recomienda?
const CLV_TEXT = { up: 'Sí: bate al cierre', down: 'No: la cuota sube después', unknown: 'Aún no se puede decir' } as const;
function ClvPanel({ rows }: { rows: PredictionRow[] }) {
  const list = useMemo(() => clvBySport(rows, Date.now() - WEEKS * 7 * 864e5), [rows]);
  return (
    <Panel title="¿Hay ventaja? La cuota de cierre por deporte" aside={`últimas ${WEEKS} semanas`}>
      {!list.length ? <Empty>Todavía no hay recomendaciones con cuota de cierre.</Empty> : (
        <ul className="divide-y divide-zinc-800">
          {list.map(s => (
            <li key={s.sport} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5">
              <span className="w-24 text-fila font-semibold text-zinc-50">{SPORT_NAME[s.sport] ?? s.sport}</span>
              <span className={cn('w-16 text-right font-score text-fila font-semibold tnum', s.verdict === 'unknown' ? 'text-zinc-300' : tone(s.clv))}>{signedPct(s.clv)}</span>
              <span className={cn('text-fila', s.verdict === 'up' ? 'text-emerald-300' : s.verdict === 'down' ? 'text-rose-300' : 'text-zinc-400')}>{CLV_TEXT[s.verdict]}</span>
              <span className="w-full text-nota text-zinc-500 tnum sm:ml-auto sm:w-auto">
                {s.margin == null || s.matches < CLV_MATCHES ? '' : `±${pct(s.margin)} · `}mejor que el cierre en el {pct(s.beat)} de {s.n.toLocaleString('es-ES')} ({s.matches} {s.matches === 1 ? 'partido' : 'partidos'})
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-zinc-800 px-4 py-2.5 text-nota leading-5 text-zinc-500">
        La cuota al recomendar frente a la de justo antes de empezar. Es el objetivo principal porque avisa mucho antes que el beneficio. Se cuenta
        por partido y con menos de {CLV_MATCHES} partidos no se dice nada. Batir al cierre es buena señal, pero para ganar dinero hay que batirlo por
        más que el margen de la casa, que suele ser del 5 al 7 %.
      </p>
    </Panel>
  );
}

function SportsTable({ w }: { w: WeekProgress }) {
  return (
    <Panel title="Por deporte" aside={weekLabel(w.week)}>
      {!w.sports.length ? <Empty>Ninguna recomendación resuelta esta semana.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr><th className="px-3 py-1.5 font-normal">deporte</th><th className="px-3 text-right font-normal">recomendaciones</th><th className="px-3 text-right font-normal">acierto</th><th className="px-3 text-right font-normal">beneficio</th><th className="px-3 text-right font-normal">ROI</th></tr>
            </thead>
            <tbody>
              {w.sports.map(s => (
                <tr key={s.sport} className="border-t border-zinc-800 text-zinc-300">
                  <td className="px-3 py-1.5">{SPORT_NAME[s.sport] ?? s.sport}</td>
                  <td className="px-3 text-right tnum">{s.n}</td>
                  <td className="px-3 text-right tnum">{s.hit == null ? '–' : pct(s.hit)}</td>
                  <td className={cn('px-3 text-right tnum', tone(s.pl))}>{units(s.pl)}</td>
                  <td className={cn('px-3 text-right tnum', s.roi != null && tone(s.roi))}>{s.roi == null ? '–' : signedPct(s.roi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// «Ver más detalle»: lo mismo con más gráficos, para quien quiera entrar en el porqué
function Detail({ rows, ws, w, plan }: { rows: PredictionRow[]; ws: WeekProgress[]; w: WeekProgress; plan: FocusPlan }) {
  const draw = useDraw();
  const data = useMemo(() => {
    let acc = 0;
    return ws.map(x => {
      acc += x.picks.pl;
      const g = x.goals;
      return {
        d: shortWeek(x.week), acc, hit: x.lines.hit == null ? null : x.lines.hit * 100, said: x.lines.said == null ? null : x.lines.said * 100,
        edge: g.market.value, clv: g.clv.value == null ? null : g.clv.value * 100, roi: g.roi.value == null ? null : g.roi.value * 100
      };
    });
  }, [ws]);
  const calib = useMemo(() => {
    const first = ws[0].week;
    const all = calibration(rows.filter(r => r.start >= `${first}T00:00:00`), 50);
    const week = new Map(calibration(rowsOfWeek(rows, w.week), 20).map(b => [b.from, b]));
    return all.map(b => ({ said: Math.round(b.said * 100), all: b.hit * 100, week: week.get(b.from) ? week.get(b.from)!.hit * 100 : null }));
  }, [rows, ws, w.week]);
  const axis = { stroke: AXIS, fontSize: 10, tickLine: false, axisLine: false } as const;

  return (
    <>
      <div className="grid gap-4 2xl:grid-cols-2">
        <ChartPanel title="Beneficio acumulado" aside={`${WEEKS} semanas, en unidades`}>
          <Charts>{({ Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" {...axis} minTickGap={8} />
              <YAxis {...axis} fontSize={11} width={48} tickFormatter={v => decimal(Number(v), 0)} />
              <ReferenceLine y={0} stroke="#52525b" />
              <Tooltip {...TIP} formatter={v => [units(Number(v)), 'Acumulado']} />
              <Area dataKey="acc" type="monotone" stroke={ACC} strokeWidth={2} fill={ACC} fillOpacity={0.08} dot={false} {...draw} />
            </AreaChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>

        <ChartPanel title="Acierta lo que dice" aside="todas las líneas, %">
          <Charts>{({ CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, left: -2, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" {...axis} minTickGap={8} />
              <YAxis {...axis} fontSize={11} width={40} domain={['auto', 'auto']} tickFormatter={v => `${v}`} />
              <Tooltip {...TIP} formatter={(v, n) => [`${decimal(Number(v))} %`, n === 'hit' ? 'Acierta' : 'Decía']} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 11, color: '#d4d4d8' }} formatter={n => (n === 'hit' ? 'Acierta' : 'Decía')} />
              <Line dataKey="said" type="monotone" stroke={AXIS} strokeDasharray="4 4" strokeWidth={2} dot={false} connectNulls {...draw} />
              <Line dataKey="hit" type="monotone" stroke={ACC} strokeWidth={2} dot={{ r: 3, fill: ACC }} connectNulls {...draw} />
            </LineChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>

        <ChartPanel title="Ventaja frente a la casa" aside="milésimas de Brier; arriba de 0, la app falla menos">
          <Charts>{({ Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: -2, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" {...axis} minTickGap={8} />
              <YAxis {...axis} fontSize={11} width={40} tickFormatter={tick} />
              <ReferenceLine y={0} stroke="#52525b" />
              <Tooltip {...TIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={v => [`${decimal(Number(v))} milésimas`, 'Ventaja']} />
              <Bar dataKey="edge" radius={2} maxBarSize={28} {...draw}>
                {data.map((x, k) => <Cell key={k} fill={(x.edge ?? 0) >= 0 ? POS : NEG} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>

        <ChartPanel title="Cuota de cierre (CLV)" aside="%; arriba de 0, el mercado fue hacia lo recomendado">
          <Charts>{({ Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: -2, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" {...axis} minTickGap={8} />
              <YAxis {...axis} fontSize={11} width={40} tickFormatter={tick} />
              <ReferenceLine y={0} stroke="#52525b" />
              <Tooltip {...TIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={v => [`${decimal(Number(v))} %`, 'CLV']} />
              <Bar dataKey="clv" radius={2} maxBarSize={28} {...draw}>
                {data.map((x, k) => <Cell key={k} fill={(x.clv ?? 0) >= 0 ? POS : NEG} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>

        <ChartPanel title="Calibración: cuando dice X %, ¿sale un X %?" aside="la raya: acertar justo lo que dice" h="h-64">
          {!calib.length ? <Empty>Aún no hay tramos con casos suficientes.</Empty> : (
            <Charts>{({ CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
              <LineChart data={calib} margin={{ top: 8, right: 12, left: -4, bottom: 8 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="said" type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} {...axis} tickFormatter={v => `${v} %`} />
                <YAxis domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} {...axis} fontSize={11} width={40} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 100, y: 100 }]} stroke={AXIS} strokeDasharray="3 3" />
                <Tooltip {...TIP} labelFormatter={v => `Decía ${v} %`} formatter={(v, n) => [`${decimal(Number(v))} %`, n === 'all' ? `Acierta (${WEEKS} semanas)` : 'Acierta (esta semana)']} />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 11, color: '#d4d4d8' }} formatter={n => (n === 'all' ? `${WEEKS} semanas` : 'Esta semana')} />
                <Line dataKey="all" type="monotone" stroke={AXIS} strokeWidth={2} dot={{ r: 3, fill: AXIS }} {...draw} />
                <Line dataKey="week" type="monotone" stroke={ACC} strokeWidth={2} dot={{ r: 4, fill: ACC }} connectNulls {...draw} />
              </LineChart>
            </ResponsiveContainer>}</Charts>
          )}
        </ChartPanel>

        <ChartPanel title="ROI por semana" aside="%; la raya, el objetivo (+2 %)">
          <Charts>{({ CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, left: -2, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="d" {...axis} minTickGap={8} />
              <YAxis {...axis} fontSize={11} width={40} tickFormatter={tick} />
              <ReferenceLine y={0} stroke="#52525b" />
              <ReferenceLine y={2} stroke={POS} strokeDasharray="3 3" />
              <Tooltip {...TIP} formatter={v => [`${decimal(Number(v))} %`, 'ROI']} />
              <Line dataKey="roi" type="monotone" stroke={ACC} strokeWidth={2} dot={{ r: 3, fill: ACC }} connectNulls {...draw} />
            </LineChart>
          </ResponsiveContainer>}</Charts>
        </ChartPanel>
      </div>

      <Panel title="Todas las semanas">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="text-zinc-500">
              <tr>
                <th className="px-3 py-1.5 font-normal">semana</th><th className="px-3 font-normal">foco</th><th className="px-3 text-right font-normal">objetivos</th>
                <th className="px-3 text-right font-normal">recomendaciones</th><th className="px-3 text-right font-normal">beneficio</th>
                <th className="px-3 text-right font-normal">ROI</th><th className="px-3 text-right font-normal">acierta · decía</th>
                <th className="px-3 text-right font-normal">vs casa</th><th className="px-3 text-right font-normal">CLV</th>
              </tr>
            </thead>
            <tbody>
              {[...ws].reverse().map(x => (
                <tr key={x.week} className={cn('border-t border-zinc-800 text-zinc-300', x.week === w.week && 'bg-zinc-800/40')}>
                  <td className="px-3 py-1.5">{weekLabel(x.week)}{x.current ? <span className="text-zinc-500"> (en curso)</span> : null}</td>
                  <td className="px-3">{focusName(focusAt(plan, x.week))}</td>
                  <td className="px-3 text-right tnum">{x.judged ? `${x.met}/${x.judged}` : '–'}</td>
                  <td className="px-3 text-right tnum">{x.picks.n}</td>
                  <td className={cn('px-3 text-right tnum', tone(x.picks.pl))}>{x.picks.n ? units(x.picks.pl) : '–'}</td>
                  <td className="px-3 text-right tnum">{x.picks.roi == null ? '–' : signedPct(x.picks.roi)}</td>
                  <td className="px-3 text-right tnum">{x.lines.hit == null ? '–' : `${pct(x.lines.hit)} · ${pct(x.lines.said!)}`}</td>
                  <td className="px-3 text-right tnum">{x.goals.market.value == null ? '–' : decimal(x.goals.market.value)}</td>
                  <td className="px-3 text-right tnum">{x.picks.clv == null ? '–' : signedPct(x.picks.clv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

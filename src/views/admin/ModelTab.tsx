// Acierto del modelo (panel de administración): las recomendaciones que ha hecho la app en los cinco deportes, se apostaran o no,
// ya resueltas, frente a lo que decía. ¿Cuando dice 60 % sale un 60 %? ¿Daría dinero apostar 1 unidad a cada una? ¿En qué
// competiciones, mercados y casas? ¿Acierta más el modelo o la casa? ¿Se mueve la cuota hacia lo que decía (CLV)? Las guarda
// bets.predictions (server/services/bets/predictions.js) y sólo las ven los administradores (/api/admin/predictions).
import { useMemo, useState, type ReactNode } from 'react';
import { Charts } from '@/components/Charts';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useDraw } from '@/lib/motion';
import { cn, odd, pct, tone } from '@/lib/format';
import { BOOKS_APART, tooFar } from '@/lib/value';
import { isDoubt, isPick } from '@/lib/model-progress';
import { MIN_GROUP, MIN_PRECISE, tuningHealth, weekly, type TuningHealth, type WeekGroup, type WeekSummary } from '@/lib/model-weeks';
import type { GapBand, HitTable, ModelTuningRow, ModelWatch, PredictionQueue, PredictionReport, PredictionRow, Sport } from '@/lib/types';
import { Button, chip, Empty, ErrorBox, Loading, Tabs, td, th } from '@/components/ui';
import { Panel, panel, TvTabs } from '@/components/viz';

type SportF = 'all' | Sport;
type RangeF = '30' | '90' | 'all';
type ScopeF = 'picks' | 'doubt' | 'lines';
type GroupF = 'league' | 'market' | 'price' | 'ev' | 'lead' | 'book' | 'gap' | 'sport';

// Qué es una recomendación (isPick): src/lib/model-progress.ts, el mismo criterio que el Resumen semanal

const SPORT_NAME: Record<string, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'Esports' };
const SPORT_ORDER: Sport[] = ['basket', 'tennis', 'football', 'mma', 'lol'];
// La competición tal como se guarda (en baloncesto, el código de la liga en mayúsculas) y cómo se enseña
const LEAGUE_NAME: Record<string, string> = { NBA: 'NBA', WNBA: 'WNBA', NBL: 'NBL', EUROLEAGUE: 'Euroliga', EUROCUP: 'EuroCup' };
const leagueName = (l: string) => LEAGUE_NAME[l] ?? (l || 'Sin competición');
// Movimiento de la cuota desde la primera vez que se recomendó hasta la última antes de empezar (CLV): +5 % es que la
// cuota bajó un 5 %, es decir, que el mercado fue hacia lo que decía el modelo. La última es la que se vio por última vez en la
// app antes del partido, que suele estar cerca del cierre, pero no siempre
const clv = (r: PredictionRow) => (r.firstPrice > 1 && r.price > 1 ? r.firstPrice / r.price - 1 : null);
// CLV de verdad: la cuota de la primera vez que se recomendó frente a la de cierre de la casa (la última del histórico antes de
// empezar, bets/closing.js). Positivo de forma constante = el modelo ve antes que el mercado; es lo que dice si tiene ventaja
const clvClose = (r: PredictionRow) => (r.firstPrice > 1 && r.closePrice && r.closePrice > 1 ? r.firstPrice / r.closePrice - 1 : null);
const decided = (r: PredictionRow) => r.status !== 'void';
const won = (r: PredictionRow) => r.status === 'won';
// Beneficio de apostar 1 unidad: la nula devuelve lo apostado. Sin casa (líneas del modelo sin cuota, a la cuota justa) no hay
// beneficio que contar: no entran en el beneficio ni en el ROI
const priced = (r: PredictionRow) => !!r.book;
const profit = (r: PredictionRow) => (!priced(r) ? 0 : r.status === 'won' ? r.price - 1 : r.status === 'lost' ? -1 : 0);

// Resumen de un grupo: cuántas, acierto real frente al que esperaba y beneficio a 1 unidad
type Sum = ReturnType<typeof sum>;
function sum(rows: PredictionRow[]) {
  const d = rows.filter(decided);
  const hit = d.length ? d.filter(won).length / d.length : 0;
  const said = d.length ? d.reduce((s, r) => s + r.p, 0) / d.length : 0;
  const pl = rows.reduce((s, r) => s + profit(r), 0);
  const cl = rows.map(clvClose).filter((v): v is number => v != null);
  const withBook = rows.filter(priced);
  return { n: rows.length, decided: d.length, hit, said, pl, roi: withBook.length ? pl / withBook.length : 0, ev: withBook.length ? withBook.reduce((s, r) => s + r.ev, 0) / withBook.length : 0,
    clv: cl.length ? cl.reduce((a, v) => a + v, 0) / cl.length : null, clvN: cl.length };
}
// Margen al 95 % de un porcentaje con n casos: con pocas, la diferencia no dice nada
const margin = (p: number, n: number) => (n ? 1.96 * Math.sqrt(Math.max(p * (1 - p), 0.01) / n) : 1);
// Brier: error cuadrático medio de la probabilidad (0 perfecto; 0,25 es decir siempre 50 %)
const brier = (rows: PredictionRow[], p: (r: PredictionRow) => number | null) => {
  const xs = rows.filter(r => decided(r) && p(r) != null);
  return xs.length ? xs.reduce((s, r) => s + (p(r)! - (won(r) ? 1 : 0)) ** 2, 0) / xs.length : null;
};
const PRICE_BANDS: [number, number, string][] = [[1, 1.5, 'Hasta 1,50'], [1.5, 2, '1,50-2'], [2, 3, '2-3'], [3, 5, '3-5'], [5, 8, '5-8'], [8, 1e9, 'Más de 8']];
const EV_BANDS: [number, number, string][] = [[-99, 0, 'Valor negativo'], [0, 0.05, 'Hasta 5 %'], [0.05, 0.1, '5-10 %'], [0.1, 0.2, '10-20 %'], [0.2, 99, 'Más de 20 %']];
// Antelación: cuántas horas antes del partido se recomendó por primera vez. Con el CLV dice si conviene apostar pronto (la
// cuota de la primera vez bate al cierre) o esperar
const LEAD_BANDS: [number, number, string][] = [[-1e9, 3, 'Menos de 3 h antes'], [3, 12, '3 a 12 h antes'], [12, 24, '12 a 24 h antes'], [24, 48, '24 a 48 h antes'], [48, 1e9, 'Más de 48 h antes']];
// Lo lejos que estaba el modelo de la casa (tooFar, como en las recomendaciones): las de baloncesto «muy por encima» no se
// recomiendan desde el 27-12-2026 (dudosas) y aquí se miden aparte, para saber si con más datos ganan (farOver de value.ts)
const gapOf = (r: PredictionRow) => r.pModel == null || r.pMarket == null ? 'Sin probabilidad de la casa'
  : !tooFar(r.pModel, r.pMarket) ? 'Cerca de la casa' : r.pModel > r.pMarket ? 'Muy por encima de la casa' : 'Muy por debajo de la casa';
const leadOf = (r: PredictionRow) => (r.firstAt ? (+new Date(r.start) - +new Date(r.firstAt)) / 3600e3 : NaN);
// Casos con cuota de cierre por debajo de los cuales el CLV de un grupo no dice mucho
const CLV_MIN = 30;
const units = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2).replace('.', ',')} u`;
const signedPct = (v: number) => `${v > 0 ? '+' : ''}${pct(v)}`;
// Fuera del margen por azar: verde si acierta más de lo que decía, rojo si menos
const offTone = (hit: number, said: number, n: number) => (Math.abs(hit - said) > margin(said, n) ? (hit > said ? 'text-emerald-400' : 'text-rose-400') : 'text-zinc-50');

function groupRows(rows: PredictionRow[], key: (r: PredictionRow) => string) {
  const m = new Map<string, PredictionRow[]>();
  for (const r of rows) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m].map(([k, rs]) => ({ key: k, ...sum(rs) })).sort((a, b) => b.n - a.n);
}
const bands = (rows: PredictionRow[], list: [number, number, string][], v: (r: PredictionRow) => number) =>
  list.map(([lo, hi, label]) => ({ key: label, ...sum(rows.filter(r => v(r) >= lo && v(r) < hi)) })).filter(x => x.n);

export default function ModelTab() {
  const q = useQuery({ queryKey: ['admin', 'predictions'], queryFn: () => window.api.admin.predictions(), staleTime: 60e3 });
  const [sport, setSport] = useState<SportF>('all');
  const [range, setRange] = useState<RangeF>('all');
  const [scope, setScope] = useState<ScopeF>('picks');
  // Competición: sólo con un deporte elegido; al cambiar de deporte vuelve a todas
  const [league, setLeague] = useState<string>('all');
  const pickSport = (s: SportF) => { setSport(s); setLeague('all'); };
  const rows = useMemo(() => {
    const since = range === 'all' ? 0 : Date.now() - Number(range) * 864e5;
    return (q.data?.rows ?? []).filter(r => (sport === 'all' || r.sport === sport) && (league === 'all' || r.league === league)
      && +new Date(r.start) >= since && (scope === 'lines' ? !r.extra : scope === 'doubt' ? isDoubt(r) : isPick(r)));
  }, [q.data, sport, league, range, scope]);
  // El resumen semanal va siempre por semanas: no le afecta el periodo
  const weekRows = useMemo(() => (q.data?.rows ?? []).filter(r => (sport === 'all' || r.sport === sport) && (league === 'all' || r.league === league)
    && (scope === 'lines' ? !r.extra : scope === 'doubt' ? isDoubt(r) : isPick(r))), [q.data, sport, league, scope]);
  // Sólo los deportes que ya tienen alguna resuelta, y las competiciones del elegido de la que más a la que menos
  const sports = useMemo(() => SPORT_ORDER.filter(s => (q.data?.rows ?? []).some(r => r.sport === s)), [q.data]);
  const leagues = useMemo(() => {
    if (sport === 'all') return [];
    const n = new Map<string, number>();
    for (const r of q.data?.rows ?? []) if (r.sport === sport) n.set(r.league, (n.get(r.league) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  }, [q.data, sport]);

  if (q.isLoading) return <Loading label="Cargando las recomendaciones resueltas…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const data = q.data!;

  const toolbar = (
    <div className={cn(panel, 'mb-4 flex flex-col gap-3 p-3 sm:p-4')}>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={sport} onChange={pickSport} items={[{ value: 'all' as SportF, label: 'Todo' }, ...sports.map(s => ({ value: s as SportF, label: SPORT_NAME[s] }))]} />
        <Tabs value={range} onChange={setRange} items={[{ value: '30', label: '30 días' }, { value: '90', label: '90 días' }, { value: 'all', label: 'Siempre' }]} />
        <Tabs value={scope} onChange={setScope} items={[{ value: 'picks', label: 'Recomendadas' }, { value: 'doubt', label: 'Dudosas' }, { value: 'lines', label: 'Todas las líneas' }]} />
        {data.since && <span className="text-xs text-zinc-500 lg:ml-auto">Registro desde el {new Date(data.since).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
      </div>
      {(data.sampled && scope === 'lines' || sport !== 'all') && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500">
          {data.sampled && scope === 'lines' && <span>De las líneas no recomendadas de baloncesto se enseña una muestra al azar de 1.500 por semana ({data.sampled.shown.toLocaleString('es-ES')} de {data.sampled.total.toLocaleString('es-ES')} en total).</span>}
          {sport !== 'all' && <a href={`/api/admin/predictions/export?sport=${sport}&days=90`} download className="flex items-center gap-1.5 text-amber-400 hover:underline sm:ml-auto"><Download size={13} />Descargar las de {SPORT_NAME[sport].toLowerCase()} de los últimos 90 días (CSV)</a>}
        </div>
      )}
      {leagues.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/70 pt-3" role="group" aria-label="Competición">
          {[{ v: 'all', label: 'Todas' }, ...leagues.map(l => ({ v: l, label: leagueName(l) }))].map(x => (
            <button key={x.v} type="button" className={chip(league === x.v)} aria-pressed={league === x.v} onClick={() => setLeague(x.v)}>{x.label}</button>
          ))}
        </div>
      )}
    </div>
  );
  if (!rows.length) return (
    <>
      {toolbar}
      <Watch />
      <Registry data={data} sport={sport} />
      {(sport === 'all' || sport === 'basket') && <Published />}
      <WeeklySummary rows={weekRows} sport={sport} />
      <Tunings sport={sport} />
      <Empty>
        Todavía no hay recomendaciones resueltas{sport !== 'all' ? ` de ${league !== 'all' ? leagueName(league) : SPORT_NAME[sport].toLowerCase()}` : ''}{scope === 'picks' && (sport === 'basket' || sport === 'all') ? ' entre las recomendadas (prueba con «Todas las líneas»)' : ''}.
        Se guardan todas las líneas que calcula el modelo de baloncesto y las recomendaciones de tenis, fútbol y MMA que se ven en la app; cuando
        acaban sus partidos se resuelven solas y salen aquí. Hacen falta unas cuantas decenas para que las cifras digan algo.
      </Empty>
    </>
  );

  const S = sum(rows);
  const nWon = rows.filter(won).length, nVoid = S.n - S.decided, nLost = S.decided - nWon;
  const m = margin(S.said, S.decided);
  const verdict = S.decided < 30 ? 'Todavía son pocas para sacar conclusiones.'
    : Math.abs(S.hit - S.said) <= m ? `Calibrado: la diferencia con lo que esperaba cabe en lo que da el azar con ${S.decided.toLocaleString('es-ES')} casos (±${pct(m)}).`
    : S.hit < S.said ? 'Acierta menos de lo que dice: el modelo es optimista.' : 'Acierta más de lo que dice: el modelo es prudente.';
  const clvs = rows.map(clv).filter((v): v is number => v != null);
  const clvAvg = clvs.length ? clvs.reduce((a, v) => a + v, 0) / clvs.length : null;
  const clvBeat = clvs.length ? clvs.filter(v => v > 0).length / clvs.length : null;
  const closes = rows.map(clvClose).filter((v): v is number => v != null);
  const closeAvg = closes.length ? closes.reduce((a, v) => a + v, 0) / closes.length : null;
  const closeBeat = closes.length ? closes.filter(v => v > 0).length / closes.length : null;
  // Calibración por tramos de probabilidad
  const buckets = [[0, 0.3], [0.3, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 1.01]].map(([lo, hi]) => {
    const rs = rows.filter(r => decided(r) && r.p >= lo && r.p < hi);
    return { lo, hi, ...sum(rs) };
  }).filter(b => b.n);
  // Quién acierta más, con las mismas recomendaciones: el modelo solo, la casa sin margen o la mezcla que enseña la app
  const both = rows.filter(r => r.pModel != null && r.pMarket != null);
  const briers = [['El modelo solo', brier(both, r => r.pModel)], ['La casa, sin su margen', brier(both, r => r.pMarket)], ['Lo que enseña la app', brier(both, r => r.p)]] as const;
  // La cuota entre la primera y la última vez que se recomendó: si baja, el mercado se movió hacia lo que decía el modelo
  const moved = rows.filter(r => r.firstPrice && r.price !== r.firstPrice);
  const down = moved.filter(r => r.price < r.firstPrice).length;

  const groups: Record<GroupF, { label: string; rows: (Sum & { key: string })[] }> = {
    league: { label: 'Competición', rows: groupRows(rows, r => (sport === 'all' ? `${SPORT_NAME[r.sport] ?? r.sport} · ` : '') + leagueName(r.league)) },
    market: { label: 'Mercado', rows: groupRows(rows, r => (sport === 'all' ? `${SPORT_NAME[r.sport] ?? r.sport} · ` : '') + r.group) },
    price: { label: 'Cuota', rows: bands(rows, PRICE_BANDS, r => r.price) },
    ev: { label: 'Valor que veía', rows: bands(rows, EV_BANDS, r => r.ev) },
    lead: { label: 'Antelación', rows: bands(rows.filter(r => !Number.isNaN(leadOf(r))), LEAD_BANDS, leadOf) },
    book: { label: 'Casa', rows: groupRows(rows, r => r.book || 'Sin casa') },
    gap: { label: 'Frente a la casa', rows: groupRows(rows, r => (sport === 'all' ? `${SPORT_NAME[r.sport] ?? r.sport} · ` : '') + gapOf(r)) },
    sport: { label: 'Deporte', rows: groupRows(rows, r => SPORT_NAME[r.sport] ?? r.sport) }
  };

  return (
    <>
      {toolbar}
      <Watch />
      <Registry data={data} sport={sport} />
      {(sport === 'all' || sport === 'basket') && <Published />}
      <WeeklySummary rows={weekRows} sport={sport} />
      <Tunings sport={sport} />

      <section className={cn(panel, 'mb-4 grid overflow-hidden 2xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]')} aria-label="Resumen">
        <div className="flex flex-col gap-3 border-b border-zinc-800 p-5 2xl:border-b-0 2xl:border-r">
          <div className="label-data text-zinc-400">Acierto</div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className={cn('font-score text-5xl font-semibold leading-none tracking-tight tnum', offTone(S.hit, S.said, S.decided))}>{pct(S.hit)}</span>
            <span className="text-sm text-zinc-400">esperaba <span className="text-zinc-200 tnum">{pct(S.said)}</span></span>
          </div>
          <HitBar hit={S.hit} said={S.said} band={m} tall />
          <p className="text-[13px] leading-5 text-zinc-300">{verdict}</p>
        </div>
        <div className="grid grid-cols-1 divide-y divide-zinc-800 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Metric label="Resueltas" value={S.n.toLocaleString('es-ES')}
            sub={<><span className="text-emerald-400">{nWon} ganadas</span> · <span className="text-rose-400">{nLost} perdidas</span>{nVoid ? ` · ${nVoid} nulas` : ''}</>}>
            <SplitBar won={nWon} lost={nLost} none={nVoid} />
          </Metric>
          <Metric label="A 1 unidad cada una" value={units(S.pl)} valueClass={tone(S.pl)} sub={<>ROI <span className={tone(S.roi)}>{signedPct(S.roi)}</span> · esperaba {signedPct(S.ev)}</>} />
          {closeAvg != null
            ? <Metric label="CLV (frente al cierre)" value={signedPct(closeAvg)} valueClass={tone(closeAvg)}
                sub={`mejor que el cierre en el ${pct(closeBeat!)} de ${closes.length.toLocaleString('es-ES')}${clvAvg == null ? '' : ` · movimiento visto ${signedPct(clvAvg)}`}`} />
            : <Metric label="Movimiento de la cuota" value={clvAvg == null ? '–' : signedPct(clvAvg)} valueClass={clvAvg == null ? undefined : tone(clvAvg)}
                sub={clvBeat == null ? 'sin datos' : `bajó en el ${pct(clvBeat)} · cuota media ${odd(rows.reduce((s, r) => s + r.price, 0) / rows.length)} · sin cuotas de cierre todavía`} />}
        </div>
      </section>
      {S.decided < 100 && <p className="-mt-2 mb-4 text-xs text-zinc-500">Con menos de 100 resueltas, las cifras se mueven mucho de un día a otro: míralas como orientación.</p>}

      <ProfitCurve rows={rows} />

      <div className="mb-4 grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <Panel title="¿Cuando dice X %, sale X %?" aside="Calibración">
          <div className="flex flex-col gap-3 p-4">
            <Lead>Las recomendaciones agrupadas por la probabilidad que daba el modelo, frente a las que salieron de verdad. Un modelo bien calibrado tiene cada barra en su raya.</Lead>
            {buckets.map(b => (
              <div key={b.lo} className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3">
                <span className="text-xs text-zinc-400 tnum">{Math.round(b.lo * 100)}-{Math.min(100, Math.round(b.hi * 100))} %</span>
                <HitBar hit={b.hit} said={b.said} band={margin(b.said, b.decided)} />
                <span className="w-[104px] text-right text-xs tnum">
                  <span className={cn('font-semibold', offTone(b.hit, b.said, b.decided))}>{pct(b.hit)}</span>
                  <span className="text-zinc-500"> · {b.decided}</span>
                </span>
              </div>
            ))}
            <Legend>
              <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-zinc-400 align-middle" />lo que salió</span>
              <span><i className="mr-1.5 inline-block h-3 w-0.5 bg-amber-400 align-middle" />lo que decía</span>
              <span><i className="mr-1.5 inline-block h-2 w-3 rounded-sm bg-zinc-700 align-middle" />margen por azar</span>
              <span>verde o rojo: fuera del margen · el número pequeño son los casos</span>
            </Legend>
          </div>
        </Panel>

        <Panel title="¿Quién acierta más?" aside="Brier: más bajo, mejor">
          <div className="flex flex-col gap-3 p-4">
            {both.length < 20 ? <p className="text-[13px] text-zinc-400">Hacen falta al menos 20 recomendaciones con la probabilidad de la casa para compararlas.</p> : (
              <>
                {briers.map(([label, v]) => {
                  const best = v != null && v === Math.min(...briers.map(([, x]) => x ?? 9));
                  return (
                    <div key={label} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-[13px]">
                        <span className={best ? 'text-zinc-100' : 'text-zinc-400'}>{label}</span>
                        <span className={cn('font-semibold tnum', best ? 'text-emerald-400' : 'text-zinc-100')}>{v?.toFixed(4).replace('.', ',')}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-800">
                        <div className={cn('h-full rounded-full', best ? 'bg-emerald-500/80' : 'bg-zinc-500')} style={{ width: `${Math.min(100, ((v ?? 0) / 0.3) * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
                <p className="text-xs leading-5 text-zinc-500">Sobre las mismas {both.length} {scope === 'lines' ? 'líneas' : 'recomendaciones'}; 0,25 es decir siempre 50 %. Para decidir cuánto debe pesar el modelo, mira «Todas las líneas»: en las recomendadas, que son justo en las que no está de acuerdo con la casa, la casa sale siempre mejor.</p>
                {moved.length >= 10 && (
                  <p className="border-t border-zinc-800/70 pt-3 text-xs leading-5 text-zinc-400">
                    La cuota bajó en el <span className="font-semibold text-zinc-100">{Math.round((down / moved.length) * 100)} %</span> de las {moved.length} que se movieron mientras se recomendaban: si es más de la mitad, el mercado tiende a ir hacia lo que decía el modelo.
                  </p>
                )}
              </>
            )}
          </div>
        </Panel>
      </div>

      {(sport === 'all' || sport === 'basket') && <GapBands list={data.gaps ?? []} />}
      <Breakdown groups={groups} sportAll={sport === 'all'} />
      <RecentResolved rows={rows} />
    </>
  );
}

const Lead = ({ children }: { children: ReactNode }) => <p className="text-xs leading-5 text-zinc-500">{children}</p>;

// Estado del registro: cuántas hay en cada punto del camino, del deporte elegido o de todos. Aquí sólo se analizan las resueltas;
// el resto son partidos por jugar (de baloncesto se guardan todas las líneas: cientos por partido), en juego, acabados esperando
// resultado o que no se pudieron resolver en 4 días
const STAGES: { key: keyof Omit<PredictionQueue, 'oldestWaiting'>; label: string; dot: string; what: string }[] = [
  { key: 'resolved', label: 'Resueltas', dot: 'bg-emerald-500/80', what: 'Con resultado: son las que se analizan aquí.' },
  { key: 'upcoming', label: 'Por jugar', dot: 'bg-zinc-600', what: 'Partidos que todavía no han empezado.' },
  { key: 'playing', label: 'En juego', dot: 'bg-zinc-400', what: 'Empezaron hace menos de 2 horas.' },
  { key: 'waiting', label: 'Esperando resultado', dot: 'bg-amber-400', what: 'Acabados: se resuelven solos cada 5 minutos.' },
  { key: 'unknown', label: 'Sin resolver', dot: 'bg-rose-500/70', what: 'Sin resultado en 4 días (aplazados, mercados raros): fuera de las cuentas.' }
];
function Registry({ data, sport }: { data: PredictionReport; sport: SportF }) {
  const empty: PredictionQueue = { resolved: 0, upcoming: 0, playing: 0, waiting: 0, unknown: 0, oldestWaiting: null };
  const q = sport === 'all' ? data.queue : data.queue.bySport[sport] ?? empty;
  const total = STAGES.reduce((s, x) => s + q[x.key], 0);
  if (!total) return null;
  const n = (v: number) => v.toLocaleString('es-ES');
  // Más de 12 h esperando resultado ya no es lo normal: el resolvedor no encuentra el resultado de ese partido
  const stuck = q.waiting > 0 && q.oldestWaiting && Date.now() - +new Date(q.oldestWaiting) > 12 * 3600e3;
  return (
    <Panel title="Estado del registro" aside={`${n(total)} en total${sport === 'all' ? '' : ` de ${SPORT_NAME[sport].toLowerCase()}`}`} className="mb-4">
      <div className="flex flex-col gap-4 p-4">
        <Lead>Todo lo que ha guardado la app, se haya resuelto o no, sin los filtros de periodo ni de recomendadas. De baloncesto se guardan todas las líneas que calcula el modelo (cientos por partido), así que casi siempre hay miles por jugar.</Lead>
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
          {STAGES.map(x => q[x.key] > 0 && <div key={x.key} className={x.dot} style={{ width: `${Math.max(0.6, (q[x.key] / total) * 100)}%` }} />)}
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 2xl:grid-cols-5">
          {STAGES.map(x => (
            <div key={x.key} className="min-w-0">
              <dt className="flex items-center gap-2 text-xs text-zinc-400"><i className={cn('inline-block h-2 w-2 shrink-0 rounded-sm', x.dot)} />{x.label}</dt>
              <dd className="mt-0.5 font-score text-lg font-semibold text-zinc-50 tnum">{n(q[x.key])}</dd>
              <dd className="text-[11px] leading-4 text-zinc-500">{x.what}</dd>
            </div>
          ))}
        </dl>
        {stuck && (
          <p className="rounded-md bg-rose-500/10 px-3 py-2 text-[13px] leading-5 text-rose-200" role="status">
            Hay {n(q.waiting)} esperando resultado y la más antigua es de un partido del {new Date(q.oldestWaiting!).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.
            Lo normal es que se resuelvan en menos de una hora: si no bajan, el resolvedor no encuentra esos resultados (mira el registro del servicio bets).
          </p>
        )}
      </div>
    </Panel>
  );
}

// El acierto de las recomendaciones de baloncesto publicadas en los partidos (bets.published_picks: su cuota y su hora no se pueden
// cambiar) y, aparte y marcada, la simulación con las líneas que ya había. La simulación sólo se enseña aquí
function Published() {
  const q = useQuery({ queryKey: ['admin', 'published'], queryFn: () => window.api.admin.published(), staleTime: 60e3 });
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return null;
  const d = q.data, day = (s: string) => new Date(s).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }), n = d.real.total?.decided ?? 0;
  return (
    <div className="mb-4 grid grid-cols-1 gap-4">
      <Panel title="Recomendaciones publicadas" aside="Baloncesto">
        <div className="flex flex-col gap-3 p-4">
          <Lead>{d.since ? `Las que han salido en la ficha de cada partido desde el ${day(d.since)}, a la cuota de cuando se publicaron.` : 'Todavía no se ha publicado ninguna.'} {d.pending ? `${d.pending} por resolver.` : ''} {d.wrong ? `${d.wrong} con lectura errónea de la casa: se conservan, pero no cuentan.` : ''} {n < d.need ? `En los partidos sale «Aún estamos midiendo el acierto» hasta llegar a ${d.need} resueltas (van ${n}).` : ''}</Lead>
          <HitRows t={d.real} />
        </div>
      </Panel>
      <Panel title="Simulación: no son recomendaciones publicadas" aside="Baloncesto">
        <div className="flex flex-col gap-3 p-4">
          <Lead>Lo que habría salido con las reglas de ahora en los partidos desde el {day(d.simulation.since)}, con las líneas guardadas y su última cuota antes de empezar. Nadie las vio así: sólo sirve para decidir, y no sale fuera de Administración.</Lead>
          <HitRows t={d.simulation} />
        </div>
      </Panel>
      <Panel title="Dudosas: el modelo y la casa no coinciden" aside="Baloncesto">
        <div className="flex flex-col gap-3 p-4">
          <Lead>Tendrían valor, pero el modelo ve mucho más que la casa. Desde el 27 de diciembre de 2026 no se recomiendan ni cuentan para el acierto ni para las {d.need}. Se miden aquí, con las líneas guardadas desde el {day(d.doubtful.since)} y su última cuota antes de empezar. Las que se publicaron antes de esa regla siguen contando arriba.</Lead>
          <HitRows t={d.doubtful} />
        </div>
      </Panel>
    </div>
  );
}
function HitRows({ t }: { t: HitTable }) {
  if (!t.total) return <p className="text-[13px] text-zinc-400">Ninguna resuelta todavía.</p>;
  const right = th + ' text-right', num = td + ' text-right tabular-nums';
  const rows = [['', [t.total]], ['Tipo', t.kind], ['Cuota', t.price], ['Valor', t.ev]] as const;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px]">
        <thead><tr><th className={th}>Grupo</th><th className={right}>Resueltas</th><th className={right}>Partidos</th><th className={right}>Esperaba</th><th className={right}>Acierto</th><th className={right}>A 1 unidad</th><th className={right}>Por unidad (margen)</th></tr></thead>
        <tbody className="divide-y divide-zinc-800/70">
          {rows.flatMap(([label, list]) => list.map(g => (
            <tr key={label + g.key}>
              <td className={td}>{label && <span className="text-zinc-500">{label} · </span>}{g.key}{g.games < 100 && <span className="ml-2 text-xs text-zinc-500">poca muestra</span>}</td>
              <td className={num}>{g.decided}</td><td className={num + ' text-zinc-400'}>{g.games}</td><td className={num}>{pct(g.said)}</td><td className={num + ' font-semibold'}>{pct(g.hit)}</td>
              <td className={cn(num, tone(g.units))}>{units(g.units)}</td><td className={num}>{signedPct(g.roi)} <span className="text-zinc-500">({signedPct(g.lo)} a {signedPct(g.hi)})</span></td>
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  );
}

// ¿Es bueno el límite de BOOKS_APART (15 puntos)? Las líneas de baloncesto con dos casas o más, según lo que se separan: lo que decían
// de media, la más baja y lo que salió. Se guardan desde el 26-12-2026 y no les afecta el periodo elegido
function GapBands({ list }: { list: GapBand[] }) {
  return (
    <Panel title="Cuando las casas no coinciden" aside="Baloncesto" className="mb-4">
      <div className="flex flex-col gap-3 p-4">
        <Lead>Lo que se separan las casas en la misma línea. Por encima de {Math.round(BOOKS_APART * 100)} puntos se calcula con la más baja y no se recomienda. Si ahí lo que sale se parece más a la media que a la más baja, el límite es demasiado prudente.</Lead>
        {!list.length ? <p className="text-[13px] text-zinc-400">Todavía no hay ninguna resuelta: se guardan desde el 26 de diciembre de 2026.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px]">
              <thead><tr><th className={th}>Separación</th><th className={th + ' text-right'}>Líneas</th><th className={th + ' text-right'}>Partidos</th><th className={th + ' text-right'}>Media</th><th className={th + ' text-right'}>Más baja</th><th className={th + ' text-right'}>Salió</th><th className={th + ' text-right'}>A 1 unidad</th></tr></thead>
              <tbody className="divide-y divide-zinc-800/70">
                {list.map(g => {
                  const from = Math.round(g.from * 100);
                  return (
                    <tr key={from}>
                      <td className={td}>{from === 20 ? 'Más de 20 puntos' : `${from} a ${from + 5} puntos`}{g.games < 20 && <span className="ml-2 text-xs text-zinc-500">poca muestra</span>}</td>
                      <td className={td + ' text-right tabular-nums'}>{g.n.toLocaleString('es-ES')}</td><td className={td + ' text-right tabular-nums text-zinc-400'}>{g.games}</td>
                      <td className={td + ' text-right tabular-nums'}>{pct(g.avg)}</td><td className={td + ' text-right tabular-nums'}>{pct(g.low)}</td>
                      <td className={td + ' text-right font-semibold tabular-nums'}>{pct(g.hit)}</td><td className={cn(td, 'text-right tabular-nums', tone(g.units))}>{units(g.units)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

// Una cifra de la cabecera
function Metric({ label, value, sub, valueClass, children }: { label: string; value: ReactNode; sub?: ReactNode; valueClass?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1.5 p-5">
      <div className="label-data text-zinc-400">{label}</div>
      <div className={cn('whitespace-nowrap font-score text-[26px] font-semibold leading-8 tracking-tight tnum text-zinc-50', valueClass)}>{value}</div>
      {children}
      {sub && <div className="text-xs leading-5 text-zinc-500">{sub}</div>}
    </div>
  );
}

// Lo que salió (barra), lo que decía (raya del acento) y el margen por azar alrededor de lo que decía (franja)
function HitBar({ hit, said, band, tall }: { hit: number; said: number; band: number; tall?: boolean }) {
  const at = (v: number) => `${Math.max(0, Math.min(100, v * 100))}%`;
  return (
    <div className={cn('relative rounded-full bg-zinc-800/80', tall ? 'h-3' : 'h-2')}>
      <div className="absolute inset-y-0 rounded-full bg-zinc-700" style={{ left: at(said - band), width: `calc(${at(said + band)} - ${at(said - band)})` }} />
      <div className="absolute inset-y-0 left-0 rounded-full bg-zinc-400" style={{ width: at(hit) }} />
      <div className={cn('absolute w-0.5 rounded-full bg-amber-400', tall ? '-inset-y-1' : '-inset-y-0.5')} style={{ left: `calc(${at(said)} - 1px)` }} />
    </div>
  );
}

// Ganadas, perdidas y nulas en una barra
function SplitBar({ won: w, lost: l, none: v }: { won: number; lost: number; none: number }) {
  const t = w + l + v || 1;
  return (
    <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
      <div className="bg-emerald-500/80" style={{ width: `${(w / t) * 100}%` }} />
      <div className="bg-rose-500/80" style={{ width: `${(l / t) * 100}%` }} />
      {v > 0 && <div className="bg-zinc-600" style={{ width: `${(v / t) * 100}%` }} />}
    </div>
  );
}

const Legend = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-zinc-800/70 pt-3 text-[11px] text-zinc-500">{children}</div>;

// Desglose en un solo panel: competición, mercado, cuota, valor, casa y deporte
function Breakdown({ groups, sportAll }: { groups: Record<GroupF, { label: string; rows: (Sum & { key: string })[] }>; sportAll: boolean }) {
  const [by, setBy] = useState<GroupF>('league');
  const keys = (Object.keys(groups) as GroupF[]).filter(k => k !== 'sport' || sportAll);
  const cur = keys.includes(by) ? by : 'league';
  // Por CLV: dónde bate el modelo a la cuota de cierre (las ligas y mercados que las casas ajustan peor). Los tramos (cuota, valor,
  // antelación) van siempre en su orden. Con menos de CLV_MIN casos con cierre, el CLV sale en gris y esos grupos van al final
  const [order, setOrder] = useState<'n' | 'clv'>('n');
  const banded = cur === 'price' || cur === 'ev' || cur === 'lead';
  const list = order === 'clv' && !banded
    ? [...groups[cur].rows].sort((a, b) => Number(b.clvN >= CLV_MIN) - Number(a.clvN >= CLV_MIN) || (b.clv ?? -9) - (a.clv ?? -9))
    : groups[cur].rows;
  return (
    <Panel title="Desglose" aside={`${list.length} grupo${list.length === 1 ? '' : 's'}`} className="mb-4">
      <div className="flex flex-col gap-3 border-b border-zinc-800/70 px-4 py-3">
        <Lead>Las mismas cuentas por grupos, para ver dónde acierta y dónde pierde. La barra es lo que salió; la raya, lo que esperaba.</Lead>
        <TvTabs value={cur} onChange={setBy} items={keys.map(k => ({ value: k, label: groups[k].label }))} />
        {!banded && <Tabs value={order} onChange={setOrder} items={[{ value: 'n', label: 'Más casos' }, { value: 'clv', label: 'Mejor CLV' }]} />}
        {cur === 'lead' && <Lead>Si las recomendadas con más antelación baten más al cierre, conviene apostar en cuanto salen y no esperar al partido.</Lead>}
      </div>
      <div className="hidden grid-cols-[minmax(0,2fr)_64px_minmax(0,1.6fr)_88px_64px_64px] gap-4 px-4 pt-3 text-[11px] text-zinc-500 sm:grid">
        <span /><span className="text-right">Casos</span><span>Acierto · esperaba</span><span className="text-right">A 1 unidad</span><span className="text-right">ROI</span><span className="text-right" title="Cuota de la recomendación frente a la de cierre">CLV</span>
      </div>
      <ul className="divide-y divide-zinc-800/60">
        {list.map(r => (
          <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,2fr)_64px_minmax(0,1.6fr)_88px_64px_64px]">
            <span className="truncate text-[13px] text-zinc-100" title={r.key}>{r.key}</span>
            <span className="hidden text-right text-[13px] text-zinc-400 tnum sm:block">{r.n.toLocaleString('es-ES')}</span>
            <div className="order-3 col-span-2 flex items-center gap-3 sm:order-none sm:col-span-1">
              <div className="min-w-0 flex-1"><HitBar hit={r.hit} said={r.said} band={margin(r.said, r.decided)} /></div>
              <span className="shrink-0 text-xs tnum"><span className={cn('font-semibold', offTone(r.hit, r.said, r.decided))}>{pct(r.hit)}</span><span className="text-zinc-500"> · {pct(r.said)}</span></span>
            </div>
            <span className={cn('text-right text-[13px] font-semibold tnum', tone(r.pl))}>{units(r.pl)}<span className="font-normal text-zinc-500 sm:hidden"> · {r.n}</span></span>
            <span className={cn('hidden text-right text-[13px] tnum sm:block', tone(r.roi))}>{signedPct(r.roi)}</span>
            <span className={cn('hidden text-right text-[13px] tnum sm:block', r.clv == null || r.clvN < CLV_MIN ? 'text-zinc-500' : tone(r.clv))} title={r.clvN ? `${r.clvN} con cuota de cierre` : 'Sin cuotas de cierre'}>{r.clv == null ? '–' : signedPct(r.clv)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

type ResultF = 'all' | 'won' | 'lost';
type OrderF = 'recent' | 'high' | 'low';
const PAGE = 15;

// Últimas resueltas, con filtro por resultado y orden por cuota (las de cuota alta ganadas son las que más pesan en el beneficio)
function RecentResolved({ rows }: { rows: PredictionRow[] }) {
  const [result, setResult] = useState<ResultF>('all');
  const [order, setOrder] = useState<OrderF>('recent');
  const [shown, setShown] = useState(PAGE);
  const list = useMemo(() => {
    const xs = rows.filter(r => result === 'all' || r.status === result);
    // Las filas llegan de la más reciente a la más antigua; a igual cuota, se queda ese orden
    if (order === 'recent') return xs;
    return [...xs].sort((a, b) => (order === 'high' ? b.price - a.price : a.price - b.price));
  }, [rows, result, order]);
  const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShown(PAGE); };
  return (
    <Panel title="Últimas resueltas" aside={`${list.length.toLocaleString('es-ES')} en total`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/70 px-4 py-3">
        {([['all', 'Todas'], ['won', 'Ganadas'], ['lost', 'Perdidas']] as const).map(([v, l]) => (
          <button key={v} type="button" onClick={() => pick(setResult)(v)} aria-pressed={result === v} className={chip(result === v)}>{l}</button>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-zinc-800 sm:block" />
        {([['recent', 'Más recientes'], ['high', 'Más cuota'], ['low', 'Menos cuota']] as const).map(([v, l]) => (
          <button key={v} type="button" onClick={() => pick(setOrder)(v)} aria-pressed={order === v} className={chip(order === v)}>{l}</button>
        ))}
      </div>
      {!list.length ? <p className="px-4 py-5 text-[13px] text-zinc-400">No hay {result === 'won' ? 'ganadas' : 'perdidas'} con estos filtros.</p> : (
        <ul className="divide-y divide-zinc-800/60">
          {list.slice(0, shown).map((r, i) => (
            <li key={i} className="flex items-start justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <div className="line-clamp-2 text-[13px] font-medium text-zinc-100">{r.title}</div>
                <div className="mt-0.5 truncate text-xs text-zinc-500">
                  {new Date(r.start).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} · {r.event}{r.league ? ` · ${leagueName(r.league)}` : ''}
                </div>
              </div>
              <div className="flex shrink-0 items-start gap-4 text-right">
                <div className="hidden sm:block"><div className="text-[11px] text-zinc-500">decía</div><div className="text-[13px] text-zinc-300 tnum">{pct(r.p)}</div></div>
                <div><div className="text-[11px] text-zinc-500">cuota</div><div className="text-[13px] font-semibold text-zinc-100 tnum">{odd(r.price)}</div></div>
                <div className="w-24 sm:w-32">
                  <div className={cn('text-[13px] font-semibold', r.status === 'won' ? 'text-emerald-400' : r.status === 'lost' ? 'text-rose-400' : 'text-zinc-400')}>
                    {r.status === 'won' ? 'Ganada' : r.status === 'lost' ? 'Perdida' : 'Nula'}
                  </div>
                  {r.result && <div className="truncate text-[11px] text-zinc-500" title={r.result}>{r.result}</div>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <div className="flex items-center justify-between gap-3 border-t border-zinc-800/70 px-4 py-3">
          <span className="text-xs text-zinc-500">{shown} de {list.length.toLocaleString('es-ES')}</span>
          <Button variant="secondary" size="sm" onClick={() => setShown(s => s + PAGE)}>Ver {Math.min(PAGE, list.length - shown)} más</Button>
        </div>
      )}
    </Panel>
  );
}

// Beneficio acumulado a 1 unidad por recomendación, día a día, frente a lo que esperaba el modelo (la suma de sus EV). Si la línea
// real va muy por debajo de la esperada durante semanas, el modelo es optimista
function ProfitCurve({ rows }: { rows: PredictionRow[] }) {
  const draw = useDraw();
  const data = useMemo(() => {
    const byDay = new Map<string, { pl: number; ev: number }>();
    for (const r of rows) {
      const d = new Date(r.start).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
      const x = byDay.get(d) ?? { pl: 0, ev: 0 };
      x.pl += profit(r); x.ev += r.ev;
      byDay.set(d, x);
    }
    let pl = 0, ev = 0;
    return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([d, x]) => {
      pl += x.pl; ev += x.ev;
      return { d: new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }), pl: +pl.toFixed(2), ev: +ev.toFixed(2) };
    });
  }, [rows]);
  if (data.length < 2) return null;
  const last = data[data.length - 1];
  return (
    <Panel title="Beneficio acumulado" aside="a 1 unidad por recomendación" className="mb-4">
      <div className="px-4 pt-3"><Lead>Lo que se habría ganado apostando 1 unidad a cada una, día a día, frente a lo que esperaba el modelo. Si la real va por debajo durante semanas, el modelo es optimista.</Lead></div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 px-4 pt-3">
        <div><div className="text-[11px] text-zinc-500">real</div><div className={cn('font-score text-lg font-semibold tnum', tone(last.pl))}>{units(last.pl)}</div></div>
        <div><div className="text-[11px] text-zinc-500">lo que esperaba el modelo</div><div className={cn('font-score text-lg font-semibold tnum', tone(last.ev))}>{units(last.ev)}</div></div>
      </div>
      <div className="h-56 px-2 pb-3 pt-2">
        <Charts>{({ Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="#2b3034" vertical={false} />
            <XAxis dataKey="d" stroke="#85948f" fontSize={10} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis stroke="#85948f" fontSize={11} tickLine={false} axisLine={false} width={48} />
            <ReferenceLine y={0} stroke="#52525b" />
            <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 6, fontSize: 12 }} labelStyle={{ color: '#d4d4d8' }}
              formatter={(v, name) => [units(Number(v)), name === 'pl' ? 'Real' : 'Esperado']} />
            <Area dataKey="ev" type="monotone" stroke="#85948f" strokeDasharray="4 4" fill="none" dot={false} {...draw} />
            <Area dataKey="pl" type="monotone" stroke="var(--acc-400)" strokeWidth={2} fill="var(--acc-400)" fillOpacity={0.08} dot={false} {...draw} />
          </AreaChart>
        </ResponsiveContainer>}</Charts>
      </div>
    </Panel>
  );
}

// Resumen semanal (src/lib/model-weeks.ts): la última semana en grande y las anteriores en una tabla, para ver de un vistazo si el
// modelo va a mejor. «Frente a la casa» es el Brier con las mismas líneas: si la app acierta peor que la casa sin margen, el modelo
// no aporta esa semana. El reajuste es el diario de baloncesto y fútbol (lo que se reentrena solo con los resultados de cada día)
const weekLabel = (w: string) => {
  const a = new Date(`${w}T12:00:00Z`), b = new Date(a.getTime() + 6 * 864e5);
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('es-ES', { timeZone: 'UTC', ...o });
  return a.getUTCMonth() === b.getUTCMonth() ? `${f(a, { day: 'numeric' })}-${f(b, { day: 'numeric', month: 'short' })}` : `${f(a, { day: 'numeric', month: 'short' })}-${f(b, { day: 'numeric', month: 'short' })}`;
};
// Los generales siempre; los de un mercado sólo si cambiaron esa semana (si no, serían una docena)
function tuningText(w: WeekSummary) {
  const t = w.tuning;
  if (!t) return null;
  const moves = Object.keys(t.from).filter(k => !k.includes(':') || t.to[k] !== t.from[k]).sort((a, b) => Number(a.includes(':')) - Number(b.includes(':')))
    .map(k => `${kindShort(k)} ${dec(t.from[k]!)}${t.to[k] !== t.from[k] ? ` → ${dec(t.to[k]!)}` : ''}`);
  return `${t.tries} ${t.tries === 1 ? 'intento' : 'intentos'}, ${t.applied ? `${t.applied} ${t.applied === 1 ? 'aplicado' : 'aplicados'}` : 'ninguno aplicado'} · ${moves.join(' · ')}`;
}
// Cuánto mejor (o peor) que la casa: diferencia de Brier en milésimas, positivo si la app acierta más
const vsMarket = (w: WeekSummary) => (w.brier ? w.brier.market - w.brier.app : null);
const milli = (v: number) => `${v > 0 ? '+' : ''}${(v * 1000).toFixed(1).replace('.', ',')}`;

function GroupLine({ label, g, value }: { label: string; g: WeekGroup | null; value: (g: WeekGroup) => ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[11px] text-zinc-500">{label}</span>
      {g ? <span className="truncate text-[13px] text-zinc-100" title={g.key}>{g.key} <span className="tnum">{value(g)}</span></span> : <span className="text-[13px] text-zinc-500">–</span>}
    </div>
  );
}

function WeeklySummary({ rows, sport }: { rows: PredictionRow[]; sport: SportF }) {
  const t = useQuery({ queryKey: ['bets', 'model-weights'], queryFn: () => window.api.bets.modelWeights(), staleTime: 10 * 60e3 });
  const tuned = sport === 'all' || sport === 'basket' || sport === 'football';
  const weeks = useMemo(() => weekly(rows, tuned ? (t.data?.history ?? []).filter(h => sport === 'all' || sportOfKind(h.kind) === sport) : [], r => (sport === 'all' ? `${SPORT_NAME[r.sport] ?? r.sport} · ` : '') + r.group), [rows, t.data, tuned, sport]);
  if (!weeks.length) return null;
  const [cur, ...prev] = weeks;
  const last = prev[0];
  const vm = vsMarket(cur), vmLast = last ? vsMarket(last) : null;
  return (
    <Panel title="Resumen semanal" aside={`últimas ${weeks.length} semanas`} className="mb-4">
      <div className="flex flex-col gap-4 p-4">
        <Lead>Cada semana, de lunes a domingo: lo que se resolvió, si acertó lo que decía, lo que habría dado a 1 unidad cada una, si acertó más que la casa y qué aprendió el reajuste diario de baloncesto y fútbol. El mercado más rentable o el más preciso sólo se nombra con {MIN_GROUP} casos o más ({MIN_PRECISE} para la precisión).</Lead>
        <div className="flex flex-col gap-3 rounded-md border border-zinc-800 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[13px] font-semibold text-zinc-100">Semana del {weekLabel(cur.week)}</span>
            {last && (
              <span className="text-xs text-zinc-500">
                frente a la anterior: ROI <span className={tone(cur.roi - last.roi)}>{signedPct(cur.roi - last.roi)}</span>
                {vm != null && vmLast != null && <> · frente a la casa <span className={tone(vm - vmLast)}>{milli(vm - vmLast)}</span></>}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><div className="text-[11px] text-zinc-500">resueltas</div><div className="font-score text-lg font-semibold tnum">{cur.n.toLocaleString('es-ES')}</div></div>
            <div>
              <div className="text-[11px] text-zinc-500">acierto · esperaba</div>
              <div className="font-score text-lg font-semibold tnum"><span className={offTone(cur.hit, cur.said, cur.decided)}>{cur.decided ? pct(cur.hit) : '–'}</span><span className="text-sm font-normal text-zinc-500"> · {cur.decided ? pct(cur.said) : '–'}</span></div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">a 1 unidad</div>
              <div className={cn('font-score text-lg font-semibold tnum', tone(cur.pl))}>{units(cur.pl)}</div>
              <div className="text-[11px] text-zinc-500">ROI <span className={tone(cur.roi)}>{signedPct(cur.roi)}</span></div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">frente a la casa</div>
              <div className={cn('font-score text-lg font-semibold', vm == null ? 'text-zinc-500' : tone(vm))}>{vm == null ? '–' : vm > 0 ? 'Acierta más' : 'Acierta menos'}</div>
              {cur.brier && <div className="text-[11px] text-zinc-500 tnum">Brier {dec(cur.brier.app, 4)} · casa {dec(cur.brier.market, 4)}</div>}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 border-t border-zinc-800/70 pt-3 sm:grid-cols-3">
            <GroupLine label="más rentable" g={cur.best} value={g => <span className="text-emerald-400">{units(g.pl)} en {g.n}</span>} />
            <GroupLine label="peor" g={cur.worst} value={g => <span className="text-rose-400">{units(g.pl)} en {g.n}</span>} />
            <GroupLine label="más preciso frente a la casa" g={cur.precise} value={g => <span className="text-emerald-400">{milli(g.gain!)}</span>} />
          </div>
          <div className="border-t border-zinc-800/70 pt-3 text-xs text-zinc-400">
            <span className="text-zinc-500">Reajuste del modelo: </span>
            {tuningText(cur) ?? (tuned ? 'sin intentos esta semana' : 'este deporte no se reajusta solo')}
          </div>
        </div>
        {!!prev.length && (
          <div className="sticky-first overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-1.5 pr-3 font-normal">semana</th><th className="pr-3 text-right font-normal">resueltas</th><th className="pr-3 font-normal">acierto · esperaba</th>
                  <th className="pr-3 text-right font-normal">a 1 unidad</th><th className="pr-3 text-right font-normal">ROI</th>
                  <th className="pr-3 text-right font-normal" title="Diferencia de Brier con la casa, en milésimas: positivo, la app acierta más">vs casa</th>
                  <th className="pr-3 font-normal">más rentable</th><th className="font-normal">reajuste</th>
                </tr>
              </thead>
              <tbody>
                {prev.map(w => {
                  const v = vsMarket(w);
                  return (
                    <tr key={w.week} className="border-t border-zinc-800 text-zinc-300">
                      <td className="whitespace-nowrap py-1.5 pr-3">{weekLabel(w.week)}</td>
                      <td className="pr-3 text-right tnum">{w.n.toLocaleString('es-ES')}</td>
                      <td className="pr-3 tnum">{w.decided ? <><span className={offTone(w.hit, w.said, w.decided)}>{pct(w.hit)}</span><span className="text-zinc-500"> · {pct(w.said)}</span></> : '–'}</td>
                      <td className={cn('pr-3 text-right tnum', tone(w.pl))}>{units(w.pl)}</td>
                      <td className={cn('pr-3 text-right tnum', tone(w.roi))}>{signedPct(w.roi)}</td>
                      <td className={cn('pr-3 text-right tnum', v == null ? 'text-zinc-500' : tone(v))}>{v == null ? '–' : milli(v)}</td>
                      <td className="max-w-[180px] truncate pr-3" title={w.best?.key}>{w.best ? <>{w.best.key} <span className="text-emerald-400 tnum">{units(w.best.pl)}</span></> : '–'}</td>
                      <td className="whitespace-nowrap text-zinc-400">{w.tuning ? `${w.tuning.applied} de ${w.tuning.tries} aplicados` : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

// ¿Se está reentrenando de verdad? (tuningHealth): que se ejecute cada día y que tenga líneas de las que aprender
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
function HealthLine({ h, what }: { h: TuningHealth; what?: string }) {
  if (h.ok) return <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-[13px] leading-5 text-emerald-200" role="status">Funcionando: se ha ejecutado {h.lastRun ? `el ${shortDay(h.lastRun)}` : ''} y hay líneas guardadas de los últimos días para aprender.</p>;
  return (
    <div className="flex flex-col gap-1 rounded-md bg-rose-500/10 px-3 py-2 text-[13px] leading-5 text-rose-200" role="status">
      {h.stale && <p>No se ejecuta desde {h.lastRun ? `el ${shortDay(h.lastRun)}` : 'nunca'}: mira que el servicio bets esté en marcha (lo intenta cada hora y lo hace una vez al día).</p>}
      {h.emptyDays.length > 2 && <p>Sin líneas guardadas: {h.emptyDays.map(shortDay).join(', ')}. {what ? `Se guardan cuando alguien abre ${what}` : 'Las guarda solo el servicio basket cada 5 min, con las cuotas ya leídas'}; si no hubo partidos esos días, es normal.</p>}
      {h.lowSample && <p>El último intento no tenía muestra suficiente para decidir: el peso se queda como estaba hasta que haya más líneas resueltas.</p>}
    </div>
  );
}
// Reajuste diario de los modelos de baloncesto y fútbol (server/services/bets/tuning.js): cuánto pesa hoy el modelo frente a la casa
// y qué ha probado cada día. Sólo cambia si en los días de prueba (la última semana, que no se usa para ajustar) acierta mejor, y
// como mucho 0,05. En baloncesto, además, un peso por mercado cuando ese mercado tiene muestra propia (player:Puntos, team:total…)
const KIND_NAME: Record<string, string> = {
  player: 'Líneas de jugador', team: 'Totales y puntos de equipo', 'team:total': 'Total del partido', 'team:team_total': 'Puntos de un equipo',
  fb_match: 'Partido (1X2, goles, hándicap…)', fb_player: 'Jugador (remates, faltas, goleador)', fb_corners: 'Córneres', fb_teams: 'Córners, tarjetas y remates de equipo'
};
const KIND_SHORT: Record<string, string> = { player: 'jugador', team: 'equipo', fb_match: 'partido', fb_player: 'jugador', fb_corners: 'córneres', fb_teams: 'de equipo', 'team:total': 'total', 'team:team_total': 'puntos de equipo' };
const kindName = (k: string) => KIND_NAME[k] ?? (k.startsWith('player:') ? k.slice(7) : k);
const kindShort = (k: string) => KIND_SHORT[k] ?? (k.startsWith('player:') ? k.slice(7).toLowerCase() : k);
const sportOfKind = (k: string): Sport => (k.startsWith('fb_') ? 'football' : 'basket');
const dec = (v: number | null, d = 2) => (v == null ? '–' : v.toFixed(d).replace('.', ','));

function Tunings({ sport }: { sport: SportF }) {
  return (
    <>
      {(sport === 'all' || sport === 'basket') && <Tuning sport="basket" />}
      {(sport === 'all' || sport === 'football') && <Tuning sport="football" />}
    </>
  );
}

function Tuning({ sport }: { sport: 'basket' | 'football' }) {
  const q = useQuery({ queryKey: ['bets', 'model-weights'], queryFn: () => window.api.bets.modelWeights(), staleTime: 10 * 60e3 });
  const d = q.data;
  if (!d) return null;
  const history: ModelTuningRow[] = d.history.filter(h => sportOfKind(h.kind) === sport);
  const main = history.filter(h => !h.kind.includes(':'));
  const feed = (sport === 'basket' ? d.feed : d.feedFootball) ?? [];
  const cards: [string, number][] = sport === 'basket'
    ? [['player', d.player], ['team', d.team]]
    : [['fb_match', d.football?.match ?? 0.25], ['fb_player', d.football?.player ?? 0.3], ['fb_corners', d.football?.corners ?? 0.2], ['fb_teams', d.football?.teams ?? 0.2]];
  // Los mercados de baloncesto con un peso propio aplicado (los demás siguen al general)
  const own: [string, number][] = sport === 'basket'
    ? [...Object.entries(d.markets ?? {}).map(([k, w]): [string, number] => [`player:${k}`, w]), ...Object.entries(d.teamKinds ?? {}).map(([k, w]): [string, number] => [`team:${k}`, w])]
    : [];
  const last = history.map(h => h.day).sort().pop();
  return (
    <Panel title={`Reajuste diario del modelo de ${sport === 'basket' ? 'baloncesto' : 'fútbol'}`} aside={last ? `último, ${last}` : 'todavía sin ninguno'} className="mb-4">
      <div className="flex flex-col gap-3 p-4">
        <Lead>
          Cada día, con lo que se ha resuelto, prueba cuánto debe pesar el modelo frente a la casa: ajusta con lo de hasta hace una semana y lo comprueba con la última semana, que no ha usado. Sólo cambia si ahí acierta mejor (pérdida logarítmica más baja), y como mucho 0,05 al día, para no aprenderse de memoria unos días buenos.
          {sport === 'basket' ? ' Cada mercado con muestra propia (unas 800 líneas resueltas) se reajusta también por separado; mientras no cambie, usa el general.' : ' Aprende de las recomendaciones que se abren en la ficha de cada partido.'}
        </Lead>
        <HealthLine h={tuningHealth(main, feed, new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }))} what={sport === 'basket' ? undefined : 'las recomendaciones de un partido de fútbol'} />
        <div className={cn('grid grid-cols-1 gap-2', cards.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          {cards.map(([k, w]) => (
            <div key={k} className="rounded-md border border-zinc-800 px-3 py-2">
              <div className="text-xs text-zinc-400">{kindName(k)}</div>
              <div className="font-score text-2xl font-semibold tnum">{dec(w)}</div>
              <div className="text-xs text-zinc-500">peso del modelo hoy (0 = sólo la casa)</div>
            </div>
          ))}
        </div>
        {!!own.length && (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
            <span className="text-zinc-500">Con peso propio:</span>
            {own.map(([k, w]) => <span key={k} className="text-zinc-300">{kindName(k)} <span className="font-semibold tnum text-zinc-50">{dec(w)}</span></span>)}
          </div>
        )}
        {!!history.length && (
          <div className="sticky-first overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-zinc-500">
                <tr><th className="py-1.5 pr-3 font-normal">día</th><th className="pr-3 font-normal">mercado</th><th className="pr-3 font-normal">peso</th><th className="pr-3 font-normal">ajuste</th><th className="pr-3 font-normal">prueba: antes → nuevo · casa sola</th><th className="font-normal">qué pasó</th></tr>
              </thead>
              <tbody>
                {history.slice(0, 40).map(h => (
                  <tr key={`${h.day}|${h.kind}`} className="border-t border-zinc-800 text-zinc-300">
                    <td className="py-1.5 pr-3 tnum">{h.day}</td>
                    <td className="pr-3">{kindName(h.kind)}</td>
                    <td className={cn('pr-3 tnum', h.applied && 'font-semibold text-zinc-50')}>{dec(h.prev)} → {dec(h.w)}</td>
                    <td className="pr-3 tnum">{dec(h.fit)}</td>
                    <td className="pr-3 tnum">{dec(h.ll.prev, 4)} → {dec(h.ll.next, 4)} · {dec(h.ll.market, 4)}</td>
                    <td className={h.applied ? 'text-emerald-400' : 'text-zinc-400'}>{h.reason} <span className="text-zinc-600">({h.nFit.toLocaleString('es-ES')} / {h.nTest.toLocaleString('es-ES')})</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

// Vigilancia del modelo (server/services/bets/model-watch.js): lo que se está estropeando antes de que se note en el beneficio. Lo
// mismo llega como aviso a los administradores (como mucho uno al día por problema)
const sign = (v: number, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}`;
function Watch() {
  const q = useQuery({ queryKey: ['admin', 'model-watch'], queryFn: () => window.api.admin.modelWatch(), staleTime: 10 * 60e3 });
  const d = q.data as ModelWatch | undefined;
  if (!d) return null;
  return (
    <Panel title="Vigilancia del modelo" aside={d.checks.length ? `${d.checks.length} ${d.checks.length === 1 ? 'aviso' : 'avisos'}` : 'sin avisos'} className="mb-4">
      <div className="flex flex-col gap-3 p-4">
        <Lead>Cada 6 h mira, en cada parte del modelo, si acierta peor que la casa, si lo que dice se aleja de lo que sale (28 días, y 7 días para pillar antes una rotura), si las cuotas se mueven en contra antes del partido, si se dejan de guardar líneas o de resolver, y si el reajuste diario se ejecuta. Lo que encuentre llega también como aviso.</Lead>
        {d.checks.length ? (
          <ul className="flex flex-col gap-2">
            {d.checks.map(c => (
              <li key={c.id} className={cn('rounded-md px-3 py-2 text-[13px] leading-5', c.level === 'bad' ? 'bg-rose-500/10 text-rose-200' : 'bg-amber-500/10 text-amber-200')}>
                <div className="font-semibold">{c.title}</div>
                <div className="text-xs opacity-90">{c.body}</div>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-[13px] leading-5 text-emerald-200" role="status">Nada raro: ninguna parte del modelo se sale de lo normal.</p>}
        {!!d.groups.length && (
          <div className="sticky-first overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-1.5 pr-3 font-normal">parte del modelo</th><th className="pr-3 text-right font-normal" title="Líneas resueltas en 28 días y, entre paréntesis, de cuántos partidos: las de un mismo partido no son independientes">28 días</th>
                  <th className="pr-3 font-normal">acierto · esperaba</th>
                  <th className="pr-3 text-right font-normal" title="Pérdida logarítmica de la app menos la de la casa, en milésimas: negativo, la app acierta más">vs casa</th>
                  <th className="pr-3 text-right font-normal" title="Cuota de la primera vez frente a la de cierre, 14 días">CLV</th>
                  <th className="text-right font-normal" title="Líneas de partidos acabados hace más de 30 h sin resolver">sin resolver</th>
                </tr>
              </thead>
              <tbody>
                {d.groups.map(g => (
                  <tr key={g.group} className="border-t border-zinc-800 text-zinc-300">
                    <td className="py-1.5 pr-3">{g.name}</td>
                    <td className="pr-3 text-right tnum">{g.n.toLocaleString('es-ES')}{g.matches ? <span className="text-zinc-500"> ({g.matches})</span> : null}</td>
                    <td className="pr-3 tnum">{g.hit != null && g.said != null ? <><span className={g.z != null && Math.abs(g.z) >= 3 ? 'text-rose-400' : ''}>{pct(g.hit)}</span><span className="text-zinc-500"> · {pct(g.said)}</span></> : '–'}</td>
                    <td className={cn('pr-3 text-right tnum', g.vsMarket == null ? 'text-zinc-500' : tone(-g.vsMarket))}>{g.vsMarket == null || g.nMarket < 30 ? '–' : sign(g.vsMarket * 1000)}</td>
                    <td className={cn('pr-3 text-right tnum', g.clv == null ? 'text-zinc-500' : tone(g.clv))}>{g.clv == null || g.clvN < 20 ? '–' : `${sign(g.clv * 100)} %`}</td>
                    <td className={cn('text-right tnum', g.stuck ? 'text-amber-300' : 'text-zinc-500')}>{g.stuck || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

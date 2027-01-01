import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Charts } from '@/components/Charts';
import { Check, CircleSlash, Download, Pencil, Plus, RefreshCw, Send, Upload, Wallet, X } from 'lucide-react';
import { PageSkeleton } from '@/components/Skeletons';
import { ShareDialog } from '@/components/ShareDialog';
import { TicketUpload } from '@/components/TicketScan';
import { History } from '@/views/bets/History';
import { AutoMark } from '@/views/bets/AutoMark';
import { CombinedChart, MonthlyChart, PerformanceKpis } from '@/views/bets/Performance';
import { Breakdown } from '@/views/bets/Breakdown';
import { ProfitCount, ProfitText, profitString, useProfit } from '@/views/bets/Profit';
import { useApp, useCurrency, useWallet } from '@/lib/app-context';
import { countedFrom, fromLabel } from '@/lib/wallet-from';
import { WalletPeriod } from '@/components/WalletPeriod';
import { useDraw } from '@/lib/motion';
import { STATUS_LABEL, STATUS_TONE, betProfit, cn, decEs, fmtDate, money, moneyTick, odd, pct, summarize, tone } from '@/lib/format';
import type { Bet, BetStatus, LegStatus } from '@/lib/types';
import { Badge, Button, Card, Empty, PageHeader, Tabs } from '@/components/ui';
import { TvFrame, TvHeader, TvStat } from '@/components/viz';
import '@/views/basket/moderno.css';
import '@/views/paginas.css';


const APP_NAME: Record<string, string> = { lol: 'Esports', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };

export default function BetsView() {
  const { openBet, toast, app, settings } = useApp();
  const cur = useCurrency();
  // Desde cuándo cuentan las apuestas en las cifras y las gráficas (WalletPeriod). El historial las enseña todas
  const from = settings?.walletFrom, since = fromLabel(from);
  // La apuesta que se está pasando a un amigo (diálogo de FriendsView)
  const [sharing, setSharing] = useState<Bet | null>(null);
  const qc = useQueryClient();
  const { data: all = [], isLoading } = useQuery({ queryKey: ['bets'], queryFn: () => window.api.bets.list() });
  // Cada app ve sus apuestas (las combinadas que mezclan deportes salen en todas) o, con «Todo», las de los cinco juntas. Se
  // recuerda la elección en localStorage
  const [scope, setScopeState] = useState<'app' | 'all'>(() => { try { return localStorage.getItem('bets-scope') === 'all' ? 'all' : 'app'; } catch { return 'app'; } });
  const setScope = (v: 'app' | 'all') => { setScopeState(v); try { localStorage.setItem('bets-scope', v); } catch { /* sin localStorage */ } };
  const everything = scope === 'all';
  const bets = useMemo(() => everything ? all : all.filter(b => (b.sport || 'lol') === app || b.sport === 'mix'), [all, app, everything]);
  // Las combinadas de varios deportes no son de ninguno: salen en la lista de cada uno (En juego, historial), pero en las cifras y
  // las gráficas de un deporte no. Antes contaban enteras en los cinco y la evolución del beneficio salía casi igual en todos
  const inTime = useMemo(() => countedFrom(bets, from), [bets, from]);
  const allInTime = useMemo(() => countedFrom(all, from), [all, from]);
  const counted = useMemo(() => everything ? inTime : inTime.filter(b => b.sport !== 'mix'), [inTime, everything]);
  const mixed = inTime.length - counted.length;
  const scopeName = everything ? 'todos los deportes' : APP_NAME[app];
  const s = useMemo(() => summarize(counted), [counted]);
  // La cartera es común a todas las apps; las estadísticas de abajo son sólo de esta
  const w = useWallet();

  const [checking, setChecking] = useState(false);

  async function quickSettle(b: Bet, status: BetStatus) {
    // En una combinada el estado sale de sus selecciones: "ganada" las marca todas como ganadas
    const legs = b.legs && status === 'won' ? b.legs.map(l => l.status === 'pending' ? { ...l, status: 'won' as LegStatus } : l) : b.legs;
    try { await window.api.bets.save({ ...b, status, legs }); }
    catch (e) { toast('No se ha podido guardar: ' + (e as Error).message); }
    qc.invalidateQueries({ queryKey: ['bets'] });
  }

  if (isLoading) return <PageSkeleton view="bets" app={app} />;

  return (
    <div className="bk-moderno pg">
      <PageHeader title="Mis apuestas" subtitle={`${everything ? 'Todos los deportes' : APP_NAME[app]}: registro, beneficio y rendimiento`}>
        <Button variant="secondary" onClick={async () => {
          try { const n = await window.api.bets.import(); if (n) { toast(`${n} apuestas importadas`); qc.invalidateQueries({ queryKey: ['bets'] }); } }
          catch (e) { toast('Error al importar: ' + (e as Error).message); }
        }}><Upload size={15} />Importar</Button>
        <Button variant="secondary" onClick={async () => { const p = await window.api.bets.export(); if (p) toast('Exportado a ' + p); }}><Download size={15} />Exportar</Button>
        <Button variant="secondary" disabled={checking} title="Mira ya el resultado de los partidos de las pendientes (el servidor también lo hace solo cada 5 minutos)"
          onClick={async () => {
            setChecking(true);
            try {
              const { changed } = await window.api.bets.settle();
              qc.invalidateQueries({ queryKey: ['bets'] });
              toast(changed ? `${changed} apuesta${changed === 1 ? '' : 's'} resuelta${changed === 1 ? '' : 's'} con el resultado` : 'Nada nuevo: los partidos aún no han acabado o hay que resolverlas a mano');
            } catch (e) { toast((e as Error).message); } finally { setChecking(false); }
          }}><RefreshCw size={15} className={cn(checking && 'animate-spin')} /><span>Comprobar<span className="hidden sm:inline"> resultados</span></span></Button>
        <TicketUpload />
        <Button className="order-first w-full sm:order-none sm:w-auto" onClick={() => openBet()}><Plus size={16} />Nueva apuesta</Button>
      </PageHeader>

      <div className="-mt-2 mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Tabs value={scope} onChange={setScope} items={[{ value: 'app', label: APP_NAME[app] }, { value: 'all', label: 'Todo' }]} />
        <div className="flex flex-wrap items-center gap-2" title="Las que cuentan en tu cartera, en las cifras y en las gráficas. Las que están en juego cuentan siempre, y el historial las enseña todas"><span className="text-xs text-zinc-400">Cuentan</span><WalletPeriod /></div>
      </div>

      {!bets.length ? <FirstBet onNew={() => openBet()} /> : <>

      <Pending bets={bets} onEdit={b => openBet(b)} onSettle={quickSettle} onShare={setSharing} />

      <TvFrame className="pg-resumen mb-5">
        <TvHeader title={<span className={tone(s.profit)}><ProfitCount value={s.profit} of={everything ? 'todo' : app} unitsClass="text-[0.5em] align-middle" /></span>}
          sub={`${everything ? 'Beneficio de todo' : `Beneficio en ${APP_NAME[app].toLowerCase()}`}${since ? ` ${since}` : ''} · ${s.settled} apuesta${s.settled === 1 ? '' : 's'} resuelta${s.settled === 1 ? '' : 's'}`}>
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-4">
            <TvStat label="ROI" value={<span className={tone(s.roi)}>{pct(s.roi)}</span>} sub={`apostado ${money(s.staked, cur)}`} />
            <TvStat label="Acierto" value={s.decided ? pct(s.hit) : '—'} sub={`${s.hits} de ${s.decided}${s.cashouts ? ` · ${s.cashouts} cash out aparte` : ''}`} />
            <TvStat label="Cuota media" value={s.settled ? odd(s.avgOdds) : '—'} sub="de las resueltas" />
            <TvStat label="En juego" value={s.pendingCount} sub={`cobro ${money(s.pendingReturn, cur)}`} />
          </div>
        </TvHeader>
        <div className="pg-pie">
          <span className="inline-flex items-center gap-1.5 text-zinc-300 max-sm:basis-full"><Wallet size={14} />Cartera de las cinco apps</span>
          <span>Saldo <b>{money(w.balance, cur)}</b></span>
          <span>En juego <b>{money(w.inPlay, cur)}</b></span>
          <span>Beneficio {since || 'total'} <b className={tone(w.profit)}><ProfitCount value={w.profit} of="todo" /></b></span>
        </div>
      </TvFrame>

      {mixed > 0 && (
        <p className="-mt-2 mb-5 text-xs text-zinc-500">
          Las cifras y gráficas de {scopeName} no cuentan {mixed === 1 ? 'una combinada' : `${mixed} combinadas`} de varios deportes: salen en la lista, y en las cuentas, con «Todo».
        </p>
      )}

      <PerformanceKpis bets={counted} />

      <ProfitChart bets={counted} label={scopeName} />

      <div className="my-5 grid grid-cols-1 gap-5 2xl:grid-cols-2">
        <MonthlyChart bets={counted} />
        <CombinedChart all={allInTime} app={app} />
      </div>

      <Breakdown bets={counted} bySport={everything} />

      <History bets={bets} onEdit={b => openBet(b)} onSettle={quickSettle} onShare={setSharing} />
      <ShareDialog bet={sharing} onClose={() => setSharing(null)} />
      </>}
    </div>
  );
}

// Sin ninguna apuesta de este deporte: en vez de cinco cifras a cero y una gráfica vacía, qué hacer para empezar
function FirstBet({ onNew }: { onNew: () => void }) {
  return (
    <Card>
      <Empty icon={<Wallet size={22} />}>
        <p className="max-w-md text-zinc-300">Aún no has apuntado apuestas de este deporte.</p>
        <p className="mt-1 max-w-md text-xs text-zinc-500">Pulsa una cuota en un partido para añadirla al cupón y apuntarla desde ahí, o apúntala a mano. Aquí verás tu beneficio, el ROI y su evolución.</p>
        <Button className="mt-4" onClick={onNew}><Plus size={16} />Nueva apuesta</Button>
      </Empty>
    </Card>
  );
}

// Lo que está en juego, lo primero: es lo que se viene a mirar justo después de apostar (antes quedaba bajo las cifras y la
// gráfica, al final del historial)
function Pending({ bets, onEdit, onSettle, onShare }: {
  bets: Bet[]; onEdit: (b: Bet) => void; onSettle: (b: Bet, s: BetStatus) => void; onShare: (b: Bet) => void;
}) {
  const cur = useCurrency();
  const list = useMemo(() => bets.filter(b => b.status === 'pending').sort((a, b) => b.date.localeCompare(a.date)), [bets]);
  if (!list.length) return null;
  const s = summarize(list);
  return (
    <Card className="mb-5 overflow-hidden" title={<>En juego <span className="text-sm font-normal text-zinc-500 tnum">{list.length}</span></>}
      action={<span className="text-xs text-zinc-500 tnum">{money(s.pendingStake, cur)} apostados · cobro posible {money(s.pendingReturn, cur)}</span>}>
      <div className="-m-2 grid grid-cols-1 gap-3 sm:-m-1 2xl:grid-cols-2">
        {list.map(b => <BetCard key={b.id} bet={b} onEdit={onEdit} onSettle={onSettle} onShare={onShare} />)}
      </div>
    </Card>
  );
}

// label: de qué deporte es (o «todos los deportes»), en el título, para que se vea qué se está mirando
function ProfitChart({ bets, label }: { bets: Bet[]; label: string }) {
  const draw = useDraw();
  const cur = useCurrency();
  const profit = useProfit();
  const [range, setRange] = useState<'all' | '30' | '7'>('all');
  const data = useMemo(() => {
    const since = range === 'all' ? '' : new Date(Date.now() - Number(range) * 86400e3).toISOString().slice(0, 10);
    const settled = bets.filter(b => b.status !== 'pending' && b.status !== 'void' && b.date >= since).sort((a, b) => a.date.localeCompare(b.date));
    let acc = 0;
    const points = settled.map(b => ({ date: fmtDate(b.date), event: b.event, profit: +(acc += betProfit(b)).toFixed(2) }));
    // k: clave única de cada punto. Con la fecha como clave, dos apuestas del mismo día enseñaban en el tooltip la primera
    return (points.length ? [{ date: 'Inicio', event: '', profit: 0 }, ...points] : points).map((p, k) => ({ ...p, k }));
  }, [bets, range]);
  const last = data.at(-1)?.profit ?? 0;
  const color = last >= 0 ? '#55f28c' : '#ff8a7f';

  return (
    <Card title={<>Evolución del beneficio <span className="font-normal text-zinc-500">· {label}</span></>} action={<Tabs value={range} onChange={setRange} items={[{ value: 'all', label: 'Todo' }, { value: '30', label: '30 días' }, { value: '7', label: '7 días' }]} />}>
      {data.length < 3 ? <Empty>Registra y resuelve al menos 2 apuestas para ver la gráfica</Empty> : (
        <div className="h-64">
          <Charts>{({ Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#2b3034" vertical={false} />
              <XAxis dataKey="k" tickFormatter={k => data[k]?.date ?? ''} stroke="#85948f" fontSize={11} tickLine={false} axisLine={false} minTickGap={30} />
              <YAxis stroke="#85948f" fontSize={11} tickLine={false} axisLine={false} width={70} tickFormatter={v => moneyTick(v, cur)} />
              <ReferenceLine y={0} stroke="#5e6c68" strokeDasharray="4 4" />
              <Tooltip
                contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 6, fontSize: 12 }} itemStyle={{ color: '#fafafa', fontWeight: 600 }}
                labelStyle={{ color: '#d4d4d8' }}
                formatter={v => [profitString(profit(Number(v))), 'Beneficio acumulado']}
                labelFormatter={(_, p) => p?.[0] ? `${p[0].payload.date} · ${p[0].payload.event}` : ''} />
              <Area type="monotone" dataKey="profit" stroke={color} strokeWidth={2} fill="url(#pg)" {...draw} />
            </AreaChart>
          </ResponsiveContainer>}</Charts>
        </div>
      )}
    </Card>
  );
}

// Resolver a mano desde la lista, sin abrir el formulario. La nula (se devuelve lo apostado) sólo estaba dentro de Editar y
// no se veía; va en azul, como su etiqueta
const SETTLE = [
  { status: 'won', label: 'Ganada', title: 'Ganada', variant: 'success', Icon: Check },
  { status: 'lost', label: 'Perdida', title: 'Perdida', variant: 'danger', Icon: X },
  { status: 'void', label: 'Nula', title: 'Nula: se devuelve lo apostado', variant: 'info', Icon: CircleSlash }
] as const;

// Cada apuesta de «En juego» es una ficha, como las tarjetas pequeñas de las recomendaciones: la selección en grande, debajo su
// partido, y las cifras con su nombre (apostado, cuota, cobro). Los botones de resolver, con su nombre y a todo el ancho: con cinco
// iconos en la fila de la fecha no se sabía cuál era cuál
function BetCard({ bet: b, onEdit, onSettle, onShare }: { bet: Bet; onEdit: (b: Bet) => void; onSettle: (b: Bet, s: BetStatus) => void; onShare: (b: Bet) => void }) {
  const cur = useCurrency();
  const combo = !!b.legs?.length;
  const settle = b.status === 'pending' && !combo;
  return (
    <div className="pg-ficha flex min-w-0 flex-col p-4">
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
        <AutoMark bet={b} />
        <span className="min-w-0 truncate tabular-nums">{[fmtDate(b.date), b.bookmaker].filter(Boolean).join(' · ')}</span>
        <div className="-my-1 -mr-2 ml-auto flex shrink-0">
          <Button size="icon" variant="ghost" title="Pasar a un amigo" aria-label="Pasar a un amigo" onClick={() => onShare(b)}><Send size={15} /></Button>
          <Button size="icon" variant="ghost" title="Editar" aria-label="Editar" onClick={() => onEdit(b)}><Pencil size={15} /></Button>
        </div>
      </div>
      <div className="mt-2 line-clamp-2 text-[17px] font-bold leading-snug tracking-tight text-zinc-50" title={decEs(b.selection)}>{decEs(b.selection)}</div>
      <div className="mt-0.5 truncate text-[13px] text-zinc-400">{combo ? `Combinada ×${b.legs!.length}` : [b.event, decEs(b.market)].filter(Boolean).join(' · ')}</div>
      <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
        <div className="pg-cifra"><b>{money(b.stake, cur)}</b><small>apostado</small></div>
        <div className="pg-cifra"><b>{odd(b.odds)}</b><small>cuota</small></div>
        <div className="pg-cifra"><b><ProfitText value={b.stake * (b.odds - 1)} unitsClass="text-[12px]" /></b><small>si sale</small></div>
      </div>
      {settle && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {SETTLE.map(x => (
            <Button key={x.status} size="sm" variant={x.variant} className="h-9" title={x.title} onClick={() => onSettle(b, x.status)}><x.Icon size={14} />{x.label}</Button>
          ))}
        </div>
      )}
    </div>
  );
}

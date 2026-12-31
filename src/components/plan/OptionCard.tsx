// Una opción del plan (combinada o sencilla): sus selecciones con la cara de cada una (el jugador, el luchador o el escudo, como en las
// recomendaciones), cuándo empieza cada partido y la estrella para guardarla en las favoritas; la cuota total, lo que se cobra y la
// probabilidad, y un botón para llevarla al cupón. La primera va destacada y con el riesgo (BestCard); las demás, más compactas.
// Pulsar la selección abre su partido en su análisis (useOpenPick)
import { createContext, useContext, type ReactNode } from 'react';
import { Check, ChevronRight, Layers, Plus, Trash2, TrendingDown } from 'lucide-react';
import { useApp, useCurrency } from '@/lib/app-context';
import { cn, money, odd, pct } from '@/lib/format';
import { mixBooks, ticketOf, type Plan, type PlanPick, type PlanSport, type RiskLevel, type Ticket } from '@/lib/plan';
import { setAlertFocus } from '@/lib/alert-focus';
import { madridDay } from '@/lib/route';
import { Badge, Button, panelCls } from '@/components/ui';
import { PickAvatar } from '@/components/PickParts';
import { SaveStar } from '@/components/SavedPicks';
import { BookTag } from '../BookIcon';

const SPORT: Record<PlanSport, string> = { tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', basket: 'Baloncesto' };
const TONE: Record<RiskLevel, 'success' | 'info' | 'warning' | 'danger'> = { 'bajo': 'success', 'medio': 'info', 'alto': 'warning', 'muy alto': 'danger' };

// «hoy 21:00 · en 3 h», «mañana 02:30 · en 9 h»
function whenOf(iso: string, now = Date.now()) {
  const d = new Date(iso), tz = { timeZone: 'Europe/Madrid' } as const;
  const day = (t: number) => new Date(t).toLocaleDateString('sv-SE', tz);
  const label = day(+d) === day(now) ? 'hoy' : day(+d) === day(now + 864e5) ? 'mañana' : d.toLocaleDateString('es-ES', { ...tz, weekday: 'short' });
  const mins = Math.max(0, Math.round((+d - now) / 60e3));
  const left = mins < 60 ? `en ${mins} min` : `en ${Math.floor(mins / 60)} h${mins % 60 >= 10 && mins < 600 ? ` ${mins % 60} min` : ''}`;
  return `${label} ${d.toLocaleTimeString('es-ES', { ...tz, hour: '2-digit', minute: '2-digit' })} · ${left}`;
}

// Lleva las selecciones al cupón (las que ya estén no se tocan: pulsar una que ya está la quitaría)
function useToCoupon() {
  const { addToSlip, slip, toast } = useApp();
  return (t: Ticket) => {
    const has = (event: string, market: string, selection: string) => slip.some(x => x.event === event && x.market === market && x.selection === selection);
    let n = 0;
    for (const l of t.legs) {
      const market = l.market || l.title, selection = l.selection || l.title;
      if (has(l.event, market, selection)) continue;
      // Con su ref (partido y mercado), la apuesta sale en «Tus apuestas» y se resuelve sola. Sin casa (cuota justa del modelo, en las
      // combinadas de jugadores) va sin cuota: no es lo que paga ninguna casa, y el cupón pide la cuota total
      addToSlip({ sport: l.sport, league: l.league, event: l.event, market, selection, odds: l.book ? l.price : 0, bookmaker: l.book, status: 'pending', ...(l.ref ? { ref: l.ref } : {}) });
      n++;
    }
    toast(!n ? 'Ya estaban en el cupón' : t.legs.length > 1 ? `En el cupón: elige «Combinada» y pon el importe` : 'En el cupón: pon el importe');
  };
}

// Tu combinada: el botón «Juntar» de cada selección la añade o la quita (PlanView guarda cuáles). Sin proveedor no sale el botón
export interface Mix { has: (id: string) => boolean; toggle: (pick: PlanPick) => void }
export const MixContext = createContext<Mix | null>(null);

function MixButton({ pick }: { pick: PlanPick }) {
  const mix = useContext(MixContext);
  if (!mix) return null;
  const on = mix.has(pick.id);
  return (
    <button type="button" onClick={() => mix.toggle(pick)} aria-pressed={on} aria-label={on ? 'Quitar de tu combinada' : 'Juntar en tu combinada'}
      title={on ? 'Quitar de tu combinada' : 'Juntar en tu combinada con selecciones de otras opciones'}
      className={cn('grid size-8 shrink-0 cursor-pointer place-items-center rounded-[6px] border transition',
        on ? 'border-amber-500/60 bg-amber-500/15 text-amber-300' : 'border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-100')}>
      {on ? <Check size={15} /> : <Layers size={15} />}
    </button>
  );
}

// El partido de la selección abierto en su análisis, como un aviso de valor (lib/alert-focus.ts): en baloncesto, una línea de jugador
// va a Valor de jugador con ese jugador, mercado y línea, y las de equipo a las recomendaciones del partido; en tenis, fútbol y MMA, a
// las recomendaciones del partido con esa arriba. Se vuelve al plan con el atrás del navegador
function useOpenPick() {
  const { openGame } = useApp();
  return (l: PlanPick) => {
    const id = l.ref?.match ?? l.match.slice(l.sport.length + 1);
    if (l.ref) setAlertFocus(id, { key: l.ref.key, out: l.ref.out, via: 'plan' });
    openGame(id, madridDay(l.start), l.sport);
  };
}

function Legs({ ticket }: { ticket: Ticket }) {
  const open = useOpenPick();
  return (
    <ul className="flex flex-col divide-y divide-zinc-800/70">
      {ticket.legs.map(l => (
        <li key={l.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
          <button type="button" onClick={() => open(l)} title="Ver el análisis en su partido" className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
            <PickAvatar {...l.face} />
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-zinc-50 transition group-hover:text-amber-300">{l.title}<ChevronRight size={15} aria-hidden className="ml-0.5 inline align-[-3px] text-zinc-500 transition group-hover:text-amber-400" /></div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-400">
                <Badge>{SPORT[l.sport]}</Badge>
                <span className="truncate text-zinc-300">{l.event}</span>
              </div>
              {l.note && <div className="mt-0.5 text-[11px] text-zinc-400">{l.note}</div>}
              <div className="mt-0.5 text-[11px] text-zinc-500">{whenOf(l.start)}{l.league ? ` · ${l.league}` : ''}{l.book ? <> · <BookTag name={l.book} size={11} className="align-middle" /></> : ' · cuota justa'}</div>
            </div>
          </button>
          <span className="shrink-0 text-right" title="Cuota y probabilidad de esta selección según el modelo">
            <span className="block font-score text-base font-semibold text-zinc-100 tnum">{odd(l.price)}</span>
            <span className="block text-[11px] text-zinc-500 tnum">{pct(l.p)}</span>
          </span>
          <MixButton pick={l} />
          <SaveStar pick={l} className="-mr-2" />
        </li>
      ))}
    </ul>
  );
}

function Figures({ ticket, big }: { ticket: Ticket; big?: boolean }) {
  const cur = useCurrency();
  const n = (label: string, value: ReactNode, cls?: string) => (
    <div className="min-w-0"><div className="text-[11px] text-zinc-500">{label}</div><div className={cn('font-score font-semibold tnum', big ? 'text-xl' : 'text-[15px]', cls)}>{value}</div></div>
  );
  return (
    <div className="grid grid-cols-3 gap-3">
      {n('Probabilidad', pct(ticket.p), big ? 'text-[var(--tv-mark)]' : 'text-zinc-50')}
      {n('Cuota total', odd(ticket.price), 'text-zinc-50')}
      {n('Cobras si sale', money(ticket.toReturn, cur), 'text-emerald-400')}
    </div>
  );
}

// La probabilidad en una barra: se ve de un vistazo lo lejos que está de «seguro»
const Bar = ({ p }: { p: number }) => (
  <div className="h-1.5 rounded-full bg-zinc-800" role="img" aria-label={`Probabilidad ${pct(p)}`}>
    <div className="h-full rounded-full bg-[var(--tv-mark)]" style={{ width: `${Math.max(2, Math.min(100, p * 100))}%` }} />
  </div>
);

export function BestCard({ plan, ticket, tag }: { plan: Plan; ticket: Ticket; tag?: string }) {
  const cur = useCurrency();
  const toCoupon = useToCoupon();
  const { risk, budget } = plan;
  const per100 = budget > 0 ? (risk.expectedReturn / budget) * 100 : 0;
  const combo = ticket.legs.length > 1;
  return (
    <section className={cn(panelCls, 'flex flex-col gap-4 p-4 sm:p-5')} aria-label="La mejor opción">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-zinc-50">La más probable{tag && <Badge tone="success">{tag}</Badge>}</h2>
          <p className="mt-0.5 text-xs text-zinc-400">{combo ? `Combinada de ${ticket.legs.length}` : 'Sencilla'}{ticket.legs[0]?.book ? ` en ${ticket.legs[0].book}` : ''}</p>
        </div>
        <Badge tone={TONE[risk.level]} className="shrink-0">Riesgo {risk.level}</Badge>
      </header>
      <Figures ticket={ticket} big />
      <Bar p={ticket.p} />
      <Legs ticket={ticket} />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => toCoupon(ticket)}><Plus size={15} />Añadir al cupón</Button>
        <span className="text-xs text-zinc-500">con {money(budget, cur)}: si sale, cobras {money(ticket.toReturn, cur)}</span>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-zinc-800 pt-3 text-[13px]">
        <p className="text-zinc-300">{risk.message}</p>
        {risk.expectedReturn < budget && (
          <p className="flex items-start gap-1.5 text-rose-300"><TrendingDown size={14} className="mt-0.5 shrink-0" />De media devuelve {money(per100, cur)} por cada 100 {cur}: a la larga se pierde dinero.</p>
        )}
        <details className="text-xs text-zinc-500">
          <summary className="cursor-pointer text-zinc-400">Avisos y cómo se calcula</summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
            {plan.warnings.filter(w => !/pierde dinero/.test(w)).map((w, i) => <li key={i}>{w}</li>)}
            <li>Cada selección lleva la probabilidad del modelo de su deporte, que ya tiene en cuenta la casa; en una combinada se multiplican cuotas y probabilidades, con un partido por selección.</li>
          </ul>
        </details>
      </div>
    </section>
  );
}

export function OptionCard({ ticket, index, tag, tagTone = 'success' }: { ticket: Ticket; index: number; tag?: string; tagTone?: 'success' | 'warning' }) {
  const toCoupon = useToCoupon();
  const combo = ticket.legs.length > 1;
  return (
    <article className={cn(panelCls, 'flex min-w-0 flex-col gap-3 p-4')}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-100">Opción {index + 1} <span className="font-normal text-zinc-500">· {combo ? `combinada de ${ticket.legs.length}` : 'sencilla'}{ticket.legs[0]?.book ? ` en ${ticket.legs[0].book}` : ''}</span>{tag && <Badge tone={tagTone}>{tag}</Badge>}</h3>
        <Button size="sm" variant="secondary" onClick={() => toCoupon(ticket)}><Plus size={14} />Al cupón</Button>
      </header>
      <Figures ticket={ticket} />
      <Legs ticket={ticket} />
    </article>
  );
}

// Tu combinada: las selecciones que el usuario ha juntado de opciones distintas, con lo que da todo junto y el dinero del plan
export function MixCard({ legs, budget, onClear }: { legs: PlanPick[]; budget: number; onClear: () => void }) {
  const cur = useCurrency();
  const toCoupon = useToCoupon();
  const ticket = ticketOf(legs, budget);
  const books = mixBooks(legs);
  return (
    <section className={cn(panelCls, 'flex flex-col gap-3 p-4')} aria-label="Tu combinada">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-100">Tu combinada <span className="font-normal text-zinc-500">· {legs.length === 1 ? '1 selección: junta otra con su botón' : `${legs.length} selecciones`}</span></h2>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onClear}><Trash2 size={14} />Vaciar</Button>
          <Button size="sm" disabled={legs.length < 2} onClick={() => toCoupon(ticket)}><Plus size={14} />Al cupón</Button>
        </div>
      </header>
      {legs.length > 1 && <Figures ticket={ticket} />}
      <Legs ticket={ticket} />
      {books.length > 1 && <p className="text-xs text-rose-300">Son de casas distintas ({books.join(' y ')}): una combinada se juega entera en una casa. Cambia las de una casa por otras o juégalas aparte.</p>}
      {legs.length > 1 && <p className="text-xs text-zinc-500">Tienen que salir todas: la probabilidad es la de cada una multiplicada{budget ? `, y lo que se cobra, con los ${money(budget, cur)} del plan` : ''}. Una por partido: si juntas otra del mismo, cambia la que había.</p>}
    </section>
  );
}

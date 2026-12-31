// Piezas comunes de las recomendaciones de los cinco deportes, para que todas se lean igual: probabilidad y valor con su
// nombre debajo, la cuota con su casa entera y una ayuda (ⓘ) que explica cada cifra. Antes cada deporte lo pintaba a su
// manera: en baloncesto las cifras iban sueltas («52 %», «+8,3 %», «2.10») y el tenis sí ponía «prob.» y «cuota»
import type { ReactNode } from 'react';
import { TvBand, TvTabs } from './viz';
import { useState } from 'react';
import { ChevronRight, Info } from 'lucide-react';
import { sized } from '@/lib/img';
import { initialsOf } from '@/lib/initials';
import { cn, odd } from '@/lib/format';
import { PICK_BOOKS, type PickBook } from '@/lib/basket-picks';
import { Dialog, Select } from './ui';
import { BookTag } from './BookIcon';

// La cara de una recomendación, como la del baloncesto (PickFace de BasketPicks.tsx), para el tenis, el fútbol y la MMA: la foto del
// jugador o luchador con su bandera o su escudo en la esquina (sin foto, sus iniciales); logo: un escudo solo (el equipo de la
// apuesta); pair: los dos escudos o banderas, en las apuestas del partido. sm: la pequeña de las listas (marcador, alineaciones, rankings)
export function PickAvatar({ photo, name, badge, logo, pair, big, sm }: { photo?: string | null; name?: string; badge?: string | null; logo?: string | null; pair?: (string | null | undefined)[]; big?: boolean; sm?: boolean }) {
  const [broken, setBroken] = useState(false);
  const circle = cn('relative grid shrink-0 place-items-center rounded-full bg-zinc-800 ring-1 ring-inset ring-white/10', big ? 'h-14 w-14 md:h-16 md:w-16' : sm ? 'h-7 w-7' : 'h-10 w-10');
  if (logo) return <span className={circle}><img src={sized(logo, 40)} alt="" loading="lazy" decoding="async" className={cn('object-contain', big ? 'h-9 w-9' : sm ? 'h-[18px] w-[18px]' : 'h-6 w-6')} /></span>;
  if (!name) {
    return (
      <span className={circle}>
        <span className="flex items-center -space-x-1">{(pair ?? []).filter(Boolean).map((src, i) => <img key={i} src={sized(src!, 40)} alt="" loading="lazy" decoding="async" className={cn('rounded-[3px] object-cover', big ? 'h-6 w-7' : sm ? 'h-2.5 w-[13px]' : 'h-3.5 w-[18px]')} />)}</span>
      </span>
    );
  }
  const show = !broken && photo;
  return (
    <span className={circle}>
      <span className="absolute inset-0 grid place-items-center overflow-hidden rounded-full">
        {show ? <img src={sized(photo!, big ? 64 : sm ? 28 : 40)} onError={() => setBroken(true)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover object-top" />
          : <span className={cn('font-score font-semibold text-zinc-300', big ? 'text-lg' : sm ? 'text-insignia' : 'text-fila')}>{initialsOf(name)}</span>}
      </span>
      {badge && <span className={cn('absolute -bottom-0.5 -right-0.5 grid place-items-center overflow-hidden rounded-full bg-zinc-950 ring-1 ring-zinc-800', big ? 'h-6 w-6' : sm ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]')}><img src={sized(badge, 20)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" /></span>}
    </span>
  );
}
// Que se vea que la recomendación se abre, como en el baloncesto
// La recomendación del aviso de valor o de la selección del plan con la que se ha abierto el partido (lib/alert-focus.ts): arriba de
// las demás, con su nombre
export const FromAlert = ({ children, via }: { children: ReactNode; via?: 'plan' }) => (
  <div className="bg-amber-500/[.07]"><TvBand>{via === 'plan' ? 'La que has abierto desde el plan' : 'Del aviso: aquí se vio valor'}</TvBand>{children}</div>
);
export const OpenHint = ({ text = 'Pulsa para ver el partido', big }: { text?: string; big?: boolean }) => (
  <span className={cn('mt-1 flex items-center gap-0.5 whitespace-nowrap font-medium text-amber-400 group-hover:underline', big ? 'text-xs' : 'text-nota leading-[14px]')}>{text}<ChevronRight size={big ? 14 : 12} className="shrink-0" /></span>
);

export const p0 = (v: number) => `${Math.round(v * 100)} %`;
export const signed = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1).replace('.', ',')} %`;

// «Recomendaciones del día» sin ninguna con valor positivo (fútbol y MMA)
export const NoValueToday = ({ what }: { what: 'partidos' | 'combates' }) => (
  <p className="px-4 py-3 text-[13px] leading-snug text-zinc-400">Ahora mismo ninguna apuesta de los {what} de este día tiene valor: a las cuotas que hay, a la larga se perdería. Cambia si se mueven las cuotas.</p>
);

const label = 'block text-nota leading-3 text-zinc-500';

// Probabilidad y valor, una columna cada una. good: tiene valor de verdad (hasValue), en el color de la marca
export function PickNums({ p, ev, good }: { p: number; ev: number; good: boolean }) {
  return <>
    <span className="w-11 shrink-0 text-right" title="Probabilidad: lo a menudo que debería salir, según el modelo mezclado con la casa">
      <span className="block font-score text-cifra font-bold leading-5 text-zinc-50 tnum">{p0(p)}</span>
      <span className={label}>prob.</span>
    </span>
    <span className="w-[52px] shrink-0 text-right" title="Valor esperado por cada euro apostado con esta probabilidad y esta cuota. Si es negativo, a la larga gana la casa">
      <span className={cn('block whitespace-nowrap font-score text-fila font-semibold leading-5 tnum', good ? 'text-[var(--tv-mark)]' : ev > 0 ? 'text-zinc-200' : 'text-zinc-500')}>{signed(ev)}</span>
      <span className={label}>valor</span>
    </span>
  </>;
}

// La cuota como botón que la añade al cupón, con la casa debajo (entera: «W...» no dice nada)
// quiet: sólo con borde, para lo que no se recomienda
export function PickOdd({ price, book, fair, onAdd, quiet }: { price: number; book?: string | null; fair?: number; onAdd: () => void; quiet?: boolean }) {
  return (
    <button onClick={onAdd} title={`Añadir al cupón${book ? `: ${book}` : ''}${fair ? `. Cuota justa ${odd(fair)}` : ''}`} aria-label={`Añadir al cupón: cuota ${odd(price)}${book ? ` en ${book}` : ''}`}
      className={cn('flex h-10 w-[76px] shrink-0 cursor-pointer flex-col items-center justify-center rounded-lg transition', quiet ? 'border border-zinc-700 text-zinc-300 hover:border-zinc-600 hover:text-zinc-50' : 'bg-zinc-800 text-zinc-50 hover:bg-zinc-700 hover:text-[var(--tv-mark)]')}>
      <span className="font-score text-base font-bold leading-none tnum">{odd(price)}</span>
      <span className="mt-0.5 flex max-w-full justify-center px-1 text-nota leading-tight text-zinc-300">{book ? <BookTag name={book} size={11} /> : 'cuota'}</span>
    </button>
  );
}

// La cuota en una fila que entera es un botón (las más fiables del día): la cifra y la casa, sin ser otro botón
export function PickOddText({ price, book }: { price: number; book?: string | null }) {
  return (
    <span className="w-[68px] shrink-0">
      <span className="block font-score text-cifra font-bold leading-5 text-zinc-50 tnum">{odd(price)}</span>
      <span className={cn(label, 'flex justify-end text-zinc-300')}>{book ? <BookTag name={book} size={11} /> : 'cuota'}</span>
    </span>
  );
}

// ⓘ junto al título de las recomendaciones: qué es cada cifra. La ventana va dentro de un span que deshace el estilo del
// título donde se pone (truncate, negrita de 24 px): si no, el texto no se partía y se salía por la derecha. Probabilidad, fiabilidad y valor se confunden mucho
// (AGENTS.md: «No confundas en la interfaz probabilidad, fiabilidad del cálculo y valor»)
export function PickHelp() {
  const [open, setOpen] = useState(false);
  const item = (t: string, d: string) => <div><dt className="text-sm font-semibold text-zinc-100">{t}</dt><dd className="mt-0.5 text-sm leading-relaxed text-zinc-400">{d}</dd></div>;
  return <>
    <button type="button" onClick={() => setOpen(true)} title="Qué significa cada cifra" aria-label="Qué significa cada cifra"
      className="inline-grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md align-middle text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100">
      <Info size={16} />
    </button>
    <span className="whitespace-normal text-left text-base font-normal tracking-normal">
    <Dialog open={open} onClose={() => setOpen(false)} title="Cómo leer una recomendación">
      <dl className="flex flex-col gap-4">
        {item('Prob. (probabilidad)', 'Lo a menudo que debería salir: 60 % es 6 de cada 10 veces. Sale del modelo mezclado con lo que dicen las casas sin su margen, y las casas pesan más.')}
        {item('Valor', 'Lo que ganarías de media por cada euro si la probabilidad es buena: +5 % son 5 céntimos por euro a la larga. Si es negativo, a la larga gana la casa. «Con valor» es de +2 % o más y con un cálculo de fiar.')}
        {item('Cuota y casa', 'La mejor cuota que hay ahora entre Winamax, Betway y Bet365, y en qué casa está. Púlsala para añadirla al cupón. Con el filtro «Casa», sólo las de esa casa.')}
        {item('Cuota justa', 'La que debería pagar según la probabilidad. Si la casa paga más que la justa, hay valor.')}
        {item('Fiabilidad del cálculo', 'De 0 a 100, cuánto fiarse de la probabilidad: baja con pocos partidos, con bajas recientes o cuando el modelo y la casa no coinciden. No es lo mismo que la probabilidad: algo muy probable puede estar mal calculado.')}
        {item('Más fáciles, equilibradas y complicadas', 'Las mismas recomendaciones por riesgo: las fáciles salen a menudo y pagan poco; las complicadas, al revés.')}
      </dl>
      <p className="mt-5 border-t border-zinc-800 pt-4 text-xs text-zinc-500">Es una estimación, no una garantía. Apuesta sólo lo que puedas permitirte perder.</p>
    </Dialog>
    </span>
  </>;
}

// El título de un panel de recomendaciones con su ⓘ
export const PicksTitle = ({ children = 'Recomendaciones' }: { children?: string }) => <span className="inline-flex items-center gap-1.5">{children}<PickHelp /></span>;

// Las listas de tarjetas pequeñas de recomendaciones (PickCard small de baloncesto, MmaPickCard): en el móvil se deslizan de lado, para no
// bajar tanto, y desde sm van en rejilla. Para el cards de TierTabs
export const SMALL_LIST = { list: 'no-scrollbar flex snap-x snap-mandatory scroll-px-3 gap-2.5 overflow-x-auto border-t border-white/10 p-3 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] sm:overflow-visible', item: 'w-[86%] shrink-0 snap-start sm:w-auto' };

// ---------- Listas por perfil de riesgo, en pestañas ----------
// Las mismas en los cuatro deportes: una columna ancha con pestañas se lee mejor que dos o tres listas estrechas apiladas (en el móvil
// había que bajar tres pantallas para llegar a las complicadas). La pestaña elegida se recuerda (remember) y cada una dice su cuenta
export interface TierDef<T extends string> { value: T; label: string; short?: string; hint?: string }
// cards: en tarjetas en vez de filas (baloncesto): list, la clase de la rejilla; item, la de cada una
export function TierTabs<T extends string, P>({ tiers, lists, row, keyOf, remember, page = 8, empty = 'Ninguna con estos filtros.', cards }: {
  tiers: TierDef<T>[]; lists: Record<T, P[]>; row: (p: P) => ReactNode; keyOf: (p: P) => string; remember: string; page?: number; empty?: string; cards?: { list: string; item: string };
}) {
  const load = (): T => { try { const v = localStorage.getItem(remember); return tiers.some(t => t.value === v) ? v as T : tiers[0].value; } catch { return tiers[0].value; } };
  const [tier, setTier] = useState<T>(load);
  const [all, setAll] = useState(false);
  const pick = (t: T) => { setTier(t); setAll(false); try { localStorage.setItem(remember, t); } catch { /* sin almacenamiento */ } };
  const list = lists[tier] ?? [];
  const hint = tiers.find(t => t.value === tier)?.hint;
  return (
    <div className="border-t border-white/10">
      <div className="flex flex-col gap-1.5 px-3 pb-2 pt-3">
        <TvTabs tabs value={tier} onChange={pick} items={tiers.map(t => ({ value: t.value, label: <><span className="sm:hidden">{t.short ?? t.label}</span><span className="hidden sm:inline">{t.label}</span> <span className="tnum text-zinc-500">{lists[t.value]?.length ?? 0}</span></> }))} />
        {hint && <p className="text-nota text-zinc-500">{hint}</p>}
      </div>
      {!list.length ? <p className="border-t border-white/10 px-3 py-3 text-fila text-zinc-400">{empty}</p>
        : <div className={cards ? cards.list : 'divide-y divide-white/10 border-t border-white/10'}>{(all ? list : list.slice(0, page)).map(p => <div key={keyOf(p)} className={cards?.item}>{row(p)}</div>)}</div>}
      {list.length > page && <button onClick={() => setAll(!all)} className="w-full cursor-pointer border-t border-white/10 py-2 text-xs text-zinc-400 hover:text-zinc-100">{all ? `Ver sólo las ${page} primeras` : `Ver las ${list.length}`}</button>}
    </div>
  );
}

// ---------- Fila de una recomendación de varios partidos ----------
// Como la del baloncesto: la cara, la apuesta y el partido; la fila entera abre el partido (la flecha lo dice, sin «Pulsa para…» en
// cada una) y la cuota la lleva al cupón. En el móvil, las cifras van debajo, alineadas con el texto. note: lo que va debajo (noticia)
export function PickLine({ face, title, context, tip, onOpen, nums, odds, note }: {
  face: ReactNode; title: ReactNode; context: ReactNode; tip?: string; onOpen?: () => void; nums: ReactNode; odds: ReactNode; note?: ReactNode;
}) {
  const text = <>
    {face}
    <span className="min-w-0 flex-1">
      <span className="line-clamp-2 font-score text-nombre font-semibold leading-[18px] text-white transition group-hover:text-amber-300">{title}</span>
      <span className="mt-0.5 line-clamp-2 text-nota leading-[14px] text-zinc-400">{context}</span>
    </span>
  </>;
  return (
    <div className="px-3 py-2.5 transition hover:bg-white/[.04]">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        {onOpen
          ? <button onClick={onOpen} title={tip ? `${tip}. Pulsa para abrir el partido` : 'Abrir el partido'} className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">{text}<ChevronRight size={16} className="hidden shrink-0 text-zinc-600 transition group-hover:text-amber-400 sm:block" /></button>
          : <div title={tip} className="flex min-w-0 flex-1 items-center gap-2.5">{text}</div>}
        <div className="flex items-center justify-end gap-2.5 pl-[50px] sm:pl-0">{nums}{odds}</div>
      </div>
      {note && <div className="mt-1.5 sm:pl-[50px]">{note}</div>}
    </div>
  );
}

// ---------- Filtro «Casa» ----------
// Calcular sólo con las cuotas de una casa: la cuota, la probabilidad de la casa sin margen y el valor salen de ella y se pueden
// comprobar en su web. Lo calcula el servidor (?book=); nunca se mezcla la cuota de una con la probabilidad de otra
export function BookSelect({ value, onChange }: { value: PickBook; onChange: (b: PickBook) => void }) {
  return (
    <label className="flex items-center gap-2 text-fila text-zinc-400" title="Calcular sólo con las cuotas de una casa: la cuota, la probabilidad de la casa y el valor salen de ella, y se pueden comprobar en su web">Casa
      <Select className="h-7 w-28 text-xs lg:h-7 lg:text-xs" value={value} onChange={e => onChange(e.target.value as PickBook)}>{PICK_BOOKS.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}</Select>
    </label>
  );
}

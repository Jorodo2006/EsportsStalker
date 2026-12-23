// Debajo del resultado de «Valorar una combinada»: si otra casa paga más por lo mismo y si el modelo acierta al valorar
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cn, decimal, odd, pct } from '@/lib/format';
import { bookPrice, type CheckLeg } from '@/lib/combo-check';
import type { PickBook } from '@/lib/basket-picks';
import type { PlanSport } from '@/lib/plan';
import type { ComboTally } from '@/lib/types';
import { Button } from '@/components/ui';
import { usePlanPool } from './usePlanPool';

const BOOKS: Exclude<PickBook, 'all'>[] = ['Winamax', 'Betway', 'Bet365'];

// Se calcula al pedirlo: son las líneas de los tres sitios. No lee ninguna casa, usa la última lectura
export function OtherBooks({ legs, sports, book, odds, p }: { legs: CheckLeg[]; sports: PlanSport[]; book: string; odds: number; p: number }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="secondary" size="sm" className="self-start" onClick={() => setOpen(true)}>¿Paga más otra casa?</Button>;
  return (
    <div className="rounded-[10px] border border-zinc-800">
      <ul className="divide-y divide-zinc-800/70">
        {BOOKS.filter(b => b.toLowerCase() !== book.toLowerCase()).map(b => <BookRow key={b} b={b} legs={legs} sports={sports} odds={odds} p={p} />)}
      </ul>
      <p className="border-t border-zinc-800/70 px-3.5 py-2 text-xs text-zinc-500">Con la última cuota leída de cada casa: compruébala antes de apostar.</p>
    </div>
  );
}
function BookRow({ b, legs, sports, odds, p }: { b: Exclude<PickBook, 'all'>; legs: CheckLeg[]; sports: PlanSport[]; odds: number; p: number }) {
  const { pool, sports: st } = usePlanPool(sports, b, true);
  const loading = sports.some(s => st[s].loading);
  const price = loading ? null : bookPrice(legs, pool, b);
  const more = price != null && odds > 0 ? price / odds - 1 : null;
  return (
    <li className="flex items-center justify-between gap-3 px-3.5 py-2 text-fila">
      <span className="font-medium text-zinc-200">{b}</span>
      {loading ? <span className="text-zinc-500">Calculando…</span> : price == null ? <span className="text-right text-zinc-500">No tenemos leídas todas las selecciones</span> : (
        <span className="text-right text-zinc-400 tnum">
          <b className="font-semibold text-zinc-50">{odd(price)}</b>
          {more != null && <span className={cn('ml-2', more > 0.005 ? 'text-emerald-400' : more < -0.005 ? 'text-rose-400' : '')}>{Math.abs(more) <= 0.005 ? 'igual' : `${more > 0 ? '+' : ''}${pct(more)}`}</span>}
          <span className="ml-2">valor {pct(p * price - 1)}</span>
        </span>
      )}
    </li>
  );
}

// ---------- ¿acierta al valorar? ----------
const MIN = 30; // con menos resueltas no se dice nada de si acierta: con probabilidades bajas, unas pocas no demuestran nada
const NAME: Record<string, string> = { good: 'Buenas', fair: 'Ajustadas', bad: 'No compensan', unknown: 'Sin cuota' };
const units = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${decimal(Math.abs(v), 1)} u`;

export function ComboTrack() {
  const q = useQuery({ queryKey: ['admin', 'combos'], queryFn: () => window.api.admin.comboReport(), staleTime: 60_000 });
  const r = q.data;
  if (!r) return null;
  const done = r.levels.reduce((a, l) => a + l.n, 0);
  if (!done && !r.pending) return null;
  const row = (name: string, t: ComboTally, k: string) => (
    <tr key={k} className="border-t border-zinc-800/70">
      <td className="py-1.5 pr-2 text-zinc-200">{name}{t.n < MIN && <span className="block text-nota text-zinc-500">poca muestra</span>}</td>
      <td className="px-2 text-right tnum">{t.won} de {t.n}</td>
      <td className="px-2 text-right text-zinc-400 tnum">{decimal(t.said, 1)}</td>
      <td className={cn('pl-2 text-right tnum', !t.priced ? 'text-zinc-600' : t.units > 0 ? 'text-emerald-400' : t.units < 0 ? 'text-rose-400' : '')}>{t.priced ? units(t.units) : '–'}</td>
    </tr>
  );
  return (
    <div className="flex flex-col gap-1.5 border-t border-zinc-800 pt-3">
      <h3 className="text-fila font-semibold text-zinc-200">¿Acierta al valorar?</h3>
      {done === 0 ? <p className="text-xs text-zinc-500">{r.pending === 1 ? 'Hay una combinada valorada' : `Hay ${r.pending} combinadas valoradas`} por jugar. Cuando acaben se verá aquí si las buenas lo eran.</p> : (
        <>
          <table className="w-full text-fila">
            <thead><tr className="text-left text-xs text-zinc-500"><th className="font-medium">Valoración</th><th className="px-2 text-right font-medium">Salieron</th><th className="px-2 text-right font-medium">Decía</th><th className="pl-2 text-right font-medium">A 1 u</th></tr></thead>
            <tbody>{r.levels.map(l => row(NAME[l.level], l, l.level))}</tbody>
          </table>
          {r.linked.n > 0 && <p className="text-xs text-zinc-500">Con selecciones del mismo partido salieron {r.linked.won} de {r.linked.n}: contando con que van ligadas tenían que salir {decimal(r.linked.said, 1)}; multiplicando sin más, {decimal(r.linked.product, 1)}.</p>}
          <p className="text-xs text-zinc-500">{r.pending} por jugar{r.out ? ` · ${r.out} fuera de la cuenta (alguna nula o sin resultado)` : ''}. Se guardan sin decir quién las valoró.</p>
        </>
      )}
    </div>
  );
}

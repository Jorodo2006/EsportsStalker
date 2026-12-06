// «Combinadas de jugadores» de la pantalla Recomendaciones de fútbol: con las líneas de jugador del día (remates, remates a puerta,
// faltas hechas y recibidas, con su cuota de Winamax o Bet365), las combinadas más probables que llegan a la cuota elegida, entre
// partidos (una selección por partido) y de un solo partido («Crear apuesta»). La lógica es pura (lib/player-combos.ts)
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCurrency } from '@/lib/app-context';
import type { PickBook } from '@/lib/basket-picks';
import { odd } from '@/lib/format';
import { bookQuery } from '@/lib/pick-book';
import { ticketOf } from '@/lib/plan';
import { footballPlanPick } from '@/lib/plan-sources';
import { COMBO_TARGETS, builderCombos, crossCombos, isPlayerFamily, type PlayerCombo } from '@/lib/player-combos';
import { OptionCard } from './plan/OptionCard';
import { Empty, ErrorBox, Loading, seg, segWrap } from './ui';

const STAKES = [5, 10, 20, 50];

function Group({ title, hint, combos, stake, builder }: { title: string; hint: string; combos: PlayerCombo[]; stake: number; builder?: boolean }) {
  return (
    <section className="flex flex-col gap-2.5">
      <header>
        <h3 className="text-[15px] font-semibold text-zinc-50">{title}</h3>
        <p className="text-xs text-zinc-400">{hint}</p>
      </header>
      {combos.length
        ? <div className="grid gap-3 2xl:grid-cols-2">{combos.map((c, i) => <OptionCard key={c.legs.map(l => l.id).join()} ticket={ticketOf(c.legs, stake)} index={i} tag={builder ? 'Crear apuesta' : undefined} />)}</div>
        : <p className="text-[13px] text-zinc-400">Ninguna llega a esa cuota con selecciones fiables. Prueba con una cuota más baja.</p>}
    </section>
  );
}

export function FootballPlayerCombos({ date, book }: { date: string; book: PickBook }) {
  const cur = useCurrency();
  const [target, setTarget] = useState<number>(3);
  const [stake, setStake] = useState(10);
  // La misma consulta que «Todas las líneas»: comparten lo ya calculado
  const q = useQuery({ queryKey: ['football', 'picks-lines', date, book], queryFn: () => window.api.football.picksLines(date, bookQuery(book)), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false });
  if (q.isLoading) return <Loading label="Calculando las líneas de jugador…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const legs = (q.data ?? []).filter(r => isPlayerFamily(r.pick.family)).map(r => footballPlanPick(r, r.pick));
  if (!legs.length) {
    return <Empty>{book === 'all'
      ? 'Ese día todavía no hay líneas de jugador con cuotas (remates, faltas…). Winamax y Bet365 las sacan unas horas antes de cada partido.'
      : `Ese día no hay líneas de jugador con cuotas de ${book}. Elige «Todas» en Casa para ver las de las demás casas.`}</Empty>;
  }
  const cross = crossCombos(legs, target), builder = builderCombos(legs, target);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <fieldset className="flex items-center gap-2">
          <legend className="sr-only">Cuota a la que llegar</legend>
          <span className="text-xs text-zinc-400">Cuota de</span>
          <span className={segWrap}>
            {COMBO_TARGETS.map(t => <button key={t} onClick={() => setTarget(t)} aria-pressed={target === t} className={seg(target === t)}>{odd(t)}</button>)}
          </span>
        </fieldset>
        <fieldset className="flex items-center gap-2">
          <legend className="sr-only">Importe</legend>
          <span className="text-xs text-zinc-400">Con</span>
          <span className={segWrap}>
            {STAKES.map(s => <button key={s} onClick={() => setStake(s)} aria-pressed={stake === s} className={seg(stake === s)}>{s} {cur}</button>)}
          </span>
        </fieldset>
      </div>
      <p className="text-xs text-zinc-400">
        {legs.length} líneas de jugador del día (remates, remates a puerta, faltas hechas y recibidas) con su cuota. Cada combinada es la más
        probable de las que llegan a {odd(target)}: con las estadísticas de cada jugador en sus últimos partidos, mezcladas con la casa.
      </p>
      <Group title="Entre partidos" hint="Un jugador de cada partido y todo en la misma casa: se juega como una combinada normal y la cuota es la que sale."
        combos={cross} stake={stake} />
      <Group title="De un solo partido" builder hint="Varios jugadores del mismo partido, en «Crear apuesta» de la casa. Ahí la casa pone su propia cuota, normalmente algo más baja que esta: compruébala antes."
        combos={builder} stake={stake} />
      <p className="text-[11px] text-zinc-500">
        Es una estimación, no una garantía: se multiplican las probabilidades de cada selección como si no dependieran unas de otras. Cuantas
        más selecciones, más fácil es que falle una. Las entradas no salen porque ninguna fuente gratuita da las de cada jugador.
      </p>
    </div>
  );
}

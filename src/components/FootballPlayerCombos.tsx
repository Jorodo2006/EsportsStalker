// «Combinadas de jugadores» de la pantalla Recomendaciones de fútbol: con las líneas de jugador de todos los partidos del día
// (remates, remates a puerta, faltas hechas y recibidas, de lo que hizo cada jugador en sus últimos partidos), las combinadas más
// probables que llegan a la cuota elegida, entre partidos (una selección por partido) y de un solo partido («Crear apuesta»). Con las
// cuotas de las casas, si tienen esas líneas, o con la cuota justa del modelo para buscarla en la casa. La lógica es pura
// (lib/player-combos.ts)
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCurrency } from '@/lib/app-context';
import { useStarted } from '@/lib/use-started';
import type { PickBook } from '@/lib/basket-picks';
import { money, odd } from '@/lib/format';
import { bookQuery } from '@/lib/pick-book';
import { ticketOf } from '@/lib/plan';
import { COMBO_TARGETS, NO_EV, builderCombos, crossCombos, legOf, returnOf, type PlayerCombo } from '@/lib/player-combos';
import { OptionCard } from './plan/OptionCard';
import { Empty, ErrorBox, Loading, seg, segWrap } from './ui';

const STAKES = [5, 10, 20, 50];
type Prices = 'books' | 'fair';

function Group({ title, hint, combos, stake, builder, fair }: { title: string; hint: string; combos: PlayerCombo[]; stake: number; builder?: boolean; fair: boolean }) {
  return (
    <section className="flex flex-col gap-2.5">
      <header>
        <h3 className="text-[15px] font-semibold text-zinc-50">{title}</h3>
        <p className="text-xs text-zinc-400">{hint}</p>
      </header>
      {combos.length
        ? <div className="grid gap-3 2xl:grid-cols-2">{combos.map((c, i) => <OptionCard key={c.legs.map(l => l.id).join()} ticket={ticketOf(c.legs, stake)} index={i} tag={builder ? 'Crear apuesta' : fair ? 'Cuota justa' : undefined} />)}</div>
        : <p className="text-[13px] text-zinc-400">Ninguna llega a esa cuota. Prueba con una cuota más baja{fair ? '' : ' o con «Cuota justa»'}.</p>}
    </section>
  );
}

export function FootballPlayerCombos({ date, book }: { date: string; book: PickBook }) {
  const cur = useCurrency();
  const [target, setTarget] = useState<number>(3);
  const [stake, setStake] = useState(10);
  const [prices, setPrices] = useState<Prices | null>(null);
  const q = useQuery({ queryKey: ['football', 'picks-combos', date, book], queryFn: () => window.api.football.picksCombos(date, bookQuery(book)), staleTime: 3 * 60e3, refetchInterval: 5 * 60e3, retry: false });
  const started = useStarted();
  if (q.isLoading) return <Loading label="Mirando los últimos partidos de los jugadores de cada partido (la primera vez del día puede tardar un minuto)…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const all = (q.data ?? []).filter(l => !started.has(l.match));
  if (!all.length) return <Empty>Ese día no hay partidos por jugar con datos suficientes de sus jugadores (el modelo de jugadores es de las ligas de hombres y la A-League).</Empty>;
  const priced = all.filter(l => l.odds);
  // Con cuotas de las casas si hay de 2 partidos o más (si no, no sale ninguna combinada entre partidos); si no, la cuota justa
  const mode: Prices = prices ?? (new Set(priced.map(l => l.match)).size >= 2 ? 'books' : 'fair');
  const fair = mode === 'fair';
  const legs = fair ? all.map(l => legOf(l, true)) : priced.map(l => legOf(l));
  // Primero con la regla del plan (cada selección con un valor esperado de −10 % o más). Con las cuotas de las casas, si así no sale
  // ninguna (en las de jugador cobran mucho margen), sin ese filtro y diciendo cuánto se pierde de media
  let cross = crossCombos(legs, target), builder = builderCombos(legs, target), loose = false;
  if (!fair && !cross.length && !builder.length) {
    cross = crossCombos(legs, target, undefined, NO_EV); builder = builderCombos(legs, target, undefined, NO_EV); loose = true;
  }
  const back = fair ? null : returnOf([...cross, ...builder]);
  const matches = new Set(all.map(l => l.match)).size, players = new Set(all.map(l => `${l.match}|${l.player}`)).size;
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
        <fieldset className="flex items-center gap-2">
          <legend className="sr-only">Cuotas</legend>
          <span className={segWrap}>
            <button onClick={() => setPrices('books')} aria-pressed={!fair} className={seg(!fair)}>De las casas ({priced.length})</button>
            <button onClick={() => setPrices('fair')} aria-pressed={fair} className={seg(fair)}>Cuota justa</button>
          </span>
        </fieldset>
      </div>
      <p className="text-xs text-zinc-400">
        {players} jugadores de {matches} {matches === 1 ? 'partido' : 'partidos'}: remates, remates a puerta, faltas hechas y recibidas, con lo
        que hizo cada uno en sus últimos partidos. {fair
          ? 'Con la cuota justa del modelo: busca esas líneas en la casa y apuesta sólo si paga más.'
          : `Sólo las ${priced.length} líneas que ya tienen cuota en las casas leídas.`} Cada combinada es la más probable de las que llegan a {odd(target)}.
      </p>
      {back != null && back < 1 && (
        <p className="text-[13px] text-rose-300">
          {loose ? `Ninguna combinada a ${odd(target)} pasa el filtro de valor, así que salen las más probables igualmente. ` : ''}Según el
          modelo, estas combinadas devuelven de media {money(back * 100, cur)} por cada 100 {cur}: en las líneas de jugador las casas cobran
          mucho margen y a la larga se pierde dinero. Con «Cuota justa» ves cuánto deberían pagar.
        </p>
      )}
      <Group title="Entre partidos" fair={fair} hint={fair ? 'Un jugador de cada partido.' : 'Un jugador de cada partido y todo en la misma casa: se juega como una combinada normal y la cuota es la que sale.'}
        combos={cross} stake={stake} />
      <Group title="De un solo partido" builder fair={fair} hint="Varios jugadores del mismo partido, en «Crear apuesta» de la casa. Ahí la casa pone su propia cuota, normalmente algo más baja que esta: compruébala antes."
        combos={builder} stake={stake} />
      <p className="text-[11px] text-zinc-500">
        Es una estimación, no una garantía: se multiplican las probabilidades de cada selección como si no dependieran unas de otras. Cuantas
        más selecciones, más fácil es que falle una. Las entradas no salen porque ninguna fuente gratuita da las de cada jugador.
      </p>
    </div>
  );
}

// Las mejores recomendaciones del partido: una grande y hasta cuatro tarjetas. Las elige y las guarda el servidor (lib/basket-best.ts,
// services/basket/picks.js); la lista entera, con sus filtros, está en «Ver todas» (AllPicks.tsx)
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { isGood, linkedPairs } from '@/lib/basket-best';
import type { BasketPick } from '@/lib/basket-picks';
import { cn, decimal } from '@/lib/format';
import { useBackLayer } from '@/lib/history';
import { inSlip } from '@/lib/slip-has';
import { useIntro } from '@/lib/stats-intro';
import type { BasketGame } from '@/lib/types';
import { FAR_LABEL } from '@/lib/value';
import { useBasketPicks } from '@/lib/use-basket-picks';
import { askLogin, useMember, useUser } from '@/components/AuthGate';
import { FAR_TEXT, ago, legOf, usePickAdd } from '@/components/BasketPicks';
import { restart } from '@/components/BasketPoints';
import { PERKS } from '@/components/MemberOnly';
import { Button, Loading, PlayNotice } from '@/components/ui';
import { Reveal } from '../shared';
import { AllPicks } from './AllPicks';
import { BigPick, Crest, Ghost, PickCard, Warn } from './PickCard';
import type { Colors } from './parts';

const pct = (v: number) => `${decimal(v * 100, 1)} %`;

// El acierto de las publicadas de verdad, sólo para administradores (el servidor también lo cierra). Hasta que haya cien resueltas no se enseña ninguna cifra
function RealHit() {
  const q = useQuery({ queryKey: ['bets', 'published'], queryFn: () => window.api.bets.published(), staleTime: 10 * 60e3, retry: 1 });
  const h = q.data;
  if (!h) return null;
  if (h.measuring) return <p className="text-sm text-zinc-400">Aún estamos midiendo el acierto</p>;
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-zinc-400" title="Recomendaciones de baloncesto publicadas y ya resueltas, a la cuota de cuando se publicaron. Lo que ha pasado no asegura lo que pasará">
      <div><dt>Acertadas</dt><dd className="text-lg font-bold text-zinc-50 tnum">{h.won} de {h.decided} ({pct(h.won! / h.decided!)})</dd></div>
      <div><dt>Se esperaba</dt><dd className="text-lg font-bold text-zinc-50 tnum">{pct(h.said!)}</dd></div>
      <div><dt>Por unidad apostada</dt><dd className={cn('text-lg font-bold tnum', h.roi! < 0 ? 'text-rose-400' : 'text-zinc-50')}>{h.roi! < 0 ? '−' : '+'}{decimal(Math.abs(h.roi!), 2)} u</dd></div>
    </dl>
  );
}

function Best({ game, colors, onOpen, onOdds, onAll }: { game: BasketGame; colors: Colors; onOpen: (p: BasketPick) => void; onOdds: () => void; onAll: () => void }) {
  const games = useMemo(() => [game], [game]);
  const admin = !!useUser().data?.isAdmin;
  const q = useBasketPicks(games), add = usePickAdd(), { slip } = useApp(), play = useIntro(`bk:${game.id}:recomendaciones`);
  const b = q.best.get(game.id);
  if (q.loading) return <Loading label="Calculando las recomendaciones…" />;
  if (q.failed && !b) return restart(q.failed);
  const all = b ? [b.top, ...b.rest].filter(p => p != null) : [];
  const doubt = b?.doubt ?? [];
  if (!all.length && !doubt.length) return (
    <div className="flex flex-col items-start gap-3 rounded-[14px] bg-surface px-5 py-6">
      <h2 className="text-xl font-bold text-zinc-50">{q.waiting.length ? `${q.waiting[0].why}: volviendo a leer las cuotas` : q.noOdds.length ? 'Todavía no hay cuotas de este partido' : 'Todavía no hay líneas que recomendar'}</h2>
      <p className="text-[15px] text-zinc-400">{q.waiting.length ? 'Las de antes de la noticia ya no valen para recomendar. Las recomendaciones salen solas en cuanto lleguen las nuevas.' : q.noOdds.length ? 'Sin ellas no se puede saber qué sale a cuenta. Se leen solas antes del partido.' : 'Las que han puesto las casas no llegan a lo que pedimos para enseñarlas.'}</p>
      <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={onOdds}>Ir a Cuotas</Button><Button variant="secondary" onClick={onAll}>Ver todas</Button></div>
    </div>
  );
  const good = all.filter(isGood), top = b!.top, rest = b!.rest, near = rest.filter(p => !isGood(p)), more = rest.filter(isGood), pairs = linkedPairs(good);
  // De las recomendadas, las que van ligadas: una frase por línea de puntos, con todas las que dependen de ella
  const linked = [...new Set(pairs.map(([a]) => a))].map(a => ({ a, with: pairs.filter(x => x[0] === a).map(([, x]) => `«${x.title}»`) }));
  const item = (p: BasketPick) => ({ p, colors, play, on: inSlip(slip, legOf(p)), onAdd: () => add(p), onOpen: () => onOpen(p) });
  // auto-fit: una tarjeta sola ocupa todo el ancho
  const grid = (list: BasketPick[]) => <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-x-5 gap-y-7">{list.map(p => <PickCard key={p.id} {...item(p)} />)}</div>;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-[26px] font-bold leading-[1.1] tracking-tight text-zinc-50 sm:text-[34px]">{good.length ? 'Las mejores de este partido' : 'En este partido, ninguna sale a cuenta'}</h2>
          <p className="mt-1.5 text-base text-zinc-300">{good.length ? `${good.length === 1 ? 'Una llega' : `${good.length} llegan`} al valor mínimo del 2 %` : near.length ? 'Estas son las que más se acercan' : 'Ninguna llega al valor mínimo del 2 %'}{q.age != null && <span className="text-zinc-400"> · cuotas {ago(q.age)}</span>}</p>
        </div>
        {admin && <RealHit />}
      </div>
      {linked.map(l => <Warn key={l.a.id}>«{l.a.title}» y {l.with.join(' y ')} suelen ganar o perder juntas: no las cuentes como apuestas distintas</Warn>)}
      {top && <BigPick key={top.id} {...item(top)} />}
      {!!more.length && grid(more)}
      {!!near.length && good.length > 0 && <div className="mt-2"><h3 className="text-xl font-bold text-zinc-50">Las que más se acercan</h3><p className="mt-0.5 text-sm text-zinc-400">No llegan al 2 %: a esta cuota no salen a cuenta</p></div>}
      {!!near.length && grid(near)}
      {!!doubt.length && <div className="mt-2"><h3 className="text-xl font-bold text-zinc-50">{FAR_LABEL}</h3><p className="mt-0.5 max-w-3xl text-sm text-zinc-400">{FAR_TEXT}</p></div>}
      {!!doubt.length && grid(doubt)}
      <button type="button" onClick={onAll} className="min-h-12 cursor-pointer rounded-[10px] bg-surface font-semibold text-zinc-200 transition hover:bg-zinc-800 hover:text-zinc-50">Ver todas</button>
      <p className="text-[13px] leading-[19px] text-zinc-400">La probabilidad es la del modelo mezclada con la de las casas sin su margen, y con ella se calcula el valor. Es una estimación: puede fallar. Comprueba la cuota en la casa antes de apostar.</p>
      <PlayNotice />
    </div>
  );
}

// Sin cuenta: qué hay aquí y cómo verlo, sin enseñar ninguna recomendación
function Locked({ game, colors }: { game: BasketGame; colors: Colors }) {
  const play = useIntro(`bk:${game.id}:cuenta`), why = 'Para ver las recomendaciones del modelo hace falta una cuenta.';
  return (
    <Reveal play={play} aria-label="Recomendaciones" className="flex flex-col gap-3">
      <div className="relative flex h-[190px] overflow-hidden rounded-[14px] text-white sm:h-[250px]">
        {(['away', 'home'] as const).map((s, i) => (
          <div key={s} className={cn('relative flex min-w-0 flex-1 justify-center overflow-hidden pt-5 sm:pt-7', i ? 'bk-door-r' : 'bk-door-l')} style={{ background: i ? colors.b.bg : colors.a.bg }}>
            <Ghost team={game[s]} right={!!i} /><span className="bk-bote relative block h-[76px] sm:h-[110px]"><Crest game={game} team={game[s]} className="h-[76px] w-[76px] sm:h-[110px] sm:w-[110px]" /></span>
          </div>
        ))}
        <h2 className="absolute bottom-4 left-1/2 w-[calc(100%-32px)] max-w-[560px] -translate-x-1/2 rounded-[14px] bg-zinc-950 px-4 py-3 text-center text-lg font-bold leading-tight text-zinc-50 sm:bottom-6 sm:text-[26px]">Las recomendaciones de este partido</h2>
      </div>
      <div className="flex flex-col gap-4 rounded-[14px] bg-surface px-5 py-5 sm:px-6">
        <div><p className="text-lg font-bold text-zinc-50">{why}</p><p className="mt-1 max-w-2xl text-[15px] leading-6 text-zinc-300">{PERKS}</p></div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => askLogin({ mode: 'register', why })} className="min-h-14 flex-1 cursor-pointer rounded-[10px] bg-amber-500 px-5 font-bold text-zinc-950 transition hover:bg-amber-400">Crear cuenta</button>
          <button type="button" onClick={() => askLogin({ mode: 'login', why })} className="min-h-14 flex-1 cursor-pointer rounded-[10px] bg-zinc-800 px-5 font-bold text-zinc-50 transition hover:bg-zinc-700">Entrar</button>
        </div>
      </div>
    </Reveal>
  );
}

export function TopPicks({ game, colors, onOpen, onOdds }: { game: BasketGame; colors: Colors; onOpen: (p: BasketPick) => void; onOdds: () => void }) {
  const member = useMember(), [all, setAll] = useState(false);
  useBackLayer(all, () => setAll(false));
  if (!member) return <Locked game={game} colors={colors} />;
  if (!all) return <Best game={game} colors={colors} onOpen={onOpen} onOdds={onOdds} onAll={() => setAll(true)} />;
  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={() => setAll(false)} className="flex min-h-10 cursor-pointer items-center gap-1.5 self-start text-[15px] font-semibold text-zinc-300 transition hover:text-zinc-50"><ArrowLeft size={17} />Volver a las mejores</button>
      <AllPicks game={game} colors={colors} onOpen={onOpen} onOdds={onOdds} />
    </div>
  );
}

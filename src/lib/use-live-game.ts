// El partido de baloncesto en juego (o terminado) tal como se enseña en toda su ficha: un marcador, su reloj, sus cuartos y sus jugadas, y
// la repetición del partido con los puntos guardados, con el directo siguiendo por detrás
import { useEffect, useMemo, useState } from 'react';
import type { BasketBox, BasketGame } from './types';
import { RUN_MIN, clockAt, clockNow, factsOf, lateAt, quartersAt, quartersOf, readingsOf, regLen, step, withNow, type Clock, type LiveState, type Quarter, type Run, type SourceId } from './basket-live';

export interface LiveGame {
  a: number | null; b: number | null; clock: Clock; at: number; mode: string; run: Run | null;
  quarters: Quarter[]; periods: number; points: ReturnType<typeof withNow>; i: number; len: number;
  late: (id: SourceId) => number | null;
  replay: { on: boolean; active: boolean; play: () => void; stop: () => void; seek: (i: number) => void; exit: () => void };
}
const STEP = 420; // lo que dura cada canasta al repetir

// watching: se está en «En directo»; al salir de ahí la repetición se acaba
export function useLiveGame(game: BasketGame, listAt: number, box: BasketBox | undefined, watching: boolean): LiveGame {
  const reads = readingsOf(game, listAt, box), key = JSON.stringify(reads), len = box?.flow?.periodLen ?? regLen(game.league);
  const [st, setSt] = useState<{ key: string; now: number; live: LiveState }>(() => { const now = Date.now(); return { key, now, live: step(null, reads, now) }; });
  let cur = st;
  if (st.key !== key) { const now = Date.now(); cur = { key, now, live: step(st.live, reads, now) }; setSt(cur); }

  const { live, now } = cur, pick = live.pick, clock = clockNow(live, game.state, len, game.status);
  const raw = box?.flow?.points, points = useMemo(() => withNow(raw ?? [], pick && { a: pick.a, b: pick.b, clock }, len), [raw, pick?.a, pick?.b, clock.per, clock.left, len]); // eslint-disable-line react-hooks/exhaustive-deps
  const head = live.sources.find(s => s.id === 'head');
  const q = useMemo(() => quartersOf(box?.teams ?? [], head?.per ?? null, pick), [box, head?.per, pick?.a, pick?.b, pick?.per]); // eslint-disable-line react-hooks/exhaustive-deps

  const [rep, setRep] = useState<{ i: number; on: boolean } | null>(null);
  const last = points.length - 1, r = watching && rep && last > 0 ? { ...rep, i: Math.min(rep.i, last) } : null;
  useEffect(() => { if (!watching) setRep(null); }, [watching]);
  useEffect(() => {
    if (!r?.on) return;
    // Al llegar al último punto se vuelve solo al directo (o al final)
    const t = setTimeout(() => setRep(r.i + 1 >= last ? null : { i: r.i + 1, on: true }), STEP);
    return () => clearTimeout(t);
  }, [r?.on, r?.i, last]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => (r ? points.slice(0, r.i + 1) : raw ?? []), [r?.i, !r, points, raw]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = useMemo(() => factsOf(shown).run, [shown]);
  const p = r ? points[r.i] : null, end = shown.at(-1);
  const a = p ? p.a : pick?.a ?? null, b = p ? p.b : pick?.b ?? null;
  // El parcial, sólo si las jugadas van al día con el marcador
  const fresh = !!end && end.a === a && end.b === b;
  return {
    a, b, clock: p ? clockAt(p, len) : clock, at: listAt, len, points, i: r ? r.i : last, periods: Math.max(4, points.at(-1)?.per ?? 0, q.list.length),
    mode: r ? (r.on ? 'repite' : `parado${r.i}`) : `directo${reads.length}`,
    run: (r || game.state === 'in') && fresh && run && run.pts >= RUN_MIN ? run : null,
    quarters: r ? quartersAt(points, r.i) : q.list,
    late: id => (r || game.state !== 'in' || (id === 'head' && q.exact) ? null : lateAt(live, id, now)),
    replay: {
      on: !!r?.on, active: !!r,
      play: () => setRep(x => ({ i: x && x.i < last ? x.i : 0, on: true })), stop: () => setRep(x => x && { ...x, on: false }),
      seek: i => setRep(i >= last ? null : { i, on: false }), exit: () => setRep(null)
    }
  };
}

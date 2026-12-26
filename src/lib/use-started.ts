// Qué partidos han empezado, con los que hay en juego en las cinco apps (las mismas consultas que el selector de deportes, cada minuto)
import { useEffect, useState } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { pairOf } from './in-play';
import { useLive } from './live';

export function useNow(every: number, on = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(t);
  }, [every, on]);
  return now;
}

// has(id): está en juego. match(m): el de unas cuotas, que sólo trae los nombres y la hora prevista (ya pasada, cuenta como empezado)
export function useStarted() {
  const l = useLive(), now = useNow(30_000);
  const ids = new Set<string>([...(l.lol ?? []), ...(l.basket ?? []), ...(l.tennis ?? []), ...(l.football ?? []), ...(l.mma ?? [])].map(x => x.id));
  const pairs = new Set<string>([
    ...(l.lol ?? []).filter(x => x.teams.length > 1).map(x => pairOf('lol', x.teams[0].name, x.teams[1].name)),
    ...(l.basket ?? []).map(x => pairOf('basket', x.away.name, x.home.name)),
    ...(l.tennis ?? []).map(x => pairOf('tennis', x.a.name, x.b.name)),
    ...(l.football ?? []).map(x => pairOf('football', x.home.name, x.away.name)),
    ...(l.mma ?? []).map(x => pairOf('mma', x.a.name, x.b.name))
  ]);
  return {
    key: [...ids].sort().join(), // para los useMemo: cambia sólo cuando empieza o acaba alguno
    has: (id: string) => ids.has(id),
    match: (m: { a: { name: string }; b: { name: string }; start: string; sport?: string }) => +new Date(m.start) <= now || pairs.has(pairOf(m.sport ?? 'lol', m.a.name, m.b.name))
  };
}

// Lo mismo en un clic, sin suscribirse: lo que haya ya en la caché
export const inPlayNow = (qc: QueryClient, id: string | undefined) => !!id
  && [['live'], ...['basket', 'tennis', 'football', 'mma'].map(s => [s, 'live'])].some(k => qc.getQueryData<{ id: string }[]>(k)?.some(x => x.id === id));

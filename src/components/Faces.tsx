// Las fotos de los jugadores en las listas: Tus apuestas, el marcador de baloncesto, las alineaciones y los goles de fútbol, los
// partidos de tenis y los rankings. Cada deporte con su fuente y una petición por lista como mucho, no una por jugador:
// - baloncesto: las plantillas de los dos equipos, con la misma clave que la ficha de equipo y MatchFaces (si ya están, no se piden);
// - fútbol: en lote (POST /api/football/photos, 60 por petición). Las que aún no conoce las busca en Wikipedia por detrás, de una en
//   una, así que se vuelve a preguntar cada 20 s, 10 veces como mucho;
// - tenis: en lote (POST /api/tennis/fotos). Mientras se busca la suya, el retrato de ESPN si el jugador tiene id de ESPN;
// - MMA: ya viene en cada luchador (photo);
// - LoL: las de lolesports por el nombre de invocador (GET /api/esports/player-photos).
// Sin foto, PickAvatar pone las iniciales: nunca un hueco
import { useQueries } from '@tanstack/react-query';
import { tennisHeadshot } from '@/lib/plan-sources';
import type { BasketLeagueId, BasketRosterPlayer } from '@/lib/types';

export const normName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+(jr|sr|ii|iii|iv)\.?$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const https = (u?: string | null) => (u && /^https:\/\//.test(u) ? u : undefined);
const uniq = <T,>(xs: T[], key: (x: T) => string) => [...new Map(xs.map(x => [key(x), x])).values()].sort((a, b) => key(a).localeCompare(key(b)));
const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
// Volver a preguntar mientras quede alguna por buscar (null), cada 20 s y 10 veces como mucho: la cola de Wikipedia va de 2 en 2 o
// de 3 en 3 s, y si corta (429) es mejor dejarlo para la próxima vez que se abra la pantalla
const again = (q: { state: { data?: Record<string, unknown>; dataUpdateCount: number } }) => (Object.values(q.state.data ?? {}).some(v => v === null) && q.state.dataUpdateCount < 10 ? 20_000 : false);

// Baloncesto: de(liga, { id, name }) da su foto y el id de su equipo, por el id del jugador en su liga o, si no cuadra (otra fuente),
// por el nombre. Quien ya no está en ninguna de las dos plantillas (un partido de antes de un traspaso) sale igual: en la NBA y la WNBA el
// retrato va por el id del jugador, no por su equipo (team: '')
export function useBasketPhotos(teams: { league: BasketLeagueId; id: string }[]) {
  const list = uniq(teams.filter(t => t.league && t.id), t => `${t.league}|${t.id}`);
  const qs = useQueries({
    queries: list.map(t => ({ queryKey: ['basket', 'roster', t.league, t.id], queryFn: () => window.api.basket.roster(t.league, t.id), staleTime: 30 * 60e3 }))
  });
  const byId = new Map<string, { photo: string; team: string }>(), byName = new Map<string, { photo: string; team: string }>();
  list.forEach((t, i) => {
    for (const p of (qs[i]?.data ?? []) as BasketRosterPlayer[]) {
      const u = https(p.headshot);
      if (!u) continue;
      byId.set(`${t.league}|${p.id}`, { photo: u, team: t.id });
      byName.set(`${t.league}|${normName(p.name)}`, { photo: u, team: t.id });
    }
  });
  return (league: string, p: { id?: string; name: string }) => (p.id && byId.get(`${league}|${p.id}`)) || byName.get(`${league}|${normName(p.name)}`)
    || (/^w?nba$/.test(league) && /^\d+$/.test(p.id ?? '') ? { photo: `https://a.espncdn.com/i/headshots/${league}/players/full/${p.id}.png`, team: '' } : undefined);
}

// Fútbol: la clave es la del servicio (el id de ESPN o, sin él, el nombre)
const footKey = (p: { id?: string; name: string }) => (/^\d+$/.test(p.id ?? '') ? p.id! : p.name.trim().slice(0, 80));
export function useFootballPhotos(players: { id?: string; name: string; team: string }[]) {
  const list = uniq(players.filter(p => p.name?.trim()), footKey);
  const qs = useQueries({
    queries: chunks(list, 60).map(c => ({
      queryKey: ['football', 'photos', c.map(footKey).join(',')],
      queryFn: () => window.api.football.photos(c.map(p => ({ id: p.id ?? '', name: p.name, team: p.team }))),
      staleTime: Infinity, retry: false, refetchInterval: again
    }))
  });
  const map = new Map<string, string>();
  for (const q of qs) for (const [k, v] of Object.entries(q.data ?? {})) if (v?.url) map.set(k, v.url);
  return (p: { id?: string; name: string }) => map.get(footKey(p));
}

// Tenis: los de los Challenger van como ATP (tennis/fotos.js); los dobles («A / B») no tienen foto
const tennisKey = (p: { tour?: string; name: string }) => `${p.tour === 'wta' ? 'wta' : 'atp'}|${p.name.trim().slice(0, 80)}`;
export function useTennisPhotos(players: { tour?: string; name: string; id?: string }[]) {
  const list = uniq(players.filter(p => p.name?.trim() && !p.name.includes('/')), tennisKey);
  const qs = useQueries({
    queries: chunks(list, 200).map(c => ({
      queryKey: ['tennis', 'fotos', c.map(tennisKey).join(',')],
      queryFn: () => window.api.tennis.fotos(c.map(p => ({ tour: p.tour === 'wta' ? 'wta' : 'atp', name: p.name.trim(), id: p.id }))),
      staleTime: 30 * 60e3, retry: false, refetchInterval: again
    }))
  });
  const map = new Map<string, string | null>();
  for (const q of qs) for (const [k, v] of Object.entries(q.data ?? {})) map.set(k, v);
  // '' es que se buscó y no hay: entonces tampoco el retrato de ESPN, que daría el muñeco gris
  return (p: { tour?: string; name: string; id?: string }) => {
    if (p.name.includes('/')) return undefined;
    const v = map.get(tennisKey(p));
    return v ? v : v === '' ? undefined : tennisHeadshot(p.id ?? '');
  };
}

// LoL: por el nombre (en directo llega con las siglas del equipo delante; el servicio prueba también sin ellas)
export function useLolPhotos(names: string[]) {
  const list = [...new Set(names.map(n => n.trim()).filter(n => n && !n.includes(',')))].sort();
  const qs = useQueries({
    queries: chunks(list, 60).map(c => ({ queryKey: ['esports', 'photos', c.join(',')], queryFn: () => window.api.esports.playerPhotos(c), staleTime: 12 * 3600e3, retry: false }))
  });
  const map = new Map<string, string>();
  for (const q of qs) for (const [k, v] of Object.entries(q.data ?? {})) if (v) map.set(k, v);
  return (name: string) => https(map.get(name.trim()));
}

// MMA: la foto del luchador (la de SofaScore, que da nuestro servidor, o la de wowmma.com) o, en los de ESPN sin ella, su retrato por el id
const propiaMma = (u?: string | null) => (u && /^\/api\/mma\/foto\/[A-Za-z0-9%:-]+(\?v=\d+)?$/.test(u) ? u : undefined);
export const mmaPhoto = (p: { id?: string; photo?: string | null }) => propiaMma(p.photo) ?? https(p.photo) ?? (/^\d+$/.test(p.id ?? '') ? `https://a.espncdn.com/i/headshots/mma/players/full/${p.id}.png` : undefined);

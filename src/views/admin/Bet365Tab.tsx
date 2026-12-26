// Bet365 por OddsPapi (server/services/odds/oddspapi-sync.js): cuánto queda del cupo de cada clave este mes y hoy, y las últimas
// lecturas, con cuántos partidos ha emparejado cada una. Sin las claves: sólo los deportes que usa cada una
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Bet365Key, Bet365Read } from '@/lib/types';
import { projectMonth } from '@/lib/bet365-quota';
import { Badge, Empty, ErrorBox, Loading, chip } from '@/components/ui';
import { Panel, panel } from '@/components/viz';
import { cn } from '@/lib/format';
import { fmtWhen } from '@/views/admin/shared';

const SPORT: Record<string, string> = { basket: 'Baloncesto', football: 'Fútbol', tennis: 'Tenis', mma: 'MMA', esports: 'Esports' };
const BK = 'Baloncesto · '; // así empiezan los mercados de baloncesto sin convertir (oddspapi-map.js)
const REASON: Record<string, string> = { morning: 'Mañana', midday: 'Mediodía', afternoon: 'Tarde', evening: 'Tarde-noche', night: 'Noche', prematch: 'Antes del partido', manual: 'A mano' };

function KeyCard({ k }: { k: Bet365Key }) {
  const name = k.sports.map(s => SPORT[s] ?? s).join(', ');
  if (k.missing) return (
    <div className={cn(panel, 'flex flex-col gap-1 p-4')}>
      <div className="text-sm font-semibold text-zinc-100">{name}</div>
      <p className="text-[13px] text-amber-300">Sin clave: falta {k.missing} en el .env del servidor. Hasta que se ponga, no se lee nada.</p>
    </div>
  );
  if (k.error) return (
    <div className={cn(panel, 'flex flex-col gap-1 p-4')}>
      <div className="text-sm font-semibold text-zinc-100">{name}</div>
      <p className="text-[13px] text-rose-300">No se puede consultar el cupo: {k.error}</p>
    </div>
  );
  const limit = k.limit ?? 0, used = k.used ?? 0;
  const share = limit ? Math.min(1, used / limit) : 0;
  const proj = limit ? projectMonth(used, limit) : null;
  return (
    <div className={cn(panel, 'flex flex-col gap-3 p-4')}>
      <div className="text-sm font-semibold text-zinc-100">{name}</div>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <div><div className="text-[11px] text-zinc-500">este mes</div><div className="font-score text-2xl font-semibold text-zinc-50 tnum">{used} <span className="text-base font-normal text-zinc-500">de {limit}</span></div></div>
        <div><div className="text-[11px] text-zinc-500">hoy</div><div className="font-score text-2xl font-semibold text-zinc-50 tnum">{k.usedToday ?? 0} <span className="text-base font-normal text-zinc-500">de {k.today ?? 0}</span></div></div>
      </div>
      <div className="h-1.5 rounded-full bg-zinc-800" aria-hidden="true"><div className={cn('h-full rounded-full', share > 0.9 ? 'bg-rose-500/80' : 'bg-amber-400')} style={{ width: `${share * 100}%` }} /></div>
      {proj && (
        <p className={cn('text-[13px]', proj.over ? 'text-rose-300' : 'text-zinc-300')}>
          A este ritmo, a fin de mes: <span className="font-semibold tnum">{proj.projected} de {limit}</span>
          {proj.over ? '. Se acabaría antes: el reparto diario irá dejando menos lecturas los últimos días.' : '.'}
        </p>
      )}
      <p className="text-xs text-zinc-500">Lo de hoy es lo que queda del mes repartido entre los días que faltan; lo que no se gasta un día pasa a los siguientes. Se guardan 20 peticiones de reserva.</p>
    </div>
  );
}

export default function Bet365Tab() {
  const q = useQuery({ queryKey: ['admin', 'bet365'], queryFn: () => window.api.admin.bet365(), staleTime: 60e3 });
  // Las lecturas de un deporte (null: todas). El servidor manda las 15 últimas de cada uno
  const [only, setOnly] = useState<string | null>(null);
  if (q.isLoading) return <Loading label="Consultando el cupo de OddsPapi…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const { keys, reads: all, unknown = [] } = q.data!;
  const sports = [...new Set(all.map(r => r.sport))];
  const reads = only ? all.filter(r => r.sport === only) : all.slice(0, 20);
  const missed = reads.filter(r => r.missed?.length);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-5 text-zinc-400">
        Las cuotas de bet365.es llegan de OddsPapi, porque Bet365 bloquea al lector. El baloncesto y el fútbol se leen a las 10:15 y a
        las 16:00 (lo que se juega en 24 h, la NBA primero), 20-60 min antes de los partidos y con «Actualizar cuotas» (si no se ha leído
        en 2 h). Van juntos en la misma petición, que sale en dos filas, y se guarda cupo para la NBA de la noche.
        El tenis, a las 9, 13, 17 y 21: el ATP y los Challenger en todas y el WTA sólo en la primera, con lo que queda del cupo de hoy
        repartido entre las que faltan. Los esports (LoL, CS2, Valorant y Dota 2), con su propia clave, a las 11 y a las 18: los torneos
        que se parecen a una competición con partidos en la app, con el ganador, el hándicap y el total de mapas y el ganador de cada
        mapa. Cada petición trae hasta 5 competiciones enteras.
      </p>
      {!keys.length ? <Empty>No hay ninguna clave de OddsPapi en el .env del servidor (ODDSPAPI_KEY, o ODDSPAPI_KEY_ESPORTS para los esports).</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">{keys.map(k => <KeyCard key={k.sports.join()} k={k} />)}</div>
      )}
      <Panel title="Últimas lecturas" aside={`${reads.length}`}>
        {sports.length > 1 && (
          <div className="flex flex-wrap gap-1.5 border-b border-zinc-800/60 px-4 py-2.5">
            <button type="button" className={chip(!only)} onClick={() => setOnly(null)}>Todas</button>
            {sports.map(s => <button key={s} type="button" className={chip(only === s)} onClick={() => setOnly(s)}>{SPORT[s] ?? s}</button>)}
          </div>
        )}
        {!reads.length ? <p className="px-4 py-5 text-[13px] text-zinc-400">Todavía no se ha leído nada.</p> : (
          <ul className="divide-y divide-zinc-800/60">
            {reads.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-[13px]">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge>{SPORT[r.sport] ?? r.sport}</Badge>
                  <span className="text-zinc-200">{REASON[r.reason] ?? r.reason}</span>
                  <span className="text-xs text-zinc-500">{r.tournaments.length} {r.tournaments.length === 1 ? 'competición' : 'competiciones'}</span>
                </div>
                <div className="flex items-center gap-4 text-xs tnum">
                  {r.error ? <span className="text-rose-300" title={r.error}>Falló</span> : <span className={cn(r.missed?.length ? 'text-amber-300' : 'text-zinc-300')} title={r.missed?.length ? `Sin emparejar: ${r.missed.join(' · ')}` : undefined}>{r.matched} de {r.fixtures} partidos</span>}
                  <span className="text-zinc-500">{fmtWhen(r.at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {!!missed.length && <Missed reads={missed} />}
      {!!unknown.length && (
        <Panel title="Mercados de jugador sin convertir" aside={`${unknown.length}`}>
          <div className="flex flex-col gap-2 p-4">
            <p className="text-xs leading-5 text-zinc-500">
              Mercados de jugador que trajo OddsPapi esta semana y no usamos. En baloncesto, con el formato en que llegaron y el motivo:
              si tras leer partidos de la NBA no hay ninguna suma (puntos + rebotes…) ni aquí ni en el comparador, es que OddsPapi no las manda.
            </p>
            {[['Baloncesto', unknown.filter(n => n.startsWith(BK)).map(n => n.slice(BK.length))], ['Fútbol', unknown.filter(n => !n.startsWith(BK))]].map(([label, list]) => !!list.length && (
              <div key={String(label)} className="flex flex-col gap-1.5">
                <h4 className="text-xs font-medium text-zinc-300">{label}</h4>
                <ul className="flex flex-col gap-1 text-xs leading-5 text-zinc-400">{(list as string[]).map(n => <li key={n} className="break-words">{n}</li>)}</ul>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

// Partidos que trajo OddsPapi y no se emparejaron con uno de la app: sus cuotas se pierden. Casi siempre es un nombre distinto
// («Atlético Madrid» / «Atlético de Madrid»): se arregla con los otros nombres del equipo (alt) o en orient de equipos.js
function Missed({ reads }: { reads: Bet365Read[] }) {
  const list = [...new Set(reads.flatMap(r => r.missed ?? []))];
  return (
    <Panel title="Partidos sin emparejar" aside={`${list.length}`}>
      <div className="flex flex-col gap-2 p-4">
        <p className="text-xs leading-5 text-zinc-500">
          De las últimas lecturas: partidos de OddsPapi que no se encontraron en la app, y cuyas cuotas de Bet365 no salen. Casi siempre es un
          nombre de equipo distinto: se arregla con sus otros nombres (equipos.js).
        </p>
        <ul className="flex flex-col gap-1 text-[13px] text-zinc-300">{list.slice(0, 30).map(x => <li key={x} className="truncate" title={x}>{x}</li>)}</ul>
      </div>
    </Panel>
  );
}

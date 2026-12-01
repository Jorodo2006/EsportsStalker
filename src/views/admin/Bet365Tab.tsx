// Bet365 por OddsPapi (server/services/odds/oddspapi-sync.js): cuánto queda del cupo de cada clave este mes y hoy, y las últimas
// lecturas, con cuántos partidos ha emparejado cada una. Sin las claves: sólo los deportes que usa cada una
import { useQuery } from '@tanstack/react-query';
import type { Bet365Key } from '@/lib/types';
import { Badge, Empty, ErrorBox, Loading } from '@/components/ui';
import { Panel, panel } from '@/components/viz';
import { cn } from '@/lib/format';
import { fmtWhen } from '@/views/admin/shared';

const SPORT: Record<string, string> = { basket: 'Baloncesto', football: 'Fútbol', tennis: 'Tenis', mma: 'MMA' };
const REASON: Record<string, string> = { morning: 'Mañana', prematch: 'Antes del partido', manual: 'A mano' };

function KeyCard({ k }: { k: Bet365Key }) {
  const name = k.sports.map(s => SPORT[s] ?? s).join(', ');
  if (k.error) return (
    <div className={cn(panel, 'flex flex-col gap-1 p-4')}>
      <div className="text-sm font-semibold text-zinc-100">{name}</div>
      <p className="text-[13px] text-rose-300">No se puede consultar el cupo: {k.error}</p>
    </div>
  );
  const limit = k.limit ?? 0, used = k.used ?? 0;
  const share = limit ? Math.min(1, used / limit) : 0;
  return (
    <div className={cn(panel, 'flex flex-col gap-3 p-4')}>
      <div className="text-sm font-semibold text-zinc-100">{name}</div>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <div><div className="text-[11px] text-zinc-500">este mes</div><div className="font-score text-2xl font-semibold text-zinc-50 tnum">{used} <span className="text-base font-normal text-zinc-500">de {limit}</span></div></div>
        <div><div className="text-[11px] text-zinc-500">hoy</div><div className="font-score text-2xl font-semibold text-zinc-50 tnum">{k.usedToday ?? 0} <span className="text-base font-normal text-zinc-500">de {k.today ?? 0}</span></div></div>
      </div>
      <div className="h-1.5 rounded-full bg-zinc-800" aria-hidden="true"><div className={cn('h-full rounded-full', share > 0.9 ? 'bg-rose-500/80' : 'bg-amber-400')} style={{ width: `${share * 100}%` }} /></div>
      <p className="text-xs text-zinc-500">Lo de hoy es lo que queda del mes repartido entre los días que faltan; lo que no se gasta un día pasa a los siguientes. Se guardan 20 peticiones de reserva.</p>
    </div>
  );
}

export default function Bet365Tab() {
  const q = useQuery({ queryKey: ['admin', 'bet365'], queryFn: () => window.api.admin.bet365(), staleTime: 60e3 });
  if (q.isLoading) return <Loading label="Consultando el cupo de OddsPapi…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const { keys, reads } = q.data!;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-5 text-zinc-400">
        Las cuotas de bet365.es llegan de OddsPapi, porque Bet365 bloquea al lector. Se leen por la mañana (lo que se juega hoy), antes
        de los partidos (45-120 min antes, si su competición no se ha leído en 3 h) y con «Actualizar cuotas» (si no se ha leído en 2 h).
        Cada petición trae hasta 5 competiciones enteras.
      </p>
      {!keys.length ? <Empty>No hay ninguna clave de OddsPapi en el .env del servidor (ODDSPAPI_KEY).</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">{keys.map(k => <KeyCard key={k.sports.join()} k={k} />)}</div>
      )}
      <Panel title="Últimas lecturas" aside={`${reads.length}`}>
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
                  {r.error ? <span className="text-rose-300" title={r.error}>Falló</span> : <span className="text-zinc-300">{r.matched} de {r.fixtures} partidos</span>}
                  <span className="text-zinc-500">{fmtWhen(r.at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

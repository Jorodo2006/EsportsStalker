// Administración → Fuentes (server/services/bets/health.js): si funcionan los servicios, el lector en cada casa, Bet365 y las webs
// de donde salen los datos. Lo que deja de funcionar llega además como aviso a los administradores (cada 10 min, una vez cada 6 h)
import { useQuery } from '@tanstack/react-query';
import type { HealthStatus, SourcesHealth } from '@/lib/types';
import { Button, ErrorBox, Loading } from '@/components/ui';
import { Panel } from '@/components/viz';
import { cn } from '@/lib/format';
import { fmtWhen } from '@/views/admin/shared';

const LABEL: Record<HealthStatus, string> = { ok: 'Funciona', warn: 'Falló hace poco', bad: 'No funciona' };
const TONE: Record<HealthStatus, string> = { ok: 'text-emerald-400', warn: 'text-amber-300', bad: 'text-rose-300' };

function State({ s }: { s: HealthStatus }) {
  return <span className={cn('shrink-0 text-[13px] font-medium', TONE[s])}>{LABEL[s]}</span>;
}

function Row({ name, sub, status, detail }: { name: string; sub?: string; status: HealthStatus; detail?: string | null }) {
  return (
    <li className="flex flex-col gap-0.5 px-4 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[13px] font-medium text-zinc-100">{name}</span>
        <State s={status} />
      </div>
      {sub && <div className="text-xs text-zinc-500 tnum">{sub}</div>}
      {detail && <div className={cn('text-xs', status === 'ok' ? 'text-zinc-500' : 'text-zinc-300')}>{detail}</div>}
    </li>
  );
}

function Summary({ d }: { d: SourcesHealth }) {
  const all: HealthStatus[] = [...d.services.map(s => s.status), ...d.books.map(b => b.status), d.reader?.status ?? 'bad', d.bet365?.status ?? 'warn', ...d.sources.map(s => s.status)];
  const bad = all.filter(s => s === 'bad').length, warn = all.filter(s => s === 'warn').length;
  return (
    <p className={cn('text-sm', bad ? 'text-rose-300' : warn ? 'text-amber-300' : 'text-emerald-400')}>
      {bad ? `${bad} ${bad === 1 ? 'cosa no funciona' : 'cosas no funcionan'}` : warn ? `Todo funciona, pero ${warn} ${warn === 1 ? 'falló' : 'fallaron'} hace poco` : 'Todo funciona'}
      <span className="text-zinc-500"> · comprobado {fmtWhen(d.at)}</span>
    </p>
  );
}

export default function SourcesTab() {
  const q = useQuery({ queryKey: ['admin', 'health'], queryFn: () => window.api.admin.health(), staleTime: 30e3 });
  if (q.isLoading) return <Loading label="Preguntando a cada servicio…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data!;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Summary d={d} />
        <Button variant="secondary" size="sm" onClick={() => q.refetch()} disabled={q.isFetching}>{q.isFetching ? 'Comprobando…' : 'Volver a comprobar'}</Button>
      </div>
      <p className="text-[13px] leading-5 text-zinc-400">
        Lo de cada web se cuenta desde que arrancó su servicio. Si algo deja de funcionar llega un aviso a los administradores.
        Que una casa no tenga el partido no cuenta como fallo del lector.
      </p>
      <div className="grid gap-4 2xl:grid-cols-2">
        <Panel title="Cuotas">
          <ul className="divide-y divide-zinc-800/60">
            {d.reader && <Row name="Lector de cuotas" status={d.reader.status}
              sub={`${d.reader.waiting} esperando · última terminada ${fmtWhen(d.reader.lastDone)}`} />}
            {d.books.map(b => (
              <Row key={b.id} name={b.name} status={b.status}
                sub={`24 h: ${b.ok} buenas, ${b.fail} fallidas, ${b.missing} sin el partido · última buena ${fmtWhen(b.okAt)}`}
                detail={b.lastFail ? `Último fallo (${fmtWhen(b.lastFail.at)}): ${b.lastFail.msg}` : null} />
            ))}
            {d.bet365 && <Row name={d.bet365.name} status={d.bet365.status}
              sub={d.bet365.at ? `Última petición ${fmtWhen(d.bet365.at)}${d.bet365.error ? '' : ` · ${d.bet365.matched ?? 0} de ${d.bet365.fixtures ?? 0} partidos`}` : 'Ninguna petición todavía'}
              detail={d.bet365.error} />}
          </ul>
        </Panel>
        <Panel title="Servicios" aside={`${d.services.filter(s => s.up).length} de ${d.services.length}`}>
          <ul className="divide-y divide-zinc-800/60">
            {d.services.map(s => <Row key={s.id} name={s.name} status={s.status} />)}
          </ul>
        </Panel>
      </div>
      <Panel title="Webs de donde salen los datos" aside={`${d.sources.length}`}>
        {!d.sources.length ? <p className="px-4 py-5 text-[13px] text-zinc-400">Todavía no se ha pedido nada desde que arrancaron los servicios.</p> : (
          <ul className="divide-y divide-zinc-800/60">
            {d.sources.map(s => (
              <Row key={s.id} name={s.name} status={s.status}
                sub={`${s.services.join(', ')} · ${s.ok.toLocaleString('es-ES')} buenas, ${s.fail.toLocaleString('es-ES')} fallidas · última buena ${fmtWhen(s.okAt)}`}
                detail={s.failAt ? `Último fallo (${fmtWhen(s.failAt)}${s.streak > 1 ? `, ${s.streak} seguidos` : ''}): ${s.error}` : null} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

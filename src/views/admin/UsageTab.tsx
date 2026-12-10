// Administración → Uso (server/services/bets/usage.js): cuántas veces se abre cada pantalla, para decidir qué mejorar y qué
// quitar. Anónimo: sólo contadores por día, pantalla, deporte y si había sesión (src/lib/usage.ts)
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorBox, Loading, Tabs } from '@/components/ui';
import { Panel } from '@/components/viz';
import { pct } from '@/lib/format';
import { SCREEN_NAME, usageBy, type Screen } from '@/lib/usage';

type Days = '7' | '30' | '90';
const SPORT_NAME: Record<string, string> = { lol: 'Esports', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', '': 'Común a los deportes' };

function Bars({ list, name }: { list: { key: string; n: number; guest: number }[]; name: (k: string) => string }) {
  const max = Math.max(1, ...list.map(x => x.n));
  return (
    <ul className="flex flex-col gap-2.5 px-4 py-3">
      {list.map(x => (
        <li key={x.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-zinc-200">{name(x.key)}</span>
            <span className="shrink-0 tnum text-zinc-100">{x.n.toLocaleString('es-ES')} <span className="text-xs text-zinc-500">· {pct(x.guest / x.n)} sin cuenta</span></span>
          </div>
          <div className="h-1.5 rounded-full bg-zinc-800" aria-hidden="true"><div className="h-full rounded-full bg-amber-400" style={{ width: `${(x.n / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export default function UsageTab() {
  const [days, setDays] = useState<Days>('30');
  const q = useQuery({ queryKey: ['admin', 'usage', days], queryFn: () => window.api.admin.usage(Number(days)), staleTime: 60e3 });
  const rows = q.data?.rows ?? [];
  const total = rows.reduce((s, r) => s + r.n, 0), guest = rows.filter(r => !r.member).reduce((s, r) => s + r.n, 0);
  const perDay = usageBy(rows, r => r.day).sort((a, b) => a.key.localeCompare(b.key));
  const maxDay = Math.max(1, ...perDay.map(x => x.n));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={days} onChange={setDays} items={[{ value: '7', label: '7 días' }, { value: '30', label: '30 días' }, { value: '90', label: '90 días' }]} />
        {!!total && <p className="text-sm text-zinc-300 tnum">{total.toLocaleString('es-ES')} {total === 1 ? 'pantalla abierta' : 'pantallas abiertas'} · {pct(guest / total)} sin cuenta</p>}
      </div>
      <p className="text-[13px] leading-5 text-zinc-400">
        Cada vez que alguien abre una pantalla se suma uno, sin guardar quién: ni usuario, ni IP, ni cookies. La misma pantalla
        dos veces seguidas cuenta una. Recomendaciones y Noticias cuentan al pulsar su botón.
      </p>
      {q.isLoading ? <Loading label="Cargando el uso…" /> : q.error ? <ErrorBox error={q.error} /> : !total
        ? <p className="text-[13px] text-zinc-400">Todavía no hay nada contado en este periodo.</p> : (
        <>
          <Panel title="Por día">
            <div className="flex h-28 items-end gap-px px-4 py-3" role="img" aria-label="Pantallas abiertas cada día">
              {perDay.map(x => (
                <div key={x.key} title={`${x.key}: ${x.n.toLocaleString('es-ES')}`} className="max-w-8 flex-1 rounded-t-sm bg-amber-400/80" style={{ height: `${Math.max(2, (x.n / maxDay) * 100)}%` }} />
              ))}
            </div>
          </Panel>
          <div className="grid gap-4 2xl:grid-cols-2">
            <Panel title="Por pantalla"><Bars list={usageBy(rows, r => r.screen)} name={k => SCREEN_NAME[k as Screen] ?? k} /></Panel>
            <Panel title="Por deporte"><Bars list={usageBy(rows, r => r.sport)} name={k => SPORT_NAME[k] ?? k} /></Panel>
          </div>
          <p className="text-xs text-zinc-500">«Común a los deportes»: plan, surebets, ranking, amigos, tu cuenta y el resto de pantallas que no son de un deporte.</p>
        </>
      )}
    </div>
  );
}

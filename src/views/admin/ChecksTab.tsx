// Comprobaciones (server/services/odds/checks.js): de las surebets y líneas raras que se han mirado en la casa, cuántas seguían ahí
import { useQuery } from '@tanstack/react-query';
import type { CheckGroup, CheckSummary } from '@/lib/types';
import { pct } from '@/lib/format';
import { Empty, ErrorBox, Loading } from '@/components/ui';
import { Panel } from '@/components/viz';

const SPORT: Record<string, string> = { basket: 'Baloncesto', football: 'Fútbol', tennis: 'Tenis', mma: 'MMA', lol: 'Esports' };
const MARKET: Record<string, string> = { player: 'jugador', total: 'total', spread: 'hándicap', moneyline: 'ganador', team_total: 'puntos de equipo', corners: 'córneres', cards: 'tarjetas', dnb: 'empate no válido', btts: 'ambos marcan' };
const marketName = (n: string) => { const [s, t] = n.split('|'); return `${SPORT[s] ?? s}, ${MARKET[t] ?? t}`; };
const ENOUGH = 20; // con menos, el porcentaje dice poco

function Group({ title, rows, name = n => n }: { title: string; rows: CheckGroup[]; name?: (n: string) => string }) {
  return (
    <div>
      <div className="pb-1 text-xs text-zinc-500">{title}</div>
      <ul className="flex flex-col gap-1 text-[13px]">
        {rows.map(r => <li key={r.name} className="flex justify-between gap-3"><span className="min-w-0 truncate text-zinc-300">{name(r.name)}</span><span className="shrink-0 text-zinc-100 tnum">{r.ok} de {r.n}</span></li>)}
      </ul>
    </div>
  );
}

function Section({ title, s }: { title: string; s: CheckSummary }) {
  return (
    <Panel title={title} aside={s.n ? `${s.ok} de ${s.n} seguían ahí (${pct(s.ok / s.n)})` : undefined}>
      {!s.n ? <div className="p-4"><Empty>Todavía no hay ninguna comprobación.</Empty></div> : (
        <div className="flex flex-col gap-4 p-4">
          {s.n < ENOUGH && <p className="text-xs text-zinc-500">Son pocas: con unas {ENOUGH} se empieza a ver si son de verdad.</p>}
          <div className="grid gap-5 sm:grid-cols-3">
            <Group title="Por casas" rows={s.books} />
            <Group title="Por mercado" rows={s.markets} name={marketName} />
            <Group title="Por antigüedad de la lectura" rows={s.ages} />
          </div>
        </div>
      )}
    </Panel>
  );
}

export default function ChecksTab() {
  const q = useQuery({ queryKey: ['admin', 'checks'], queryFn: () => window.api.admin.checks() });
  if (q.isLoading) return <Loading label="Contando las comprobaciones…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] leading-5 text-zinc-400">
        Cuando salga una surebet o una línea rara, ábrela en las casas y pulsa «Estaba» o «Ya no estaba» en su tarjeta. Si las de Bet365 casi
        nunca siguen ahí, es retraso de OddsPapi y pagar más peticiones no lo arregla. Cuentan los últimos 60 días.
      </p>
      <Section title="Surebets" s={q.data!.sure} />
      <Section title="Líneas raras" s={q.data!.odd} />
    </div>
  );
}

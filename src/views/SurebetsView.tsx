import { useApp } from '@/lib/app-context';
import { PageHeader, Tabs } from '@/components/ui';
import { Surebets } from '@/components/plan/Surebets';
import { Bet365Edges } from '@/components/plan/Bet365Edges';

// Surebets y «Bet365 paga más»: las dos comparan casas con las cuotas ya leídas. Cada una tiene su dirección (/surebets, la de sus
// avisos, y /bet365-paga-mas), así que la pestaña sale de la ruta. Hasta diciembre de 2026 eran pestañas del plan; va aparte porque
// más adelante será sólo para quien pague. Cuando llegue, hay que cerrar también sus rutas en el servidor (/api/odds/surebets y
// /api/odds/bet365) y sus avisos: esconder la entrada del menú no basta
export default function SurebetsView() {
  const { viewParam, go } = useApp();
  const tab: 'sure' | 'b365' = viewParam === 'bet365' ? 'b365' : 'sure';
  return (
    <div className="flex flex-col gap-5">
      {tab === 'b365'
        ? <PageHeader title="Bet365 paga más" subtitle="Donde Bet365 va tarde y paga claramente más que Winamax y Betway." />
        : <PageHeader title="Surebets" subtitle="Las casas no están de acuerdo: apostando a todo, se gana salga lo que salga." />}
      <div className="-mt-3">
        <Tabs value={tab} onChange={v => go('surebets', v === 'b365' ? 'bet365' : undefined)} items={[{ value: 'sure', label: 'Surebets' }, { value: 'b365', label: 'Bet365 paga más' }]} />
      </div>
      {tab === 'b365' ? <Bet365Edges /> : <Surebets />}
    </div>
  );
}

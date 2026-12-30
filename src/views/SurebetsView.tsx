import { useApp } from '@/lib/app-context';
import { PageHeader, Tabs } from '@/components/ui';
import { Surebets } from '@/components/plan/Surebets';
import { Bet365Edges } from '@/components/plan/Bet365Edges';
import { OddLines } from '@/components/plan/OddLines';
import { useMedia } from '@/lib/use-media';
import '@/views/basket/moderno.css';
import '@/views/paginas.css';

// Surebets, líneas raras y «Bet365 paga más»: las tres comparan casas con las cuotas ya leídas. Cada una tiene su dirección
// (/surebets y /lineas-raras, las de sus avisos, y /bet365-paga-mas), así que la pestaña sale de la ruta. Hasta diciembre de 2026 eran pestañas del plan; va aparte porque
// más adelante será sólo para quien pague. Cuando llegue, hay que cerrar también sus rutas en el servidor (/api/odds/surebets,
// /api/odds/odd-lines y /api/odds/bet365) y sus avisos: esconder la entrada del menú no basta
export default function SurebetsView() {
  const { viewParam, go } = useApp();
  const tab: 'sure' | 'odd' | 'b365' = viewParam === 'bet365' ? 'b365' : viewParam === 'lineas' ? 'odd' : 'sure';
  // En el teléfono, sin la frase de la cabecera: lo que cuenta cada pestaña va debajo de su lista, para que la lista salga arriba
  const phone = !useMedia('(min-width: 640px)');
  const head = tab === 'b365' ? ['Bet365 paga más', 'Donde Bet365 va tarde y paga claramente más que Winamax y Betway.']
    : tab === 'odd' ? ['Líneas raras', 'Donde una casa se separa mucho de las otras: para comprobar, no para apostar a ciegas.']
    : ['Surebets', 'Las casas no están de acuerdo: apostando a todo, se gana salga lo que salga.'];
  return (
    <div className="bk-moderno pg flex flex-col gap-4 sm:gap-5">
      <PageHeader title={head[0]} subtitle={phone ? undefined : head[1]} className="max-sm:mb-0" />
      <div className="ui-nav -mt-1 sm:-mt-3">
        <Tabs value={tab} onChange={v => go('surebets', v === 'b365' ? 'bet365' : v === 'odd' ? 'lineas' : undefined)} items={[{ value: 'sure', label: 'Surebets' }, { value: 'odd', label: 'Líneas raras' }, { value: 'b365', label: 'Bet365 paga más' }]} />
      </div>
      {tab === 'b365' ? <Bet365Edges /> : tab === 'odd' ? <OddLines /> : <Surebets />}
    </div>
  );
}

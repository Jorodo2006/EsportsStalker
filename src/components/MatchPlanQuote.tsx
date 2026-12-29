// Plan de un partido: la casilla de la cuota que da la casa de quien la usa y lo que dice la app con ella (judge de lib/match-plan.ts)
import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { parsePrice } from '@/lib/basket-ask';
import { cn, odd, pct } from '@/lib/format';
import { draftOf, judge, type Judged, type MatchCombo } from '@/lib/match-plan';
import { Badge, Button, Input } from './ui';

const SAY: Record<Judged['level'], { tone: 'success' | 'info' | 'danger'; label: string; cls: string }> = {
  good: { tone: 'success', label: 'Compensa', cls: 'text-emerald-400' }, doubt: { tone: 'info', label: 'Compensa, con dudas', cls: 'text-emerald-400' },
  fair: { tone: 'info', label: 'Justa', cls: 'text-zinc-100' }, bad: { tone: 'danger', label: 'No compensa', cls: 'text-rose-400' }
};
// Lo que dice la app con la cuota escrita
function Verdict({ c, odds }: { c: MatchCombo; odds: number }) {
  const j = judge(c, odds), say = SAY[j.level];
  return (
    <div className="flex flex-col gap-1 text-[13px]" role="status">
      <p className="flex flex-wrap items-center gap-2 text-zinc-300">
        <Badge tone={say.tone}>{say.label}</Badge>
        <span>valor <b className={cn('tnum', say.cls)}>{j.ev >= 0 ? '+' : ''}{pct(j.ev)}</b>{odds < c.need && <> · tendría que pagar {odd(c.need)} o más</>}</span>
      </p>
      {j.odd ? <p className="text-xs text-amber-300">Paga mucho más de lo que calcula el modelo. Comprueba que son las mismas selecciones y que juegan todos: lo normal es que la casa sepa algo.</p>
        : j.level === 'doubt' && <p className="text-xs text-amber-300">Alguna selección sale sólo de la estadística o tiene poca fiabilidad: el valor puede ser un error del modelo.</p>}
    </div>
  );
}

// La cuota de su casa, el veredicto y el botón para apuntarla
export function Quote({ c, label }: { c: MatchCombo; label: string }) {
  const { openBet } = useApp();
  const [text, setText] = useState('');
  const price = parsePrice(text);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex items-center gap-2 text-[13px] text-zinc-300">¿Qué cuota te da tu casa?
          <Input inputMode="decimal" placeholder={odd(c.need)} value={text} onChange={e => setText(e.target.value)} className="h-9 w-[84px] text-center font-score font-semibold" aria-label={`Cuota de tu casa para ${label}`} />
        </label>
        {price != null && <Button size="sm" variant="secondary" onClick={() => openBet(draftOf(c, price))}><Pencil size={13} />Apuntarla</Button>}
      </div>
      {price != null ? <Verdict c={c} odds={price} /> : text.trim() !== '' && <p className="text-xs text-zinc-400">Escribe la cuota en decimal, por ejemplo {odd(c.need)}.</p>}
    </>
  );
}

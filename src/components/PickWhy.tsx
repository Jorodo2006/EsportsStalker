// Por qué sale arriba una apuesta, en una línea. Se confundía la probabilidad (lo a menudo que acierta) con la fiabilidad
// (cuánto fiarse del cálculo) y con el valor (si la cuota paga más de lo que debería): «¿por qué recomienda la de 55 % y no
// la de 63 %?». En baloncesto la de arriba se elige por el valor; en tenis, fútbol y MMA es la más fiable, que puede pagar poco
import { cn } from '@/lib/format';
import { whyBy } from '@/lib/focus';
import { useModelFocus } from '@/lib/use-model-focus';
import type { MoreValue } from '@/lib/basket-picks';
import { signed } from './PickParts';

const p0 = (v: number) => `${Math.round(v * 100)} %`;

// by: qué decidió que saliera arriba. 'probability' es el foco «Más acierto» de la semana (src/lib/focus.ts)
export function pickWhyText(p: number, ev: number, rel: number, by: 'value' | 'reliability' | 'probability', over?: MoreValue | null) {
  const per100 = Math.round(ev * 100);
  const money = per100 > 0 ? `se esperan +${per100} €` : per100 < 0 ? `se pierden ${-per100} €` : 'ni se gana ni se pierde';
  const head = by === 'value' ? (over ? 'Elegida por el valor entre las que son de fiar, no por ser la más probable' : 'Elegida por el valor, no por ser la más probable') : by === 'probability' ? 'Elegida por ser de las más probables (esta semana se prioriza el acierto)' : `Elegida por ser la más fiable del cálculo (${rel}/100)`;
  const tail = by === 'value'
    ? ` La fiabilidad (${rel}/100) es cuánto fiarse del cálculo.`
    : per100 < 0 ? ' La casa paga poco: es la más segura, no la que más da.' : '';
  // Hay otra debajo con más valor: por qué no es ella. Sin esto parecía que el orden estaba mal (+2,4 % arriba y +15,4 % debajo)
  const more = over && by === 'value' ? ` Más abajo hay una con ${signed(over.ev)} de valor que no se destaca a propósito: ${over.far
    ? 'el modelo ve mucho más que la casa, y eso muchas veces es un error del cálculo.' : 'es menos probable o su cálculo es menos fiable.'}` : '';
  return `${head}: acierta el ${p0(p)} de las veces y, a esta cuota, a la larga ${money} de cada 100 € apostados.${tail}${more}`;
}

// by: lo de cada deporte; el foco de la semana (src/lib/focus.ts) lo cambia si no es Equilibrado
export function PickWhy({ p, ev, rel, by, over, className }: { over?: MoreValue | null; p: number; ev: number; rel: number; by: 'value' | 'reliability'; className?: string }) {
  const focus = useModelFocus();
  return <p className={cn('text-[12px] leading-snug text-zinc-400', className)}>{pickWhyText(p, ev, rel, whyBy(focus, by), over)}</p>;
}

// Debajo del título de «Más fáciles»: aciertan más, pero pagan poco
export const EASY_HINT = 'aciertan más a menudo, pero con valor negativo la casa paga poco y a la larga se pierde';

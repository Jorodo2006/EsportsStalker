// «Sin X»: cuando un habitual no juega (parte de ESPN o una noticia), qué han hecho sus compañeros esta temporada sin él, al lado
// de la línea de las casas y de lo que dice Sharpex de esa línea (src/lib/basket-without.ts). Desde el 28-11-2026 la proyección de
// Sharpex ya lo cuenta, con los minutos que gana cada uno sin él (src/lib/basket-mate-shift.ts, medido con partidos pasados).
// Dentro van las mismas tarjetas que en «Todas las recomendaciones» de la ficha del partido (Absences de views/basket/match)
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/format';
import type { Absent } from '@/lib/basket-day';
import type { BasketPick } from '@/lib/basket-picks';
import type { BasketGame } from '@/lib/types';
import { Absences } from '@/views/basket/match/Absences';
import type { ItemProps } from '@/views/basket/match/PickCard';
import type { Colors } from '@/views/basket/match/parts';

const OPEN_KEY = 'basket-without-open';
const SHOWN = 4;

// absents los calcula el servidor (absentsOf de lib/basket-day.ts); picks: las de la pantalla, que ya llevan la noticia en la fiabilidad.
// item: cómo se añade, se abre y se guarda cada una; colorsOf: los colores de los dos equipos de cada partido
export function BasketWithout({ absents, picks, item, oneGame, colorsOf }: {
  absents: Absent[]; picks: BasketPick[]; item: (p: BasketPick) => ItemProps; oneGame: boolean; colorsOf: (g: BasketGame) => Colors;
}) {
  // En la pantalla de recomendaciones va plegado (con varios partidos ocupaba más que las recomendaciones); con un partido, abierto.
  // Lo que se elija en la pantalla se recuerda
  const [open, setOpen] = useState(() => { if (oneGame) return true; try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } });
  if (!absents.length) return null;
  const toggle = () => { const v = !open; setOpen(v); if (!oneGame) { try { localStorage.setItem(OPEN_KEY, v ? '1' : '0'); } catch { /* sin almacenamiento */ } } };
  const mates = absents.reduce((n, a) => n + Math.min(SHOWN, a.rows.length), 0);
  return (
    <div className="border-t border-white/10">
      <button type="button" onClick={toggle} aria-expanded={open} className="ui-fold flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition hover:bg-white/[.04]">
        <span className="min-w-0 flex-1">
          <span className="ui-fold-t block text-[13px] font-semibold text-zinc-100">Bajas: quién gana minutos <span className="font-normal tnum text-zinc-500">{absents.length}</span></span>
          <span className="block truncate text-xs text-zinc-400">{absents.map(a => a.name.split(' ').at(-1)).join(', ')} no {absents.length === 1 ? 'juega' : 'juegan'} · {mates} {mates === 1 ? 'compañero' : 'compañeros'} con sus medias sin {absents.length === 1 ? 'él' : 'ellos'}</span>
        </span>
        <ChevronDown size={16} className={cn('shrink-0 text-zinc-500 transition', open && 'rotate-180')} />
      </button>
      {open && <div className="px-3 pb-4 pt-2"><Absences absents={absents} picks={picks} colorsOf={colorsOf} play={false} item={item} heading={false} small /></div>}
    </div>
  );
}

// El icono de cada juego del selector de Esports. Es una silueta (máscara) que toma el color del texto, así sirve en el
// botón elegido y en el que no. Iconos de Simple Icons (CC0); las marcas son de Riot Games y Valve, que sólo se nombran
import { cn } from '@/lib/format';
import type { EsportGame } from '@/lib/types';
import lol from '@/assets/games/leagueoflegends.svg';
import cs2 from '@/assets/games/counterstrike.svg';
import valorant from '@/assets/games/valorant.svg';
import dota2 from '@/assets/games/dota2.svg';

const ICONS: Record<EsportGame, string> = { lol, cs2, valorant, dota2 };

export function GameIcon({ game, size = 16, className }: { game: EsportGame; size?: number; className?: string }) {
  const mask = `url("${ICONS[game]}") center / contain no-repeat`;
  return <span aria-hidden="true" className={cn('inline-block shrink-0 bg-current', className)} style={{ width: size, height: size, mask, WebkitMask: mask }} />;
}

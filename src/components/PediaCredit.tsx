// La fuente de los partidos de CS2, Valorant y Dota 2: Liquipedia, con su licencia (CC-BY-SA 3.0), como piden sus condiciones de uso
import type { EsportGame } from '@/lib/types';
import { GAME_NAME, pediaWiki } from '@/lib/esports';

export function PediaCredit({ game }: { game: Exclude<EsportGame, 'lol'> }) {
  return (
    <p className="text-nota text-zinc-500">
      Partidos, marcadores y logos de {GAME_NAME[game]}:{' '}
      <a href={`https://liquipedia.net/${pediaWiki(game)}/Main_Page`} target="_blank" rel="noopener noreferrer" className="text-zinc-400 underline hover:text-zinc-100">Liquipedia</a>
      {' '}(<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-100">CC-BY-SA 3.0</a>)
    </p>
  );
}

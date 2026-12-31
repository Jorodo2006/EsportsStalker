// La cabecera de cada partido en Noticias de tenis: la de baloncesto y MMA (clases bk-nh de basket/moderno.css), con la pista del
// cartel (TennisPoster.tsx): el color de su superficie, gris si no se sabe, y la red en medio, detrás de la hora o los sets. Cada jugador
// con su foto en un círculo oscuro, la bandera en la esquina y el apellido. Los dobles, con las banderas de la pareja
import { cn } from '@/lib/format';
import type { TennisMatch, TennisPlayer, TennisSurface } from '@/lib/types';
import { PickAvatar } from './PickParts';
import { posterCap, surnameOf } from './TennisPoster';
import { useSurface, type TennisPhotoOf } from './TennisList';
import './tenis.css';
import './tenis-noticias.css';

const SUELO: Record<TennisSurface, string> = { Hard: 'tc-dura', Clay: 'tc-tierra', Grass: 'tc-hierba' };

export function TennisNewsHead({ m, photoOf }: { m: TennisMatch; photoOf: TennisPhotoOf }) {
  const surface = useSurface(m);
  const cap = posterCap(m).big;
  const face = (p: TennisPlayer) => (p.players
    ? <PickAvatar pair={p.players.map(x => x.flag)} />
    : <PickAvatar photo={photoOf({ tour: m.tour, name: p.name, id: p.id })} name={p.name} badge={p.flag || undefined} />);
  const side = (k: 'a' | 'b') => (
    <span className={cn('bk-nh-eq', k === 'b' && 'r')}>
      <span className="bk-nh-esc">{face(m[k])}</span>
      <span className="bk-nh-nom" title={m[k].name}>{surnameOf(m[k])}</span>
    </span>
  );
  return (
    <div className="bk-nh-caja">
      <h3 className={cn('bk-nh tn-nh', surface ? SUELO[surface.key] : 'tn-nh-gris')} aria-label={`${m.a.name} contra ${m.b.name}, ${cap}`}>
        <span aria-hidden className="bk-nh-fondo"><span className="tn-nh-pista" /></span>
        {side('a')}<span className="bk-nh-hora">{cap}</span>{side('b')}
      </h3>
    </div>
  );
}

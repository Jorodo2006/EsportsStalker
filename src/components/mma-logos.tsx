// Logos de las organizaciones de MMA, en el color del texto como los de la ATP y la WTA (tennis-logos.tsx): el dibujo hace de máscara y el
// color es currentColor, así se leen igual sobre el cartel rojo y azul, en la cartelera elegida (clara) y en la lista. UFC y PFL salen de
// ESPN y WOW de la cabecera de wowmma.com; están en public/logos/, recortados (sin el margen transparente). ratio: ancho entre alto
import { cn } from '@/lib/format';
import type { MmaOrg } from '@/lib/types';

// zoom: la corona de la PFL ocupa el tercio de arriba y sus letras salían más bajas que las de la UFC al mismo alto
const LOGOS: Record<MmaOrg, { src: string; ratio: number; name: string; zoom?: number }> = {
  ufc: { src: '/logos/ufc.png', ratio: 466 / 162, name: 'UFC' },
  pfl: { src: '/logos/pfl.png', ratio: 466 / 178, name: 'PFL', zoom: 1.3 },
  wow: { src: '/logos/wow.svg', ratio: 163 / 32, name: 'WOW' }
};

// El alto va en className (h-3, h-3.5…); el ancho sale de la proporción del logo
export function OrgLogo({ org, className }: { org: MmaOrg; className?: string }) {
  const l = LOGOS[org];
  if (!l) return null;
  const mask = `url(${l.src}) center / contain no-repeat`;
  return <span role="img" aria-label={l.name} title={l.name} className={cn('inline-block shrink-0 bg-current', className)} style={{ aspectRatio: l.ratio, mask, WebkitMask: mask, zoom: l.zoom }} />;
}

// El nombre de la cartelera sin la organización delante, que ya la dice el logo: «UFC Fight Night» → «Fight Night», «PFL Lyon» → «Lyon»
export const withoutOrg = (text: string, orgName: string) =>
  text.toLowerCase().startsWith(orgName.toLowerCase() + ' ') ? text.slice(orgName.length + 1) : text;

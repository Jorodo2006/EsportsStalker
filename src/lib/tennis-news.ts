// Noticias de tenis (server/services/tennis/news.js): cada tenista hace de equipo. Su clave es su id de ESPN o, si no lo tiene
// (Challenger, previas de LiveScore), «n:» y su nombre. La misma cuenta está en newsKeyOf del servidor: si cambias una, cambia la otra
import type { TennisPlayer } from './types';

const plainName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
export const tennisNewsKey = (p: Pick<TennisPlayer, 'id' | 'name'>) => (/^\d{1,12}$/.test(p.id) ? p.id : `n:${plainName(p.name)}`);
// Un lado de un partido para NewsDay y MatchNews: los dobles no tienen noticias (sin una persona, el nombre no casa con nada)
export const tennisNewsSide = (p: TennisPlayer, photo?: string) => ({ key: tennisNewsKey(p), name: p.name, logo: photo || p.flag || undefined });

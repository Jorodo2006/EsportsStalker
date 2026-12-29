import { describe, expect, it } from 'vitest';
import { ownCrest, sized } from './img';

const E = 'https://a.espncdn.com/i/teamlogos/';
const back = (u: string) => { const m = /escudo\/([\w-]+)\.(\d+)\.webp$/.exec(u)!; return [atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), +m[2]]; };

describe('escudos', () => {
  it('los de fútbol y baloncesto salen de nuestro servidor, con su dirección y su ancho', () => {
    for (const [src, service] of [[`${E}soccer/500/83.png`, 'football'], [`${E}soccer/500-dark/83.png`, 'football'], [`${E}nba/500/scoreboard/bkn.png`, 'basket'], [`${E}nbl/500/bri.png`, 'basket'],
      ['https://media-cdn.cortextech.io/1dU3kpCqReRp93/1BSdBWIjCgOCpC/ab-1.png', 'basket'], ['https://media-cdn.incrowdsports.com/4ba35608-54ca.png', 'basket']]) {
      const u = sized(src, 40)!;
      expect(u.startsWith(`/api/${service}/escudo/`)).toBe(true);
      expect(back(u)).toEqual([src, 96]);
    }
  });
  it('las banderas (tenis, MMA) y las fotos siguen como estaban; las de las selecciones de fútbol, si se piden', () => {
    expect(sized(`${E}countries/500/esp.png`, 24)).toBe('https://a.espncdn.com/combiner/i?img=/i/teamlogos/countries/500/esp.png&w=64');
    expect(sized('https://a.espncdn.com/i/headshots/nba/players/full/1.png', 40)).toContain('combiner');
    expect(ownCrest(`${E}countries/500/esp.png`, 64)).toBeNull();
    expect(ownCrest(`${E}countries/500/esp.png`, 64, true)).toContain('/api/football/escudo/');
  });
});

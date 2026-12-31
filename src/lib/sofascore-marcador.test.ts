// El marcador «Fotos de SofaScore» de verdad (el mismo texto que se instala), sobre una página de mentira, y de qué deportes es lo pegado
import { describe, expect, it } from 'vitest';
import { SOFASCORE_MARCADOR, deportesDe } from './sofascore-marcador';

type Enlace = { href: string; text: string; img?: string };
function pagina(enlaces: Enlace[], titulo = 'Real Madrid: plantilla | SofaScore', h1 = 'Real Madrid') {
  const anchors = enlaces.map(e => ({
    getAttribute: (k: string) => (k === 'href' ? e.href : null),
    textContent: e.text,
    querySelectorAll: () => (e.img ? [{ getAttribute: (k: string) => (k === 'src' ? e.img : null) }] : [])
  }));
  const document = {
    title: titulo,
    querySelectorAll: (sel: string) => (sel.includes('/player/') ? anchors : []),
    querySelector: (sel: string) => (sel === 'h1' ? { textContent: ` ${h1} ` } : null)
  };
  return { document, location: { pathname: '/es/football/team/real-madrid/2829' } };
}

async function pulsar(enlaces: Enlace[]) {
  const copiado: string[] = [], avisos: string[] = [];
  const { document, location } = pagina(enlaces);
  const navigator = { clipboard: { writeText: (t: string) => { copiado.push(t); return Promise.resolve(); } } };
  const code = decodeURIComponent(SOFASCORE_MARCADOR.slice('javascript:'.length));
  new Function('document', 'location', 'navigator', 'alert', code)(document, location, navigator, (m: string) => avisos.push(m));
  await Promise.resolve();
  await Promise.resolve();
  return { copiado: copiado[0] ? JSON.parse(copiado[0]) : null, aviso: avisos[0] ?? '' };
}

describe('marcador de SofaScore', () => {
  it('copia futbolistas, tenistas y luchadores por separado, con la página', async () => {
    const r = await pulsar([
      { href: '/es/football/player/vinicius-junior/868812', text: 'Vinícius Júnior', img: 'https://img.sofascore.com/api/v1/player/868812/image' },
      { href: '/es/football/player/vinicius-junior/868812', text: '7 Vinícius Júnior Brasil' },
      { href: '/football/player/rodrygo/1000', text: 'Rodrygo', img: 'https://img.sofascore.com/api/v1/team/2829/image' },
      { href: '/tennis/player/carlos-alcaraz/275923', text: 'Carlos Alcaraz' },
      { href: '/mma/fighter/ilia-topuria/465091', text: '', img: 'https://img.sofascore.com/api/v1/team/465091/image' },
      { href: '/football/team/real-madrid/2829', text: 'Real Madrid' }
    ]);
    expect(r.copiado.pagina).toEqual({ url: '/es/football/team/real-madrid/2829', titulo: 'Real Madrid: plantilla | SofaScore', h1: 'Real Madrid' });
    expect(r.copiado.futbol).toEqual([
      { id: '868812', slug: 'vinicius-junior', name: 'Vinícius Júnior', img: 'player' },
      { id: '1000', slug: 'rodrygo', name: 'Rodrygo', img: '' }
    ]);
    expect(r.copiado.sofascore).toEqual([{ id: '275923', slug: 'carlos-alcaraz', name: 'Carlos Alcaraz', img: '' }]);
    expect(r.copiado.mma).toEqual([{ id: '465091', slug: 'ilia-topuria', name: '', img: 'team' }]);
    expect(r.aviso).toContain('1 tenistas, 2 futbolistas, 1 luchadores copiados');
  });

  it('sin jugadores no copia nada y lo dice', async () => {
    const r = await pulsar([{ href: '/football/team/real-madrid/2829', text: 'Real Madrid' }]);
    expect(r.copiado).toBeNull();
    expect(r.aviso).toMatch(/no hay jugadores/);
  });
});

describe('deportesDe', () => {
  it('lee las listas del marcador', () => {
    expect(deportesDe(JSON.stringify({ pagina: {}, futbol: [{ id: '1' }], mma: [] }))).toEqual(['football']);
    expect(deportesDe(JSON.stringify({ sofascore: [{ id: '1' }], futbol: [{ id: '2' }], mma: [{ id: '3' }] }))).toEqual(['tennis', 'football', 'mma']);
    expect(deportesDe(JSON.stringify([{ id: '1', slug: 'a' }]))).toEqual(['tennis']);
    expect(deportesDe('{}')).toEqual([]);
  });
  it('y los enlaces sueltos', () => {
    expect(deportesDe('https://www.sofascore.com/es/mma/fighter/alex-pereira/1086537')).toEqual(['mma']);
    expect(deportesDe('https://www.sofascore.com/football/player/pedri/992587\nhttps://www.sofascore.com/tennis/player/carlos-alcaraz/275923')).toEqual(['tennis', 'football']);
    expect(deportesDe('https://www.sofascore.com/football/team/real-madrid/2829')).toEqual([]);
    expect(deportesDe('  ')).toEqual([]);
  });
});

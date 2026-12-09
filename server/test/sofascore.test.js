// Fotos de SofaScore (server/services/tennis/sofascore.js): leer lo que copia el marcador o los enlaces sueltos, emparejar cada
// jugador con nuestro ranking por su nombre y reconocer la silueta de «sin foto». Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { idFromUrl, parseImport, emparejar, parecido, siluetas } = require('../services/tennis/sofascore');

test('el número de SofaScore sale del enlace del jugador, con o sin idioma en la dirección', () => {
  assert.deepEqual(idFromUrl('https://www.sofascore.com/tennis/player/carlos-alcaraz/275923'), { slug: 'carlos-alcaraz', id: '275923' });
  assert.deepEqual(idFromUrl('https://www.sofascore.com/es/tennis/player/max-wiskandt/123456#tab:matches'), { slug: 'max-wiskandt', id: '123456' });
  assert.equal(idFromUrl('https://www.sofascore.com/football/player/pedri/992587'), null);
  assert.equal(idFromUrl('https://otra-web.com/tennis/player/x/1'), null);
});

test('lo pegado: el JSON del marcador o enlaces sueltos; sin repetidos y sin lo que no es un jugador', () => {
  const json = JSON.stringify({ sofascore: [{ id: '275923', slug: 'carlos-alcaraz', name: 'Carlos Alcaraz' }, { id: '275923', slug: 'carlos-alcaraz', name: '' }, { id: 'x', slug: 'mal' }] });
  assert.deepEqual(parseImport(json), [{ id: '275923', slug: 'carlos-alcaraz', name: 'Carlos Alcaraz' }]);
  const links = 'https://www.sofascore.com/tennis/player/leo-borg/1\nhttps://www.sofascore.com/tennis/player/max-wiskandt/2 y más texto';
  assert.deepEqual(parseImport(links).map(x => x.slug), ['leo-borg', 'max-wiskandt']);
  assert.deepEqual(parseImport('nada'), []);
});

test('el parecido: los mismos nombres en cualquier orden; uno dentro del otro con dos en común; si no, nada', () => {
  assert.equal(parecido('carlos-alcaraz', 'Carlos Alcaraz'), 3);
  assert.equal(parecido('struff-jan-lennard', 'Jan-Lennard Struff'), 3);
  assert.equal(parecido('pablo-llamas-ruiz', 'Pablo Llamas'), 2);
  assert.equal(parecido('alcaraz', 'Carlos Alcaraz'), 0); // un solo nombre no basta
  assert.equal(parecido('carlos-taberner', 'Carlos Alcaraz'), 0);
});

test('emparejar: cada uno con su jugador si es el único que se le parece; si hay dos iguales, no se arriesga', () => {
  const rankings = { atp: [{ name: 'Carlos Alcaraz' }, { name: 'Max Wiskandt' }, { name: 'Ivan Ivanov' }, { name: 'Ivan Ivanov' }], wta: [{ name: 'Kaat Coppez' }] };
  const { found, missing } = emparejar([
    { id: '1', slug: 'alcaraz-carlos', name: '' },
    { id: '2', slug: 'max-wiskandt', name: 'Max Wiskandt' },
    { id: '3', slug: 'kaat-coppez', name: '' },
    { id: '4', slug: 'ivan-ivanov', name: '' }, // dos con el mismo nombre: no se sabe cuál
    { id: '5', slug: 'nadie-conocido', name: '' }
  ], rankings);
  assert.deepEqual(found, [{ id: '1', tour: 'atp', name: 'Carlos Alcaraz' }, { id: '2', tour: 'atp', name: 'Max Wiskandt' }, { id: '3', tour: 'wta', name: 'Kaat Coppez' }]);
  assert.deepEqual(missing, ['ivan ivanov', 'nadie conocido']);
});

test('la silueta de «sin foto»: la misma imagen en tres jugadores o más', () => {
  const l = [{ huella: 'a' }, { huella: 'a' }, { huella: 'a' }, { huella: 'b' }, { huella: 'c' }, { huella: 'c' }];
  assert.deepEqual([...siluetas(l)], ['a']);
});

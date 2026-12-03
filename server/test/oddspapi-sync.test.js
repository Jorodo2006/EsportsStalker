// Programador de Bet365 por OddsPapi (server/services/odds/oddspapi-sync.js): con qué partido de la app va cada uno de
// OddsPapi y qué competiciones toca leer antes de sus partidos. Sin red ni base de datos: npm test
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://nadie@localhost/nada'; // el pool no conecta hasta usarse
const { matchFor, preMatchDue, todays, tennisSlot, tennisGroups } = require('../services/odds/oddspapi-sync');

const NOW = Date.parse('2026-12-01T17:00:00Z');
const H = 3600e3;
const iso = t => new Date(t).toISOString();
// Como los da el programador: baloncesto con a = visitante y b = local; fútbol con a = local
const nba = { id: 'n1', sport: 'basket', league: 'nba', start: iso(NOW + 8 * H), a: { name: 'Indiana Pacers', code: 'IND' }, b: { name: 'Cleveland Cavaliers', code: 'CLE' } };
const liga = { id: 'f1', sport: 'football', league: 'laliga', start: iso(NOW + 1 * H), a: { name: 'Real Sociedad', code: '', alt: [] }, b: { name: 'Real Madrid', code: '', alt: [] } };
const premier = { id: 'f2', sport: 'football', league: 'premier', start: iso(NOW + 30 * H), a: { name: 'Arsenal', code: '' }, b: { name: 'Chelsea', code: '' } };

test('empareja por competición, hora y equipos, y dice si OddsPapi los trae al revés', () => {
  // En OddsPapi el primero es el local: Cleveland
  const f = { tournamentId: 132, startTime: iso(NOW + 8 * H), participant1Name: 'Cleveland Cavaliers', participant2Name: 'Indiana Pacers' };
  assert.deepEqual(matchFor(f, [nba, liga]), { match: nba, swapped: true });
  const g = { tournamentId: 8, startTime: iso(NOW + 1 * H), participant1Name: 'Real Sociedad', participant2Name: 'Real Madrid CF' };
  assert.deepEqual(matchFor(g, [nba, liga]), { match: liga, swapped: false });
});

test('no empareja con otra competición, otro día ni otros equipos', () => {
  const base = { startTime: iso(NOW + 1 * H), participant1Name: 'Real Sociedad', participant2Name: 'Real Madrid CF' };
  assert.equal(matchFor({ ...base, tournamentId: 54 }, [liga]), null); // otra competición
  assert.equal(matchFor({ ...base, tournamentId: 8, startTime: iso(NOW + 40 * H) }, [liga]), null); // otro partido entre los mismos
  assert.equal(matchFor({ ...base, tournamentId: 8, participant1Name: 'Athletic Club' }, [liga]), null);
});

test('antes de los partidos: competiciones con uno en 45-120 min y sin leer en 3 h', () => {
  const soon = { ...liga, start: iso(NOW + 90 * 60e3) };
  assert.deepEqual(preMatchDue([soon, nba, premier], new Map(), NOW), [8]);
  assert.deepEqual(preMatchDue([soon], new Map([[8, NOW - 1 * H]]), NOW), []); // leída hace 1 h
  assert.deepEqual(preMatchDue([soon], new Map([[8, NOW - 4 * H]]), NOW), [8]);
  assert.deepEqual(preMatchDue([{ ...liga, start: iso(NOW + 20 * 60e3) }], new Map(), NOW), []); // ya demasiado cerca
  assert.deepEqual(preMatchDue([{ ...liga, league: 'aleague' }], new Map(), NOW), []); // competición sin Bet365
});

test('la lectura de la mañana: competiciones con partidos en 24 h', () => {
  assert.deepEqual(todays([nba, liga, premier], NOW).sort((x, y) => x - y), [8, 132]);
});

test('tenis: la franja del día según la hora de España (9, 13, 17 y 21), y ninguna de madrugada', () => {
  assert.deepEqual([0, 8, 9, 12, 13, 16, 17, 20, 21, 23].map(tennisSlot),
    [null, null, 'morning', 'morning', 'midday', 'midday', 'afternoon', 'afternoon', 'night', 'night']);
});

test('tenis: cada franja, de 5 en 5 torneos y como mucho lo que queda de hoy entre las franjas que faltan', () => {
  const tids = Array.from({ length: 12 }, (_, i) => i + 1);
  assert.deepEqual(tennisGroups(tids, 'morning', 6), [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]]); // 6 entre 4 franjas: 2
  assert.equal(tennisGroups(tids, 'afternoon', 2).length, 1); // 2 entre 2: 1
  assert.equal(tennisGroups(tids, 'night', 5).length, 3); // la última se lleva lo que quede: los 12 son 3
  assert.deepEqual(tennisGroups(tids, 'midday', 0), []);
  assert.deepEqual(tennisGroups([], 'morning', 7), []);
});

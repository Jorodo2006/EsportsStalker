// Cuánto van ligadas las selecciones de un mismo partido, para no multiplicarlas como si fueran independientes («ambos marcan» y «más
// de 2,5» salen juntas el 43 % de las veces; multiplicando sale 29 %). Cada selección es un corte sobre una variable del partido:
//   · fútbol, mercados de goles: los goles de cada equipo (Poisson), con la media que cuadra con lo que el modelo dice de ese partido;
//   · baloncesto, puntos, ganador, ventaja y total: los puntos de los dos equipos;
//   · jugadores: su estadística, ligada a las demás y a lo que hace su equipo.
// Las correlaciones están medidas en un periodo y comprobadas en otro (scripts/ligadas.ts; cifras en docs/specs/05-apuestas.md). Lo que
// no está medido (tenis, MMA, mitades, córneres…) se multiplica y se dice. Pura, sin nada del navegador: la carga también el script.

export interface CorrLeg {
  sport: string; key: string; out: string; p: number;
  who?: string; // el jugador, si la clave no lo lleva (las de Winamax de fútbol)
  side?: 'a' | 'b' | null; // su equipo, como en las claves: a es el local en fútbol y el visitante en baloncesto
}
// loose: hay selecciones de este partido sin medir con qué van ligadas. clash: no pueden salir a la vez
export interface Joint { p: number; loose: boolean; clash: boolean }

// ---------- baloncesto: el mismo jugador (NBA 2025-26, 20.003 partidos de jugador; en 2026-27, casi las mismas) ----------
const SAME: Record<string, number> = {
  '3 P': .65, '3 R': .12, '3 A': .11, '3 S': .06, '3 B': .05, '3 T': .07, '3 PR': .6, '3 PA': .62, '3 RA': .14, '3 PRA': .58, '3 SB': .08,
  'P R': .29, 'P A': .19, 'P S': .14, 'P B': .08, 'P T': .13, 'P PR': .95, 'P PA': .96, 'P RA': .32, 'P PRA': .91, 'P SB': .17,
  'R A': .22, 'R S': .09, 'R B': .11, 'R T': .14, 'R PR': .57, 'R PA': .32, 'R RA': .83, 'R PRA': .57, 'R SB': .14,
  'A S': .12, 'A B': .07, 'A T': .1, 'A PR': .24, 'A PA': .44, 'A RA': .7, 'A PRA': .44, 'A SB': .14,
  'S B': .04, 'S T': .08, 'S PR': .15, 'S PA': .16, 'S RA': .13, 'S PRA': .17, 'S SB': .82,
  'B T': .04, 'B PR': .1, 'B PA': .09, 'B RA': .12, 'B PRA': .11, 'B SB': .57, 'T PR': .15, 'T PA': .14, 'T RA': .16, 'T PRA': .16, 'T SB': .09,
  'PR PA': .93, 'PR RA': .54, 'PR PRA': .97, 'PR SB': .19, 'PA RA': .48, 'PA PRA': .96, 'PA SB': .19, 'RA PRA': .66, 'RA SB': .18, 'PRA SB': .21
};
// Con los puntos de su equipo y con los del rival
const OWN: Record<string, number> = { P: .186, R: .019, A: .168, 3: .139, S: .043, B: .012, T: -.076, PR: .166, PA: .219, RA: .109, PRA: .194, SB: .045 };
const OPP: Record<string, number> = { P: .054, R: -.067, A: .025, 3: .026, S: -.042, B: -.027, T: .025, PR: .024, PA: .057, RA: -.036, PRA: .028, SB: -.051 };
// Compañeros y rivales: casi nada, salvo las asistencias de uno con los puntos o triples de otro y los robos con las pérdidas del rival
const MATE: Record<string, number> = { 'A P': .075, '3 A': .059, 'A PRA': .065, 'P PRA': .027, 'PRA PRA': .045, 'P R': .027, 'P P': 0 };
const RIVAL: Record<string, number> = { 'S T': .078, 'P P': .024, 'PRA PRA': .025, 'R R': .028 };
const TEAMS_BASKET = .225; // los puntos de un equipo con los del otro
const LABEL: Record<string, string> = {
  puntos: 'P', rebotes: 'R', asistencias: 'A', 'triples anotados': '3', robos: 'S', tapones: 'B', perdidas: 'T',
  'pts + reb': 'PR', 'pts + ast': 'PA', 'reb + ast': 'RA', 'pts + reb + ast': 'PRA', 'robos + tapones': 'SB'
};

// ---------- fútbol: el mismo jugador (titulares, 2026 hasta octubre; comprobado con noviembre y diciembre) ----------
// s remates, t a puerta, f faltas hechas, u recibidas, g goles, c tarjetas, a asistencias, o gol o asistencia
const F_SAME: Record<string, number> = { 's t': .93, 'g s': .62, 'g t': .95, 'c f': .59, 'f s': .05, 's u': .08, 'f t': .05, 't u': .07, 'f u': .08, 'g u': .04, 'a g': .08, 'a s': .11, 'a t': .09, 'g o': .98, 'a o': .98, 'o s': .38, 'o t': .63 };
const F_OWN: Record<string, number> = { s: .11, t: .21, f: -.02, u: -.02, g: .53, c: -.03, a: .5, o: .61 };
const F_MATE: Record<string, number> = { 's s': .12, 's t': .07, 't t': .06, 'f f': .03, 'f u': .04, 'u u': .04, 'a g': .3, 'a s': .08, 'a t': .16, 'o o': .25, 'g o': .19, 'o s': .05, 'o t': .1 };
const F_RIVAL: Record<string, number> = { 'f u': .09, 's s': -.03, 's t': -.02, 'f f': .03, 'c u': .03 };

// ---------- fútbol: las estadísticas de cada equipo (1.373 partidos de la 2026-27; las dos mitades dan casi lo mismo) ----------
// s remates, t a puerta, k córneres, f faltas, v paradas. Lo que se sale de lo esperado de un equipo con lo suyo y con lo del rival: si
// uno remata mucho el otro remata menos, y las paradas de un portero son los tiros a puerta del rival
const C_OWN: Record<string, number> = { 's t': .61, 'k s': .52, 'f s': -.1, 's v': -.17, 'k t': .27, 'f t': -.07, 't v': -.08, 'f k': -.04, 'k v': -.16, 'f v': -.03 };
const C_RIVAL: Record<string, number> = { 's s': -.27, 's t': -.12, 'k s': -.27, 'f s': -.05, 's v': .6, 't t': -.06, 'k t': -.11, 'f t': -.06, 't v': .85, 'k k': -.26, 'f k': -.02, 'k v': .35, 'f v': -.06, 'v v': -.11 };
const C_GOALS: Record<string, number> = { s: .22, t: .53, f: -.06 }; // con los goles de su equipo; con los del rival, casi nada
// Un jugador (fila) con lo de su equipo y con lo del rival (columna)
const P_OWN: Record<string, Record<string, number>> = {
  s: { s: .44, t: .32, k: .23, v: -.1 }, t: { s: .26, t: .43, k: .12, v: -.07 }, f: { f: .33, v: -.04 }, u: {}, g: { s: .12, t: .32, k: -.04 }, a: { s: .12, t: .29 }, o: { s: .14, t: .35 }, c: { f: .15 }
};
const P_RIVAL: Record<string, Record<string, number>> = { s: { s: -.13, t: -.12, k: -.11, v: .28 }, t: { s: -.07, t: -.07, k: -.08, v: .37 }, u: { f: .37 }, g: { v: .04 }, a: { v: .05 }, o: { v: .03 } };

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const pairKey = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);
const look = (t: Record<string, number>, a: string, b: string, other: number) => t[`${a} ${b}`] ?? t[`${b} ${a}`] ?? t[pairKey(a, b)] ?? other;

// ---------- la normal ----------
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const p = 0.3989422804 * Math.exp(-x * x / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}
export function normInv(p: number): number {
  let a = -8, b = 8;
  for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (normCdf(m) < p) a = m; else b = m; }
  return (a + b) / 2;
}

// ---------- qué es cada selección ----------
// Una variable del partido: los puntos o goles de un equipo, la estadística de un jugador, u otra cosa suelta
type Latent = { id: string; kind: 'team'; side: 'a' | 'b' } | { id: string; kind: 'player'; who: string; stat: string; side: 'a' | 'b' | null } | { id: string; kind: 'cards'; side: 'a' | 'b'; half: number } | { id: string; kind: 'count'; side: 'a' | 'b'; stat: string } | { id: string; kind: 'loose' };
type Parsed =
  | { t: 'cut'; mix: [Latent, number][]; up: boolean } // corte sobre una mezcla de variables, con la probabilidad del modelo
  | { t: 'goals'; ok: (a: number, b: number) => boolean } // los goles del partido
  | { t: 'loose' };

const cards = (side: 'a' | 'b', half: number): Latent => ({ id: `cards:${side}:${half}`, kind: 'cards', side, half });
const count = (side: 'a' | 'b', stat: string): Latent => ({ id: `count:${side}:${stat}`, kind: 'count', side, stat });
const COUNT: Record<string, string> = { shots: 's', sot: 't', corners: 'k', fouls: 'f', saves: 'v' };
const team = (side: 'a' | 'b'): Latent => ({ id: `team:${side}`, kind: 'team', side });
const FPROP: Record<string, string> = { shots: 's', sot: 't', fouls: 'f', suffered: 'u' };
const TITLES: [RegExp, string][] = [[/^realiza \d+ o mas remates a puerta$/, 't'], [/^realiza \d+ o mas remates$/, 's'], [/^comete \d+ o mas faltas$/, 'f'],
  [/^realiza \d+ o mas paradas$/, 'v'], [/^da \d+ o mas asistencias$/, 'a'], [/^marca o asiste$/, 'o'],
  [/^recibe \d+ o mas faltas$/, 'u'], [/^goleador$/, 'g'], [/^marca \d+ goles o mas$/, 'g'], [/^el jugador recibe una o mas tarjetas$/, 'c']];

// La selección en goles, o null si no es de goles del partido entero
export function goalsOf(key: string, out: string): ((a: number, b: number) => boolean) | null {
  const [type, period, side, l] = key.split('|');
  if (Number(period) !== 0) return null;
  const line = Number(l), over = out === 'over';
  switch (type) {
    case 'moneyline': return out === 'a' ? (a, b) => a > b : out === 'b' ? (a, b) => b > a : out === 'x' ? (a, b) => a === b : null;
    case 'double': return out === '1x' ? (a, b) => a >= b : out === 'x2' ? (a, b) => b >= a : out === '12' ? (a, b) => a !== b : null;
    case 'dnb': return out === 'a' ? (a, b) => a > b : (a, b) => b > a;
    case 'btts': return out === 'yes' ? (a, b) => a > 0 && b > 0 : (a, b) => a === 0 || b === 0;
    case 'spread': return !Number.isFinite(line) ? null : out === 'a' ? (a, b) => a - b + line > 0 : (a, b) => a - b + line < 0;
    case 'total': return !Number.isFinite(line) ? null : over ? (a, b) => a + b > line : (a, b) => a + b < line;
    case 'team_total': return !Number.isFinite(line) || (side !== 'a' && side !== 'b') ? null : (a, b) => ((side === 'a' ? a : b) > line) === over;
    default: return null;
  }
}

function parse(l: CorrLeg): Parsed {
  const k = l.key.split('|');
  if (l.sport === 'basket') {
    if (k[0] === 'player') {
      const stat = LABEL[plain(k[1])];
      return stat ? { t: 'cut', up: l.out !== 'under', mix: [[{ id: `${plain(k[2])}:${stat}`, kind: 'player', who: plain(k[2]), stat, side: l.side ?? null }, 1]] } : { t: 'loose' };
    }
    if (Number(k[1]) !== 0) return { t: 'loose' }; // mitades y cuartos: sin medir
    if (k[0] === 'team_total' && (k[2] === 'a' || k[2] === 'b')) return { t: 'cut', up: l.out === 'over', mix: [[team(k[2]), 1]] };
    if (k[0] === 'total') return { t: 'cut', up: l.out === 'over', mix: [[team('a'), 1], [team('b'), 1]] };
    if (k[0] === 'spread' || k[0] === 'moneyline') return { t: 'cut', up: l.out === 'a', mix: [[team('a'), 1], [team('b'), -1]] };
    return { t: 'loose' };
  }
  if (l.sport === 'football') {
    const ok = goalsOf(l.key, l.out);
    if (ok) return { t: 'goals', ok };
    const half = Number(k[1]);
    if (k[0] === 'team_cards' && (k[2] === 'a' || k[2] === 'b')) return { t: 'cut', up: l.out === 'over', mix: [[cards(k[2], half), 1]] };
    // Ambos equipos con N o más: aproximado con las tarjetas de los dos juntas (las otras selecciones, si no son de tarjetas, no lo notan)
    if (k[0] === 'cards_both') return { t: 'cut', up: l.out === 'yes', mix: [[cards('a', half), 1], [cards('b', half), 1]] };
    if (k[0] === 'cards') return { t: 'cut', up: l.out === 'over', mix: [[cards('a', half), 1], [cards('b', half), 1]] };
    // Remates, a puerta, córneres, faltas y paradas de un equipo o del partido (enteros: por mitades no está medido)
    const c = COUNT[k[0].replace(/^team_/, '')];
    if (c && half === 0) {
      if (!k[0].startsWith('team_')) return { t: 'cut', up: l.out === 'over', mix: [[count('a', c), 1], [count('b', c), 1]] };
      if (k[2] === 'a' || k[2] === 'b') return { t: 'cut', up: l.out === 'over', mix: [[count(k[2], c), 1]] };
    }
    const stat = k[0] === 'fprop' ? FPROP[k[1]] : k[0] === 'wmx' ? TITLES.find(([re]) => re.test(plain(k[1] ?? '')))?.[1] : undefined;
    const who = k[0] === 'fprop' ? k.slice(3).join('|') : plain(l.who ?? '');
    // Las paradas del portero son las de su equipo
    if (stat === 'v') return l.side ? { t: 'cut', up: true, mix: [[count(l.side, 'v'), 1]] } : { t: 'loose' };
    if (stat && who) return { t: 'cut', up: true, mix: [[{ id: `${who}:${stat}`, kind: 'player', who, stat, side: l.side ?? null }, 1]] };
  }
  return { t: 'loose' };
}

// Si se sabe cuánto va ligada con las demás de su partido (la usa el plan de un partido, match-plan.ts)
export function measured(l: CorrLeg): boolean {
  const x = parse(l);
  return (l.sport === 'football' || l.sport === 'basket') && x.t !== 'loose' && !(x.t === 'cut' && x.mix.some(([v]) => v.kind === 'player' && !v.side));
}

function corr(sport: string, x: Latent, y: Latent): number {
  if (x.id === y.id) return 1;
  if (x.kind === 'loose' || y.kind === 'loose') return 0;
  // Tarjetas: las de un equipo con las del otro (0,32 en 2.237 partidos, algo menos sin las diferencias entre ligas; sólo en la 2.ª mitad,
  // 0,09 en 213). Con los goles casi nada (1,6 por partido si gana, 1,9 si no): se dejan aparte
  if (x.kind === 'cards' && y.kind === 'cards') return x.side === y.side ? (x.half && y.half ? 0 : 0.75) : x.half === 2 && y.half === 2 ? 0.09 : 0.2;
  if (x.kind === 'count' || y.kind === 'count') {
    const [c, o] = (x.kind === 'count' ? [x, y] : [y, x]) as [Extract<Latent, { kind: 'count' }>, Latent];
    if (o.kind === 'count') return look(c.side === o.side ? C_OWN : C_RIVAL, c.stat, o.stat, 0);
    if (o.kind === 'team') return c.side === o.side ? C_GOALS[c.stat] ?? 0 : 0;
    if (o.kind === 'cards') return c.side === o.side ? (c.stat === 'f' ? .32 : -.05) : 0;
    return o.kind === 'player' && o.side ? (o.side === c.side ? P_OWN : P_RIVAL)[o.stat]?.[c.stat] ?? 0 : 0;
  }
  if (x.kind === 'cards' || y.kind === 'cards') {
    const o = x.kind === 'cards' ? y : x, c = (x.kind === 'cards' ? x : y) as Extract<Latent, { kind: 'cards' }>;
    if (o.kind !== 'player' || !o.side || c.half) return 0;
    return o.side === c.side ? ({ c: .48, f: .15 } as Record<string, number>)[o.stat] ?? 0 : o.stat === 'u' ? .13 : 0;
  }
  if (x.kind === 'team' && y.kind === 'team') return sport === 'basket' ? TEAMS_BASKET : 0;
  if (x.kind === 'player' && y.kind === 'player') {
    const B = sport === 'basket';
    if (x.who === y.who) return look(B ? SAME : F_SAME, x.stat, y.stat, 0);
    if (!x.side || !y.side) return 0;
    if (x.side === y.side) return look(B ? MATE : F_MATE, x.stat, y.stat, 0.01);
    return look(B ? RIVAL : F_RIVAL, x.stat, y.stat, 0);
  }
  const [t, p] = (x.kind === 'team' ? [x, y] : [y, x]) as [Extract<Latent, { kind: 'team' }>, Extract<Latent, { kind: 'player' }>];
  if (!p.side) return 0;
  if (sport === 'basket') return (p.side === t.side ? OWN : OPP)[p.stat] ?? 0;
  return p.side === t.side ? F_OWN[p.stat] ?? 0 : 0;
}

// ---------- los goles que esperaría el modelo ----------
const MAX = 12;
const poisson = (l: number) => { const v = [Math.exp(-l)]; for (let i = 1; i <= MAX; i++) v.push(v[i - 1] * l / i); return v; };
export function chance(la: number, lb: number, ok: (a: number, b: number) => boolean) {
  const A = poisson(la), B = poisson(lb);
  let s = 0;
  for (let i = 0; i <= MAX; i++) for (let j = 0; j <= MAX; j++) if (ok(i, j)) s += A[i] * B[j];
  return s;
}
// Los goles medios de cada equipo que mejor cuadran con esas probabilidades. Con pocas, tira hacia un partido normal (1,5 y 1,2)
export function fitGoals(lines: { key: string; out: string; p: number }[]): [number, number] {
  const use = lines.map(l => ({ ok: goalsOf(l.key, l.out), p: l.p })).filter((x): x is { ok: (a: number, b: number) => boolean; p: number } => !!x.ok).slice(0, 40);
  const err = (u: number, v: number) => use.reduce((s, x) => s + (chance(Math.exp(u), Math.exp(v), x.ok) - x.p) ** 2, 0) + 0.002 * ((u - Math.log(1.5)) ** 2 + (v - Math.log(1.2)) ** 2);
  let u = Math.log(1.5), v = Math.log(1.2), best = err(u, v);
  for (let step = 0.4; step > 0.004;) {
    let moved = false;
    for (const [du, dv] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, -step], [-step, step], [step, step], [-step, -step]]) {
      const nu = Math.min(1.8, Math.max(-2.5, u + du)), nv = Math.min(1.8, Math.max(-2.5, v + dv)), e = err(nu, nv);
      if (e < best - 1e-9) { best = e; u = nu; v = nv; moved = true; }
    }
    if (!moved) step /= 2;
  }
  return [Math.exp(u), Math.exp(v)];
}

// ---------- la probabilidad de que salgan todas ----------
// Mismo sorteo siempre: la misma combinada da la misma cifra
function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const N = 40000;

function cholesky(m: number[][]): number[][] {
  const L = m.map(r => r.map(() => 0));
  for (let i = 0; i < m.length; i++) for (let j = 0; j <= i; j++) {
    let s = m[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    // Una correlación redondeada puede dejar la matriz un pelo fuera de lo posible: ese resto es cero
    if (i === j) L[i][i] = Math.sqrt(Math.max(s, 0)); else L[i][j] = L[j][j] > 1e-6 ? s / L[j][j] : 0;
  }
  // Cada variable con desviación 1, aunque se haya recortado algo
  return L.map(r => { const n = Math.hypot(...r) || 1; return r.map(x => x / n); });
}

// Las de MMA que se sabe cómo van sin medir nada: «gana A» y «A gana por KO», «hay decisión» y «A gana por KO»
function mmaPair(x: CorrLeg, y: CorrLeg): number | null {
  const of = (l: CorrLeg) => { const k = l.key.split('|'); return k[0] === 'moneyline' ? { w: l.out, dec: null } : k[0] === 'method' ? { w: l.out, dec: k[2] === 'dec' } : k[0] === 'distance' ? { w: null, dec: l.out === 'yes' } : null; };
  const a = of(x), b = of(y);
  if (!a || !b) return null;
  if ((a.w && b.w && a.w !== b.w) || (a.dec != null && b.dec != null && a.dec !== b.dec)) return 0;
  const inside = (i: typeof a, o: typeof a) => (o.w == null || i.w === o.w) && (o.dec == null || i.dec === o.dec);
  return inside(a, b) || inside(b, a) ? Math.min(x.p, y.p) : null;
}

// draws: sorteos (el script de comprobación usa menos, que mira miles de pares). legs: las selecciones de un mismo partido. lines: otras líneas del modelo de ese partido (para saber los goles que espera)
export function jointOf(legs: CorrLeg[], lines: { key: string; out: string; p: number }[] = [], draws = N): Joint {
  const product = legs.reduce((a, l) => a * l.p, 1);
  if (legs.length < 2) return { p: product, loose: false, clash: false };
  const sport = legs[0].sport;
  if (sport === 'mma' && legs.length === 2) {
    const p = mmaPair(legs[0], legs[1]);
    if (p != null) return { p, loose: false, clash: p === 0 };
  }
  const parsed = legs.map(parse);
  if (parsed.every(x => x.t === 'loose')) return { p: product, loose: true, clash: false };
  // Un jugador cuyo equipo no se sabe va suelto con lo demás del partido
  const loose = parsed.some(x => x.t === 'loose' || (x.t === 'cut' && x.mix.some(([l]) => l.kind === 'player' && !l.side && parsed.length > 1)));

  const vars: Latent[] = [];
  const at = (l: Latent) => { const i = vars.findIndex(v => v.id === l.id); if (i >= 0) return i; vars.push(l); return vars.length - 1; };
  const goals = parsed.some(x => x.t === 'goals');
  const ga = goals ? at(team('a')) : -1, gb = goals ? at(team('b')) : -1;
  const cuts = parsed.map((x, i) => {
    if (x.t !== 'cut') return null;
    const mix = x.mix.map(([l, w]) => [at(l), w] as [number, number]);
    // La desviación de la mezcla (los dos equipos van algo ligados), para que el corte dé justo la probabilidad del modelo
    const sd = Math.sqrt(x.mix.reduce((s, [l, w]) => s + x.mix.reduce((q, [m, v]) => q + w * v * corr(sport, l, m), 0), 0));
    return { mix, up: x.up, cut: normInv(x.up ? 1 - legs[i].p : legs[i].p) * sd };
  });
  const L = cholesky(vars.map(x => vars.map(y => corr(sport, x, y))));
  const [la, lb] = goals ? fitGoals([...legs, ...lines]) : [0, 0];
  const steps = (l: number) => { let s = 0; return poisson(l).map(p => normInv(Math.min(1 - 1e-12, (s += p)))); };
  const sa = steps(la), sb = steps(lb);
  const goalsAt = (z: number, s: number[]) => { let i = 0; while (i < MAX && z > s[i]) i++; return i; };

  const r = rng(20261222), e = vars.map(() => 0), z = vars.map(() => 0), hit = legs.map(() => 0);
  let all = 0;
  for (let n = 0; n < draws; n++) {
    for (let i = 0; i < e.length; i += 2) {
      const m = Math.sqrt(-2 * Math.log(1 - r())), t = 2 * Math.PI * r();
      e[i] = m * Math.cos(t);
      if (i + 1 < e.length) e[i + 1] = m * Math.sin(t);
    }
    for (let i = 0; i < z.length; i++) { let s = 0; for (let j = 0; j <= i; j++) s += L[i][j] * e[j]; z[i] = s; }
    const a = goals ? goalsAt(z[ga], sa) : 0, b = goals ? goalsAt(z[gb], sb) : 0;
    let every = true;
    for (let i = 0; i < legs.length; i++) {
      const c = cuts[i], x = parsed[i];
      if (x.t === 'loose') continue;
      let ok: boolean;
      if (c) { let v = 0; for (const [k, w] of c.mix) v += w * z[k]; ok = c.up ? v > c.cut : v < c.cut; } else ok = (x as Extract<Parsed, { t: 'goals' }>).ok(a, b);
      if (ok) hit[i]++; else every = false;
    }
    if (every) all++;
  }
  // Se ajusta a la probabilidad de cada una según el modelo (la de los goles no cuadra al milímetro) y no se sale de lo posible
  let p = all / draws;
  const known = legs.filter((_, i) => parsed[i].t !== 'loose');
  legs.forEach((l, i) => { if (parsed[i].t !== 'loose' && hit[i]) p *= l.p / (hit[i] / draws); });
  p = Math.min(Math.max(p, known.reduce((s, l) => s + l.p, 0) - (known.length - 1), 0), ...known.map(l => l.p));
  const clash = all === 0 && known.length > 1 && product > 0.001;
  legs.forEach((l, i) => { if (parsed[i].t === 'loose') p *= l.p; });
  return { p: clash ? 0 : p, loose, clash };
}

// ---------- el margen de duda ----------
// Cuánto se suele equivocar el modelo en una selección (en logit) según su fiabilidad: lo que se separan modelo y casa en las 49.000
// líneas de baloncesto guardadas, repartido entre los dos. No es lo que se equivoca de verdad (no se puede saber), sino una idea honrada
export const doubtOf = (rel: number) => (rel < 30 ? 0.72 : rel < 45 ? 0.63 : rel < 60 ? 0.5 : rel < 75 ? 0.36 : 0.31);
// El margen de la combinada: 8 de cada 10 veces dentro, si los errores de cada selección no tienen que ver entre sí
export function rangeOf(p: number, legs: { p: number; rel: number }[]): [number, number] {
  if (!(p > 0)) return [0, 0];
  const sd = Math.sqrt(legs.reduce((s, l) => s + ((1 - l.p) * doubtOf(l.rel)) ** 2, 0));
  const top = Math.min(...legs.map(l => 1 / (1 + ((1 - l.p) / l.p) * Math.exp(-1.28 * doubtOf(l.rel)))));
  return [p * Math.exp(-1.28 * sd), Math.max(p, Math.min(top, p * Math.exp(1.28 * sd)))];
}

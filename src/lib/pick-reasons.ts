// El porqué de una selección en «Valorar una combinada»: sus últimos partidos frente a la línea, la racha, lo que espera el modelo, los
// minutos, el rival, casa o fuera, el descanso y las bajas. Lo que entra en la cuenta sale del mismo cálculo (analyze y projectGame), con lo
// que sube o baja; lo que sólo es información (la racha, lo que encaja el rival) lo dice con counts: false, porque no cambia la
// probabilidad: medido, no la mejora (docs/specs/08-baloncesto.md). Puro: pruebas en pick-reasons.test.ts
import { teamOuts, withOuts, outsText } from './basket-absences';
import { injuryEs } from './basket-labels';
import { analyze, BASKET_MARKETS, fmtLine, type BasketMarket } from './basket-model';
import { playerContexts } from './basket-picks';
import { POINT_PERIODS, projectGame, teamRows, type TeamRow } from './basket-teams';
import { samePerson } from './combo-check';
import { PROP_STATS } from './football-props';
import type { BasketGame, BasketInjury, BasketLeagueGames, BasketLogGame, BasketTeamLogs, FootballDetail, FootballPastGame, FootballProps, MmaFighterCard } from './types';

export type Tone = 'up' | 'down' | 'flat';
// up: a favor de la selección; down: en contra
export interface Reason { tone: Tone; label: string; text: string; counts: boolean }
// Un partido: lo que hizo, si habría salido (null: nula) y con quién y cuándo
export interface LastGame { v: string; ok: boolean | null; title: string }
// won: el color es si ganó ese partido (mercados de resultado), no si habría salido la selección
export interface Form { name: string; games: LastGame[]; won?: boolean }
export interface Why { forms: Form[]; reasons: Reason[] }

const dec = (v: number) => v.toFixed(1).replace('.', ',');
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const day = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' });
const toneOf = (d: number, eps = 0): Tone => (d > eps ? 'up' : d < -eps ? 'down' : 'flat');
// 4 o 5 de 5, a favor; 2 o menos, en contra
const hitTone = (won: number, n: number): Tone => (n < 3 ? 'flat' : won / n >= 0.7 ? 'up' : won / n <= 0.4 ? 'down' : 'flat');
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const won = (g: LastGame[]) => g.filter(x => x.ok === true).length;

// Cuántos seguidos lleva saliendo (o sin salir), desde el último. Uno solo no es una racha
export function streakOf(games: LastGame[]): Reason | null {
  const first = games[0]?.ok;
  if (first == null) return null;
  const end = games.findIndex(g => g.ok !== first), n = end < 0 ? games.length : end;
  if (n < 2) return null;
  return { tone: first ? 'up' : 'down', label: 'Racha', text: `${end < 0 ? 'al menos ' : ''}${n} partidos seguidos ${first ? 'en los que habría salido' : 'en los que no habría salido'}`, counts: false };
}

export interface BasketWhyData { away?: BasketTeamLogs; home?: BasketTeamLogs; league?: BasketLeagueGames; injuries: BasketInjury[] }
const label = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Lo que encaja el rival frente a la media de la liga, esta temporada
function defence(d: BasketLeagueGames | undefined, oppId: string, before: string) {
  if (!d) return null;
  const mine = teamRows(d, oppId, 'game', before).filter(r => r.season === d.currentSeason);
  const all = d.games.filter(g => g.season === d.currentSeason && g.date < before);
  if (mine.length < 5 || all.length < 30) return null;
  return { them: mean(mine.map(r => r.them)), avg: mean(all.flatMap(g => [g.home.pts, g.away.pts])), n: mine.length };
}

function basketPlayer(game: BasketGame, key: string, out: string, d: BasketWhyData): Why | null {
  const [, stat, who, raw] = key.split('|'), line = Number(raw), over = out === 'over';
  const k = (Object.keys(BASKET_MARKETS) as BasketMarket[]).find(x => label(BASKET_MARKETS[x].label) === label(stat ?? ''));
  if (!k || !who || !Number.isFinite(line)) return null;
  const f = BASKET_MARKETS[k].f;
  for (const side of ['away', 'home'] as const) {
    const data = d[side], hit = data && playerContexts(game, side, data, d.injuries).find(x => samePerson(x.p.name, who));
    if (!data || !hit) continue;
    const { p, ctx, injury } = hit, opp = game[side === 'home' ? 'away' : 'home'];
    const R = analyze(p.games, k, line, {}, ctx);
    if (!R) return null;
    const reg = p.games.filter(g => g.type !== 'pre');
    const show = (g: BasketLogGame): LastGame => { const v = f(g); return { v: String(v), ok: v === line ? null : (v > line) === over, title: `${day(g.date)}, ${g.home ? 'contra' : 'en'} ${g.opp}: ${v} en ${Math.round(g.min)} min` }; };
    const last = reg.slice(0, 5).map(show), ten = reg.slice(0, 10).map(show), dir = over ? 1 : -1;
    const reasons: Reason[] = [];
    if (reg.length) reasons.push({ tone: hitTone(won(ten), ten.length), label: 'Forma', text: `habría salido en ${won(last)} de sus últimos ${last.length} y en ${won(ten)} de ${ten.length}; de media, ${dec(mean(reg.slice(0, 5).map(f)))} y ${dec(mean(reg.slice(0, 10).map(f)))}`, counts: true });
    const st = streakOf(ten);
    if (st) reasons.push(st);
    const gap = R.mu - line;
    reasons.push({ tone: toneOf(gap * dir, 0.3), label: 'Proyección', text: `Sharpex espera ${dec(R.mu)} y la línea es ${fmtLine(line)}${Math.abs(gap) >= 0.05 ? ` (${dec(Math.abs(gap))} por ${gap > 0 ? 'encima' : 'debajo'})` : ''}`, counts: true });
    const cur = reg.filter(g => g.season === data.currentSeason), m5 = mean(reg.slice(0, 5).map(g => g.min)), mAll = mean(cur.map(g => g.min));
    if (cur.length >= 5) reasons.push({ tone: Math.abs(m5 - mAll) < 2 ? 'flat' : toneOf((m5 - mAll) * dir), label: 'Minutos', text: `se le esperan ${Math.round(R.projMin)}; lleva ${dec(m5)} en los últimos 5 y ${dec(mAll)} esta temporada`, counts: true });
    // Contra ese rival, casa o fuera, B2B, vuelta de baja y compañeros que faltan: lo que mueven la proyección
    for (const x of R.factors) {
      const pc = Math.round((x.f - 1) * 100), vs = x.label.startsWith('Contra ');
      if (vs && !x.n) { reasons.push({ tone: 'flat', label: 'Rival', text: `no tiene partidos contra ${opp.abbr} en su registro`, counts: false }); continue; }
      if (!pc && !vs) continue;
      const met = vs ? reg.filter(g => g.opp === opp.abbr).slice(0, 5) : [], g = met.map(show);
      const head = vs ? (met.length ? `contra ${opp.abbr} habría salido en ${won(g)} de ${g.length}, con ${dec(mean(met.map(f)))} de media` : `contra ${opp.abbr}`)
        : x.label === 'B2B' ? 'jugó ayer' : x.label === 'En casa' ? 'juega en casa' : x.label === 'Fuera' ? 'juega fuera' : x.label[0].toLowerCase() + x.label.slice(1);
      reasons.push({ tone: toneOf(pc * dir, 1), label: vs ? 'Rival' : /^(En casa|Fuera)$/.test(x.label) ? 'Pista' : /^Sin /.test(x.label) ? 'Bajas' : 'Descanso', text: pc ? `${head}: ${pc > 0 ? 'sube' : 'baja'} la proyección un ${Math.abs(pc)} %` : `${head}: no cambia la proyección`, counts: true });
    }
    const def = /^(pts|pra|pr|pa)$/.test(k) ? defence(d.league, opp.id, game.date) : null;
    if (def) {
      const diff = def.them - def.avg;
      reasons.push({ tone: Math.abs(diff) < 2 ? 'flat' : toneOf(diff * dir), label: 'Defensa', text: `${opp.abbr} encaja ${dec(def.them)} puntos por partido; la media de la liga es ${dec(def.avg)}`, counts: false });
    }
    if (injury && !/active/i.test(injury)) reasons.push({ tone: 'down', label: 'Estado', text: `en el parte: ${injuryEs(injury).toLowerCase()}`, counts: true });
    return { forms: [{ name: '', games: last }], reasons };
  }
  return null;
}

function basketTeams(game: BasketGame, key: string, out: string, d: BasketWhyData): Why | null {
  const [type, per, who, raw] = key.split('|'), period = POINT_PERIODS.find(p => p.odds === Number(per))?.id, L = d.league;
  if (!L || !period || !['total', 'team_total', 'moneyline', 'spread'].includes(type)) return null;
  const line = Number(raw), over = out === 'over', dir = over ? 1 : -1;
  const sides = type === 'team_total' ? [who === 'a' ? 'away' as const : 'home' as const] : ['away' as const, 'home' as const];
  if (type !== 'moneyline' && !Number.isFinite(line)) return null;
  const result = type === 'moneyline' || type === 'spread';
  const show = (r: TeamRow): { v: string; ok: boolean | null } => {
    if (result) return { v: signed(r.us - r.them), ok: r.us === r.them ? null : r.us > r.them };
    const v = type === 'total' ? r.total : r.us;
    return { v: String(v), ok: v === line ? null : (v > line) === over };
  };
  const forms: Form[] = [], reasons: Reason[] = [];
  for (const s of sides) {
    const t = game[s], mine = (out === 'a') === (s === 'away'), rows = teamRows(L, t.id, period, game.date).slice(0, 10);
    if (!rows.length) continue;
    const g = rows.map(r => ({ ...show(r), title: `${day(r.date)}, ${r.home ? 'contra' : 'en'} ${r.opp}: ${r.us}-${r.them}` }));
    forms.push({ name: t.abbr, games: g.slice(0, 5), ...(result ? { won: true } : {}) });
    const avg = `anota ${dec(mean(rows.map(r => r.us)))} y encaja ${dec(mean(rows.map(r => r.them)))} en los últimos ${rows.length}`;
    if (result) {
      const w = rows.filter(r => r.us > r.them).length, tone = hitTone(w, rows.length);
      reasons.push({ tone: mine ? tone : tone === 'up' ? 'down' : tone === 'down' ? 'up' : 'flat', label: t.abbr, text: `ha ganado ${w} de sus últimos ${rows.length}; ${avg}`, counts: false });
    } else reasons.push({ tone: hitTone(won(g), g.length), label: t.abbr, text: `habría salido en ${won(g.slice(0, 5))} de sus últimos ${Math.min(5, g.length)} y en ${won(g)} de ${g.length}; ${avg}`, counts: true });
  }
  if (type === 'total' || type === 'team_total') {
    const P0 = projectGame(L, game.away.id, game.home.id, period, game.date, undefined, game.neutral);
    if (P0) {
      const statusOf = (id: string, roster: string | null | undefined) => (game.league === 'nba' ? d.injuries.find(x => x.playerId === id)?.status : null) || roster;
      const outs = { away: teamOuts(d.away, game.away.id, P0.a, game.date, statusOf), home: teamOuts(d.home, game.home.id, P0.b, game.date, statusOf) };
      const P = withOuts(P0, outs.away, outs.home), mu = P[type === 'total' ? 'total' : sides[0]].mu, gap = mu - line;
      reasons.unshift({ tone: toneOf(gap * dir, 1), label: 'Proyección', text: `Sharpex espera ${dec(mu)} puntos y la línea es ${fmtLine(line)}`, counts: true });
      for (const s of sides) if (outs[s].outs.length) reasons.push({ tone: outs[s].shift ? toneOf(outs[s].shift * dir) : 'flat', label: 'Bajas', text: `${game[s].abbr} sin ${outsText(outs[s])}${outs[s].shift ? `: ${dec(Math.abs(outs[s].shift))} puntos ${outs[s].shift < 0 ? 'menos' : 'más'}` : ''}`, counts: !!outs[s].shift });
    }
    if (type === 'team_total') {
      const opp = game[sides[0] === 'home' ? 'away' : 'home'], def = period === 'game' ? defence(L, opp.id, game.date) : null;
      if (def) reasons.push({ tone: Math.abs(def.them - def.avg) < 2 ? 'flat' : toneOf((def.them - def.avg) * dir), label: 'Rival', text: `${opp.abbr} encaja ${dec(def.them)} por partido; la media de la liga es ${dec(def.avg)}`, counts: true });
    }
  }
  return forms.length ? { forms, reasons } : null;
}
export const basketWhy = (game: BasketGame, key: string, out: string, d: BasketWhyData): Why | null => (key.startsWith('player|') ? basketPlayer(game, key, out, d) : basketTeams(game, key, out, d));

// ---------- fútbol ----------
// Remates y faltas de un jugador, con los mismos datos que la pestaña «Remates y faltas»
export function footballPlayerWhy(data: FootballProps | undefined, key: string, selection: string): Why | null {
  const title = key.split('|')[1] ?? '', n = Number(/\d+/.exec(title)?.[0]), cfg = PROP_STATS.find(s => label(s.winamax(n)) === label(title));
  if (!cfg || !n) return null;
  for (const team of data?.teams ?? []) for (const pl of team.players) {
    if (!samePerson(pl.name, selection)) continue;
    const val = (g: typeof pl.games[number]) => Number(g[cfg.at]) || 0;
    const show = (g: typeof pl.games[number]): LastGame => ({ v: String(val(g)), ok: val(g) >= n, title: `${day(g[0])}, contra ${g[1]}: ${val(g)} en ${g[2]} min` });
    const all = pl.games.map(show), last = all.slice(0, 5), ten = all.slice(0, 10), m = pl.p[cfg.value], reasons: Reason[] = [];
    if (!all.length) return null;
    reasons.push({ tone: hitTone(won(ten), ten.length), label: 'Forma', text: `habría salido en ${won(last)} de sus últimos ${last.length} y en ${won(ten)} de ${ten.length}; de media, ${dec(mean(pl.games.slice(0, 10).map(val)))} ${cfg.what}`, counts: true });
    const st = streakOf(ten);
    if (st) reasons.push(st);
    if (m) reasons.push({ tone: toneOf(m.mu - (n - 0.5), 0.15), label: 'Proyección', text: `Sharpex espera ${dec(m.mu)} ${cfg.what} si juega, y hacen falta ${n}`, counts: true });
    const min = mean(pl.games.slice(0, 5).map(g => g[2]));
    const role = pl.lineup === 'starter' ? 'titular confirmado' : pl.lineup === 'bench' ? 'empieza en el banquillo' : m ? `juega el ${Math.round(m.q * 100)} % de los partidos` : 'sin alineación todavía';
    reasons.push({ tone: pl.lineup === 'starter' ? 'up' : pl.lineup === 'bench' ? 'down' : 'flat', label: 'Minutos', text: `${role}; ${Math.round(min)} de media en los últimos 5 que ha jugado`, counts: true });
    const opp = data!.teams.find(t => t !== team);
    const met = opp ? pl.games.filter(g => label(g[1]) === label(opp.name)) : [];
    if (met.length) reasons.push({ tone: hitTone(met.filter(g => val(g) >= n).length, met.length), label: 'Rival', text: `contra ${opp!.name} habría salido en ${met.filter(g => val(g) >= n).length} de ${met.length}`, counts: false });
    return { forms: [{ name: '', games: last }], reasons };
  }
  return null;
}

const goalsOf = (g: FootballPastGame): [number, number] | null => {
  const m = /^(\d+)-(\d+)/.exec(g.score); // los goles suyos, delante (pastGame del servidor)
  return m ? [Number(m[1]), Number(m[2])] : null;
};
// Mercados de goles y resultado del partido entero, con los últimos partidos de los dos equipos
export function footballTeamWhy(d: FootballDetail | undefined, key: string, out: string): Why | null {
  const [type, per, who, raw] = key.split('|'), line = Number(raw);
  if (!d || per !== '0' || !['moneyline', 'double', 'dnb', 'total', 'team_total', 'btts'].includes(type)) return null;
  const forms: Form[] = [], reasons: Reason[] = [], result = ['moneyline', 'double', 'dnb'].includes(type);
  for (const s of ['a', 'b'] as const) {
    if (type === 'team_total' && who !== s) continue;
    const t = s === 'a' ? d.match.home : d.match.away;
    const rows = (d.form[t.id] ?? []).flatMap(g => { const x = goalsOf(g); return x ? [{ g, us: x[0], them: x[1] }] : []; }).slice(0, 5);
    if (!rows.length) continue;
    const okOf = (us: number, them: number): boolean | null => {
      if (type === 'total' || type === 'team_total') { const v = type === 'total' ? us + them : us; return v === line ? null : (v > line) === (out === 'over'); }
      if (type === 'btts') return (us > 0 && them > 0) === (out === 'yes');
      return us === them ? null : us > them; // en los de resultado, cómo le fue a ese equipo
    };
    const games = rows.map(r => ({ v: `${r.us}-${r.them}`, ok: okOf(r.us, r.them), title: `${day(r.g.date)}, ${r.g.home ? 'contra' : 'en casa de'} ${r.g.opponent.name}: ${r.us}-${r.them}` }));
    forms.push({ name: t.name, games, ...(result ? { won: true } : {}) });
    const goals = `marca ${dec(mean(rows.map(r => r.us)))} y encaja ${dec(mean(rows.map(r => r.them)))} por partido`;
    if (result) {
      const w = rows.filter(r => r.us > r.them).length, e = rows.filter(r => r.us === r.them).length;
      // Con «empate» no se sabe si ayuda; si la selección incluye a este equipo, sus victorias van a favor
      const mine = out === 'x' || out === '12' ? 0 : out === s || out === (s === 'a' ? '1x' : 'x2') ? 1 : -1, tone = hitTone(w, rows.length);
      reasons.push({ tone: !mine || tone === 'flat' ? 'flat' : (tone === 'up') === (mine > 0) ? 'up' : 'down', label: t.name, text: `${many(w, 'victoria')}, ${many(e, 'empate')} y ${many(rows.length - w - e, 'derrota')} en los últimos ${rows.length}; ${goals}`, counts: true });
    } else reasons.push({ tone: hitTone(won(games), games.length), label: t.name, text: `habría salido en ${won(games)} de sus últimos ${games.length}; ${goals}`, counts: true });
  }
  const h2h = [...new Map(d.h2h.map(g => [g.id, g])).values()].flatMap(g => { const x = goalsOf(g); return x ? [x] : []; }).slice(0, 5);
  if ((type === 'total' || type === 'btts') && h2h.length >= 2) {
    const n = h2h.filter(([x, y]) => (type === 'total' ? (x + y > line) === (out === 'over') : (x > 0 && y > 0) === (out === 'yes'))).length;
    reasons.push({ tone: hitTone(n, h2h.length), label: 'Cara a cara', text: `habría salido en ${n} de sus últimos ${h2h.length} entre ellos`, counts: false });
  }
  return forms.length ? { forms, reasons } : null;
}

// ---------- MMA ----------
const METHOD: Record<string, string> = { ko: 'KO', sub: 'sumisión', dec: 'decisión', other: 'otra vía' };
export function mmaWhy(cards: { a?: MmaFighterCard; b?: MmaFighterCard }, key: string, out: string): Why | null {
  const [type, , , raw] = key.split('|'), line = Number(raw);
  if (!['moneyline', 'method', 'distance', 'total_rounds'].includes(type)) return null;
  const long = type === 'distance' || type === 'total_rounds', forms: Form[] = [], reasons: Reason[] = [];
  for (const s of ['a', 'b'] as const) {
    const c = cards[s], h = (c?.history ?? []).filter(x => x.result !== 'N').slice(0, 5);
    if (!c || !h.length) continue;
    forms.push({ name: c.name, won: true, games: h.map(x => ({ v: x.result, ok: x.result === 'E' ? null : x.result === 'G', title: `${day(x.date)}, contra ${x.opponent.name}: ${x.result === 'G' ? 'ganó' : x.result === 'P' ? 'perdió' : 'empató'}${x.method ? ` por ${METHOD[x.method]}` : ''}${x.round ? `, asalto ${x.round}` : ''}` })) });
    const w = h.filter(x => x.result === 'G').length, k = h.filter(x => x.method === 'dec').length;
    // El asalto en que acabó: el combate pasa de 2,5 si llega a la mitad del tercero, y eso no se sabe sólo con el asalto
    if (long) {
      const yes = type === 'distance' ? out === 'yes' : line >= 2 ? out === 'over' : null, t = hitTone(k, h.length);
      reasons.push({ tone: yes == null || t === 'flat' ? 'flat' : (t === 'up') === yes ? 'up' : 'down', label: c.name, text: `${k} de sus últimos ${h.length} combates llegaron a la decisión`, counts: true });
    } else {
      const t = hitTone(w, h.length);
      reasons.push({ tone: t === 'flat' ? 'flat' : (t === 'up') === (out === s) ? 'up' : 'down', label: c.name, text: `ha ganado ${w} de sus últimos ${h.length}; balance ${c.record || 'sin datos'}`, counts: true });
    }
    if (c.rating) reasons.push({ tone: 'flat', label: 'Nivel', text: `${c.name}: ${Math.round(c.rating.elo)} puntos Elo en ${c.rating.fights} combates`, counts: true });
  }
  return forms.length ? { forms, reasons } : null;
}

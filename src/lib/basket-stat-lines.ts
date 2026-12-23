// Líneas de baloncesto sin cuota leída, sólo con el modelo, para el plan de un partido (match-plan.ts): los escalones de las casas («10 o
// más puntos», los de bet365) de quien juega y los puntos de los equipos alrededor de lo que se proyecta. Es el mismo cálculo que las
// recomendaciones (playerContexts, scanLine, projectGame): últimos partidos, minutos, casa o fuera, contra ese rival, descanso, vuelta de
// baja y los minutos que gana sin los que faltan. La racha se enseña pero no sube la probabilidad: medido, no la mejora
// (docs/specs/08-baloncesto.md). Puro: pruebas en basket-stat-lines.test.ts
import { outsText, teamOuts, withOuts } from './basket-absences';
import { injuryEs } from './basket-labels';
import { BASKET_MARKETS, fmtLine, scanLine, type BasketMarket } from './basket-model';
import { GROUP_OF, playerContexts, whyPrefix, type BasketPick } from './basket-picks';
import { analyzePoints, projectGame, type PointKind } from './basket-teams';
import { TICKET_BOOK } from './ticket-odds';
import type { BasketGame, BasketInjury, BasketLeagueGames, BasketTeamLogs } from './types';

// Los escalones que tiene bet365, como los ve quien apuesta. Sin robos, tapones ni pérdidas: es lo que peor calibra el modelo
const FIVES = [10, 15, 20, 25, 30, 35, 40, 45, 50];
export const STEPS: Partial<Record<BasketMarket, number[]>> = {
  pts: [5, ...FIVES], reb: [3, 5, 7, 10, 13, 15, 17], ast: [3, 5, 7, 10, 13, 15], fg3m: [1, 2, 3, 4, 5], pra: FIVES, pr: FIVES, pa: FIVES, ra: [5, ...FIVES.slice(0, 4)]
};
const MIN_PLAYED = 5, MIN_MINUTES = 18, MIN_P = 0.35, MAX_P = 0.9;
const dec = (v: number) => v.toFixed(1).replace('.', ',');
const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;

export type StatPick = BasketPick & { note: string };
export interface StatData { away?: BasketTeamLogs; home?: BasketTeamLogs; league?: BasketLeagueGames; injuries: BasketInjury[] }

export function statLines(game: BasketGame, d: StatData): StatPick[] {
  const out: StatPick[] = [];
  const base = { kind: 'player' as const, game, period: null, pointKind: null, book: TICKET_BOOK, price: 0, pMarket: null, ev: 0, why: '' };
  for (const side of ['away', 'home'] as const) {
    const data = d[side];
    if (!data) continue;
    const rival = game[side === 'home' ? 'away' : 'home'].abbr;
    for (const { p, team, injury, shift, ctx } of playerContexts(game, side, data, d.injuries)) {
      // El primer partido tras una baja de la temporada pasada: juegan mucho menos de lo proyectado
      if (ctx.debut) continue;
      for (const [k, steps] of Object.entries(STEPS) as [BasketMarket, number[]][]) {
        const { label, f } = BASKET_MARKETS[k];
        for (const n of steps) {
          const line = n - 0.5, r = scanLine(p.games, k, line, 'over', ctx);
          if (!r || r.season.n < MIN_PLAYED || r.projMin < MIN_MINUTES) break;
          if (r.p > MAX_P) continue;
          if (r.p < MIN_P) break; // los siguientes escalones, menos aún
          const met = p.games.filter(g => g.type !== 'pre' && g.opp === rival).slice(0, 5);
          out.push({
            ...base, id: `${game.id}:${p.id}:${k}:${line}:over`, group: GROUP_OF[k], side: 'over', line, title: `${surname(p.name)}: ${n} o más ${label.toLowerCase()}`, market: `${label} · ${p.name}`,
            selection: `Más de ${line}`, who: { id: p.id, name: p.name, headshot: p.headshot, teamId: team.id }, marketKey: k, p: r.p, pModel: r.p, fair: 1 / r.p, rel: r.rel, injury,
            note: [`${whyPrefix(ctx, shift, k)}proyecta ${dec(r.mu)} en ${Math.round(r.projMin)} min`, `${r.last10.won} de sus últimos ${r.last10.n} (${r.last5.won} de ${r.last5.n})`,
              met.length ? `contra ${rival}, ${met.filter(g => f(g) > line).length} de ${met.length}` : '', injury ? injuryEs(injury) : ''].filter(Boolean).join(' · ')
          });
        }
      }
    }
  }
  const P0 = d.league ? projectGame(d.league, game.away.id, game.home.id, 'game', game.date, undefined, game.neutral) : null;
  if (P0) {
    const statusOf = (id: string, roster: string | null | undefined) => (game.league === 'nba' ? d.injuries.find(x => x.playerId === id)?.status : null) || roster;
    const outs = d.away || d.home ? { away: teamOuts(d.away, game.away.id, P0.a, game.date, statusOf), home: teamOuts(d.home, game.home.id, P0.b, game.date, statusOf) } : undefined;
    const P = outs ? withOuts(P0, outs.away, outs.home) : P0;
    // En los puntos de un equipo, sólo sus bajas: son las que cambian la proyección
    const missing = (kind: PointKind) => outs ? (['away', 'home'] as const).filter(s => (kind === 'total' || kind === s) && outs[s].outs.length).map(s => `${game[s].abbr} sin ${outsText(outs[s], 2)}`).join(' · ') : '';
    for (const kind of ['total', 'away', 'home'] as PointKind[]) {
      const name = kind === 'total' ? 'Total' : game[kind].abbr, mid = Math.floor(P[kind].mu) + 0.5;
      for (const step of kind === 'total' ? [-12, -6, 0, 6, 12] : [-8, -4, 0, 4, 8]) {
        const line = mid + step, A = analyzePoints(P, kind, line, {}, outs);
        for (const side of ['over', 'under'] as const) {
          const p = side === 'over' ? A.pOver : A.pUnder, word = side === 'over' ? 'Más' : 'Menos';
          if (p < MIN_P || p > MAX_P) continue;
          out.push({
            ...base, kind: 'team', id: `${game.id}:game:${kind}:${line}:${side}`, group: 'team', side, line, title: `${name}, ${word.toLowerCase()} de ${fmtLine(line)} puntos`, market: kind === 'total' ? 'Total de puntos' : `Puntos de ${name}`,
            selection: `${word} de ${line}`, who: null, marketKey: null, period: 'game', pointKind: kind, p, pModel: p, fair: 1 / p, rel: A.rel, injury: null, note: [`proyecta ${dec(A.mu)}`, missing(kind)].filter(Boolean).join(' · ')
          });
        }
      }
    }
  }
  return out;
}

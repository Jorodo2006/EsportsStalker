// Resumen del partido: en qué se diferencian los dos equipos, los puntos esperados frente a las casas, su temporada y quién falta
import { cn, decimal } from '@/lib/format';
import { injuryDetailEs, injuryEs } from '@/lib/basket-labels';
import { teamLabel } from '@/lib/basket-list';
import { keyRows } from '@/lib/basket-match';
import { mainLine, pointLines, type PointKind } from '@/lib/basket-teams';
import { useBasketWeights } from '@/lib/basket-weights';
import { useIntro } from '@/lib/stats-intro';
import type { BasketGame, BasketInjury, BasketStanding, BasketTeamInfo, MatchOdds } from '@/lib/types';
import { badInjury } from '@/lib/basket-names';
import { useProjection } from '@/components/BasketPoints';
import { restText, useRest } from '@/components/BasketContext';
import { PickAvatar } from '@/components/PickParts';
import { Loading } from '@/components/ui';
import { Rise } from '@/views/football/stats/shared';
import { teamTint } from '@/lib/basket-colors';
import { Card, Duels, LogoTile, Versus, twoCols, type Colors } from './parts';

export interface Teams { away?: BasketTeamInfo; home?: BasketTeamInfo; loading: boolean }

export function Summary({ game, colors, teams, odds, injuries }: { game: BasketGame; colors: Colors; teams: Teams; odds?: MatchOdds; injuries: BasketInjury[] }) {
  const play = useIntro(`bk:${game.id}:claves`), { away, home } = teams, pre = game.state === 'pre';
  const rows = away && home ? keyRows(away, home) : [];
  return (
    <div className="flex flex-col gap-3">
      {pre && <RestStrip game={game} />}
      <div className={twoCols}>
        <Card play={play} title="Las claves" sub="Medias por partido esta temporada">
          {rows.length ? <><Versus game={game} /><Duels rows={rows} colors={colors} /></> : teams.loading ? <Loading /> : <Nothing>No hay medias de estos equipos ahora mismo.</Nothing>}
        </Card>
        {pre && <Expected game={game} colors={colors} odds={odds} play={play} />}
        {(teams.loading || !!away?.standing || !!home?.standing) && (
          <Card play={play} title="Temporada">
            {teams.loading ? <Loading /> : <div className="flex flex-col gap-3">
              <Season game={game} side="away" stand={away?.standing} color={colors.a.bar} />
              <Season game={game} side="home" stand={home?.standing} color={colors.b.bar} />
            </div>}
          </Card>
        )}
        {game.state !== 'post' && <Absences game={game} colors={colors} teams={teams} injuries={injuries} play={play} />}
      </div>
    </div>
  );
}
export const Nothing = ({ children }: { children: React.ReactNode }) => <p className="py-2 text-sm text-zinc-400">{children}</p>;

// Descanso de los dos equipos antes del partido: un B2B o un 3 en 4 cambia totales y hándicaps
function RestStrip({ game }: { game: BasketGame }) {
  const r = useRest(game).data;
  if (!r?.home || !r.away) return null;
  const side = (abbr: string, x: NonNullable<typeof r.home>, home: boolean) => {
    const t = restText(x, home);
    return <span><span className="font-semibold text-zinc-200">{abbr}</span> <span className={t.tone === 'bad' ? 'text-rose-300' : 'text-zinc-400'}>{t.text.charAt(0).toLowerCase() + t.text.slice(1)}</span></span>;
  };
  return <div className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-[13px]"><span className="text-zinc-400">Antes del partido</span>{side(game.away.abbr, r.away, false)}{side(game.home.abbr, r.home, true)}</div>;
}

// La proyección con el margen en el que cae el 80 % de las veces y la línea principal de las casas. Es la misma de la vista Puntos
function Expected({ game, colors, odds, play }: { game: BasketGame; colors: Colors; odds?: MatchOdds; play: boolean }) {
  useBasketWeights();
  const { P, isLoading } = useProjection(game, 'game');
  const row = (kind: PointKind, color: string) => {
    const { mu, sd } = P![kind], lo = mu - 1.2816 * sd, hi = mu + 1.2816 * sd, line = mainLine(pointLines(odds, kind, 'game'))?.line ?? null;
    const from = Math.min(lo - 0.3 * sd, line ?? lo), to = Math.max(hi + 0.3 * sd, line ?? hi), at = (v: number) => `${(((v - from) / (to - from)) * 100).toFixed(1)}%`;
    const team = kind === 'total' ? null : game[kind], name = team ? teamLabel(game, team) : 'Total';
    return (
      <div key={kind} role="img" aria-label={`${name}: ${decimal(mu, 1)} puntos, entre ${decimal(lo, 0)} y ${decimal(hi, 0)}${line != null ? `; las casas, ${decimal(line, 1)}` : ''}`} className="grid grid-cols-[44px_minmax(0,1fr)_76px] items-center gap-x-3 py-2">
        {team ? <LogoTile team={team} className="h-10 w-10" /> : <span className="text-[15px] font-semibold text-zinc-200">Total</span>}
        <div className="relative h-[34px]">
          <div className="absolute inset-x-0 inset-y-[11px] rounded-md bg-zinc-800" />
          <div className="st-sweep absolute inset-y-[11px] rounded-md opacity-50" style={{ left: at(lo), width: `${((hi - lo) / (to - from)) * 100}%`, background: color, animationDelay: '.2s' }} />
          {line != null && <div className="absolute inset-y-0.5 -ml-px w-[3px] bg-white" style={{ left: at(line) }} />}
          <div className="absolute top-2 -ml-[9px]" style={{ left: at(mu) }}><div className="st-pop h-[18px] w-[18px] rounded-full ring-[3px] ring-surface" style={{ background: color, animationDelay: '.9s' }} /></div>
        </div>
        <div className="text-right text-[26px] font-bold leading-none text-zinc-50 tnum"><Rise value={mu} digits={1} delay={0.2} /></div>
        <div className="col-start-2 flex justify-between text-[13px] text-zinc-400 tnum"><span>{decimal(lo, 0)}</span>{line != null && <span>Casas {decimal(line, 1)}</span>}<span>{decimal(hi, 0)}</span></div>
      </div>
    );
  };
  return (
    <Card play={play} title="Puntos esperados">
      {isLoading ? <Loading label="Cargando los partidos de la temporada…" /> : !P ? <Nothing>No hay partidos suficientes de estos equipos para calcularlo.</Nothing> : <>
        {row('total', 'var(--acc-500)')}{row('away', colors.a.bar)}{row('home', colors.b.bar)}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-zinc-300">
          <span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full bg-zinc-300" />Nuestra proyección</span>
          <span className="flex items-center gap-2"><span className="h-2.5 w-5 rounded-sm bg-zinc-500" />Donde cae 8 de cada 10 veces</span>
          {(['total', 'away', 'home'] as const).some(k => pointLines(odds, k, 'game').length) && <span className="flex items-center gap-2"><span className="h-4 w-[3px] bg-white" />Línea de las casas</span>}
        </div>
      </>}
    </Card>
  );
}

// Un cuadro por partido: llenos los ganados, con borde los perdidos
function Season({ game, side, stand: s, color }: { game: BasketGame; side: 'away' | 'home'; stand?: BasketStanding | null; color: string }) {
  const n = s ? s.w + s.l : 0;
  return (
    <div className="-mx-3 grid grid-cols-[56px_minmax(0,1fr)] items-center gap-3.5 rounded-xl p-3 sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-[18px]" style={teamTint(color, '60%')}>
      <LogoTile team={game[side]} className="h-14 w-14 rounded-xl sm:h-[72px] sm:w-[72px]" />
      {!s ? <Nothing>Sin clasificación de {teamLabel(game, game[side])}.</Nothing> : (
        <div className="min-w-0">
          {n > 0 && <div role="img" aria-label={`${s.w} ganados y ${s.l} perdidos`} className={cn('flex', n > 45 ? 'gap-px' : 'gap-0.5')}>
            {Array.from({ length: n }, (_, i) => <div key={i} className="st-up h-[34px] min-w-0 flex-1 rounded-[2px]" style={{ animationDelay: `${(0.3 + i * 0.02).toFixed(2)}s`, ...(i < s.w ? { background: color } : { boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 50%, transparent)` }) }} />)}
          </div>}
          <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-sm text-zinc-300 tnum">
            <span className="font-semibold text-zinc-100">{s.w}-{s.l}</span>{s.home && <span>En casa {s.home}</span>}{s.road && <span>Fuera {s.road}</span>}{s.last && <span>Últimos 10: {s.last}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function Absences({ game, colors, teams, injuries, play }: { game: BasketGame; colors: Colors; teams: Teams; injuries: BasketInjury[]; play: boolean }) {
  const outsOf = (side: 'away' | 'home') => {
    const roster = teams[side]?.roster ?? [], photo = (id: string | null, name: string) => roster.find(p => p.id === id || p.name === name)?.headshot;
    // En la NBA manda el parte de ESPN (con lo que dice la prensa); en las demás, el de la plantilla
    const list = game.league === 'nba' ? injuries.filter(i => i.teamId === game[side].id).map(i => ({ id: i.playerId, name: i.name, status: i.status, detail: i.detail }))
      : roster.filter(p => p.injury).map(p => ({ id: p.id as string | null, name: p.name, status: p.injury!, detail: p.injuryDetail }));
    return list.map(p => ({ ...p, photo: photo(p.id, p.name) })).sort((x, y) => Number(badInjury(y.status)) - Number(badInjury(x.status)));
  };
  const list = (['away', 'home'] as const).map(side => ({ side, outs: outsOf(side) }));
  if (!teams.loading && game.league !== 'nba' && !list.some(l => l.outs.length)) return (
    <Card play={play} title="Bajas y dudas"><Nothing>No nos consta ninguna. En esta liga no siempre se publican: mira también las noticias.</Nothing></Card>
  );
  return (
    <Card play={play} title="Bajas y dudas">
      <div className="flex flex-col gap-3">
        {list.map(({ side, outs }) => (
          <div key={side} className="-mx-3 flex items-start gap-3.5 rounded-xl p-3" style={teamTint(colors[side === 'away' ? 'a' : 'b'].bar, '60%')}>
            <LogoTile team={game[side]} className="h-10 w-10" />
            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
              {!outs.length && <span className="py-2 text-sm text-zinc-400">Ninguna conocida</span>}
              {outs.map(p => (
                <span key={p.name} title={injuryDetailEs(p.detail) || undefined} className={cn('flex min-w-0 items-center gap-2 rounded-lg py-1 pl-1 pr-3 text-sm font-medium', badInjury(p.status) ? 'bg-[#4a1f22] text-[#ffb3ae]' : 'bg-[#46351a] text-[#ffd28a]')}>
                  <PickAvatar sm photo={p.photo} name={p.name} /><span className="min-w-0 [overflow-wrap:anywhere]">{p.name}, {injuryEs(p.status).toLowerCase()}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

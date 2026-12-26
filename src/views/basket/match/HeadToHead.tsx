// H2H y «cuántas veces se cumple»: los últimos 10 de cada equipo y los cara a cara contra las líneas que dan ahora las casas. A = visitante,
// B = local. Los partidos son los de la liga de esta temporada y la anterior, los mismos de los puntos de los equipos
import { cn, pct } from '@/lib/format';
import { teamLabel } from '@/lib/basket-list';
import { useIntro } from '@/lib/stats-intro';
import type { BasketGame, MatchOdds } from '@/lib/types';
import { useLeagueGames } from '@/components/BasketPoints';
import { basketMarkets, basketTrendData, type TrendGame, type TrendMarket } from '@/components/Trends';
import { ErrorBox, Loading } from '@/components/ui';
import { Series, useBox } from './GameStats';
import { Card, LogoTile, Versus, type Colors } from './parts';
import { Nothing } from './Summary';

const day = (d: string) => new Date(d).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });

// Un cuadro por partido, del más antiguo al último: lleno si se cumplió
function Squares({ list, m, color, name }: { list: TrendGame[]; m: TrendMarket; color: string; name: string }) {
  const res = list.map(g => ({ g, ok: m.test(g) })).filter((x): x is { g: TrendGame; ok: boolean } => x.ok != null).reverse(), n = res.filter(x => x.ok).length;
  if (!res.length) return <div className="flex flex-1 basis-[230px] items-center justify-end text-xl font-bold text-zinc-500" aria-label={`${name}: sin partidos`}>–</div>;
  return (
    <div role="img" aria-label={`${name}: ${n} de ${res.length}`} className="flex flex-1 basis-[230px] items-center gap-3">
      <div className="flex flex-1 gap-[3px]">{res.map(({ g, ok }, i) => <span key={g.id} title={`${day(g.date)} ${g.vs}: ${g.a}-${g.b}`} className={cn('st-pop h-[22px] min-w-0 flex-1 rounded-[3px]', !ok && 'bg-zinc-800')} style={{ animationDelay: `${(0.2 + i * 0.04).toFixed(2)}s`, ...(ok ? { background: color } : {}) }} />)}</div>
      <span className="w-14 text-right text-xl font-bold text-zinc-50 tnum">{n}/{res.length}</span>
    </div>
  );
}

export function HeadToHead({ game, odds, colors }: { game: BasketGame; odds?: MatchOdds; colors: Colors }) {
  const q = useLeagueGames(game.league), box = useBox(game), play = useIntro(`bk:${game.id}:h2h`);
  if (q.isLoading) return <Loading label="Cargando los partidos de la liga…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const { away: A, home: B } = game, a = teamLabel(game, A), b = teamLabel(game, B);
  const { h2h, lastA, lastB } = basketTrendData(game, q.data!), markets = basketMarkets(odds, a, b, [...lastA, ...lastB]);
  const wins = h2h.filter(g => g.a > g.b).length;
  return (
    <div className="flex flex-col gap-4">
      <Card play={play} title="Cuántas veces se cumple" sub="En los últimos partidos de cada equipo, el más reciente a la derecha">
        <Versus game={game} />
        <div className="divide-y divide-zinc-800">
          {markets.map(m => {
            const hh = h2h.map(m.test).filter((v): v is boolean => v != null);
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-x-7 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-[200px]">
                  <div className="text-[15px] font-medium text-zinc-100">{m.label}</div>
                  <div className="text-[13px] text-zinc-400 tnum">{[m.prob != null && `Las casas, ${pct(m.prob)}`, hh.length > 0 && `cara a cara, ${hh.filter(Boolean).length}/${hh.length}`].filter(Boolean).join('; ')}</div>
                </div>
                <Squares list={lastA} m={m} color={colors.a.bar} name={a} /><Squares list={lastB} m={m} color={colors.b.bar} name={b} />
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] leading-5 text-zinc-400">
          En los partidos de cada equipo, el otro lado es su rival de ese día: «Gana {b}» en los de {a} es que {a} perdió. Son pocos partidos: orienta, no decide.
          {!odds?.markets.length && ' Todavía no hay cuotas de este partido: las líneas son las habituales de los dos equipos.'}
        </p>
      </Card>
      <Card play={play} title="Cara a cara" aside={h2h.length ? <span className="text-sm font-semibold text-zinc-300 tnum">{a} {wins}, {b} {h2h.length - wins}</span> : undefined}>
        {!h2h.length ? <Nothing>No se han enfrentado en los partidos que tenemos.</Nothing> : (
          <div className="divide-y divide-zinc-800">
            {h2h.map(g => (
              <div key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-[15px] tnum">
                <span className="w-[72px] text-sm text-zinc-400">{day(g.date)}</span>
                <span className="flex items-center gap-2"><LogoTile team={A} className="h-7 w-7 rounded-md" /><b className={g.a > g.b ? 'text-zinc-50' : 'font-medium text-zinc-400'}>{g.a}</b><span className="text-zinc-500">-</span><b className={g.b > g.a ? 'text-zinc-50' : 'font-medium text-zinc-400'}>{g.b}</b><LogoTile team={B} className="h-7 w-7 rounded-md" /></span>
                <span className="ml-auto text-sm text-zinc-400">{g.vs}, {g.a + g.b} puntos</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      {!!box.data?.series.length && <Series series={box.data.series} />}
    </div>
  );
}

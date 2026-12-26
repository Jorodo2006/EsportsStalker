// «Remates y faltas → Equipos y partido»: córners, remates, a puerta, faltas y tarjetas de cada equipo y del partido. Arriba, los picks;
// debajo, por estadística, lo que hace y lo que concede cada uno, contra quién más y contra quién menos, lo que se espera y todas las
// líneas con su cuota (o la que escriba el usuario). Las cuentas son del servidor (server/services/football/team-lines.js)
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '@/lib/app-context';
import { cn, odd } from '@/lib/format';
import { parseOdds, valueOf } from '@/lib/football-props';
import { TEAM_STATS, lineHasValue, linesOf, picksOf, teamPredictions } from '@/lib/football-teams';
import { oddsMeta } from '@/lib/odds-live';
import { targetOfFootball } from '@/lib/odds-targets';
import { footballFace, modeloOf } from '@/lib/plan-sources';
import { logPredictions } from '@/lib/predictions';
import type { FootballMatch, FootballTeamGame, FootballTeamLine, FootballTeamProfile, FootballTeamStat, FootballTeamStatBoard, TennisPick } from '@/lib/types';
import { Empty, ErrorBox, Input, Loading, Tabs } from './ui';
import { Panel, TvTabs } from './viz';
import { madridDay } from './FootballPicks';
import { PickAvatar, PickNums, PickOdd, p0, signed } from './PickParts';

const d1 = (v: number | null | undefined) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const shortOf = (t: { short?: string; name: string }) => t.short || t.name;

function Pick({ m, l, onAdd }: { m: FootballMatch; l: FootballTeamLine; onAdd: (l: FootballTeamLine) => void }) {
  const team = l.side === 'a' ? m.home : l.side === 'b' ? m.away : null, good = lineHasValue(l);
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {team ? <PickAvatar logo={team.logo} /> : <PickAvatar pair={[m.home.logo, m.away.logo]} />}
        <div className="min-w-0">
          <div className="text-[14px] font-semibold leading-[18px] text-zinc-50">{l.title}</div>
          <div className="mt-0.5 text-xs leading-4 text-zinc-400">{l.why}.</div>
          <div className="mt-0.5 text-[11px] text-zinc-500 tnum">Modelo {p0(l.pModel)} · casa {p0(l.pMarket ?? 0)} · fiabilidad {l.rel?.score}{good ? '' : ' · le falta cuota para tener valor'}</div>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2.5"><PickNums p={l.p} ev={l.ev ?? 0} good={good} /><PickOdd price={l.price!} book={l.book} fair={l.fair} onAdd={() => onAdd(l)} /></div>
    </li>
  );
}

// Los últimos partidos de un equipo: lo suyo y, entre paréntesis, lo que le hicieron
function Games({ label, games, conceded }: { label: string; games: FootballTeamGame[]; conceded?: boolean }) {
  return (
    <div>
      <div className="mb-1 text-[11px] text-zinc-500">{label}</div>
      <ul className="flex flex-col gap-1">
        {games.map(g => (
          <li key={g.date + g.name} className="flex items-center gap-2 text-xs text-zinc-300">
            <span className="w-5 shrink-0 text-right font-semibold text-zinc-50 tnum">{conceded ? g.c : g.f}</span>
            <span className="min-w-0 flex-1 truncate">{g.home ? 'en casa con' : 'fuera con'} {g.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Compare({ m, s }: { m: FootballMatch; s: FootballTeamStatBoard }) {
  const A = s.prof.a, B = s.prof.b;
  const rows: { label: string; hint?: string; v: (p: FootballTeamProfile) => number | null }[] = [
    { label: 'Hace por partido', v: p => p.f }, { label: 'Le hacen', v: p => p.c },
    { label: 'Hace en su campo / fuera', hint: 'El local en casa y el visitante fuera', v: p => p.venue.f }, { label: 'Le hacen en su campo / fuera', hint: 'El local en casa y el visitante fuera', v: p => p.venue.c },
    { label: 'Hace a los que más conceden', hint: 'La mitad de sus rivales que más conceden de media', v: p => p.split.f?.high ?? null }, { label: 'Hace a los que menos conceden', hint: 'La mitad de sus rivales que menos conceden de media', v: p => p.split.f?.low ?? null },
    { label: 'Le hacen los que más hacen', hint: 'La mitad de sus rivales que más hacen de media', v: p => p.split.c?.high ?? null }, { label: 'Le hacen los que menos hacen', hint: 'La mitad de sus rivales que menos hacen de media', v: p => p.split.c?.low ?? null }
  ];
  const cell = (v: number | null, better: boolean) => <span className={cn('tnum', better ? 'font-semibold text-zinc-50' : 'text-zinc-300')}>{d1(v)}</span>;
  return (
    <div className="border-b border-white/10">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3 text-center">
        {(['a', 'b'] as const).map((k, i) => {
          const t = k === 'a' ? m.home : m.away;
          return (
            <div key={k} className={cn('min-w-0', i === 1 && 'order-3')}>
              <div className="truncate text-xs text-zinc-400">{shortOf(t)}</div>
              <div className="font-score text-2xl font-bold text-zinc-50 tnum">{d1(s[k])}</div>
            </div>
          );
        })}
        <div className="order-2"><div className="text-xs text-zinc-400">Se esperan</div><div className="font-score text-2xl font-bold text-[var(--tv-mark)] tnum">{d1(s.a + s.b)}</div><div className="text-[11px] text-zinc-500 tnum">lo normal, {d1(2 * s.avg)}</div></div>
      </div>
      <ul className="divide-y divide-white/5 border-t border-white/10 text-[13px]">
        {rows.map(r => {
          const a = r.v(A), b = r.v(B);
          return (
            <li key={r.label} title={r.hint} className="grid grid-cols-[48px_1fr_48px] items-center px-4 py-1.5 text-center">
              {cell(a, a != null && b != null && a > b)}<span className="text-xs text-zinc-400">{r.label}</span>{cell(b, a != null && b != null && b > a)}
            </li>
          );
        })}
      </ul>
      <details className="border-t border-white/10">
        <summary className="cursor-pointer px-4 py-2 text-xs text-zinc-400 hover:text-zinc-100">Partido a partido: los últimos y contra quién más y menos</summary>
        <div className="grid gap-5 px-4 pb-4 pt-1 sm:grid-cols-2">
          {([[m.home, A], [m.away, B]] as const).map(([t, p]) => (
            <div key={t.id} className="flex flex-col gap-3">
              <div className="text-[13px] font-semibold text-zinc-100">{shortOf(t)}</div>
              <Games label={`${s.name} que hizo en los últimos 5`} games={p.last} />
              <Games label="Los que más le hicieron" games={p.topC} conceded />
              <Games label="Los que menos le hicieron" games={p.lowC} conceded />
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

function Line({ l, typed, setTyped, onAdd, onBet }: { l: FootballTeamLine; typed: string; setTyped: (v: string) => void; onAdd: (l: FootballTeamLine) => void; onBet: (l: FootballTeamLine, price: number) => void }) {
  const mine = parseOdds(typed), v = mine ? valueOf(l.p, mine) : l.ev != null ? { ev: l.ev, verdict: lineHasValue(l) ? 'value' : 'fair' } : null;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
      <div className="min-w-0 flex-1 basis-[110px]">
        <div className="text-[14px] font-semibold text-zinc-50">{l.dir === 'over' ? 'Más' : 'Menos'} de {d1(l.line)}</div>
        <div className="text-[11px] text-zinc-500 tnum">{l.pMarket == null ? 'sólo el modelo' : `modelo ${p0(l.pModel)}, casa ${p0(l.pMarket)}`}</div>
      </div>
      <div className="w-[62px] text-right"><div className="font-score text-[17px] font-bold leading-5 text-zinc-50 tnum">{p0(l.p)}</div><div className="text-[11px] text-zinc-500 tnum">justa {odd(l.fair)}</div></div>
      <div className="flex w-full items-center justify-end gap-2.5 sm:w-auto">
        <span className={cn('w-14 text-right text-xs font-semibold tnum', !v ? 'text-zinc-500' : v.verdict === 'value' ? 'text-emerald-400' : v.ev < 0 ? 'text-zinc-500' : 'text-zinc-200')} title="Valor esperado por euro con esta probabilidad y esta cuota">{v ? signed(v.ev) : ''}</span>
        <Input aria-label={`Tu cuota: ${l.title}`} inputMode="decimal" placeholder="Tu cuota" value={typed} onChange={e => setTyped(e.target.value)} className="h-9 w-24 text-center font-semibold tnum" />
        {mine ? <button type="button" onClick={() => onBet(l, mine)} className="h-10 w-[76px] shrink-0 cursor-pointer rounded-lg bg-zinc-800 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700">Apuntar</button>
          : l.price ? <PickOdd price={l.price} book={l.book} fair={l.fair} onAdd={() => onAdd(l)} /> : <span className="w-[76px] shrink-0 text-center text-[11px] text-zinc-500">sin cuota</span>}
      </div>
    </li>
  );
}

export function FootballTeamLines({ m }: { m: FootballMatch }) {
  const { addToSlip, openBet } = useApp();
  const [stat, setStat] = useState<FootballTeamStat>('corners');
  const [side, setSide] = useState<'all' | 'a' | 'b'>('all');
  const [dir, setDir] = useState<'over' | 'under'>('over');
  const [typed, setTyped] = useState<Record<string, string>>({});
  const target = targetOfFootball(m).match;
  const q = useQuery({ queryKey: ['football', 'teams', m.id], queryFn: () => window.api.football.teamLines(madridDay(m.date), m.id), staleTime: 60e3, meta: oddsMeta(target) });
  useEffect(() => { if (q.data?.ready) logPredictions(teamPredictions(m, q.data), { alert: false }); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isLoading) return <Loading label="Comparando a los dos equipos…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data!;
  if (!d.ready) return <Empty>{d.reason === 'nomodel' ? 'En esta competición no hay modelo de equipos (sólo en las de hombres y la A-League).' : d.reason === 'started' ? 'El partido ya ha empezado.' : d.reason === 'finished' ? 'El partido ya ha terminado.' : 'Todavía no hay bastantes partidos de los dos equipos esta temporada.'}</Empty>;
  const event = `${m.home.name} - ${m.away.name}`;
  const refOf = (l: FootballTeamLine) => ({ sport: 'football' as const, match: m.id, key: l.key, out: l.dir, start: m.date });
  // El ref lleva la clave que entiende la resolución; live, la de la casa, que es con la que el cupón vuelve a mirar la cuota
  const add = (l: FootballTeamLine) => addToSlip({
    sport: 'football', league: m.leagueName, event, market: l.market, selection: l.selection, bookmaker: l.book, odds: l.price!, status: 'pending',
    ref: { ...refOf(l), modelo: modeloOf(l as unknown as TennisPick, event, footballFace(m, l as unknown as TennisPick)) }, ...(l.src ? { live: { match: target, key: l.src.key, out: l.src.out } } : {})
  });
  const bet = (l: FootballTeamLine, price: number) => openBet({ sport: 'football', league: m.leagueName, event, market: l.market, selection: l.selection, odds: price, ref: refOf(l) });
  const picks = picksOf(d), valued = picks.filter(lineHasValue).length, odds = d.stats.some(s => s.lines.some(l => l.price));
  const s = d.stats.find(x => x.stat === stat) ?? d.stats[0], lines = linesOf(d, s.stat, side === 'all' ? null : side, dir);
  return (
    <div className="flex flex-col gap-3">
      <Panel title="Picks de equipos y del partido" aside={valued ? `${valued} con valor` : undefined}>
        {!picks.length ? <div className="p-4"><Empty>{odds ? 'Ninguna línea compensa: las casas pagan menos de lo que dicen las estadísticas. Abajo están todas.' : 'Todavía no hemos leído cuotas de estas líneas. Abajo, lo que espera el modelo: escribe la cuota que ves en tu casa.'}</Empty></div> : <>
          {!valued && <p className="border-b border-white/10 px-4 py-2 text-xs text-zinc-300">Ninguna llega a tener valor con las cuotas de ahora. Éstas son en las que las estadísticas ven más que la casa.</p>}
          <ul className="divide-y divide-white/10">{picks.map(l => <Pick key={l.id} m={m} l={l} onAdd={add} />)}</ul>
        </>}
      </Panel>
      <Panel title="Comparación y líneas" aside={`${s.games} partidos o más de cada uno`}>
        <div className="border-b border-white/10 px-4 py-3"><TvTabs value={s.stat} onChange={setStat} items={TEAM_STATS.filter(t => d.stats.some(x => x.stat === t.value))} /></div>
        <Compare m={m} s={s} />
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3">
          <Tabs value={side} onChange={setSide} items={[{ value: 'all' as const, label: 'Partido' }, { value: 'a' as const, label: shortOf(m.home) }, { value: 'b' as const, label: shortOf(m.away) }]} />
          <Tabs value={dir} onChange={setDir} items={[{ value: 'over' as const, label: 'Más de' }, { value: 'under' as const, label: 'Menos de' }]} />
        </div>
        <ul className="divide-y divide-white/10">{lines.map(l => <Line key={l.id} l={l} typed={typed[l.id] ?? ''} setTyped={v => setTyped(t => ({ ...t, [l.id]: v }))} onAdd={add} onBet={bet} />)}</ul>
        <p className="border-t border-white/10 px-4 py-2 text-[11px] leading-5 text-zinc-500">
          Lo esperado sale de lo que hace y concede cada equipo esta temporada, contando contra quién ha jugado, el campo y el nivel de los dos. La probabilidad mezcla eso con lo
          que dice la casa, que pesa más. {s.stat === 'cards' ? 'Las tarjetas dependen mucho del árbitro, que no tenemos: por eso nunca salen «con valor». ' : ''}Todavía no sabemos si gana a las casas: Sharpex guarda estas líneas para medirlo.
        </p>
      </Panel>
    </div>
  );
}

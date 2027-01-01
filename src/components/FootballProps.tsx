// «Jugadores: remates y faltas» de la ficha del partido de fútbol: los más propensos a rematar, rematar a puerta, hacer y recibir
// faltas, con lo que hicieron en sus últimos 5, 10, 15 o 20 partidos y la probabilidad del modelo (server/services/football/props.js).
// Aunque las casas no tengan la línea: el usuario escribe la cuota que le dan y sale el valor. Todas las líneas se registran para medir
// el modelo (Acierto del modelo). La lógica, en src/lib/football-props.ts
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Flame, Plus } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { cn, odd } from '@/lib/format';
import { PROP_STATS, PROP_WINDOWS, lineFor, linesOf, parseOdds, propPredictions, propRows, streaks, valueOf, type PropRow } from '@/lib/football-props';
import { logPredictions } from '@/lib/predictions';
import type { FootballMatch, FootballPropStat } from '@/lib/types';
import { Badge, Empty, ErrorBox, Input, Loading, Tabs } from './ui';
import { Panel, TvTabs } from './viz';
import { memberOnly } from './MemberOnly';
import { madridDay } from './FootballPicks';
import { PickAvatar, p0, signed } from './PickParts';
import { useFootballPhotos } from './Faces';
import { FootballTeamLines } from './FootballTeamLines';

const PAGE = 12;
const POS: Record<string, string> = { F: 'Delantero', M: 'Centrocampista', D: 'Defensa', G: 'Portero' };
const PREFS = 'football-props';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch { return {}; } };
const d1 = (v: number) => v.toFixed(1).replace('.', ',');

function Lineup({ row }: { row: PropRow }) {
  if (row.player.lineup === 'starter') return <Badge tone="success">Titular</Badge>;
  if (row.player.lineup === 'bench') return <Badge tone="neutral">Suplente</Badge>;
  return null;
}

// Los 5 últimos partidos, casilla a casilla: verde si llegó a la línea
function LastFive({ last }: { last: PropRow['last'] }) {
  return (
    <span className="inline-flex gap-1" aria-label={`Últimos partidos: ${last.map(x => x.v).join(', ')}`}>
      {last.map((x, i) => <span key={i} className={cn('grid h-6 w-6 place-items-center rounded text-[11px] font-semibold tnum', x.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-zinc-800 text-zinc-400')}>{x.v}</span>)}
    </span>
  );
}

function Row({ row, photo, stat, n, typed, setTyped, onBet }: { row: PropRow; photo?: string; stat: FootballPropStat; n: number; typed: string; setTyped: (v: string) => void; onBet: (r: PropRow, price: number | null, book: string) => void }) {
  const cfg = PROP_STATS.find(s => s.value === stat)!;
  const price = parseOdds(typed) ?? row.odds?.price ?? null;
  const v = price ? valueOf(row.p, price) : null;
  const rate = row.played ? row.hits / row.played : 0;
  return (
    <li className="flex flex-col gap-2 px-4 py-3 lg:grid lg:grid-cols-[minmax(0,1fr)_84px_150px_80px_292px] lg:items-center lg:gap-4">
      <div className="flex min-w-0 items-start gap-2.5">
        <PickAvatar photo={photo} name={row.player.name} badge={row.team.logo || undefined} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-semibold text-zinc-50">{row.player.name}</span>
            <Lineup row={row} />
          </div>
          <div className="text-xs text-zinc-500">{POS[row.player.pos] ?? ''} · {stat === 'saves' ? `se esperan ${d1(row.player.p.saves!.mu)} paradas si juega` : `${Math.round(row.player.min)} min por partido`}</div>
          {row.streak != null && (
            <div className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-300"><Flame size={12} className="shrink-0" />Posible recomendación: en racha, {row.streak}+ {cfg.what} en sus 5 últimos</div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-4 pl-[50px] lg:contents">
        <div className="lg:text-right">
          <div className={cn('text-[13px] font-semibold tnum', rate >= 0.7 ? 'text-emerald-400' : rate <= 0.3 ? 'text-rose-300' : 'text-zinc-100')}>{row.hits} de {row.played}</div>
          <div className="text-[11px] text-zinc-500 tnum">media {d1(row.avg)}</div>
        </div>
        <div className="lg:text-right"><LastFive last={row.last} /></div>
        <div className="ml-auto text-right lg:ml-0" title="Probabilidad del modelo de hacerlo en este partido, contando la de no jugar">
          <div className="font-score text-[17px] font-bold leading-5 text-zinc-50 tnum">{p0(row.p)}</div>
          <div className="text-[11px] text-zinc-500 tnum">justa {odd(row.fair)}</div>
        </div>
      </div>
      <div className="flex items-center gap-2 pl-[32px] lg:justify-end lg:pl-0">
        <Input aria-label={`Cuota de ${row.player.name}`} inputMode="decimal" placeholder={row.odds ? odd(row.odds.price) : 'Tu cuota'} value={typed} onChange={e => setTyped(e.target.value)} className="h-9 w-24 text-center font-semibold lg:h-8" />
        <span className="min-w-[74px] text-xs" title="Valor esperado por euro con la probabilidad del modelo">
          {v ? <span className={cn('font-semibold tnum', v.verdict === 'value' ? 'text-emerald-400' : v.verdict === 'fair' ? 'text-zinc-200' : 'text-rose-300')}>{signed(v.ev)}<span className="block text-[10px] font-normal text-zinc-500">{v.verdict === 'value' ? 'con valor' : v.verdict === 'fair' ? 'justa' : 'sin valor'}{!parseOdds(typed) && row.odds ? ` · ${row.odds.book}` : ''}</span></span>
            : <span className="text-zinc-500">{row.odds ? '' : 'pon la cuota'}</span>}
        </span>
        <button type="button" onClick={() => onBet(row, price, !parseOdds(typed) && row.odds ? row.odds.book : '')} title="Apuntar esta apuesta" aria-label={`Apuntar ${row.player.name}: ${n} o más ${cfg.what}`}
          className="ml-auto flex h-9 cursor-pointer items-center gap-1 rounded-md bg-zinc-800 px-2.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 lg:ml-0 lg:h-8">
          <Plus size={13} />Apuntar
        </button>
      </div>
    </li>
  );
}

// La pestaña: los equipos y el partido (FootballTeamLines) o los jugadores. Se recuerda lo elegido
const KIND = 'football-props-kind';
function FootballPropsInner({ m }: { m: FootballMatch }) {
  const [kind, setKind] = useState<'teams' | 'players'>(() => { try { return localStorage.getItem(KIND) === 'players' ? 'players' : 'teams'; } catch { return 'teams'; } });
  const pick = (v: 'teams' | 'players') => { setKind(v); try { localStorage.setItem(KIND, v); } catch { /* sin almacenamiento */ } };
  return (
    <div className="flex flex-col gap-3">
      <Tabs value={kind} onChange={pick} items={[{ value: 'teams' as const, label: 'Equipos y partido' }, { value: 'players' as const, label: 'Jugadores' }]} />
      {kind === 'teams' ? <FootballTeamLines m={m} /> : <PlayerProps m={m} />}
    </div>
  );
}

function PlayerProps({ m }: { m: FootballMatch }) {
  const { openBet } = useApp();
  const date = madridDay(m.date); // el día de la lista (hora de España), como las recomendaciones
  const prefs = useMemo(loadPrefs, []);
  const [stat, setStat] = useState<FootballPropStat>(PROP_STATS.some(s => s.value === prefs.stat) ? prefs.stat : 'shots');
  const [n, setN] = useState<number>(linesOf(stat).includes(prefs.n) ? prefs.n : lineFor(stat, 1));
  const [win, setWin] = useState<number>(PROP_WINDOWS.includes(prefs.win) ? prefs.win : 10);
  const [side, setSide] = useState<'all' | 'home' | 'away'>('all');
  const [shown, setShown] = useState(PAGE);
  const [typed, setTypedAll] = useState<Record<string, string>>({});
  useEffect(() => { try { localStorage.setItem(PREFS, JSON.stringify({ stat, n, win })); } catch { /* sin almacenamiento */ } }, [stat, n, win]);
  const q = useQuery({ queryKey: ['football', 'players', m.id], queryFn: () => window.api.football.players(date, m.id), staleTime: 5 * 60e3 });
  // Todas las líneas del modelo se registran para medir si acierta lo que dice (las de Winamax, con su cuota)
  useEffect(() => { if (q.data?.ready) logPredictions(propPredictions(m, q.data), { alert: false }); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => propRows(q.data, stat, n, win, side), [q.data, stat, n, win, side]);
  const hot = useMemo(() => streaks(q.data), [q.data]);
  // Las fotos de los que se ven (la lista y los que van en racha), en lote
  const photoOf = useFootballPhotos([...rows.slice(0, shown), ...hot.slice(0, 6)].map(r => ({ id: r.player.id, name: r.player.name, team: r.team.name })));
  if (q.isLoading) return <Loading label="Mirando los últimos partidos de los dos equipos…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data!;
  if (!d.ready) return <Empty>{d.reason === 'nomodel' ? 'En esta competición no hay modelo de jugadores (sólo en las de hombres y la A-League).' : d.reason === 'started' ? 'El partido ya ha empezado.' : d.reason === 'finished' ? 'El partido ya ha terminado.' : 'Todavía no hay partidos suficientes de estos equipos para calcularlo.'}</Empty>;
  const cfg = PROP_STATS.find(s => s.value === stat)!;
  const keyOf = (r: PropRow) => `${r.player.key}|${stat}|${n}`;
  const bet = (r: PropRow, price: number | null, book: string) => {
    const title = cfg.winamax(n);
    openBet({
      sport: 'football', league: m.leagueName, event: `${m.home.name} - ${m.away.name}`, market: title, selection: r.player.name, odds: price ?? undefined, bookmaker: book || undefined,
      ref: { sport: 'football', match: m.id, start: m.date, key: `wmx|${title}|`, out: 'yes' },
      // Con casa, la cuota es la que hemos leído; sin ella, la que ha escrito el usuario
      ...(book ? { quote: { sport: 'football' as const, match: m.id, start: m.date, book } } : {})
    });
  };
  const confirmed = d.teams.filter(t => t.confirmed).map(t => t.name);
  return (
    <div className="flex flex-col gap-3">
      {!!hot.length && (
        <Panel title="Posibles recomendaciones: en racha" aside={hot.length}>
          <ul className="divide-y divide-white/10">
            {hot.slice(0, 6).map(h => {
              const s = PROP_STATS.find(x => x.value === h.stat)!;
              return (
                <li key={`${h.player.key}|${h.stat}`}>
                  <button type="button" onClick={() => { setStat(h.stat); setN(h.n); setSide('all'); setShown(PAGE); }} className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left transition hover:bg-white/[.04]">
                    <PickAvatar photo={photoOf(h.player)} name={h.player.name} badge={h.team.logo || undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-zinc-100">{h.player.name}: {h.n} o más {s.what}</span>
                      <span className="block text-xs text-zinc-500">Lo hizo en sus 5 últimos partidos{h.player.lineup === 'starter' ? ' · titular hoy' : h.player.lineup === 'bench' ? ' · suplente hoy' : ''}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-score text-[15px] font-bold text-zinc-50 tnum">{p0(h.p)}</span>
                      <span className="block text-[10px] text-zinc-500">Sharpex</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-white/10 px-4 py-2 text-[11px] text-zinc-500">Una racha no es una garantía: compárala con la probabilidad de Sharpex, que mira sus últimos 10 partidos y los minutos que juega.</p>
        </Panel>
      )}

      <Panel title="Jugadores: remates, faltas y paradas" aside={confirmed.length ? `alineación confirmada: ${confirmed.join(', ')}` : 'sin alineaciones todavía'}>
        <div className="flex flex-col gap-2.5 border-b border-white/10 px-4 py-3">
          <TvTabs value={stat} onChange={v => { setN(lineFor(v, n, stat)); setStat(v); setShown(PAGE); }} items={PROP_STATS.map(s => ({ value: s.value, label: s.label }))} />
          <div className="flex flex-wrap items-center gap-2">
            <Tabs value={String(n)} onChange={v => setN(Number(v))} items={linesOf(stat).map(x => ({ value: String(x), label: stat === 'saves' ? `${x}+` : `${x} o más` }))} />
            <span className="flex items-center gap-2"><span className="text-xs text-zinc-500 sm:hidden">Últimos</span><Tabs value={String(win)} onChange={v => setWin(Number(v))} items={PROP_WINDOWS.map(x => ({ value: String(x), label: <><span className="sm:hidden">{x}</span><span className="hidden sm:inline">Últimos {x}</span></> }))} /></span>
            <Tabs value={side} onChange={v => { setSide(v); setShown(PAGE); }} items={[{ value: 'all' as const, label: 'Los dos' }, { value: 'home' as const, label: m.home.short || m.home.name }, { value: 'away' as const, label: m.away.short || m.away.name }]} />
          </div>
          <p className="text-[11px] text-zinc-500">
            {n} o más {cfg.what}, del más probable al menos según Sharpex. «{win === 5 ? 'Últimos 5' : `Últimos ${win}`}» cuenta los partidos que jugó (de todas las competiciones de su equipo).
            Escribe la cuota que te da tu casa y sale el valor.
          </p>
        </div>
        <div className="hidden grid-cols-[minmax(0,1fr)_84px_150px_80px_292px] gap-4 border-b border-white/10 px-4 py-2 text-[11px] text-zinc-500 lg:grid">
          <span>Jugador</span><span className="text-right">Cumplió</span><span className="text-right">Últimos 5</span><span className="text-right">Sharpex</span><span className="text-right">Tu cuota y valor</span>
        </div>
        {!rows.length ? <div className="p-4"><Empty>Nadie con datos para esta línea.</Empty></div> : (
          <ul className="divide-y divide-white/10">
            {rows.slice(0, shown).map(r => <Row key={keyOf(r)} row={r} photo={photoOf(r.player)} stat={stat} n={n} typed={typed[keyOf(r)] ?? ''} setTyped={v => setTypedAll(t => ({ ...t, [keyOf(r)]: v }))} onBet={bet} />)}
          </ul>
        )}
        {rows.length > shown && <button type="button" onClick={() => setShown(rows.length)} className="w-full cursor-pointer border-t border-white/10 py-2 text-xs text-zinc-400 hover:text-zinc-100">Ver los {rows.length}</button>}
        <p className="border-t border-white/10 px-4 py-2 text-[11px] leading-5 text-zinc-500">
          {stat === 'saves'
            ? 'La probabilidad es la del modelo solo: lo que el rival suele tirar a puerta y lo que le tiran a su equipo esta temporada, sin mezclar con la casa.'
            : 'La probabilidad es la del modelo solo (sus últimos 10 partidos, los minutos que juega y lo normal de su posición), sin mezclar con la casa, que aquí no hay.'} Cuenta que puede no jugar: con la alineación confirmada, el titular juega seguro y el que no está convocado no sale. Con pocos partidos, un
          «5 de 5» puede ser suerte. Sharpex guarda estas líneas y mide si acierta lo que dice (Acierto del modelo).
        </p>
      </Panel>
    </div>
  );
}

export const FootballProps = memberOnly(FootballPropsInner, 'los córners, remates, faltas y tarjetas');

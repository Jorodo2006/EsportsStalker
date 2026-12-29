// Plan de un partido de fútbol: lo que hace y concede cada equipo, que es de donde salen los planes (TeamsPanel), y el montador de
// combinadas (Builder): cualquier línea del partido, con cuota o sin ella, y la probabilidad de que salgan todas. Lo puro, en lib/match-plan.ts
import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { cn, decEs, odd, pct } from '@/lib/format';
import { joinLegs, pickable, type MatchCombo, type PlanGame, type PlanRead } from '@/lib/match-plan';
import type { PlanPick } from '@/lib/plan';
import type { FootballPlanProfile, FootballPlanTeams } from '@/lib/types';
import { PickAvatar } from './PickParts';
import { Quote } from './MatchPlanQuote';
import { Button, Select } from './ui';
import { Panel } from './viz';

const n1 = (v: number | null | undefined) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const shortOf = (t: PlanGame['home']) => t.short || t.name;

export function TeamsPanel({ m, teams, goals, reads }: { m: PlanGame; teams: FootballPlanTeams; goals: [number, number] | null; reads: PlanRead[] }) {
  const g = teams.goals;
  const rows = [...(g ? [{ name: 'Goles', avg: 2 * g.avg, a: goals?.[0] ?? null, b: goals?.[1] ?? null, prof: g.prof }] : []), ...teams.stats.map(s => ({ name: s.name, avg: 2 * s.avg, a: s.a, b: s.b, prof: s.prof }))];
  if (!rows.length) return null;
  const cell = (p: FootballPlanProfile) => <td className="px-1.5 py-2 text-center text-zinc-300"><b className="font-semibold text-zinc-50">{n1(p.f)}</b> / {n1(p.c)}</td>;
  return (
    <Panel title="Cómo llegan los dos equipos" aside="medias por partido, esta temporada">
      {reads.length > 0 && <ul className="flex list-disc flex-col gap-1 border-b border-white/10 py-3 pl-8 pr-4 text-[13px] text-zinc-200 marker:text-zinc-500">{reads.slice(0, 4).map(r => <li key={r.stat}>{r.text}.</li>)}</ul>}
      <table className="w-full table-fixed text-[13px] tnum">
        <thead className="text-xs text-zinc-400">
          <tr className="border-b border-white/10">
            <th scope="col" className="w-[27%] px-3 py-2 text-left font-normal sm:px-4"><span className="sr-only">Estadística</span></th>
            <th scope="col" className="px-1.5 py-2 font-normal"><span className="block truncate text-zinc-200">{shortOf(m.home)}</span>hace / le hacen</th>
            <th scope="col" className="px-1.5 py-2 font-normal"><span className="block truncate text-zinc-200">{shortOf(m.away)}</span>hace / le hacen</th>
            <th scope="col" className="px-1.5 py-2 font-normal"><span className="block text-zinc-200">Se esperan</span>lo normal</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map(r => (
            <tr key={r.name}>
              <th scope="row" className="px-3 py-2 text-left font-normal text-zinc-300 sm:px-4">{r.name}</th>
              {cell(r.prof.a)}{cell(r.prof.b)}
              <td className="px-1.5 py-2 text-center text-zinc-400" title={r.a != null ? `${shortOf(m.home)} ${n1(r.a)}, ${shortOf(m.away)} ${n1(r.b)}` : undefined}><b className="font-semibold text-zinc-50">{n1(r.a == null || r.b == null ? null : r.a + r.b)}</b> / {n1(r.avg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-white/10 px-4 py-2 text-[11px] text-zinc-500">Lo que se espera cuenta lo que hace cada uno, lo que concede el otro, contra quién ha jugado y quién juega en casa. En las tarjetas no se cuenta el árbitro.</p>
    </Panel>
  );
}

// ---------- Monta la tuya ----------
const typeOf = (l: PlanPick) => l.ref!.key.split('|')[0].replace(/^team_/, '');
const WHAT: { value: string; label: string; types: string[] }[] = [
  { value: 'corners', label: 'Córners', types: ['corners'] }, { value: 'cards', label: 'Tarjetas', types: ['cards'] }, { value: 'goals', label: 'Goles', types: ['total'] },
  { value: 'result', label: 'Resultado y ambos marcan', types: ['moneyline', 'double', 'dnb', 'spread', 'btts'] }, { value: 'shots', label: 'Remates', types: ['shots'] }, { value: 'sot', label: 'Remates a puerta', types: ['sot'] },
  { value: 'fouls', label: 'Faltas', types: ['fouls'] }, { value: 'players', label: 'Jugadores', types: ['wmx'] }
];
const lineOf = (l: PlanPick) => Number(l.ref!.key.split('|')[3] || 0);

export function Builder({ m, pool, ids, onIds, playersLoading, onPlayers }: { m: PlanGame; pool: PlanPick[]; ids: string[]; onIds: (ids: string[]) => void; playersLoading: boolean; onPlayers: () => void }) {
  const [what, setWhat] = useState('corners');
  const [who, setWho] = useState<'' | 'a' | 'b'>('');
  const [line, setLine] = useState('');
  const ready = useMemo(() => pool.filter(pickable), [pool]);
  const legs = useMemo(() => ids.map(id => ready.find(l => l.id === id)).filter((l): l is PlanPick => !!l), [ids, ready]);
  const result = what === 'result', side = what === 'players' ? who || 'a' : who;
  const options = useMemo(() => {
    const types = WHAT.find(w => w.value === what)!.types;
    const list = ready.filter(l => types.includes(typeOf(l)) && (result || (l.side ?? '') === side));
    return result || what === 'players' ? list : list.sort((a, b) => Number(a.ref!.out === 'under') - Number(b.ref!.out === 'under') || lineOf(a) - lineOf(b));
  }, [ready, what, result, side]);
  // De entrada, la que está más cerca de salir la mitad de las veces: es la línea normal de ese mercado
  const pick = options.find(l => l.id === line) ?? [...options].sort((a, b) => Math.abs(a.p - 0.5) - Math.abs(b.p - 0.5))[0];
  const j = useMemo(() => (legs.length ? joinLegs(legs, pool) : null), [legs, pool]);
  const combo: MatchCombo | null = j && !j.clash && legs.length > 1 ? { legs, p: j.p, range: j.range, need: j.need } : null;
  return (
    <Panel title="Monta la tuya" aside="con cuota o sin ella">
      <div className="flex flex-col gap-3 p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.2fr_1fr_1.4fr_auto] sm:items-end">
          <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-400">Qué
            <Select value={what} onChange={e => { setWhat(e.target.value); setLine(''); if (e.target.value === 'players') onPlayers(); }}>{WHAT.map(w => <option key={w.value} value={w.value}>{w.label}</option>)}</Select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-400">De quién
            <Select value={result ? '' : side} disabled={result} onChange={e => { setWho(e.target.value as '' | 'a' | 'b'); setLine(''); }}>
              {what !== 'players' && <option value="">Los dos</option>}<option value="a">{shortOf(m.home)}</option><option value="b">{shortOf(m.away)}</option>
            </Select>
          </label>
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-xs text-zinc-400 sm:col-span-1">Línea y lo que sale sola
            <Select value={pick?.id ?? ''} disabled={!pick} onChange={e => setLine(e.target.value)}>
              {!pick && <option value="">{what === 'players' && playersLoading ? 'Mirando sus partidos…' : 'No hay líneas'}</option>}
              {options.map(l => <option key={l.id} value={l.id}>{decEs(result || what === 'players' ? l.title : l.selection || l.title)} · {pct(l.p)}</option>)}
            </Select>
          </label>
          <Button className="col-span-2 sm:col-span-1" disabled={!pick || ids.includes(pick.id) || legs.length >= 8} onClick={() => pick && onIds([...legs.map(l => l.id), pick.id])}><Plus size={14} />Añadir</Button>
        </div>
        {!legs.length ? <p className="text-[13px] text-zinc-400">Añade lo que quieras (por ejemplo, más de 9,5 córners y más de 3,5 tarjetas) y sale la probabilidad de que pase todo a la vez.</p> : <>
          <ul className="flex flex-col divide-y divide-white/10 border-y border-white/10">
            {legs.map(l => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <PickAvatar sm {...l.face} />
                <span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm font-medium text-zinc-50">{decEs(l.title)}</span>{l.note && <span className="block text-[11px] text-zinc-400">{l.note}</span>}</span>
                <span className="shrink-0 text-sm text-zinc-300 tnum">{pct(l.p)}</span>
                <button type="button" onClick={() => onIds(ids.filter(x => x !== l.id))} aria-label={`Quitar ${decEs(l.title)}`} className="-mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 hover:text-zinc-50"><X size={15} /></button>
              </li>
            ))}
          </ul>
          <div aria-live="polite">
            {j!.clash ? <p className="text-[13px] text-amber-300">Esas selecciones no pueden salir a la vez.</p> : legs.length > 1 && (
              <div className="flex flex-wrap items-end gap-x-5 gap-y-1">
                <p className="text-[13px] text-zinc-300">Sale todo <span className="font-score text-2xl font-bold text-zinc-50 tnum">{pct(j!.p)}</span> de las veces</p>
                <p className="text-xs text-zinc-400 tnum">entre {pct(j!.range[0])} y {pct(j!.range[1])} · cuota justa {odd(1 / j!.p)}{Math.abs(j!.p - j!.product) >= 0.01 && <> · multiplicando saldría {pct(j!.product)}, pero van ligadas</>}</p>
              </div>
            )}
          </div>
          {combo && <Quote c={combo} label="tu combinada" />}
          <button type="button" onClick={() => onIds([])} className={cn('self-start text-xs text-zinc-400 underline underline-offset-2 hover:text-zinc-100', legs.length < 2 && 'hidden')}>Vaciar</button>
        </>}
      </div>
    </Panel>
  );
}

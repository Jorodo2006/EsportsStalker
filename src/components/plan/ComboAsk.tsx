// «Valorar una combinada»: lo que falta para valorarla se pregunta, de una en una. La cuota total, de qué partido es una selección, qué
// mercado es y, si el modelo no lo calcula, cuánto paga ella sola en la casa. Las respuestas del partido y del mercado se guardan
// (server/services/bets/learn.js): la próxima captura que diga lo mismo ya se lee sola
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { decEs, fmtDate, fmtTime } from '@/lib/format';
import type { ComboLegDraft } from '@/lib/combo-check';
import type { ComboTaught, Sport } from '@/lib/types';
import { Button, Field, Input, Select } from '@/components/ui';
import { oddOf } from './ComboEdit';

export type Question =
  | { kind: 'total' }
  | { kind: 'match' | 'market' | 'price'; i: number; text: string; sub?: string; near?: string | null; match?: string | null; sport?: Sport };

const SPORT: Partial<Record<Sport, string>> = { football: 'Fútbol', basket: 'Baloncesto', tennis: 'Tenis', mma: 'MMA' };

export function ComboAsk({ q, left, onTotal, onLeg, onPrice, onRemove }: {
  q: Question; left: number;
  onTotal: (v: number) => void; onLeg: (i: number, l: Partial<ComboLegDraft>, r: ComboTaught) => void; onPrice: (i: number, v: number) => void; onRemove?: (i: number) => void;
}) {
  const qc = useQueryClient();
  const help = useQuery({ queryKey: ['admin', 'combos', 'help'], queryFn: () => window.api.admin.comboHelp(), staleTime: 5 * 60_000, enabled: q.kind === 'match' || q.kind === 'market' });
  const [sport, setSport] = useState<Sport | ''>('');
  const [value, setValue] = useState('');
  const [written, setWritten] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    if (q.kind === 'total' || q.kind === 'price') {
      const v = oddOf(value);
      if (!v) { setError('Escribe una cuota, por ejemplo 2,55.'); return; }
      if (q.kind === 'total') onTotal(v); else onPrice(q.i, v);
      return;
    }
    const match = q.kind === 'match' ? value : q.match;
    if (!match) { setError('Elige el partido.'); return; }
    if (q.kind === 'market' && !value && !written.trim()) { setError('Elige qué es o escríbela.'); return; }
    setBusy(true);
    try {
      const r = await window.api.admin.comboTeach({ text: q.text, sub: q.sub, near: q.near, match, ...(q.kind === 'market' ? written.trim() ? { written: written.trim() } : { means: value } : {}) });
      if (r.learned.length) qc.invalidateQueries({ queryKey: ['admin', 'combos', 'learned'] });
      onLeg(q.i, { sport: r.sport, event: r.event, league: r.league, ...(r.ref ? { market: r.market ?? '', selection: r.selection, ref: r.ref } : {}) }, r);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const said = q.kind === 'total' ? '' : `«${decEs(q.text)}»${q.sub ? ` (${q.sub})` : ''}`;
  const title = q.kind === 'total' ? '¿Qué cuota total te da la casa?' : q.kind === 'match' ? `¿De qué partido es ${said}?` : q.kind === 'market' ? `No entiendo ${said}. ¿Qué es?` : `El modelo no calcula ${said}. ¿Cuánto paga ella sola en tu casa?`;
  const games = (help.data?.games ?? []).filter(g => !sport || g.sport === sport);
  return (
    <form className="flex flex-col gap-3 rounded-[10px] border border-zinc-700 bg-zinc-900/60 px-3.5 py-3" onSubmit={e => { e.preventDefault(); save(); }} aria-label="Falta un dato">
      <div>
        <p className="text-sm font-medium text-zinc-50">{title}</p>
        <p className="text-xs text-zinc-500">
          {left > 1 ? `Faltan ${left} datos para valorarla. ` : ''}
          {q.kind === 'match' ? `${q.near ? `En la captura pone «${q.near}». ` : ''}Me lo guardo para la próxima.` : q.kind === 'market' ? 'Me lo guardo: la próxima vez que salga, con otro jugador o equipo, ya la leo sola.'
            : q.kind === 'price' ? 'Con esa cuota sale la probabilidad que le da la casa. No dice si hay valor en ella, pero deja valorar el resto.' : 'No se ha podido leer en la captura.'}
        </p>
      </div>
      {q.kind === 'match' && (
        <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
          <Field label="Deporte"><Select value={sport} onChange={e => { setSport(e.target.value as Sport); setValue(''); }}><option value="">Todos</option>{(Object.keys(SPORT) as Sport[]).map(s => <option key={s} value={s}>{SPORT[s]}</option>)}</Select></Field>
          <Field label="Partido"><Select value={value} onChange={e => setValue(e.target.value)}><option value="" disabled>{help.isLoading ? 'Cargando partidos…' : games.length ? 'Elige el partido' : 'No hay partidos próximos'}</option>{games.map(g => <option key={`${g.sport}:${g.id}`} value={g.id}>{`${g.event} · ${fmtDate(g.start)} ${fmtTime(g.start)}`}</option>)}</Select></Field>
        </div>
      )}
      {q.kind === 'market' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Es…"><Select value={value} onChange={e => { setValue(e.target.value); setWritten(''); }}><option value="" disabled>{help.isLoading ? 'Cargando…' : 'Elige qué es'}</option>{(q.sport && help.data?.meanings[q.sport] || []).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}<option value="none">No está aquí: el modelo no la calcula</option></Select></Field>
          <Field label="…o escríbela tú"><Input value={written} onChange={e => { setWritten(e.target.value); setValue(''); }} placeholder={q.sport === 'basket' ? 'Doncic - 25+ puntos' : 'Lautaro: 2+ remates · Lazio - Más de 4,5 córners'} /></Field>
        </div>
      )}
      {(q.kind === 'total' || q.kind === 'price') && <Input className="w-28" inputMode="decimal" aria-label={q.kind === 'total' ? 'Cuota total' : 'Cuota de la selección sola'} placeholder={q.kind === 'total' ? '2,55' : '1,60'} value={value} onChange={e => setValue(e.target.value)} />}
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</Button>
        {q.kind !== 'total' && onRemove && <Button type="button" size="sm" variant="ghost" onClick={() => onRemove(q.i)}>No es una selección</Button>}
      </div>
    </form>
  );
}

// Lo que ha aprendido, para quitar lo que se enseñó mal
export function ComboLearned() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'combos', 'learned'], queryFn: () => window.api.admin.comboLearned(), staleTime: 60_000 });
  const [error, setError] = useState('');
  const list = q.data ?? [];
  if (!list.length) return null;
  const drop = async (id: number) => { setError(''); try { await window.api.admin.comboForget(id); qc.invalidateQueries({ queryKey: ['admin', 'combos', 'learned'] }); } catch (e) { setError((e as Error).message); } };
  return (
    <details className="border-t border-zinc-800 pt-3">
      <summary className="cursor-pointer text-fila font-semibold text-zinc-200">Lo que ha aprendido a leer ({list.length})</summary>
      <ul className="mt-2 divide-y divide-zinc-800/70 rounded-[10px] border border-zinc-800">
        {list.map(l => (
          <li key={l.id} className="flex items-center gap-3 px-3.5 py-2 text-fila">
            <span className="min-w-0 flex-1 text-zinc-300"><span className="break-words">«{l.says.replace(/\{j\}/g, '[jugador]').replace(/\{e\}/g, '[equipo]').replace(/\{n\}/g, '[número]').replace(/\{más\/menos\}/g, 'más/menos de')}»</span> <span className="text-zinc-500">es</span> {l.means}<span className="text-xs text-zinc-500"> · {SPORT[l.sport] ?? l.sport}</span></span>
            <button type="button" onClick={() => drop(l.id)} aria-label={`Olvidar ${l.says}`} title="Olvidar" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100"><X size={14} /></button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
    </details>
  );
}

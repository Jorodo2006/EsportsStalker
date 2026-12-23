// Corregir una selección de «Valorar una combinada» en su sitio, cuando el lector de imágenes ha leído mal la cuota, la línea o el
// partido. Las líneas se eligen entre las que ya ha calculado el modelo de ese partido; si no está, se escribe como en la casa y la
// entiende el servidor (POST /api/admin/combos/link, las reglas de «Subir ticket»)
import { useMemo, useState } from 'react';
import { decEs, fmtDate, fmtTime, odd } from '@/lib/format';
import type { ComboLegDraft } from '@/lib/combo-check';
import type { PlanPick, PlanSport } from '@/lib/plan';
import { Button, Field, Input, Select } from '@/components/ui';

const SPORT_LABEL: Record<PlanSport, string> = { football: 'Fútbol', basket: 'Baloncesto', tennis: 'Tenis', mma: 'MMA' };
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/,/g, '.');
// Una cuota escrita con coma o punto; 0 si no vale
export const oddOf = (s: string) => { const n = Number(s.replace(',', '.').trim()); return Number.isFinite(n) && n > 1 && n < 10000 ? n : 0; };
const oddIn = (n: number) => (n > 1 ? String(Math.round(n * 1000) / 1000).replace('.', ',') : '');

export function ComboEdit({ leg, pool, loading, onSport, onSave, onCancel, onRemove }: {
  leg: ComboLegDraft; pool: PlanPick[]; loading: boolean;
  onSport: (s: PlanSport) => void; onSave: (l: ComboLegDraft) => void; onCancel: () => void; onRemove?: () => void;
}) {
  const first = (leg.ref?.sport ?? leg.sport) as PlanSport | undefined;
  const [sport, setSport] = useState<PlanSport | ''>(first && first in SPORT_LABEL ? first : '');
  const [match, setMatch] = useState(leg.ref ? `${leg.ref.sport}:${leg.ref.match}` : '');
  const [price, setPrice] = useState(oddIn(leg.odds));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const games = useMemo(() => [...new Map(pool.filter(p => p.sport === sport).map(p => [p.match, p])).values()].sort((a, b) => a.start.localeCompare(b.start)), [pool, sport]);
  const game = games.find(g => g.match === match);
  const words = plain(text).split(/\s+/).filter(Boolean);
  const lines = useMemo(() => [...new Map(pool.filter(p => p.match === match && p.ref).map(p => [`${p.ref!.key}#${p.ref!.out}#${p.selection}`, p])).values()], [pool, match]);
  const hits = words.length ? lines.filter(p => { const t = plain(`${p.title} ${p.market ?? ''} ${p.selection ?? ''}`); return words.every(w => t.includes(w)); }).slice(0, 8) : [];

  const odds = oddOf(price);
  const take = (p: PlanPick) => onSave({ ...leg, sport: p.sport, event: p.event, league: p.league, market: p.market ?? p.title, selection: p.selection ?? '', odds, ref: p.ref });
  async function save() {
    // Sin tocar la selección, sólo cambia la cuota
    if (!text.trim() && match === (leg.ref ? `${leg.ref.sport}:${leg.ref.match}` : '')) { onSave({ ...leg, odds }); return; }
    if (!text.trim()) { setError('Has cambiado el partido: busca o escribe también la selección.'); return; }
    setBusy(true); setError('');
    try {
      const r = await window.api.admin.comboLink({ text: text.trim(), match: match.slice(match.indexOf(':') + 1) || undefined, event: game?.event ?? leg.event, date: game?.start ?? leg.ref?.start });
      onSave({ ...leg, sport: r.ref.sport, event: r.event, league: r.league, market: r.market, selection: r.selection, odds, ref: r.ref });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <form className="flex flex-col gap-3 bg-zinc-900/40 px-3.5 py-3" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="grid gap-3 sm:grid-cols-[130px_minmax(0,1fr)_90px]">
        <Field label="Deporte">
          <Select value={sport} onChange={e => { const s = e.target.value as PlanSport; setSport(s); setMatch(''); onSport(s); }}>
            <option value="" disabled>Elige</option>
            {(Object.keys(SPORT_LABEL) as PlanSport[]).map(s => <option key={s} value={s}>{SPORT_LABEL[s]}</option>)}
          </Select>
        </Field>
        <Field label="Partido">
          <Select value={game ? match : ''} onChange={e => setMatch(e.target.value)} disabled={!sport || loading}>
            <option value="" disabled>{loading ? 'Cargando partidos…' : !sport ? 'Elige antes el deporte' : games.length ? leg.ref && match ? leg.event : 'Elige el partido' : 'No hay partidos con cuotas'}</option>
            {games.map(g => <option key={g.match} value={g.match}>{`${g.event} · ${fmtDate(g.start)} ${fmtTime(g.start)}`}</option>)}
          </Select>
        </Field>
        <Field label="Cuota"><Input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="1,85" /></Field>
      </div>
      <Field label="Selección (déjalo vacío si ya está bien)">
        <Input value={text} onChange={e => { setText(e.target.value); setError(''); }} placeholder="Busca: más de 2,5 · Doncic puntos…" />
      </Field>
      {hits.length > 0 && (
        <ul className="divide-y divide-zinc-800/70 overflow-hidden rounded-md border border-zinc-800" aria-label="Líneas del modelo">
          {hits.map(p => (
            <li key={p.id}>
              <button type="button" onClick={() => take(p)} className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-fila text-zinc-200 transition hover:bg-zinc-800/60">
                <span className="line-clamp-2 min-w-0">{decEs(p.title)}</span>
                {p.price > 1 && <span className="shrink-0 text-xs text-zinc-500 tnum">{odd(p.price)} {p.book}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {words.length > 0 && !hits.length && match && <p className="text-xs text-zinc-500">No está entre las líneas calculadas: al guardar se usa lo que has escrito.</p>}
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>Cancelar</Button>
        {onRemove && <Button type="button" size="sm" variant="ghost" className="ml-auto text-rose-300" onClick={onRemove}>Quitar selección</Button>}
      </div>
    </form>
  );
}

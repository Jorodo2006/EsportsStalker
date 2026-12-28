// Ficha de un luchador: récord, Elo del modelo, racha y sus últimos combates (los de UFC, PFL y WOW desde 2016). Los de ESPN no
// traen el método de cada victoria, así que ese dato sólo sale en los de WOW. Arriba, la cabecera de las fichas de baloncesto (las
// clases bk-hero de basket/moderno.css) con su color: el de su lado si se abre desde un combate (rojo el primero, azul el segundo)
// y, si no, el rojo de la app
import { useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/format';
import { sized } from '@/lib/img';
import { initialsOf } from '@/lib/initials';
import { mmaColor, type MmaSide } from '@/lib/mma-colors';
import type { MmaFighterCard } from '@/lib/types';
import { Badge, Empty, ErrorBox, Loading, td, th } from './ui';
import { Panel } from './viz';
import { mmaPhoto } from './Faces';
import { METHOD_ES } from './mma';
import '@/views/basket/moderno.css';

const ORG: Record<string, string> = { ufc: 'UFC', pfl: 'PFL', wow: 'WOW' };
const day = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' });
const CHIP: Record<string, { tone: 'success' | 'danger' | 'neutral'; text: string; title: string }> = {
  G: { tone: 'success', text: 'G', title: 'Ganó' }, P: { tone: 'danger', text: 'P', title: 'Perdió' },
  E: { tone: 'neutral', text: 'E', title: 'Empate' }, N: { tone: 'neutral', text: 'NC', title: 'Sin resultado' }
};

function Hero({ c, side }: { c: MmaFighterCard; side?: MmaSide }) {
  const color = mmaColor(side), photo = mmaPhoto({ id: c.id }), [broken, setBroken] = useState(false), face = !!photo && !broken;
  const m = c.stats.methods;
  const stats = [
    { label: 'Elo del modelo', value: c.rating ? Math.round(c.rating.elo) : '–', sub: c.rating ? `${c.rating.fights} combates` : 'sin historial', title: 'Calculado con los combates de UFC, PFL y WOW desde 2016. 1500 es el punto de partida.' },
    { label: 'Ganados', value: c.stats.wins, sub: `${c.stats.losses} perdidos` },
    { label: 'Racha', value: c.stats.streak === 0 ? '–' : `${Math.abs(c.stats.streak)} ${c.stats.streak > 0 ? 'G' : 'P'}`, sub: c.stats.streak > 0 ? 'victorias seguidas' : c.stats.streak < 0 ? 'derrotas seguidas' : '' },
    ...(m ? [{ label: 'Por KO/TKO', value: m.ko }, { label: 'Por sumisión', value: m.sub }, { label: 'Por decisión', value: m.dec }] : [{ label: 'Victorias por', value: '–', sub: 'sin método en ESPN' }])
  ];
  return (
    <div className="bk-nh-caja">
      <section className="bk-hero" style={{ background: `linear-gradient(100deg, ${color.bg}, color-mix(in srgb, ${color.bg} 35%, #18181c) 80%)` }}>
        <div className={cn('bk-hero-top', face && 'con-cara')}>
          {face ? <img className="bk-hero-cara" src={sized(photo, 120)} alt="" decoding="async" onError={() => setBroken(true)} />
            : <span className="bk-hero-esc place-items-center rounded-full bg-black/25 text-xl font-extrabold text-white/70">{initialsOf(c.name || '?')}</span>}
          <div className="bk-hero-txt">
            <h1 className="bk-hero-nom"><span>{c.name || 'Luchador'}</span></h1>
            <div className="bk-hero-sub">Récord {c.record || '–'}{c.stats.fights ? ` · ${c.stats.fights} combates en el historial` : ''}</div>
          </div>
        </div>
        <div className="bk-hero-pie" style={{ '--n': stats.length, '--n-sm': stats.length > 4 ? 3 : stats.length } as CSSProperties}>
          {stats.map(s => <div key={s.label} className="bk-hero-dato" title={s.title}><small>{s.label}</small><b>{s.value}</b>{s.sub != null && s.sub !== '' && <small>{s.sub}</small>}</div>)}
        </div>
      </section>
    </div>
  );
}

export function MmaFighterSheet({ id, side, backLabel = 'Luchadores', onBack, onFighter }: { id: string; side?: MmaSide; backLabel?: string; onBack: () => void; onFighter: (id: string) => void }) {
  const q = useQuery({ queryKey: ['mma', 'fighter', id], queryFn: () => window.api.mma.fighter(id), staleTime: 30 * 60e3, retry: false });
  const c = q.data;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <button type="button" onClick={onBack} className="flex min-h-10 w-fit cursor-pointer items-center gap-1.5 text-[15px] font-semibold text-zinc-300 transition hover:text-zinc-50"><ArrowLeft size={17} />Volver a {backLabel.toLowerCase()}</button>
      {q.isLoading ? <Loading label="Cargando la ficha…" /> : q.error ? <ErrorBox error={q.error}>Sin historial de este luchador: o es nuevo en estas organizaciones o aún no se ha cargado.</ErrorBox> : !c ? <Empty>No hay ficha.</Empty> : <>
        <Hero c={c} side={side} />
        <Panel title="Últimos combates" aside={c.history.length ? `${c.history.length}` : undefined}>
          {!c.history.length ? <p className="px-4 py-3 text-[13px] text-zinc-500">Sin combates en el historial.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead><tr><th className={th}>Fecha</th><th className={th} /><th className={th}>Rival</th><th className={cn(th, 'hidden sm:table-cell')}>Evento</th><th className={th}>Cómo</th></tr></thead>
                <tbody className="divide-y divide-white/[.06]">
                  {c.history.map(h => {
                    const chip = CHIP[h.result];
                    return (
                      <tr key={h.id}>
                        <td className={cn(td, 'whitespace-nowrap text-zinc-500 tnum')}>{day(h.date)}</td>
                        <td className={td}><span title={chip.title}><Badge tone={chip.tone}>{chip.text}</Badge></span></td>
                        <td className={td}><button onClick={() => onFighter(h.opponent.id)} className="cursor-pointer text-left font-semibold hover:underline">{h.opponent.name}</button></td>
                        <td className={cn(td, 'hidden max-w-60 truncate text-zinc-400 sm:table-cell')}>{ORG[h.org] ?? h.org} · {h.event}</td>
                        <td className={cn(td, 'whitespace-nowrap text-zinc-400')}>{[METHOD_ES[h.method], h.round ? `asalto ${h.round}` : ''].filter(Boolean).join(' · ') || '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </>}
    </div>
  );
}

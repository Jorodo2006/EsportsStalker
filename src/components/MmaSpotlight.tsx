// "Spotlight" de un combate: las fotos de los dos luchadores a los lados (en el móvil, juntas encima de la tabla), sobre su color (rojo el primero, azul el segundo:
// lib/mma-colors.ts), y, en medio, la tabla cara a cara (edad, récord, altura, alcance, KO, sumisiones…). Los datos de ESPN vienen de
// su ficha (GET /api/mma/profile); los de WOW, de su propia web. Lo que no se sabe sale como "–". El que va por delante en cada fila va
// en negrita y con su color.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/format';
import { countryEs } from '@/lib/countries';
import { MMA_COLORS, type MmaSide } from '@/lib/mma-colors';
import type { MmaFight, MmaFighter, MmaFighterCard, MmaProfile } from '@/lib/types';
import { parseRecord, surname, weightEs } from './mma';
import { panel } from './viz';
import { sized } from '@/lib/img';

type Better = 'high' | 'low' | null;
interface Row { label: string; a: number | null; b: number | null; fmt: (v: number) => string; better: Better; title?: string; textA?: string; textB?: string }

const int = (v: number) => String(Math.round(v));
const dec1 = (v: number) => v.toFixed(1).replace('.', ',');
const cm = (v: number) => `${Math.round(v)} cm`;

// Lo que se sabe de un luchador: la ficha de ESPN o, si no la hay (WOW), lo que trae su combate y su historial
function known(f: MmaFighter, prof: MmaProfile | undefined, card: MmaFighterCard | undefined) {
  const methods = card?.stats.methods ?? null;
  return {
    age: prof?.age ?? f.age ?? null,
    height: prof?.heightCm ?? (f.heightM != null ? f.heightM * 100 : null),
    reach: prof?.reachCm ?? null,
    kos: prof?.kos ?? methods?.ko ?? null,
    subs: prof?.subs ?? methods?.sub ?? null,
    decisions: prof?.decisions ?? methods?.dec ?? null,
    spm: prof?.strikesPerMin ?? null,
    td: prof?.takedownAvg ?? null,
    pct: parseRecord(f.record)?.pct ?? null
  };
}

// Su foto sobre su color, que se apaga hacia abajo; el nombre, encima de una sombra para que se lea sobre la foto
function Face({ f, side }: { f: MmaFighter; side: MmaSide }) {
  const [broken, setBroken] = useState(false);
  const initials = f.name.split(' ').map(x => x[0]).join('').slice(0, 2);
  const bg = MMA_COLORS[side].bg;
  return (
    <div className="relative min-h-36 overflow-hidden sm:min-h-72" style={{ background: `linear-gradient(180deg, ${bg}, color-mix(in srgb, ${bg} 35%, #1a1a1f) 85%)` }}>
      {f.photo && !broken
        ? <img src={sized(f.photo, 160)} alt="" onError={() => setBroken(true)} loading="lazy" decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-top" style={{ maskImage: 'linear-gradient(to bottom, #000 70%, transparent 100%)', WebkitMaskImage: 'linear-gradient(to bottom, #000 70%, transparent 100%)' }} />
        : <div className="absolute inset-0 grid place-items-center text-5xl font-extrabold uppercase text-white/20">{initials}</div>}
      <div className={cn('absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 pt-6 sm:p-3 sm:pt-10', side === 'b' && 'text-right')}>
        <div className="truncate text-[13px] font-extrabold uppercase leading-tight tracking-[.02em] text-white sm:text-xl">{surname(f.name)}</div>
        <div className="truncate text-[11px] text-white/75 sm:text-xs">{f.name.split(' ')[0]}{f.country ? ` · ${countryEs(f.country)}` : ''}</div>
      </div>
    </div>
  );
}

export function MmaSpotlight({ f, eloA, eloB, cardA, cardB, onFighter }: {
  f: MmaFight; eloA: number | null; eloB: number | null; cardA?: MmaFighterCard; cardB?: MmaFighterCard; onFighter: (id: string) => void;
}) {
  // La ficha de ESPN sólo existe para sus luchadores (el id es numérico); los de WOW salen de su web
  const espn = (id: string) => /^\d+$/.test(id);
  const pa = useQuery({ queryKey: ['mma', 'profile', f.a.id], queryFn: () => window.api.mma.profile(f.a.id), enabled: espn(f.a.id), staleTime: 6 * 3600e3, retry: false });
  const pb = useQuery({ queryKey: ['mma', 'profile', f.b.id], queryFn: () => window.api.mma.profile(f.b.id), enabled: espn(f.b.id), staleTime: 6 * 3600e3, retry: false });
  const a = known(f.a, pa.data, cardA), b = known(f.b, pb.data, cardB);
  const rows = ([
    { label: 'Edad', a: a.age, b: b.age, fmt: int, better: null },
    { label: 'Récord', a: a.pct, b: b.pct, fmt: int, better: 'high', textA: f.a.record || '–', textB: f.b.record || '–', title: 'Ganado / perdido / empatado; gana quien tiene mejor porcentaje de victorias' },
    { label: 'Altura', a: a.height, b: b.height, fmt: cm, better: 'high' },
    { label: 'Alcance', a: a.reach, b: b.reach, fmt: cm, better: 'high' },
    { label: 'KO/TKO', a: a.kos, b: b.kos, fmt: int, better: 'high', title: 'Victorias por KO o TKO' },
    { label: 'Sumisiones', a: a.subs, b: b.subs, fmt: int, better: 'high', title: 'Victorias por sumisión' },
    { label: 'Decisiones', a: a.decisions, b: b.decisions, fmt: int, better: null, title: 'Victorias por decisión' },
    { label: 'Golpes / min', a: a.spm, b: b.spm, fmt: dec1, better: 'high', title: 'Golpes conectados por minuto' },
    { label: 'Derribos / 15 min', a: a.td, b: b.td, fmt: dec1, better: 'high' },
    { label: 'Elo del modelo', a: eloA, b: eloB, fmt: int, better: 'high', title: 'Calculado con los combates de UFC, PFL y WOW desde 2016' }
  ] as Row[]).filter(r => r.a != null || r.b != null || r.textA);
  const lead = (r: Row, side: 'a' | 'b') => r.better != null && r.a != null && r.b != null && r.a !== r.b && (r.better === 'high' ? r.a > r.b : r.a < r.b) === (side === 'a');
  const cell = (r: Row, side: MmaSide) => {
    const v = side === 'a' ? r.a : r.b, t = side === 'a' ? r.textA : r.textB, on = lead(r, side);
    return <span className={cn('text-[14px] tnum sm:text-[15px]', side === 'b' && 'text-right', on ? 'font-extrabold' : 'font-medium text-zinc-300')} style={on ? { color: MMA_COLORS[side].bar } : undefined}>{t ?? (v == null ? '–' : r.fmt(v))}</span>;
  };
  const who = (side: MmaSide) => (
    <button onClick={() => onFighter(f[side].id)} title="Ver su ficha" className={cn('flex min-w-0 cursor-pointer items-center gap-1.5 font-semibold text-zinc-200 hover:text-white hover:underline', side === 'b' && 'flex-row-reverse')}>
      <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: MMA_COLORS[side].bar }} /><span className="truncate">{surname(f[side].name)}</span>
    </button>
  );
  return (
    <div className={cn(panel, 'overflow-hidden')}>
      <div className="ui-band flex flex-wrap items-baseline gap-x-2 border-b border-zinc-800/70 px-4 py-2.5">
        <span className="text-fila font-semibold text-zinc-50">Cara a cara</span>
        <span className="text-xs text-zinc-500">{[weightEs(f.weightClass), `${f.rounds} asaltos`, f.title ? 'por el título' : ''].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)]">
        <Face f={f.a} side="a" />
        <div className="order-last col-span-2 flex flex-col justify-center px-3 py-2 sm:order-none sm:col-span-1 sm:px-4">
          <div className="mb-1 grid grid-cols-2 gap-2 text-[12px] sm:text-[13px]">{who('a')}<span className="flex justify-end">{who('b')}</span></div>
          {rows.map(r => (
            <div key={r.label} title={r.title} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-white/[.07] py-1.5 first:border-t-0">
              {cell(r, 'a')}
              <span className="whitespace-nowrap text-center text-[11px] font-medium text-zinc-400 sm:text-[12px]">{r.label}</span>
              {cell(r, 'b')}
            </div>
          ))}
        </div>
        <Face f={f.b} side="b" />
      </div>
      <p className="border-t border-white/[.07] px-4 py-2 text-[11px] text-zinc-500">
        {f.org === 'wow' ? 'Datos de wowmma.com y del historial de WOW.' : 'Datos de ESPN: medidas y estilo de su ficha; el Elo, del modelo.'} En negrita y con su color, quien va por delante; "–" si no se sabe.
        {(pa.data?.stance || pb.data?.stance) ? ` Guardia: ${[pa.data?.stance, pb.data?.stance].map(x => x || '–').join(' / ')}.` : ''}
      </p>
    </div>
  );
}

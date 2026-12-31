// MMA · Luchadores: ranking por Elo del modelo (no es el oficial de ninguna organización) de los luchadores activos de UFC, PFL y
// WOW, con buscador. Al pulsar uno se abre su ficha. Los administradores traen aquí las fotos de SofaScore (SofascorePanel, mma/sofascore.js).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RowsSkeleton } from '@/components/Skeletons';
import { Search } from 'lucide-react';
import { MmaFighterSheet } from '@/components/MmaFighterSheet';
import { mmaPhoto } from '@/components/Faces';
import { PickAvatar } from '@/components/PickParts';
import { OrgLogo } from '@/components/mma-logos';
import { Empty, ErrorBox, Input, PageHeader, Tabs, td, th } from '@/components/ui';
import type { MmaOrg } from '@/lib/types';
import { useBackLayer } from '@/lib/history';
import { useUser } from '@/components/AuthGate';
import { SofascorePanel } from '@/components/SofascorePanel';
import './basket/moderno.css';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
type Filter = 'all' | MmaOrg;

export default function MmaFighters() {
  const [org, setOrg] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useBackLayer(!!open, () => setOpen(null));
  const ok = !!window.api.mma;
  const isAdmin = !!useUser().data?.isAdmin;
  const r = useQuery({ queryKey: ['mma', 'ranking'], queryFn: () => window.api.mma.ranking(), staleTime: 3600e3, enabled: ok, retry: false });
  const list = (r.data ?? []).filter(p => (org === 'all' || p.org === org) && (!q || norm(p.name).includes(norm(q))));
  if (!ok) return <ErrorBox error="Falta reiniciar la app">Para MMA hay que parar <code>npm run dev</code> y volver a lanzarlo.</ErrorBox>;
  if (open) return <MmaFighterSheet key={open} id={open} onBack={() => setOpen(null)} onFighter={setOpen} />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Luchadores" subtitle="Ranking por Elo del modelo: luchadores activos (han peleado en los últimos 18 meses) con al menos 5 combates">
        <Tabs value={org} onChange={setOrg} items={[{ value: 'all', label: 'Todos' }, { value: 'ufc', label: 'UFC' }, { value: 'pfl', label: 'PFL' }, { value: 'wow', label: 'WOW' }]} />
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <Input className="w-64 pl-9" placeholder="Luchador" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </PageHeader>
      {isAdmin && <SofascorePanel sport="mma" />}
      {r.isLoading ? <RowsSkeleton /> : r.error ? <ErrorBox error={r.error} />
        : !list.length ? <Empty>No hay luchadores con ese filtro.</Empty> : (
          <div className="ui-panel vidrio overflow-x-auto rounded-[14px]">
            <table className="w-full">
              <thead className="bg-zinc-900/60"><tr><th className={th + ' w-12 !px-2 text-right sm:w-14 sm:!px-3'}>Puesto</th><th className={th}>Luchador</th><th className={th + ' hidden sm:table-cell'}>Org.</th><th className={th + ' text-right'}>Récord</th><th className={th + ' text-right'}>Elo</th><th className={th + ' hidden text-right sm:table-cell'}>Combates</th></tr></thead>
              <tbody className="divide-y divide-white/[.06]">
                {list.slice(0, 200).map(p => (
                  <tr key={p.id} onClick={() => setOpen(p.id)} className="cursor-pointer transition hover:bg-white/[.04]">
                    <td className={td + ' !px-2 text-right text-xl font-extrabold tracking-tight tnum sm:!px-3'}>{p.rank}</td>
                    <td className={td}><span className="flex items-center gap-3"><PickAvatar photo={mmaPhoto(p)} name={p.name} /><span className="min-w-0"><span className="block font-semibold text-zinc-50">{p.name}</span><span className="mt-1 flex text-zinc-500 sm:hidden"><OrgLogo org={p.org} className="h-2.5" /></span></span></span></td>
                    <td className={td + ' hidden text-zinc-300 sm:table-cell'}><OrgLogo org={p.org} className="h-3 align-middle" /></td>
                    <td className={td + ' whitespace-nowrap text-right text-zinc-300 tnum'}>{p.record || '–'}</td>
                    <td className={td + ' !pl-2 text-right text-base font-extrabold tnum sm:!pl-3'}>{Math.round(p.elo)}</td>
                    <td className={td + ' hidden text-right text-zinc-400 tnum sm:table-cell'}>{p.fights}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

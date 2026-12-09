// Tenis · Jugadores: rankings de la ATP y la WTA hasta el 1000 (server/services/tennis/ranking.js), con buscador, subida o bajada
// de cada jugador, sus puntos y su foto (tennis/fotos.js: la de ESPN, la de Wikipedia, la de SofaScore que traiga un administrador
// con el marcador (SofascorePanel, tennis/sofascore.js) o la que suba él, que aquí ve los botones para subirla, pegar su enlace de
// SofaScore o quitarla; esas fotos salen también en las tarjetas del canal de Telegram). Al pulsar un jugador se abre
// su ficha: la de ESPN o, del 151 de la ATP en adelante, la de TennisMyLife; las de la WTA fuera del top 150 de ESPN no tienen
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, ChevronDown, Link2, Search, X } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { cn } from '@/lib/format';
import { countryEs } from '@/lib/countries';
import type { SheetTour, SofascoreImport, TennisRank, Tour } from '@/lib/types';
import { SOFASCORE_MARCADOR } from '@/lib/sofascore-marcador';
import { useUser } from '@/components/AuthGate';
import { TennisPlayerSheet } from '@/components/TennisPlayerSheet';
import { Button, ErrorBox, Input, Loading, PageHeader, Tabs, td, th } from '@/components/ui';
import { sized, fallbackTo } from '@/lib/img';
import { useBackLayer } from '@/lib/history';

const PAGE = 100;
const SIZE = 400; // las fotos se suben en cuadrado de 400 px (unos 40 KB en JPEG): sobra para la lista y para la tarjeta del canal
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const initials = (n: string) => n.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '');

// La foto elegida, recortada en cuadrado (centrada y algo hacia arriba, donde suele estar la cara) y pasada a JPEG
async function squareJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('No se puede leer esa imagen'));
      i.src = url;
    });
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(SIZE, s);
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) * 0.25, s, s, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

export default function TennisPlayers() {
  const [tour, setTour] = useState<Tour>('atp');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<{ tour: SheetTour; id: string } | null>(null);
  useBackLayer(!!open, () => setOpen(null));
  const isAdmin = !!useUser().data?.isAdmin;
  const ok = !!window.api.tennis;
  const r = useQuery({ queryKey: ['tennis', 'rankings', tour], queryFn: () => window.api.tennis.rankings(tour), staleTime: 6 * 3600e3, enabled: ok });
  const all = r.data ?? [];
  const list = all.filter(p => !q || norm(p.name).includes(norm(q)) || norm(countryEs(p.country)).includes(norm(q)) || norm(p.country).includes(norm(q)));
  const withPhoto = all.filter(p => p.photo).length;
  if (!ok) return <ErrorBox error="Falta reiniciar la app">Para el tenis hay que parar <code>npm run dev</code> y volver a lanzarlo.</ErrorBox>;
  if (open) return <TennisPlayerSheet key={`${open.tour}:${open.id}`} tour={open.tour} id={open.id} onBack={() => setOpen(null)} onPlayer={id => setOpen({ tour: open.tour, id })} />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Rankings" subtitle={tour === 'atp'
        ? 'ATP: del 1 al 150, el oficial; del 151 al 1000, el puesto de cada uno en su último partido ATP o Challenger del último año.'
        : 'Ranking oficial de la WTA, hasta el 1000.'}>
        <Tabs value={tour} onChange={v => { setTour(v); setShown(PAGE); }} items={[{ value: 'atp', label: 'ATP' }, { value: 'wta', label: 'WTA' }]} />
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <Input className="w-64 pl-9" placeholder="Jugador o país" value={q} onChange={e => { setQ(e.target.value); setShown(PAGE); }} />
        </div>
      </PageHeader>
      {r.isLoading ? <Loading label="Cargando el ranking…" /> : r.error ? <ErrorBox error={r.error} /> : (
        <>
          {isAdmin && (
            <>
              <p className="mb-3 text-xs text-zinc-500">
                <span className="tnum">{withPhoto}</span> de <span className="tnum">{all.length}</span> con foto. Las que faltan se buscan solas en ESPN y
                Wikipedia poco a poco; tráelas de SofaScore con el marcador, pega su enlace o súbela con la cámara de su fila (también salen en las
                tarjetas del canal de Telegram).
              </p>
              <SofascorePanel />
            </>
          )}
          <div className="overflow-hidden rounded-xl border border-zinc-800 bg-surface">
            <table className="w-full table-fixed">
              <thead className="bg-zinc-900/60">
                <tr>
                  <th className={th + ' w-14 !px-2 text-right sm:w-16 sm:!px-3'}>Puesto</th><th className={th + ' hidden w-14 sm:table-cell'} /><th className={th}>Jugador</th>
                  <th className={th + ' hidden w-36 sm:table-cell'}>País</th><th className={th + ' w-[68px] !px-2 text-right sm:w-24 sm:!px-3'}>Puntos</th>{isAdmin && <th className={th + ' w-11 sm:w-[116px]'} />}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {list.slice(0, shown).map(p => <Row key={`${p.rank}|${p.id}`} p={p} tour={tour} isAdmin={isAdmin} onOpen={() => p.profile && setOpen({ tour: p.profile, id: p.id })} />)}
              </tbody>
            </table>
          </div>
          {list.length > shown && (
            <div className="mt-3 flex justify-center">
              <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>Ver los siguientes {Math.min(PAGE, list.length - shown)}</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Row({ p, tour, isAdmin, onOpen }: { p: TennisRank; tour: Tour; isAdmin: boolean; onOpen: () => void }) {
  const diff = p.previous && p.rank ? p.previous - p.rank : 0;
  return (
    <tr onClick={onOpen} className={cn(p.profile ? 'cursor-pointer hover:bg-zinc-800/30' : '')}>
      <td className={td + ' !px-2 text-right font-score text-base font-semibold tnum sm:!px-3 sm:text-lg'} title={p.approx ? `Su puesto en su último partido (torneo del ${shortDay(p.approx)})` : undefined}>
        {p.approx && <span className="mr-0.5 text-sm font-normal text-zinc-500">≈</span>}{p.rank}
      </td>
      <td className={cn(td, 'hidden text-xs tnum sm:table-cell', diff > 0 ? 'text-emerald-400' : diff < 0 ? 'text-rose-400' : 'text-zinc-600')} title={p.previous ? `Antes: ${p.previous}` : undefined}>
        {p.previous == null ? '' : diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : '='}
      </td>
      <td className={td + ' !px-2 sm:!px-3'}>
        <span className="flex min-w-0 items-center gap-2.5">
          <Face p={p} />
          <span className="min-w-0 flex-1">
            <span className="block truncate" title={p.name}>{p.name}</span>
            {p.approx && <span className="hidden truncate text-[11px] text-zinc-500 sm:block">puesto de su último partido</span>}
          </span>
        </span>
      </td>
      <td className={td + ' hidden truncate text-zinc-400 sm:table-cell'}>{countryEs(p.country)}</td>
      <td className={td + ' !px-2 text-right tnum sm:!px-3'}>{p.points.toLocaleString('es-ES')}</td>
      {isAdmin && <td className={td + ' !px-1 sm:!px-3'} onClick={e => e.stopPropagation()}><PhotoTools p={p} tour={tour} /></td>}
    </tr>
  );
}

function Face({ p }: { p: TennisRank }) {
  const [broken, setBroken] = useState(false);
  const src = p.photo && !broken ? (p.photo.startsWith('/') ? p.photo : sized(p.photo, 32)) : null;
  return (
    <span className="relative h-8 w-8 shrink-0">
      <span className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-zinc-800 ring-1 ring-inset ring-white/10">
        {src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-full w-full object-cover object-top" />
          : <span className="font-score text-[11px] font-semibold text-zinc-400">{initials(p.name)}</span>}
      </span>
      {p.flag && <img src={sized(p.flag, 16)} onError={fallbackTo(p.flag)} alt="" loading="lazy" decoding="async" className="absolute -bottom-0.5 -right-1 h-2.5 w-[15px] rounded-[2px] object-cover ring-1 ring-zinc-950" />}
    </span>
  );
}

// Sólo administradores: subir una foto (o cambiar la que hay) y quitarla. Se guarda al momento en la lista
function PhotoTools({ p, tour }: { p: TennisRank; tour: Tour }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const patch = (photo: string | null, photoFrom: TennisRank['photoFrom']) =>
    qc.setQueryData<TennisRank[]>(['tennis', 'rankings', tour], old => old?.map(x => (x.name === p.name ? { ...x, photo, photoFrom } : x)));
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const r = await window.api.tennis.uploadPhoto(tour, p.name, await squareJpeg(file));
      patch(r.photo, 'subida');
      toast(`Foto de ${p.name} guardada`);
    } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  }
  async function fromLink() {
    const url = prompt(`Enlace de ${p.name} en SofaScore (sofascore.com/…/tennis/player/nombre/número):`);
    if (!url) return;
    setBusy(true);
    try {
      const r = await window.api.tennis.sofascorePhoto(tour, p.name, url);
      patch(r.photo, 'sofascore');
      toast(`Foto de ${p.name} traída de SofaScore`);
    } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!confirm(`¿Quitar la foto de ${p.name}? No se volverá a buscar sola.`)) return;
    setBusy(true);
    try { await window.api.tennis.removePhoto(tour, p.name); patch(null, null); toast(`Foto de ${p.name} quitada`); }
    catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  }
  const btn = 'grid h-8 w-8 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40';
  return (
    <span className="flex items-center justify-end gap-0.5">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pick} />
      <button type="button" disabled={busy} onClick={fromLink} className={cn(btn, 'hidden sm:grid')}
        title={`Pegar el enlace de ${p.name} en SofaScore y traer su foto`} aria-label={`Traer la foto de ${p.name} de SofaScore`}>
        <Link2 size={15} />
      </button>
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={btn}
        title={p.photo ? `Cambiar la foto de ${p.name}` : `Subir una foto de ${p.name}`} aria-label={p.photo ? `Cambiar la foto de ${p.name}` : `Subir una foto de ${p.name}`}>
        <Camera size={15} />
      </button>
      {p.photo ? (
        <button type="button" disabled={busy} onClick={remove} className={cn(btn, 'hidden sm:grid')} title={`Quitar la foto de ${p.name}`} aria-label={`Quitar la foto de ${p.name}`}>
          <X size={15} />
        </button>
      ) : <span className="hidden w-8 sm:block" aria-hidden="true" />}
    </span>
  );
}

// Sólo administradores: traer de SofaScore las fotos de los jugadores que se ven en una página suya abierta en el navegador. El marcador
// copia sus enlaces (src/lib/sofascore-marcador.ts); aquí se pegan, el servidor los empareja por nombre con los dos rankings y descarga
// las fotos de una en una (tennis/sofascore.js). Nunca pisa las subidas a mano ni las quitadas
function SofascorePanel() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<SofascoreImport | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  // React no deja poner "javascript:" en href desde JSX: se pone directamente en el elemento (como el marcador de cuotas)
  useEffect(() => { if (open && link.current) link.current.setAttribute('href', SOFASCORE_MARCADOR); }, [open]);
  const st = useQuery({
    queryKey: ['tennis', 'sofascore'], queryFn: () => window.api.tennis.sofascoreStatus(), enabled: open,
    refetchInterval: q => (q.state.data?.activa ? 4000 : false)
  });
  // Al acabar una importación, el ranking se recarga con las fotos nuevas
  const was = useRef(false);
  useEffect(() => {
    const a = !!st.data?.activa;
    if (was.current && !a) qc.invalidateQueries({ queryKey: ['tennis', 'rankings'] });
    was.current = a;
  }, [st.data?.activa, qc]);
  async function importar() {
    setBusy(true);
    try {
      const r = await window.api.tennis.sofascoreImport(texto);
      setRes(r);
      setTexto('');
      qc.invalidateQueries({ queryKey: ['tennis', 'sofascore'] });
      toast(r.emparejados ? `${r.emparejados} jugadores emparejados: sus fotos se descargan ahora` : 'Ninguno coincide con nuestro ranking');
    } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  }
  const d = st.data;
  return (
    <div className="mb-3 rounded-xl border border-zinc-800 bg-surface">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-[13px] font-medium text-zinc-200">
        Fotos de SofaScore
        {d?.activa && <span className="text-xs font-normal text-zinc-500 tnum">descargando {d.hechas} de {d.total}</span>}
        <ChevronDown size={15} className={cn('ml-auto text-zinc-500 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-zinc-800 px-4 py-3 text-[13px] text-zinc-400">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Instala el marcador una vez: arrástralo a la barra de favoritos o pulsa <b className="text-zinc-200">Copiar marcador</b> y créalo a mano (Ctrl+Shift+B, clic derecho, <i>Añadir página</i>, pégalo en <i>URL</i>).</li>
            <li>En tu navegador abre SofaScore, <i>Tenis</i>, <i>Rankings</i> (ATP o WTA) y baja hasta el final para que se carguen los jugadores. También vale la página de un torneo.</li>
            <li>Pulsa el marcador: copia los jugadores de esa página. Pégalos aquí y pulsa <b className="text-zinc-200">Importar</b>.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(SOFASCORE_MARCADOR); toast('Marcador copiado'); }}>Copiar marcador</Button>
            <a ref={link} onClick={e => e.preventDefault()} draggable title="Arrástralo a la barra de favoritos"
              className="cursor-grab rounded-lg border-2 border-dashed border-amber-500 px-3 py-1 text-[13px] font-semibold text-amber-400">
              Fotos de SofaScore
            </a>
          </div>
          <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={3} placeholder="Pega aquí lo que copia el marcador (o enlaces de jugadores de SofaScore, uno por línea)"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-base text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none lg:text-sm" />
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" disabled={busy || !texto.trim() || !!d?.activa} onClick={importar}>Importar</Button>
            {d?.activa && <span className="text-xs tnum">Descargando {d.hechas} de {d.total}: {d.guardadas} guardadas{d.sinFoto ? `, ${d.sinFoto} sin foto` : ''}{d.errores ? `, ${d.errores} errores` : ''}</span>}
            {!d?.activa && d?.acabada && <span className="text-xs tnum">Última: {d.guardadas} fotos guardadas de {d.total}{d.sinFoto ? ` (${d.sinFoto} sin foto en SofaScore)` : ''}</span>}
          </div>
          {res && (
            <p className="text-xs">
              {res.recibidos} jugadores pegados: {res.emparejados} coinciden con nuestro ranking{res.emparejados ? ` (unos ${Math.ceil(res.segundos / 60)} min de descarga)` : ''}
              {res.sinEmparejar ? <>; {res.sinEmparejar} no, porque no están en nuestro ranking o hay dos con el mismo nombre{res.ejemplosSinEmparejar.length ? `: ${res.ejemplosSinEmparejar.slice(0, 8).join(', ')}${res.sinEmparejar > 8 ? '…' : ''}` : ''}</> : ''}.
            </p>
          )}
          <p className="text-xs text-zinc-500">Las de SofaScore sustituyen a las de ESPN y Wikipedia, nunca a las subidas a mano ni a las que quitaste.</p>
        </div>
      )}
    </div>
  );
}

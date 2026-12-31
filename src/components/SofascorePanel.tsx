// «Fotos de SofaScore» (sólo administradores): el marcador (src/lib/sofascore-marcador.ts) y dónde pegar lo que copia. Está en Tenis ·
// Jugadores, Fútbol · Clasificación y MMA · Luchadores, pero lo pegado se reparte solo: cada deporte que traiga se importa en su servicio
// (tennis/, football/ y mma/sofascore.js), que lo pone a la cola y descarga las fotos por detrás, una cada 1,5 s: se puede pegar página tras
// página sin esperar. Al acabar se recargan las pantallas con fotos. En fútbol y MMA, debajo, las guardadas, para quitar la que esté mal
import { useEffect, useRef, useState } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, X } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { cn } from '@/lib/format';
import type { SofascoreFotos, SofascoreImport, SofascoreStatus } from '@/lib/types';
import { SOFASCORE_MARCADOR, deportesDe, type SofaSport } from '@/lib/sofascore-marcador';
import { Button, Input } from '@/components/ui';

const DEPORTES: SofaSport[] = ['tennis', 'football', 'mma'];
const NOMBRE: Record<SofaSport, string> = { tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };
const QUIENES: Record<SofaSport, string> = { tennis: 'tenistas', football: 'futbolistas', mma: 'luchadores' };
const API: Record<SofaSport, { importar: (t: string) => Promise<SofascoreImport>; estado: () => Promise<SofascoreStatus> }> = {
  tennis: { importar: t => window.api.tennis.sofascoreImport(t), estado: () => window.api.tennis.sofascoreStatus() },
  football: { importar: t => window.api.football.sofascoreImport(t), estado: () => window.api.football.sofascoreStatus() },
  mma: { importar: t => window.api.mma.sofascoreImport(t), estado: () => window.api.mma.sofascoreStatus() }
};
// Lo que se recarga cuando acaba la descarga de cada deporte o se quita una foto
const RECARGAR: Record<SofaSport, string[][]> = {
  tennis: [['tennis', 'rankings'], ['tennis', 'fotos']],
  football: [['football', 'photos'], ['football', 'photo'], ['football', 'sofascore', 'fotos']],
  mma: [['mma']]
};
const DONDE: Record<SofaSport, string> = {
  tennis: 'el apartado de Tenis, Rankings (ATP o WTA), y baja hasta el final para que se carguen los jugadores; también vale la página de un torneo',
  football: 'la página de un equipo, en la pestaña de su plantilla (o la de un partido): una página por equipo, que así se sabe de quién son',
  mma: 'el apartado de MMA, una cartelera (UFC, PFL…) o un ranking, y baja para que se carguen los luchadores'
};
const SUSTITUYEN: Record<SofaSport, string> = {
  tennis: 'Las de SofaScore sustituyen a las de ESPN y Wikipedia, nunca a las subidas a mano ni a las que quitaste.',
  football: 'Las de SofaScore sustituyen a las de ESPN y Wikipedia.',
  mma: 'Las de SofaScore sustituyen a las de ESPN y wowmma.com.'
};

type Resultado = { ok: true; r: SofascoreImport } | { ok: false; error: string };

const min = (seg: number) => `${Math.max(1, Math.ceil(seg / 60))} min`;
function frase(s: SofaSport, r: SofascoreImport) {
  const con = s === 'tennis' ? 'nuestro ranking' : s === 'football' ? `la plantilla de ${r.equipos?.join(' y ') || 'su equipo'} que da ESPN` : 'nuestros luchadores (UFC, PFL y WOW)';
  const no = s === 'football' ? 'no están en esa plantilla o no se distinguen' : `no están en ${s === 'tennis' ? 'nuestro ranking' : 'los nuestros'} o hay dos con el mismo nombre`;
  const ejemplos = r.ejemplosSinEmparejar.length ? `: ${r.ejemplosSinEmparejar.slice(0, 8).join(', ')}${r.sinEmparejar > 8 ? '…' : ''}` : '';
  const ya = r.yaEstaban ?? 0, nuevos = r.nuevos ?? r.emparejados;
  const descarga = !r.emparejados ? '' : !nuevos ? ' (ya tenían todos esa foto, o se quitó a mano: no se baja ninguna)'
    : ` (se bajan ${nuevos} en unos ${min(r.segundos)}${r.espera ? `, detrás de lo que ya estaba en la cola, que acaba en unos ${min(r.espera)}` : ''}${ya ? `; ${ya} ya la tenían o se quitó a mano` : ''})`;
  return `${r.recibidos} ${QUIENES[s]} pegados: ${r.emparejados} coinciden con ${con}${descarga}`
    + (r.sinEmparejar ? `; ${r.sinEmparejar} no, porque ${no}${ejemplos}` : '') + '.';
}

export function SofascorePanel({ sport }: { sport: SofaSport }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Partial<Record<SofaSport, Resultado>>>({});
  const link = useRef<HTMLAnchorElement>(null);
  // React no deja poner "javascript:" en href desde JSX: se pone directamente en el elemento (como el marcador de cuotas)
  useEffect(() => { if (open && link.current) link.current.setAttribute('href', SOFASCORE_MARCADOR); }, [open]);
  const estados = useQueries({
    queries: DEPORTES.map(s => ({
      queryKey: [s, 'sofascore'], queryFn: API[s].estado, enabled: open, retry: false,
      refetchInterval: (q: { state: { data?: SofascoreStatus } }) => (q.state.data?.activa ? 4000 : false)
    }))
  });
  const est = (s: SofaSport) => estados[DEPORTES.indexOf(s)].data;
  const activas = DEPORTES.filter(s => est(s)?.activa);
  // Al acabar una descarga, las pantallas de ese deporte se recargan con las fotos nuevas
  const antes = useRef<Partial<Record<SofaSport, boolean>>>({});
  const clave = DEPORTES.map(s => (est(s)?.activa ? '1' : '0')).join('');
  useEffect(() => {
    DEPORTES.forEach((s, i) => {
      const a = clave[i] === '1';
      if (antes.current[s] && !a) for (const k of RECARGAR[s]) qc.invalidateQueries({ queryKey: k });
      antes.current[s] = a;
    });
  }, [clave, qc]);

  const pegados = deportesDe(texto);
  async function importar() {
    setBusy(true);
    const nuevos: Partial<Record<SofaSport, Resultado>> = {};
    await Promise.all(pegados.map(async s => {
      try { nuevos[s] = { ok: true, r: await API[s].importar(texto) }; } catch (err) { nuevos[s] = { ok: false, error: (err as Error).message }; }
    }));
    setRes(nuevos);
    setBusy(false);
    const buenos = pegados.filter(s => nuevos[s]?.ok);
    if (buenos.length) setTexto('');
    for (const s of pegados) qc.invalidateQueries({ queryKey: [s, 'sofascore'] });
    const rs = buenos.map(s => (nuevos[s] as { r: SofascoreImport }).r);
    const n = rs.reduce((t, r) => t + (r.nuevos ?? r.emparejados), 0);
    toast(n ? `${n} fotos a la cola` : rs.some(r => r.emparejados) ? 'Ya estaban todas: no se baja ninguna' : buenos.length ? 'Ninguno coincide con los nuestros' : 'No se ha podido importar');
  }

  return (
    <div className="ui-panel vidrio mb-3 rounded-[14px]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-[13px] font-medium text-zinc-200">
        Fotos de SofaScore
        {activas.map(s => <span key={s} className="text-xs font-normal text-zinc-500 tnum">{NOMBRE[s]}: {est(s)!.hechas} de {est(s)!.total}</span>)}
        <ChevronDown size={15} className={cn('ml-auto shrink-0 text-zinc-500 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-white/[.06] px-4 py-3 text-[13px] text-zinc-400">
          <ol className="list-decimal space-y-1 pl-5">
            <li>Instala el marcador una vez: arrastra <b className="text-zinc-200">Fotos de SofaScore</b> a la barra de marcadores (si no la ves, menú ⋮, <i>Marcadores y listas</i>, <i>Mostrar barra de marcadores</i>). O pulsa <b className="text-zinc-200">Copiar marcador</b>, abre el gestor de marcadores (Ctrl+Shift+O), menú ⋮ de arriba a la derecha, <i>Añadir nuevo marcador</i>, y pégalo en <i>URL</i>. Es el mismo para los tres deportes.</li>
            <li>En tu navegador abre en SofaScore {DONDE[sport]}.</li>
            <li>Pulsa el marcador: copia los jugadores de esa página. Pégalos aquí y pulsa <b className="text-zinc-200">Importar</b>. Da igual en qué deporte lo pegues: cada uno va al suyo.</li>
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
            <Button size="sm" disabled={busy || !pegados.length} onClick={importar}>Importar</Button>
            {texto.trim() && !pegados.length && <span className="text-xs text-rose-300">Aquí no hay jugadores de SofaScore</span>}
            {pegados.length > 0 && <span className="text-xs">{pegados.map(s => NOMBRE[s]).join(', ')}</span>}
          </div>
          {DEPORTES.filter(s => est(s)?.empezada && est(s)!.total > 0).map(s => {
            const d = est(s)!;
            return (
              <p key={s} className="text-xs tnum">
                <span className="text-zinc-300">{NOMBRE[s]}</span>
                {d.activa ? `: descargando ${d.hechas} de ${d.total}, ${d.guardadas} guardadas${d.sinFoto ? `, ${d.sinFoto} sin foto` : ''}${d.errores ? `, ${d.errores} errores` : ''}${d.enCola ? `; ${d.enCola} ${d.enCola === 1 ? 'página espera' : 'páginas esperan'} en la cola` : ''}`
                  : `, la última: ${d.guardadas} fotos guardadas de ${d.total}${d.sinFoto ? ` (${d.sinFoto} sin foto en SofaScore)` : ''}${d.errores ? `, ${d.errores} errores` : ''}`}
              </p>
            );
          })}
          {DEPORTES.filter(s => res[s]).map(s => {
            const x = res[s]!;
            return <p key={s} className={cn('text-xs', !x.ok && 'text-rose-300')}><span className="text-zinc-300">{NOMBRE[s]}</span>: {x.ok ? frase(s, x.r) : x.error}</p>;
          })}
          <p className="text-xs text-zinc-500">{SUSTITUYEN[sport]}</p>
          {sport !== 'tennis' && <Guardadas sport={sport} />}
        </div>
      )}
    </div>
  );
}

// Las fotos de SofaScore guardadas de fútbol o MMA (las 60 más nuevas, o las que se buscan), con la ✕ para quitar la que esté mal: vuelve la
// de ESPN (o Wikipedia, o WOW) y ese número de SofaScore no se le vuelve a poner. En tenis se quitan desde su fila del ranking
function Guardadas({ sport }: { sport: 'football' | 'mma' }) {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [busca, setBusca] = useState('');
  useEffect(() => { const t = setTimeout(() => setBusca(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const api = sport === 'football' ? window.api.football : window.api.mma;
  const r = useQuery<SofascoreFotos>({ queryKey: [sport, 'sofascore', 'fotos', busca], queryFn: () => api.sofascoreFotos(busca), staleTime: 30e3 });
  const [quitando, setQuitando] = useState('');
  async function quitar(f: SofascoreFotos['fotos'][number]) {
    if (!confirm(`¿Quitar la foto de SofaScore de ${f.nombre}? Vuelve la de ${sport === 'football' ? 'ESPN o Wikipedia' : 'ESPN o WOW'}, y esta no se le volverá a poner.`)) return;
    setQuitando(f.id);
    try {
      await api.sofascoreQuitar(f.id);
      toast(`Foto de ${f.nombre} quitada`);
      qc.invalidateQueries({ queryKey: [sport, 'sofascore', 'fotos'] });
      for (const k of RECARGAR[sport]) qc.invalidateQueries({ queryKey: k });
    } catch (err) { toast((err as Error).message); } finally { setQuitando(''); }
  }
  const d = r.data;
  return (
    <div className="flex flex-col gap-2 border-t border-white/[.06] pt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-zinc-300">Guardadas{d ? <span className="tnum">: {d.total}</span> : null}</span>
        <Input className="w-full sm:w-56" placeholder={sport === 'football' ? 'Buscar jugador o equipo' : 'Buscar luchador'} value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {r.error ? <p className="text-xs text-rose-300">{(r.error as Error).message}</p>
        : d && !d.fotos.length ? <p className="text-xs">{busca ? 'Ninguna con ese nombre.' : 'Aún no hay ninguna.'}</p>
          : (
            <ul className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
              {d?.fotos.map(f => (
                <li key={f.id} className="flex min-w-0 items-center gap-2.5 rounded-lg bg-white/[.03] py-1 pl-1.5 pr-1">
                  <img src={f.url} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-full bg-zinc-900 object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-zinc-100">{f.nombre}</span>
                    {f.equipo && <span className="block truncate text-xs text-zinc-500">{f.equipo}</span>}
                  </span>
                  <button type="button" onClick={() => quitar(f)} disabled={quitando === f.id} title={`Quitar la foto de ${f.nombre}`} aria-label={`Quitar la foto de ${f.nombre}`}
                    className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40">
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
      {d && !busca && d.total > d.fotos.length && <p className="text-xs text-zinc-500">Salen las 60 más nuevas: busca por nombre para ver las demás.</p>}
    </div>
  );
}

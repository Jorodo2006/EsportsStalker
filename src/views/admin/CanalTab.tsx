// Canal de Telegram (server/services/bets/canal): el centro de control. Cada apuesta de la cuenta oficial deja aquí su pronóstico
// listo (texto y tarjeta) y sólo sale al canal al pulsar «Publicar». Los resultados, los buenos días y los resúmenes salen solos
// cuando el canal está activo. Todo lo publicado queda en el registro
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CanalAjustes, CanalHorarios, CanalKind, CanalPost, CanalState } from '@/lib/types';
import { useApp } from '@/lib/app-context';
import { Badge, Button, Empty, ErrorBox, Field, Loading, Select, Tabs, inputCls } from '@/components/ui';
import { Toggle } from '@/components/sport';
import { panel } from '@/components/viz';
import { cn } from '@/lib/format';
import { fmtWhen } from '@/views/admin/shared';

type Vista = 'bandeja' | 'registro' | 'ajustes';
const KIND: Record<CanalKind, string> = {
  buenos_dias: 'Buenos días', pronostico: 'Pronóstico', resultado: 'Resultado', resumen_dia: 'Resumen del día',
  resumen_semana: 'Resumen semanal', resumen_mes: 'Resumen del mes', manual: 'A mano'
};
const STATE: Record<CanalState, [string, 'neutral' | 'success' | 'danger' | 'warning' | 'info']> = {
  borrador: ['Pendiente', 'warning'], publicado: ['Publicado', 'success'], error: ['Error', 'danger'], descartado: ['Descartado', 'neutral'], retirado: ['Retirado', 'neutral']
};
const HORAS: { k: keyof CanalHorarios; label: string; hint: string }[] = [
  { k: 'buenosDias', label: 'Buenos días', hint: 'Cada día' },
  { k: 'resumenDia', label: 'Resumen del día', hint: 'Cada día' },
  { k: 'resumenSemana', label: 'Resumen semanal', hint: 'Los lunes, de la semana anterior' },
  { k: 'resumenMes', label: 'Resumen del mes', hint: 'El día 1, del mes anterior' }
];
// Telegram sólo deja borrar mensajes de un canal durante 48 h
const RETIRABLE = 47 * 3600e3;

const api = () => window.api.admin.canal;
const usePanel = (vista: Vista) => useQuery({ queryKey: ['admin', 'canal', vista], queryFn: () => api().panel(vista), refetchInterval: 30e3 });

// Ejecuta una acción, avisa y recarga el canal; el error se queda a la vista en vez de en un aviso que se va
function useRun() {
  const qc = useQueryClient();
  const { toast } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run(id: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(id); setErr(null);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'canal'] });
    }
  }
  return { busy, err, run };
}

function Estado({ a }: { a: CanalAjustes }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-400">
      <Badge tone={a.activo ? 'success' : 'neutral'}>{a.activo ? 'Automático encendido' : 'Automático apagado'}</Badge>
      {a.pruebas && <Badge tone="info">Modo pruebas: todo va al chat de pruebas</Badge>}
      {!a.telegram && <Badge tone="danger">Falta el bot en el .env</Badge>}
      {!a.usuario && <Badge tone="warning">Sin cuenta oficial</Badge>}
    </div>
  );
}

function Tarjeta({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'canal', 'tarjeta', id], queryFn: () => api().tarjeta(id), staleTime: Infinity, retry: false });
  if (q.isLoading) return <div className="grid aspect-[4/5] w-full place-items-center rounded-lg bg-zinc-900 text-xs text-zinc-500">Pintando la tarjeta…</div>;
  if (q.error) return <p className="text-xs text-rose-300">{(q.error as Error).message}</p>;
  return <img src={q.data!.png} alt="Tarjeta que se publicará" className="w-full rounded-lg ring-1 ring-zinc-800" />;
}

function Borrador({ p }: { p: CanalPost }) {
  const [texto, setTexto] = useState(p.texto);
  useEffect(() => setTexto(p.texto), [p.texto]);
  const { busy, err, run } = useRun();
  const cambiado = texto.trim() !== p.texto;
  const largo = texto.trim().length;
  return (
    <div className={cn(panel, 'grid gap-4 p-4 md:grid-cols-[220px_1fr]')}>
      {p.tarjeta ? <Tarjeta id={p.id} /> : <div className="hidden md:block" />}
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span className="text-sm font-semibold text-zinc-100">{KIND[p.kind]}</span>
          <Badge tone={STATE[p.state][1]}>{STATE[p.state][0]}</Badge>
          {p.flyer && <span>flyer {p.flyer}</span>}
          <span>{fmtWhen(p.createdAt)}</span>
        </div>
        {p.error && <p className="text-[13px] text-rose-300">No salió: {p.error}</p>}
        <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={9} maxLength={1024}
          className={cn(inputCls, 'h-auto min-h-[180px] resize-y py-2 font-mono text-[13px] leading-5')} />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!!busy || !largo} onClick={() => run('pub', async () => {
            if (cambiado) await api().editar(p.id, { texto });
            await api().publicar(p.id);
          }, 'Publicado en Telegram')}>{busy === 'pub' ? 'Publicando…' : 'Publicar'}</Button>
          {cambiado && <Button variant="secondary" disabled={!!busy} onClick={() => run('ed', () => api().editar(p.id, { texto }), 'Texto guardado')}>Guardar texto</Button>}
          <Button variant="ghost" disabled={!!busy} onClick={() => run('des', () => api().descartar(p.id), 'Descartado')}>Descartar</Button>
          <span className={cn('ml-auto text-xs tnum', largo > 1024 ? 'text-rose-300' : 'text-zinc-500')}>{largo}/1024</span>
        </div>
        {err && <p className="text-[13px] text-rose-300">{err}</p>}
        <p className="text-xs text-zinc-500">Sale el flyer de su deporte y, debajo, la tarjeta con este texto. El pie con la app y juegoseguro.es se pone siempre.</p>
      </div>
    </div>
  );
}

// Publicar a mano un flyer de la biblioteca con su texto (un «en directo», una novedad de la app…)
function AMano({ flyers }: { flyers: string[] }) {
  const [flyer, setFlyer] = useState('');
  const [texto, setTexto] = useState('');
  const { busy, err, run } = useRun();
  return (
    <div className={cn(panel, 'flex flex-col gap-3 p-4')}>
      <div className="text-sm font-semibold text-zinc-100">Publicar a mano</div>
      <Field label="Flyer">
        <Select value={flyer} onChange={e => setFlyer(e.target.value)}>
          <option value="">Sin flyer, sólo texto</option>
          {flyers.map(f => <option key={f} value={f}>{f}</option>)}
        </Select>
      </Field>
      <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={5} maxLength={1024} placeholder="El texto del mensaje (sin euros: unidades). El pie con la app y el juego responsable se añade solo"
        className={cn(inputCls, 'h-auto resize-y py-2 text-[13px] leading-5')} />
      <div className="flex items-center gap-2">
        <Button disabled={!!busy || !texto.trim()} onClick={() => run('man', async () => { await api().manual({ texto, flyer: flyer || null }); setTexto(''); }, 'Publicado en Telegram')}>
          {busy ? 'Publicando…' : 'Publicar'}
        </Button>
        {err && <span className="text-[13px] text-rose-300">{err}</span>}
      </div>
    </div>
  );
}

function Bandeja() {
  const q = usePanel('bandeja');
  if (q.isLoading) return <Loading label="Cargando la bandeja…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const { ajustes, posts = [], flyers } = q.data!;
  return (
    <div className="flex flex-col gap-4">
      <Estado a={ajustes} />
      {!ajustes.usuario
        ? <Empty>Elige en Ajustes la cuenta oficial: sus apuestas son las que llegan aquí para publicarse.</Empty>
        : !posts.length
          ? <Empty>No hay nada pendiente. Cada apuesta nueva de la cuenta oficial aparece aquí lista para publicar.</Empty>
          : posts.map(p => <Borrador key={p.id} p={p} />)}
      <AMano flyers={flyers} />
    </div>
  );
}

function Registro() {
  const q = usePanel('registro');
  const { busy, err, run } = useRun();
  if (q.isLoading) return <Loading label="Cargando el registro…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const posts = q.data!.posts ?? [];
  if (!posts.length) return <Empty>Todavía no se ha publicado nada.</Empty>;
  return (
    <div className="flex flex-col gap-2">
      {err && <ErrorBox error={err} />}
      {posts.map(p => {
        const retirable = p.state === 'publicado' && p.publishedAt && Date.now() - Date.parse(p.publishedAt) < RETIRABLE;
        return (
          <div key={p.id} className={cn(panel, 'flex flex-col gap-2 p-3 sm:flex-row sm:items-start')}>
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:w-56">
              <span className="text-[13px] font-semibold text-zinc-100">{KIND[p.kind]}</span>
              <Badge tone={STATE[p.state][1]}>{STATE[p.state][0]}</Badge>
              {p.pruebas && p.state !== 'descartado' && <Badge tone="info">pruebas</Badge>}
            </div>
            <p className="min-w-0 flex-1 whitespace-pre-line text-[13px] leading-5 text-zinc-300 line-clamp-3">{p.texto}</p>
            <div className="flex shrink-0 items-center gap-3 text-xs text-zinc-500">
              <span>{fmtWhen(p.publishedAt ?? p.createdAt)}{p.por ? ` · ${p.por}` : ''}</span>
              {retirable && (
                <Button size="sm" variant="ghost" disabled={!!busy}
                  onClick={() => { if (confirm('¿Borrar este mensaje del canal?')) void run(p.id, () => api().retirar(p.id), 'Retirado del canal'); }}>
                  {busy === p.id ? 'Retirando…' : 'Retirar'}
                </Button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Ajustes() {
  const q = usePanel('ajustes');
  const users = useQuery({ queryKey: ['admin', 'users'], queryFn: () => window.api.admin.users() });
  const { busy, err, run } = useRun();
  const [horas, setHoras] = useState<CanalHorarios | null>(null);
  const [prueba, setPrueba] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const a = q.data!.ajustes;
  const h = horas ?? a.horarios;
  const guardar = (p: Partial<Omit<CanalAjustes, 'telegram'>>, ok: string) => run('aj', () => api().ajustes(p), ok);
  return (
    <div className="flex flex-col gap-4">
      <Estado a={a} />
      <div className={cn(panel, 'flex flex-col gap-4 p-4')}>
        <Field label="Cuenta oficial" hint="Sus apuestas son las que se publican. Es la única cuenta cuyas apuestas ve este panel.">
          <Select value={a.usuario ?? ''} disabled={!!busy} onChange={e => guardar({ usuario: e.target.value || null }, 'Cuenta oficial cambiada')}>
            <option value="">Ninguna</option>
            {(users.data ?? []).map(u => <option key={u.id} value={u.id}>{u.username}</option>)}
          </Select>
        </Field>
        <div className="flex flex-col gap-1">
          <Toggle on={a.activo} label="Publicar solo resultados, buenos días y resúmenes" onChange={v => guardar({ activo: v }, v ? 'Automático encendido' : 'Automático apagado')} />
          <p className="pl-1.5 text-xs text-zinc-500">Los pronósticos nunca salen solos: siempre con «Publicar» en la bandeja.</p>
        </div>
        <div className="flex flex-col gap-1">
          <Toggle on={a.pruebas} label="Modo pruebas" onChange={v => guardar({ pruebas: v }, v ? 'Modo pruebas encendido' : 'Ahora se publica en el canal de verdad')} />
          <p className="pl-1.5 text-xs text-zinc-500">Con él encendido todo va al chat de pruebas (TELEGRAM_PRUEBAS_ID), nunca al canal.</p>
        </div>
      </div>
      <div className={cn(panel, 'flex flex-col gap-3 p-4')}>
        <div className="text-sm font-semibold text-zinc-100">Horarios <span className="font-normal text-zinc-500">(hora de España)</span></div>
        <div className="grid gap-3 sm:grid-cols-2">
          {HORAS.map(x => (
            <Field key={x.k} label={x.label} hint={x.hint}>
              <input type="time" value={h[x.k]} onChange={e => setHoras({ ...h, [x.k]: e.target.value })} className={inputCls} />
            </Field>
          ))}
        </div>
        <div>
          <Button disabled={!!busy || !horas} onClick={() => run('aj', async () => { await api().ajustes({ horarios: h }); setHoras(null); }, 'Horarios guardados')}>Guardar horarios</Button>
        </div>
      </div>
      <div className={cn(panel, 'flex flex-col gap-2 p-4')}>
        <div className="text-sm font-semibold text-zinc-100">Bot de Telegram</div>
        <p className="text-xs text-zinc-500">El token y los chats van en el .env del servidor (TELEGRAM_CANAL_TOKEN, TELEGRAM_CANAL_ID y TELEGRAM_PRUEBAS_ID). Probar no publica nada.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={!!busy || !a.telegram} onClick={() => run('pr', async () => {
            const r = await api().probar();
            setPrueba(`@${r.bot} llega a «${r.chat}»${r.pruebas ? ' (chat de pruebas)' : ''}`);
          }, 'El bot responde')}>Probar el bot</Button>
          {prueba && <span className="text-[13px] text-emerald-300">{prueba}</span>}
        </div>
      </div>
      {err && <ErrorBox error={err} />}
    </div>
  );
}

export default function CanalTab() {
  const [vista, setVista] = useState<Vista>('bandeja');
  return (
    <div className="flex flex-col gap-4">
      <Tabs value={vista} onChange={setVista} items={[{ value: 'bandeja', label: 'Bandeja' }, { value: 'registro', label: 'Registro' }, { value: 'ajustes', label: 'Ajustes' }]} />
      {vista === 'bandeja' && <Bandeja />}
      {vista === 'registro' && <Registro />}
      {vista === 'ajustes' && <Ajustes />}
    </div>
  );
}

// Telegram (/telegram, sólo administradores; server/services/bets/canal): el centro de control del canal, en su propia pantalla del
// menú desde el 15-12-2026 (antes era una pestaña de Administración y costaba encontrarla). Lo que un administrador registra en el
// cupón con «Subir a Telegram» deja aquí su pronóstico listo (texto y tarjeta), y sólo sale al canal al pulsar «Publicar». Si al
// jugador o luchador le falta la foto, se le pone aquí mismo. Los resultados, los buenos días y los resúmenes (de lo publicado) salen
// solos cuando el automático está encendido; arriba se ve qué toca hoy y cómo va el mes. Todo lo publicado queda en el registro
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, Link2, Upload } from 'lucide-react';
import type { CanalAgenda, CanalAjustes, CanalFalta, CanalHorarios, CanalKind, CanalPost, CanalState } from '@/lib/types';
import { useApp } from '@/lib/app-context';
import { Badge, Button, Empty, ErrorBox, Field, Loading, PageHeader, Select, Tabs, inputCls } from '@/components/ui';
import { Toggle } from '@/components/sport';
import { KpiStrip, panel } from '@/components/viz';
import { cn, decimal, stakeCanalDe, units } from '@/lib/format';
import { fmtWhen } from '@/views/admin/shared';
import { squareJpeg } from '@/lib/img';

type Vista = 'bandeja' | 'a-mano' | 'registro' | 'ajustes';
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
// La cabecera y el número del menú: cada minuto, y al momento tras publicar, descartar o cambiar algo (useRun recarga ['admin', 'canal'])
export const useCanalResumen = (on = true) => useQuery({ queryKey: ['admin', 'canal', 'resumen'], queryFn: () => api().resumen(), enabled: on, refetchInterval: 60e3 });
const usePanel = (vista: Exclude<Vista, 'a-mano'>) => useQuery({ queryKey: ['admin', 'canal', vista], queryFn: () => api().panel(vista), refetchInterval: 30e3 });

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
    </div>
  );
}

function Tarjeta({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['admin', 'canal', 'tarjeta', id], queryFn: () => api().tarjeta(id), staleTime: Infinity, retry: false });
  if (q.isLoading) return <div className="grid aspect-[4/5] w-full place-items-center rounded-lg bg-zinc-900 text-xs text-zinc-500">Pintando la tarjeta…</div>;
  if (q.error) return <p className="text-xs text-rose-300">{(q.error as Error).message}</p>;
  return <img src={q.data!.png} alt="Tarjeta que se publicará" className="w-full rounded-lg ring-1 ring-zinc-800" />;
}

// La foto que le falta a un jugador o luchador del pronóstico: el enlace de su página en SofaScore o una del ordenador (cualquier
// formato que abra el navegador: se recorta en cuadrado y se pasa a JPEG). Se guarda como su foto para las próximas tarjetas; la de
// un tenista, en Tenis → Jugadores (la misma del ranking). Después se rehace la tarjeta
function FaltaFoto({ p, f }: { p: CanalPost; f: CanalFalta }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const { busy, err, run } = useRun();
  const poner = (get: () => Promise<{ url?: string; image?: string }>) => run('foto', async () => {
    const x = await get();
    if (f.deporte === 'tennis') {
      const tour = f.tour ?? 'atp';
      if (x.url) await window.api.tennis.sofascorePhoto(tour, f.nombre, x.url);
      else await window.api.tennis.uploadPhoto(tour, f.nombre, x.image!);
      // También es la de su fila en Jugadores y la de su ficha
      void qc.invalidateQueries({ queryKey: ['tennis', 'rankings'] });
      void qc.invalidateQueries({ queryKey: ['tennis', 'profile'] });
      await api().rehacer(p.id);
    } else {
      await api().foto(p.id, { nombre: f.nombre, ...x });
    }
    setUrl('');
  }, `Foto de ${f.nombre} puesta`);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-amber-500/40 bg-amber-500/5 p-3">
      <div className="flex items-center gap-2 text-[13px] text-amber-200">
        <ImageOff size={14} className="shrink-0" /><span className="min-w-0">Falta la foto de <b className="font-semibold">{f.nombre}</b></span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={url} onChange={e => setUrl(e.target.value)} placeholder="Enlace de su página en SofaScore" disabled={!!busy}
          className={cn(inputCls, 'h-9 min-w-[200px] flex-1 text-[13px]')} />
        <Button size="sm" variant="secondary" disabled={!!busy || !url.trim()} onClick={() => poner(async () => ({ url: url.trim() }))}>
          <Link2 size={13} />{busy ? 'Poniendo…' : 'Traer'}
        </Button>
        <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => file.current?.click()}><Upload size={13} />Subir foto</Button>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => {
          const fl = e.target.files?.[0];
          e.target.value = '';
          if (fl) void poner(async () => ({ image: await squareJpeg(fl) }));
        }} />
      </div>
      {err && <p className="text-xs text-rose-300">{err}</p>}
      <p className="text-[11px] text-zinc-500">Queda como su foto{f.deporte === 'tennis' ? ' en el ranking de tenis y' : ''} para las próximas tarjetas.</p>
    </div>
  );
}

// El stake con el que sale un pronóstico, en unidades: lo escribió quien lo subió en el cupón y aquí se cambia antes de publicar (más
// de 0 y hasta 5, a mano). Al cambiarlo se rehacen el texto y la tarjeta, y su resultado y los resúmenes lo cuentan con ese stake
const fmtStake = (v: number) => String(v).replace('.', ',');
function StakeCanal({ p }: { p: CanalPost }) {
  const { busy, err, run } = useRun();
  const [txt, setTxt] = useState(p.stake != null && p.stakeElegido ? fmtStake(p.stake) : '');
  useEffect(() => setTxt(p.stake != null && p.stakeElegido ? fmtStake(p.stake) : ''), [p.stake, p.stakeElegido]);
  const s = stakeCanalDe(txt);
  const cambia = s != null && (s !== p.stake || !p.stakeElegido);
  const poner = () => { if (cambia && !busy) void run('stk', () => api().editar(p.id, { stake: s! }), `Stake ${fmtStake(s!)} puesto`); };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-zinc-400">Stake</span>
        <input inputMode="decimal" value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') poner(); }}
          placeholder="0 a 5" aria-label="Stake en unidades" disabled={!!busy}
          className={cn(inputCls, 'h-8 w-24 font-mono text-[13px] tnum', txt && s == null && 'ring-1 ring-inset ring-rose-500/60')} />
        <span className="text-xs text-zinc-500">u</span>
        <Button size="sm" variant="secondary" disabled={!!busy || !cambia} onClick={poner}>{busy ? 'Rehaciendo…' : 'Cambiar'}</Button>
      </div>
      {txt && s == null && <p className="text-xs text-rose-300">Tiene que ser más de 0 y hasta 5.</p>}
      {!p.stakeElegido && p.stake != null && (
        <p className="text-xs text-amber-300/90">Nadie lo eligió: sale del importe entre la unidad ({fmtStake(p.stake)} u). Escribe uno antes de publicar.</p>
      )}
      {err && <p className="text-xs text-rose-300">{err}</p>}
    </div>
  );
}

function Borrador({ p, oficial }: { p: CanalPost; oficial: string | null }) {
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
          {p.autor && <span>de <b className="font-medium text-zinc-300">{p.autor}</b></span>}
          {p.copia && <span title="Si no se publica, se borra de esa cuenta">apuntada en {oficial ?? 'la cuenta oficial'}</span>}
          {p.flyer && <span>flyer {p.flyer}</span>}
          <span>{fmtWhen(p.createdAt)}</span>
        </div>
        {p.error && <p className="text-[13px] text-rose-300">No salió: {p.error}</p>}
        {p.kind === 'pronostico' && <StakeCanal p={p} />}
        {p.kind === 'pronostico' && p.faltan.map(f => <FaltaFoto key={`${f.deporte}|${f.nombre}`} p={p} f={f} />)}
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
  const posts = q.data!.posts ?? [];
  if (!posts.length) return <Empty>No hay nada por publicar. Al registrar una apuesta en el cupón con «Subir a Telegram», su pronóstico aparece aquí listo para publicar.</Empty>;
  return <div className="flex flex-col gap-4">{posts.map(p => <Borrador key={p.id} p={p} oficial={q.data!.ajustes.oficialNombre} />)}</div>;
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
              <span>{fmtWhen(p.publishedAt ?? p.createdAt)}{p.autor ? ` · de ${p.autor}` : ''}{p.por ? ` · ${p.por}` : ''}</span>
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
  const guardar = (p: Partial<Omit<CanalAjustes, 'telegram' | 'oficialNombre'>>, ok: string) => run('aj', () => api().ajustes(p), ok);
  return (
    <div className="flex flex-col gap-4">
      <div className={cn(panel, 'flex flex-col gap-4 p-4')}>
        <p className="text-xs text-zinc-500">
          Los pronósticos llegan a la bandeja cuando un administrador registra su apuesta en el cupón con «Subir a Telegram». La apuesta se
          apunta en la cuenta oficial con el stake de Telegram, y en la de quien la sube sólo si marca «Contar en mis estadísticas».
          Si no llega a publicarse o se retira, se borra de la cuenta oficial. Los resúmenes cuentan lo publicado.
        </p>
        <Field label="Cuenta oficial" hint="Donde se apuntan las apuestas que se suben a Telegram: sus estadísticas son las del canal. Con «Ninguna», cada apuesta se queda en la cuenta de quien la sube.">
          <Select value={a.oficial ?? ''} disabled={!!busy || users.isLoading} onChange={e => guardar({ oficial: e.target.value || null }, e.target.value ? 'Cuenta oficial cambiada' : 'Sin cuenta oficial')}>
            <option value="">Ninguna</option>
            {a.oficial && !users.data?.some(u => u.id === a.oficial) && <option value={a.oficial}>{a.oficialNombre ?? a.oficial}</option>}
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

// Publicar a mano, en su pestaña: necesita la lista de flyers
function AManoTab() {
  const q = usePanel('ajustes');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  return <AMano flyers={q.data!.flyers} />;
}

// Lo automático de hoy: a su hora, publicado, fallado o que no salió (apagado, o un resumen sin pronósticos resueltos, que no se publica)
function estadoAgenda(x: CanalAgenda, activo: boolean): [string, 'neutral' | 'success' | 'danger' | 'warning' | 'info'] {
  if (x.state === 'error') return ['Falló: mira la bandeja', 'danger'];
  if (x.state) return STATE[x.state];
  if (!activo) return ['Automático apagado', 'neutral'];
  if (!x.pasada) return [`A las ${x.hora}`, 'info'];
  return [x.kind === 'buenos_dias' ? 'No salió' : 'No sale: nada resuelto', 'neutral'];
}

// Arriba de la pantalla: cómo está el canal, cuánto falta por publicar, cómo va el mes de lo publicado y qué sale solo hoy
function Cabecera() {
  const q = useCanalResumen();
  if (q.isLoading) return <Loading label="Mirando el canal…" />;
  if (q.error) return <ErrorBox error={q.error} />;
  const r = q.data!;
  const m = r.mes;
  return (
    <div className={cn(panel, 'flex flex-col gap-3 p-4')}>
      <Estado a={r.ajustes} />
      <KpiStrip className="rounded-lg ring-1 ring-inset ring-zinc-800" items={[
        { label: 'Por publicar', value: r.pendientes, sub: r.pendientes ? 'en la bandeja' : 'nada pendiente' },
        { label: 'En juego', value: r.enJuego, sub: 'publicados sin resultado' },
        { label: r.ajustes.pruebas ? 'Mes (pruebas)' : 'Este mes', value: m.picks ? units(m.u) : '—', sub: `${m.picks} resuelto${m.picks === 1 ? '' : 's'}` },
        { label: 'Yield', value: m.picks ? `${m.yield > 0 ? '+' : ''}${decimal(m.yield, 1)} %` : '—', sub: m.picks ? `${m.ganadas}-${m.perdidas}${m.nulas ? `-${m.nulas}` : ''}` : '' },
        { label: 'Acierto', value: m.ganadas + m.perdidas ? `${decimal(m.acierto, 0)} %` : '—' }
      ]} />
      <div className="flex flex-col gap-1.5">
        <div className="text-xs text-zinc-500">Hoy sale solo</div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {r.agenda.map(x => {
            const [txt, tone] = estadoAgenda(x, r.ajustes.activo);
            return (
              <div key={x.kind} className="flex items-center gap-2 text-[13px]">
                <span className="text-zinc-200">{KIND[x.kind]}</span>
                <span className="font-mono text-zinc-500 tnum">{x.hora}</span>
                <Badge tone={tone}>{txt}</Badge>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const VISTAS: Vista[] = ['bandeja', 'a-mano', 'registro', 'ajustes'];

export default function TelegramView() {
  const { viewParam, go } = useApp();
  const vista: Vista = VISTAS.includes(viewParam as Vista) ? (viewParam as Vista) : 'bandeja';
  const n = useCanalResumen().data?.pendientes ?? 0;
  return (
    <>
      <PageHeader title="Telegram" subtitle="El canal de Sharpex: los pronósticos por publicar, lo que sale solo, lo publicado y sus ajustes" />
      <div className="flex flex-col gap-4">
        <Cabecera />
        <Tabs value={vista} onChange={v => go('telegram', v === 'bandeja' ? undefined : v)} items={[
          { value: 'bandeja', label: <>Bandeja{n > 0 && <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 text-[11px] font-semibold text-amber-300 tnum">{n}</span>}</> },
          { value: 'a-mano', label: 'Publicar a mano' },
          { value: 'registro', label: 'Registro' },
          { value: 'ajustes', label: 'Ajustes' }
        ]} />
        {vista === 'bandeja' && <Bandeja />}
        {vista === 'a-mano' && <AManoTab />}
        {vista === 'registro' && <Registro />}
        {vista === 'ajustes' && <Ajustes />}
      </div>
    </>
  );
}

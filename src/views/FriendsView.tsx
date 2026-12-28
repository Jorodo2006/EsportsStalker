// Amigos: añadir a alguien por su nombre de usuario (tiene que aceptar), el chat con cada uno y las apuestas que te han
// enviado, con cómo van ahora (ganada, perdida, pendiente…). Mientras están pendientes se pueden copiar a tus apuestas con tu
// propio importe; una ya resuelta, no. Lo que se envía no lleva el importe ni las notas de quien la envía
// (server/services/bets/friends.js). Las apuestas se pasan desde el chat o desde Mis apuestas (ShareDialog).
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { onChat, takeChat } from '@/lib/alert-focus';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, MessageCircle, Send, UserMinus, UserPlus, X } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { friendsError as errMsg, useFriends, useInbox } from '@/lib/friends';
import { useMedia } from '@/lib/use-media';
import { useBackLayer } from '@/lib/history';
import { STATUS_LABEL, STATUS_TONE, cn, odd } from '@/lib/format';
import type { Bet, ChatItem, FriendRow, LegStatus, SharedBet, SharedBetData, SharedState } from '@/lib/types';
import { Badge, Button, Card, Dialog, Empty, ErrorBox, Field, Input, Loading, PageHeader, panelCls } from '@/components/ui';
import '@/views/basket/moderno.css';
import '@/views/paginas.css';

const SPORT_NAME: Record<string, string> = { basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA', lol: 'Esports', mix: 'Varios' };
const when = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });

// Copiar a tus apuestas una que te han pasado: se abre el formulario con lo apostado y sin importe (cada uno pone el suyo)
function useCopyBet() {
  const qc = useQueryClient();
  const { openBet } = useApp();
  return (shareId: string, from: string, b: SharedBetData, note: string) => {
    openBet({
      sport: b.sport, league: b.league, event: b.event, market: b.market, selection: b.selection, bookmaker: b.bookmaker, odds: b.odds,
      // La cuota es de cuando la apuntó: con el partido empezado ya no vale, salvo que escribas la de tu boleto
      ...(b.ref ? { quote: { sport: b.ref.sport, match: b.ref.match, start: b.ref.start } } : {}),
      ...(b.legs?.length ? { legs: b.legs.map(l => ({ ...l, status: 'pending' as const, ...(l.ref ? { quote: { sport: l.ref.sport, match: l.ref.match, start: l.ref.start } } : {}) })) } : {}), ...(b.ref ? { ref: b.ref } : {}),
      status: 'pending', notes: `Me la pasó ${from}${note ? `: ${note}` : ''}`
    });
    window.api.shared.copied(shareId).then(() => { qc.invalidateQueries({ queryKey: ['shared'] }); qc.invalidateQueries({ queryKey: ['chat'] }); }).catch(() => {});
  };
}

export default function FriendsView() {
  const qc = useQueryClient();
  const { toast } = useApp();
  const f = useFriends(), s = useInbox();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  // Lo abierto a la derecha: el chat con un amigo o las apuestas recibidas. En pantallas anchas siempre hay algo abierto (la
  // conversación más reciente); en el móvil, primero la lista y al tocar una, la conversación a pantalla completa
  const wide = useMedia('(min-width: 768px)');
  // Desde la notificación de un mensaje se abre el chat de quien escribe (lib/alert-focus.ts), también con la pantalla ya abierta
  const [sel, setSel] = useState<string | null>(() => takeChat());
  useEffect(() => onChat(id => { takeChat(); setSel(id); }), []);
  const friends = f.data?.friends ?? [];
  // Un amigo que ya no está (lo has quitado) no deja la parte de la derecha vacía
  const valid = sel === RECEIVED || friends.some(u => u.id === sel) || !f.data;
  const open = sel && valid ? sel : wide && f.data ? (friends[0]?.id ?? RECEIVED) : null;
  const chatWith = friends.find(u => u.id === open) ?? null;
  // En el móvil la conversación tapa la lista: atrás del navegador vuelve a ella, como la flecha de arriba
  useBackLayer(!wide && !!open, () => setSel(null));
  // Al ver las recibidas, dejan de contar como nuevas
  useEffect(() => {
    if (open === RECEIVED && s.data?.unseen) window.api.shared.seen().then(() => qc.invalidateQueries({ queryKey: ['shared'] })).catch(() => {});
  }, [open, s.data?.unseen, qc]);

  const run = async (p: Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await p; if (ok) toast(ok); qc.invalidateQueries({ queryKey: ['friends'] }); }
    catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    run(window.api.friends.request(name.trim()).then(r => { toast(r.status === 'accepted' ? `${r.username} y tú ya sois amigos` : `Solicitud enviada a ${r.username}`); setName(''); }));
  };

  return (
    <div className="bk-moderno pg">
      <PageHeader title="Amigos" subtitle="Habla con tus amigos y pasaos las apuestas que registráis" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]">
        {(wide || !open) && (
          <div className="flex min-w-0 flex-col gap-5">
            {f.isLoading ? <Loading label="Cargando tus amigos…" /> : f.error ? <ErrorBox error={f.error} /> : <>
              <div className={cn(panelCls, 'overflow-hidden')}>
                <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
                  <h3 className="text-[15px] font-semibold text-zinc-50">Conversaciones</h3>
                  <span className="text-[11px] text-zinc-500">{friends.length || ''}</span>
                </div>
                <ul className="divide-y divide-zinc-800/60 border-t border-zinc-800/60">
                  <li>
                    <ConvRow active={open === RECEIVED} onClick={() => setSel(RECEIVED)} title="Apuestas que te han pasado"
                      sub={s.data?.list.length ? `${s.data.list.length} en los últimos 60 días` : 'Ninguna todavía'} unread={s.data?.unseen ?? 0} icon={<Send size={14} />} />
                  </li>
                  {friends.map(u => (
                    <li key={u.id}>
                      <ConvRow active={open === u.id} onClick={() => setSel(u.id)} title={u.username} sub={u.preview ?? 'Todavía no os habéis escrito'}
                        when={u.last} unread={u.unread} />
                    </li>
                  ))}
                  {f.data!.outgoing.map(u => (
                    <li key={u.id} className="flex items-center gap-2 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm text-zinc-400">{u.username}</div>
                        <div className="text-xs text-zinc-500">pendiente de aceptar</div>
                      </div>
                      <button type="button" disabled={busy} onClick={() => run(window.api.friends.remove(u.id))} title="Cancelar la solicitud" aria-label={`Cancelar la solicitud a ${u.username}`}
                        className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100"><X size={14} /></button>
                    </li>
                  ))}
                </ul>
                {!friends.length && !f.data!.outgoing.length && (
                  <p className="border-t border-zinc-800/60 px-4 py-3 text-[13px] text-zinc-400">Todavía no tienes amigos en Sharpex. Añade a alguien por su nombre de usuario y, cuando acepte, podréis escribiros y pasaros apuestas.</p>
                )}
              </div>
              {!!f.data!.incoming.length && (
                <Card title="Solicitudes" action={<Badge tone="warning">{f.data!.incoming.length}</Badge>}>
                  <ul className="-mx-5 -my-3 divide-y divide-zinc-800/60">
                    {f.data!.incoming.map(u => (
                      <li key={u.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-100">{u.username}</span>
                        <Button size="sm" disabled={busy} onClick={() => run(window.api.friends.accept(u.id).then(() => setSel(u.id)), `${u.username} y tú ya sois amigos`)}><Check size={14} />Aceptar</Button>
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(window.api.friends.remove(u.id))}>Rechazar</Button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>}
            <Card title="Añadir un amigo">
              <form onSubmit={add} className="flex flex-col gap-3">
                <Field label="Su nombre de usuario" hint="El que usa para entrar en Sharpex. Tendrá que aceptar la solicitud.">
                  <Input value={name} onChange={e => setName(e.target.value)} placeholder="nombre de usuario" autoComplete="off" maxLength={40} />
                </Field>
                <Button type="submit" disabled={busy || !name.trim()}><UserPlus size={15} />Enviar solicitud</Button>
              </form>
            </Card>
          </div>
        )}
        {open && (
          <div className="min-w-0">
            {open === RECEIVED ? <Received q={s} back={wide ? undefined : () => setSel(null)} />
              : chatWith ? <Chat key={chatWith.id} friend={chatWith} back={wide ? undefined : () => setSel(null)}
                onRemove={() => confirm(`¿Dejar de ser amigo de ${chatWith.username}?`) && run(window.api.friends.remove(chatWith.id)).then(() => setSel(null))} />
              : null}
          </div>
        )}
      </div>
    </div>
  );
}

const RECEIVED = 'recibidas';
// Hora de lo último: hoy, la hora; esta semana, el día; si no, la fecha
function ago(iso: string) {
  const d = new Date(iso), days = (Date.now() - +d) / 864e5;
  const tz = { timeZone: 'Europe/Madrid' } as const;
  if (d.toLocaleDateString('es-ES', tz) === new Date().toLocaleDateString('es-ES', tz)) return d.toLocaleTimeString('es-ES', { ...tz, hour: '2-digit', minute: '2-digit' });
  if (days < 6) return d.toLocaleDateString('es-ES', { ...tz, weekday: 'short' });
  return d.toLocaleDateString('es-ES', { ...tz, day: 'numeric', month: 'short' });
}

// Una fila de la lista de conversaciones: quién, la última línea, cuándo y lo que no has leído
function ConvRow({ active, onClick, title, sub, when, unread, icon }: { active: boolean; onClick: () => void; title: string; sub: string; when?: string | null; unread: number; icon?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-current={active || undefined}
      className={cn('flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left transition', active ? 'bg-zinc-800/70' : 'hover:bg-zinc-800/40')}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={cn('flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm', unread ? 'font-semibold text-zinc-50' : 'font-medium text-zinc-100')}>
            {icon && <span className="shrink-0 text-zinc-500">{icon}</span>}<span className="truncate">{title}</span>
          </span>
          {when && <span className={cn('shrink-0 text-[11px] tnum', unread ? 'text-amber-300' : 'text-zinc-500')}>{ago(when)}</span>}
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span className={cn('min-w-0 flex-1 truncate text-xs', unread ? 'text-zinc-300' : 'text-zinc-500')}>{sub}</span>
          {unread > 0 && <span className="shrink-0 rounded bg-amber-500/20 px-1.5 text-[11px] font-semibold text-amber-300 tnum">{unread}</span>}
        </div>
      </div>
    </button>
  );
}

// Botón de volver a la lista (sólo en el móvil, donde la conversación ocupa toda la pantalla)
const Back = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" size="icon" onClick={onClick} aria-label="Volver a las conversaciones" title="Volver"><ArrowLeft size={17} /></Button>
);

// Las apuestas que te han enviado
function Received({ q, back }: { q: ReturnType<typeof useInbox>; back?: () => void }) {
  const qc = useQueryClient();
  const { toast } = useApp();
  const copyBet = useCopyBet();
  const copy = (x: SharedBet) => copyBet(x.id, x.from, x.bet, x.note);
  const hide = (x: SharedBet) => window.api.shared.hide(x.id).then(() => qc.invalidateQueries({ queryKey: ['shared'] })).catch(e => toast(errMsg(e)));

  return (
    <Card title={<>{back && <span className="-my-1 -ml-2"><Back onClick={back} /></span>}Apuestas que te han pasado</>} action={<span className="text-[11px] text-zinc-500">de los últimos 60 días</span>}>
      {q.isLoading ? <Loading label="Cargando…" /> : q.error ? <ErrorBox error={q.error} /> : !q.data!.list.length ? (
        <Empty icon={<Send size={20} />}>Cuando un amigo te pase una apuesta, saldrá aquí con cómo va. Mientras esté pendiente, podrás copiarla a tus apuestas con tu propio importe.</Empty>
      ) : (
        <ul className="-mx-5 -my-3 divide-y divide-zinc-800/60">
          {q.data!.list.map(x => {
            const b = x.bet, combo = (b.legs?.length ?? 0) > 1;
            return (
              <li key={x.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500">
                    <span className="font-medium text-zinc-300">{x.from}</span><span>{when(x.created)}</span>
                    <span>· {SPORT_NAME[b.sport || 'lol'] ?? b.sport}</span>
                    {!x.seen && <Badge tone="warning">nueva</Badge>}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-medium text-zinc-50">{combo ? `Combinada de ${b.legs!.length}` : b.selection}</div>
                  <BetSub b={b} s={x} />
                  {x.note && <div className="mt-1 text-xs italic text-zinc-400">«{x.note}»</div>}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <BetState s={x} />
                  <span className="font-score text-lg font-semibold text-zinc-50 tnum">{odd(b.odds)}</span>
                  {b.bookmaker && <span className="text-xs text-zinc-500">{b.bookmaker}</span>}
                  {x.open && (
                    <Button size="sm" className="whitespace-nowrap" variant={x.copied ? 'secondary' : 'primary'} onClick={() => copy(x)} title="Abre el formulario con esta apuesta: pon tu importe y guárdala">
                      <Copy size={14} />{x.copied ? 'Copiar otra vez' : 'Copiar a mis apuestas'}
                    </Button>
                  )}
                  <button type="button" onClick={() => hide(x)} title="Quitar de la lista" aria-label="Quitar de la lista"
                    className="grid h-7 w-7 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100"><X size={14} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className={cn('mt-3 text-[11px] text-zinc-500', !q.data?.list.length && 'hidden')}>Las cuotas son las que tenía tu amigo al apostar: mira la de ahora antes de copiarla.</p>
    </Card>
  );
}

// Lo apostado, en una línea (para el chat)
const betLine = (b: SharedBetData) => ((b.legs?.length ?? 0) > 1 ? `Combinada de ${b.legs!.length}` : b.selection);
const betSub = (b: SharedBetData) => ((b.legs?.length ?? 0) > 1 ? b.legs!.map(l => `${l.selection} (${l.event})`).join(' · ') : [b.market, b.event].filter(Boolean).join(' · '));

// Cómo va ahora la apuesta que se pasó; nada si no se sabe (la original se borró o se pasó antes de guardarlo)
function BetState({ s }: { s: SharedState }) {
  return s.status ? <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge> : null;
}

// Debajo de lo apostado: en una combinada, cada selección con el color de cómo ha ido; en una simple, el mercado y el partido
const LEG_TONE: Record<LegStatus, string> = { pending: '', won: 'text-emerald-400', lost: 'text-rose-400', void: 'text-zinc-500 line-through' };
function BetSub({ b, s, extra = '' }: { b: SharedBetData; s: SharedState; extra?: string }) {
  if ((b.legs?.length ?? 0) < 2) return <div className="truncate text-xs text-zinc-400">{betSub(b)}{extra}</div>;
  return (
    <div className="truncate text-xs text-zinc-400">
      {b.legs!.map((l, i) => (
        <span key={i}>{i > 0 && ' · '}<span className={LEG_TONE[s.legStatus?.[i] ?? 'pending']}>{l.selection} ({l.event})</span></span>
      ))}
      {extra}
    </div>
  );
}
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });
const hourOf = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });

// El chat con un amigo: mensajes y apuestas pasadas por fecha. Los nuevos llegan por el aviso chat:new (FriendsBadge)
function Chat({ friend, back, onRemove }: { friend: FriendRow; back?: () => void; onRemove: () => void }) {
  const qc = useQueryClient();
  const { toast } = useApp();
  const copyBet = useCopyBet();
  const q = useQuery({ queryKey: ['chat', friend.id], queryFn: () => window.api.friends.chat(friend.id), refetchInterval: 60e3 });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const items = q.data?.items ?? [];
  // Al abrirlo y con cada mensaje, abajo del todo; al leer, el número del menú baja
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [items.length]);
  useEffect(() => { if (q.data) qc.invalidateQueries({ queryKey: ['friends'] }); }, [q.data, qc]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    try {
      const m = await window.api.friends.send(friend.id, t);
      qc.setQueryData<{ items: ChatItem[] }>(['chat', friend.id], d => ({ items: [...(d?.items ?? []), m] }));
      setText('');
    } catch (err) { toast(errMsg(err)); }
    finally { setBusy(false); }
  };
  const lastMine = [...items].reverse().find(x => x.kind === 'msg' && x.mine);

  return (
    <div className={cn(panelCls, 'flex flex-col overflow-hidden')}>
      <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-2.5">
        {back ? <Back onClick={back} /> : <span className="w-1" />}
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-zinc-50">{friend.username}</span>
        <Button size="sm" variant="secondary" onClick={() => setPick(true)} title="Elige una de tus apuestas para pasársela"><Send size={14} /><span className="hidden sm:inline">Pasar una apuesta</span><span className="sm:hidden">Apuesta</span></Button>
        <button type="button" onClick={onRemove} title={`Dejar de ser amigo de ${friend.username}`} aria-label={`Dejar de ser amigo de ${friend.username}`}
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-md text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-100"><UserMinus size={15} /></button>
      </div>
      <div ref={box} className="flex h-[55vh] min-h-72 flex-col gap-1.5 overflow-y-auto px-3 py-3 sm:px-4">
        {q.isLoading ? <Loading label="Cargando la conversación…" /> : q.error ? <ErrorBox error={q.error} /> : !items.length ? (
          <Empty icon={<MessageCircle size={20} />}>Todavía no os habéis escrito. Salúdale o pásale una apuesta.</Empty>
        ) : items.map((x, i) => {
          const newDay = i === 0 || dayOf(items[i - 1].created) !== dayOf(x.created);
          return (
            <div key={x.id} className="flex flex-col">
              {newDay && <div className="my-2 text-center text-[11px] text-zinc-500 first-letter:uppercase">{dayOf(x.created)}</div>}
              <div className={cn('flex', x.mine ? 'justify-end' : 'justify-start')}>
                {x.kind === 'msg' ? (
                  <div className={cn('max-w-[85%] rounded-[10px] px-3 py-1.5 text-sm sm:max-w-[70%]', x.mine ? 'bg-zinc-700 text-zinc-50' : 'border border-zinc-800 bg-zinc-900 text-zinc-100')}>
                    <span className="whitespace-pre-wrap break-words">{x.body}</span>
                    <span className="ml-2 align-bottom text-[10px] text-zinc-400 tnum">{hourOf(x.created)}</span>
                  </div>
                ) : (
                  <div className={cn('w-full max-w-[85%] rounded-[10px] border px-3 py-2 sm:max-w-[70%]', x.mine ? 'border-zinc-700 bg-zinc-800/60' : 'border-zinc-700 bg-zinc-900')}>
                    <div className="text-[11px] text-zinc-500">{x.mine ? 'Le pasaste una apuesta' : `${friend.username} te ha pasado una apuesta`} · {hourOf(x.created)}</div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-50">{betLine(x.bet)}</span>
                      <BetState s={x} />
                      <span className="font-score text-base font-semibold text-zinc-50 tnum">{odd(x.bet.odds)}</span>
                    </div>
                    <BetSub b={x.bet} s={x} extra={x.bet.bookmaker ? ` · ${x.bet.bookmaker}` : ''} />
                    {x.note && <div className="mt-1 text-xs italic text-zinc-400">«{x.note}»</div>}
                    {!x.mine && x.open && (
                      <Button size="sm" className="mt-2" variant={x.copied ? 'secondary' : 'primary'} onClick={() => copyBet(x.shareId, friend.username, x.bet, x.note)}
                        title="Abre el formulario con esta apuesta: pon tu importe y guárdala"><Copy size={14} />{x.copied ? 'Copiar otra vez' : 'Copiar a mis apuestas'}</Button>
                    )}
                  </div>
                )}
              </div>
              {x === lastMine && x.kind === 'msg' && x.read && <div className="mt-0.5 text-right text-[10px] text-zinc-500">Leído</div>}
            </div>
          );
        })}
      </div>
      <form onSubmit={send} className="flex items-center gap-2 border-t border-zinc-800 p-2.5">
        <Input value={text} onChange={e => setText(e.target.value)} placeholder={`Escribe a ${friend.username}…`} maxLength={1000} autoComplete="off" aria-label="Mensaje" className="flex-1" />
        <Button type="submit" disabled={busy || !text.trim()} aria-label="Enviar"><Send size={15} /><span className="hidden sm:inline">Enviar</span></Button>
      </form>
      <PickBet open={pick} friend={friend} onClose={() => setPick(false)} />
    </div>
  );
}

// Elegir una apuesta tuya para pasársela desde el chat: las pendientes primero
function PickBet({ open, friend, onClose }: { open: boolean; friend: FriendRow; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useApp();
  const q = useQuery({ queryKey: ['bets'], queryFn: () => window.api.bets.list(), enabled: open });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const list = (q.data ?? []).slice().sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.date.localeCompare(a.date)).slice(0, 25);
  const send = async (b: Bet) => {
    setBusy(true);
    try {
      await window.api.bets.share(b.id, [friend.id], note.trim() || undefined);
      qc.invalidateQueries({ queryKey: ['chat', friend.id] });
      setNote(''); onClose();
    } catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={`Pasar una apuesta a ${friend.username}`}>
      <div className="flex flex-col gap-3">
        <Field label="Mensaje (opcional)"><Input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="Por qué te gusta" /></Field>
        <p className="text-[11px] text-zinc-500">Le llega lo apostado y cómo va, sin tu importe ni tus notas. Si ya está resuelta, la verá pero no podrá copiarla.</p>
        {q.isLoading ? <Loading label="Cargando tus apuestas…" /> : !list.length ? <p className="text-sm text-zinc-400">Todavía no has registrado ninguna apuesta.</p> : (
          <ul className="-mx-1 flex max-h-[50vh] flex-col overflow-y-auto">
            {list.map(b => (
              <li key={b.id}>
                <button type="button" disabled={busy} onClick={() => send(b)}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left transition hover:bg-zinc-800 disabled:opacity-40">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-zinc-100">{betLine(b)}</div>
                    <div className="truncate text-xs text-zinc-500">{betSub(b)}</div>
                  </div>
                  <Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
                  <span className="font-score text-sm font-semibold text-zinc-50 tnum">{odd(b.odds)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

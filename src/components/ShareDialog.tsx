import { useEffect, useState } from 'react';
import { Check, Send } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { cn, odd } from '@/lib/format';
import { friendsError as errMsg, useFriends } from '@/lib/friends';
import type { Bet } from '@/lib/types';
import { Button, Dialog, Field, Input, Loading } from './ui';

// Enviar una apuesta tuya a uno o varios amigos (desde Mis apuestas)
export function ShareDialog({ bet, onClose }: { bet: Bet | null; onClose: () => void }) {
  const { toast, go } = useApp();
  const f = useFriends();
  const [to, setTo] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTo([]); setNote(''); }, [bet?.id]);
  const send = async () => {
    if (!bet || !to.length) return;
    setBusy(true);
    try { const r = await window.api.bets.share(bet.id, to, note.trim() || undefined); toast(r.sent === 1 ? 'Apuesta enviada' : `Apuesta enviada a ${r.sent} amigos`); onClose(); }
    catch (e) { toast(errMsg(e)); }
    finally { setBusy(false); }
  };
  const friends = f.data?.friends ?? [];
  return (
    <Dialog open={!!bet} onClose={onClose} title="Pasar la apuesta a un amigo">
      {bet && <div className="flex flex-col gap-4">
        <div className="rounded-md border border-zinc-800 px-3 py-2 text-sm">
          <div className="truncate font-medium text-zinc-50">{(bet.legs?.length ?? 0) > 1 ? `Combinada de ${bet.legs!.length}` : bet.selection} <span className="tnum text-zinc-400">· {odd(bet.odds)}</span></div>
          <div className="truncate text-xs text-zinc-500">{[bet.market, bet.event].filter(Boolean).join(' · ')}</div>
          <div className="mt-1 text-[11px] text-zinc-500">Le llega lo apostado y cómo va, sin tu importe ni tus notas. Si ya está resuelta, la verá pero no podrá copiarla.</div>
        </div>
        {f.isLoading ? <Loading label="Cargando tus amigos…" /> : !friends.length ? (
          <p className="text-sm text-zinc-400">Todavía no tienes amigos. <button type="button" className="cursor-pointer text-amber-400 underline" onClick={() => { onClose(); go('friends'); }}>Añade alguno</button> y, cuando acepte, podrás pasarle apuestas.</p>
        ) : <>
          <div className="flex flex-wrap gap-2">
            {friends.map(u => {
              const on = to.includes(u.id);
              return (
                <button key={u.id} type="button" aria-pressed={on} onClick={() => setTo(on ? to.filter(x => x !== u.id) : [...to, u.id])}
                  className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm transition', on ? 'border-amber-500/60 bg-amber-500/10 text-amber-200' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800')}>
                  {on && <Check size={13} />}{u.username}
                </button>
              );
            })}
          </div>
          <Field label="Mensaje (opcional)"><Input value={note} onChange={e => setNote(e.target.value)} maxLength={200} placeholder="Por qué te gusta" /></Field>
          <Button onClick={send} disabled={busy || !to.length}><Send size={15} />{to.length > 1 ? `Enviar a ${to.length} amigos` : 'Enviar'}</Button>
        </>}
      </div>}
    </Dialog>
  );
}

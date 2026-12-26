import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useFriends, useInbox } from '@/lib/friends';

// Lo que hay por mirar (solicitudes, mensajes y apuestas sin ver), para el menú. Como está siempre en pantalla, también
// recarga los amigos y el chat cuando llega un aviso (sólo le llegan al destinatario: gateway)
export function FriendsBadge() {
  const qc = useQueryClient();
  const f = useFriends(), s = useInbox();
  useEffect(() => window.api.onChat(() => {
    qc.invalidateQueries({ queryKey: ['friends'] });
    qc.invalidateQueries({ queryKey: ['shared'] });
    qc.invalidateQueries({ queryKey: ['chat'] });
  }), [qc]);
  const unread = (f.data?.friends ?? []).reduce((n, u) => n + (u.unread || 0), 0);
  const n = (f.data?.incoming.length ?? 0) + (s.data?.unseen ?? 0) + unread;
  return n ? <span className="ml-auto rounded bg-amber-500/20 px-1.5 text-[11px] font-semibold text-amber-300 tnum">{n}</span> : null;
}

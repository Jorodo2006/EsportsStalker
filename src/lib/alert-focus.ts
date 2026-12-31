// Adónde lleva una notificación más allá de la pantalla. La dirección y el enrutador sólo saben de partidos, así que lo demás se deja
// aquí al llegar y la pantalla lo recoge al abrirse (como lib/focus-player.ts):
// - Un aviso de valor (?linea=<clave>&lado=<selección>, urlOf de server/services/bets/alerts.js, o open.pick en la campana): la ficha
//   del partido abre el análisis de esa línea. Caduca al minuto, para que no se abra solo otra vez más tarde. Pulsar una selección
//   del plan (OptionCard.tsx) hace lo mismo, con via: 'plan' para que la ficha no diga que viene de un aviso.
// - El mensaje de un amigo (/amigos?con=<id>): su chat. FriendsView lo recoge al abrirse o, si ya estaba abierta, al momento.
import { useEffect, useState } from 'react';

export interface AlertPick { key: string; out: string; via?: 'plan' }
let pending: (AlertPick & { match: string; at: number }) | null = null;

export function setAlertFocus(match: string, pick: AlertPick) { pending = { match, ...pick, at: Date.now() }; }

// La de este partido sin gastarla: la ficha de fútbol elige con ella la pestaña antes de tener el partido, y la gasta la pestaña
export function peekAlertFocus(match: string): AlertPick | null {
  return pending && pending.match === match && Date.now() - pending.at < 60e3 ? { key: pending.key, out: pending.out, via: pending.via } : null;
}

// La línea del aviso con el que se ha abierto este partido, una vez
export function useAlertFocus(match: string): AlertPick | null {
  const [f] = useState(() => peekAlertFocus(match));
  useEffect(() => { if (pending?.match === match) pending = null; }, [match]);
  return f;
}

// La línea de jugador de baloncesto de una clave del comparador: player|<estadística>|<jugador en minúsculas>|<línea>
export function basketPlayerLine(key: string): { label: string; name: string; line: number | undefined } | null {
  const [k, label, name, line] = key.split('|');
  return k === 'player' && label && name ? { label, name, line: line ? Number(line) : undefined } : null;
}

let chat: string | null = null;
const listeners = new Set<(id: string) => void>();
export function openChatWith(id: string) { chat = id; listeners.forEach(f => f(id)); }
export function takeChat(): string | null { const v = chat; chat = null; return v; }
export function onChat(f: (id: string) => void) { listeners.add(f); return () => { listeners.delete(f); }; }

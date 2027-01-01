// CS2, Valorant y Dota 2: de cuándo es la lista si hace más de una hora que no se puede leer Liquipedia (nos limita o no responde)
import { AlertTriangle } from 'lucide-react';
import { shortDay } from '@/lib/format';
import { useNow } from '@/lib/use-started';

export function PediaAge({ at }: { at?: string | null }) {
  const now = useNow(60_000, !!at);
  if (!at || now - +new Date(at) < 3600e3) return null;
  return (
    <p role="status" className="flex items-start gap-2 text-sm text-zinc-300">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-zinc-400" />
      <span>Lista leída el {shortDay(at, now)} a las {new Date(at).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}: ahora no podemos actualizarla. Puede haber cambios de hora, y los partidos ya empezados no salen hasta que vuelva.</span>
    </p>
  );
}

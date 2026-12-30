// Centro de control: el botón de los administradores en la cabecera del móvil y arriba del menú lateral. Abre una ventana para ir directo
// a Administración, Telegram o los ajustes de la app (del administrador: valen para todos). A quien no es administrador no se le pinta,
// porque las tres pantallas son sólo suyas; lo de cada usuario (contraseña, banca, avisos) sigue en Tu cuenta
import { useState } from 'react';
import { ChevronRight, Gauge, Send, Settings as Cog, Shield } from 'lucide-react';
import { useApp, type View } from '@/lib/app-context';
import { cn } from '@/lib/format';
import { useCanalResumen } from '@/lib/canal';
import { useUser } from '@/components/AuthGate';
import { Dialog } from '@/components/ui';
import { preloadPage } from '@/views/pages';

const PLACES: { view: View; label: string; text: string; icon: typeof Shield }[] = [
  { view: 'admin', label: 'Administración', text: 'Cuentas, registro de actividad, fuentes, uso y acierto del modelo', icon: Shield },
  { view: 'telegram', label: 'Telegram', text: 'Lo que falta por publicar, lo publicado y los ajustes del canal', icon: Send },
  { view: 'settings', label: 'Ajustes de la app', text: 'Moneda, casas, cuotas automáticas y registro de cuentas: valen para todos', icon: Cog }
];
const MINE = new Set<View>(PLACES.map(p => p.view));

export function ControlCenter({ className }: { className?: string }) {
  const isAdmin = !!useUser().data?.isAdmin;
  return isAdmin ? <Center className={className} /> : null;
}

function Center({ className }: { className?: string }) {
  const { app, view, go } = useApp();
  const [open, setOpen] = useState(false);
  // Los pronósticos que esperan en la bandeja de Telegram: en el botón y en su fila, para no tener que entrar a mirarlo
  const pending = useCanalResumen().data?.pendientes ?? 0;
  const to = (v: View) => { setOpen(false); go(v); };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Centro de control" aria-label={pending ? `Centro de control: ${pending} por publicar en Telegram` : 'Centro de control'}
        aria-current={MINE.has(view)}
        className={cn('relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 ring-1 ring-inset ring-zinc-800 transition hover:bg-zinc-900 hover:text-zinc-100 aria-[current=true]:text-amber-300', className)}>
        <Gauge size={16} />
        {pending > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded bg-amber-500 px-1 text-center text-[10px] font-semibold leading-4 text-zinc-950 tnum">{pending > 9 ? '9+' : pending}</span>}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Centro de control" portal>
        <ul className="-mx-4 -my-4 divide-y divide-white/[.06] sm:-mx-6 sm:-my-6">
          {PLACES.map(({ view: v, label, text, icon: Icon }) => (
            <li key={v}>
              <button type="button" onClick={() => to(v)} onPointerEnter={() => preloadPage(v, app)} aria-current={view === v}
                className={cn('flex w-full cursor-pointer items-center gap-3.5 px-4 py-4 text-left transition hover:bg-white/[.04] sm:px-6', view === v && 'bg-[var(--acento-fondo)]')}>
                <Icon size={20} className="shrink-0 text-[var(--acc-300)]" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[15px] font-semibold text-zinc-50">
                    {label}
                    {v === 'telegram' && pending > 0 && <span className="rounded bg-amber-500/20 px-1.5 text-[11px] font-semibold text-amber-300 tnum">{pending} por publicar</span>}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-zinc-400">{text}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-zinc-500" />
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}

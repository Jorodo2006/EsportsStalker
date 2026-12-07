import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApp } from '@/lib/app-context';
import { useUser } from '@/components/AuthGate';
import { Button } from '@/components/ui';
import type { OddsCheck } from '@/lib/types';

// «Estaba» / «Ya no estaba»: lo que se ha visto en la casa al comprobar una surebet o una línea rara. Sólo administradores; el
// resumen, en Administración → Comprobaciones. Se puede cambiar la respuesta: cuenta la última
export function CheckButtons({ c }: { c: Omit<OddsCheck, 'ok'> }) {
  const admin = !!useUser().data?.isAdmin;
  const { toast } = useApp();
  const qc = useQueryClient();
  const [ok, setOk] = useState<boolean | null>(null);
  if (!admin) return null;
  async function send(v: boolean) {
    const prev = ok;
    setOk(v);
    try { await window.api.odds.check({ ...c, ok: v }); qc.invalidateQueries({ queryKey: ['admin', 'checks'] }); }
    catch (e) { setOk(prev); toast((e as Error).message); }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800/70 px-4 py-2 text-xs text-zinc-500" role="group" aria-label="Comprobación en la casa">
      <span className="mr-auto">{ok === null ? '¿Seguía así en las casas?' : 'Apuntado. Gracias.'}</span>
      <Button size="sm" variant={ok === true ? 'secondary' : 'ghost'} aria-pressed={ok === true} onClick={() => send(true)}>Estaba</Button>
      <Button size="sm" variant={ok === false ? 'secondary' : 'ghost'} aria-pressed={ok === false} onClick={() => send(false)}>Ya no estaba</Button>
    </div>
  );
}

// Perfil público: el ajuste de usuario publicProfile (store.js) decide si sale en el ranking de apostadores (RankingView,
// server/services/bets/ranking.js). Se cambia en Tu cuenta y desde el propio ranking. Nunca se enseña dinero
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApp } from '@/lib/app-context';
import { cn } from '@/lib/format';
import { Toggle } from './sport';
import { Card } from './ui';

export function usePublicProfile() {
  const { settings, saveSettings, toast } = useApp();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const set = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await saveSettings({ publicProfile: on });
      qc.invalidateQueries({ queryKey: ['ranking'] });
      toast(on ? 'Tu perfil es público: sales en el ranking' : 'Tu perfil es privado: ya no sales en el ranking');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return { on: !!settings?.publicProfile, busy, set };
}

// En Tu cuenta: el interruptor, qué se enseña y qué no, y los enlaces al ranking y a cómo se ve el perfil
export function PublicProfileCard({ username }: { username?: string }) {
  const { go } = useApp();
  const { on, busy, set } = usePublicProfile();
  const link = 'cursor-pointer font-medium text-zinc-200 underline decoration-zinc-600 underline-offset-2 transition hover:text-zinc-50';
  return (
    <Card title="Perfil público" action={<span className={cn(busy && 'opacity-50')}><Toggle on={on} onChange={set} label={on ? 'Público' : 'Privado'} /></span>}>
      <p className="text-sm text-zinc-400">
        Público, sales en el <button type="button" className={link} onClick={() => go('ranking')}>ranking de apostadores</button> con tu nombre de
        usuario, tus unidades, tu yield, tu acierto y tus últimas apuestas comprobadas: partido, mercado, cuota y resultado.
      </p>
      <p className="mt-2 text-sm text-zinc-400">Nunca tu dinero: ni lo que apuestas, ni tu banca, ni tus notas.</p>
      {username && (
        <p className="mt-3 text-xs text-zinc-500">
          {on ? 'Ahora lo puede ver cualquiera, también sin cuenta.' : 'Ahora es privado: sólo lo ves tú.'}{' '}
          <button type="button" className={link} onClick={() => go('ranking', username)}>{on ? 'Ver mi perfil' : 'Ver cómo quedaría'}</button>
        </p>
      )}
    </Card>
  );
}

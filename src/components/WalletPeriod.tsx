// Qué apuestas cuentan en la cartera y en las cifras de Mis apuestas (lib/wallet-from.ts). En Mis apuestas y en Tu cuenta
import { useState } from 'react';
import { useApp } from '@/lib/app-context';
import { Input, Tabs } from '@/components/ui';

type Mode = 'all' | 'year' | 'date';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

export function WalletPeriod() {
  const { settings, saveSettings, toast } = useApp();
  const from = settings?.walletFrom || '';
  const [picking, setPicking] = useState(false);
  const mode: Mode = picking ? 'date' : from === 'year' ? 'year' : from ? 'date' : 'all';
  const save = (v: string) => saveSettings({ walletFrom: v }).catch(e => toast((e as Error).message));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tabs<Mode> value={mode} onChange={m => { setPicking(m === 'date'); if (m !== 'date') save(m === 'year' ? 'year' : ''); }}
        items={[{ value: 'all', label: 'Todas' }, { value: 'year', label: 'Este año' }, { value: 'date', label: 'Desde un día' }]} />
      {mode === 'date' && (
        <Input type="date" aria-label="Contar desde este día" className="w-40" max={today()} defaultValue={/^\d/.test(from) ? from : ''}
          onChange={e => { if (/^20\d{2}-\d{2}-\d{2}$/.test(e.target.value)) save(e.target.value).then(() => setPicking(false)); }} />
      )}
    </div>
  );
}

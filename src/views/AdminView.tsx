import { useState } from 'react';
import { PageHeader, Tabs } from '@/components/ui';
import UsersTab from '@/views/admin/UsersTab';
import ActivityTab from '@/views/admin/ActivityTab';
import ModelTab from '@/views/admin/ModelTab';
import Bet365Tab from '@/views/admin/Bet365Tab';
import CanalTab from '@/views/admin/CanalTab';
import ChecksTab from '@/views/admin/ChecksTab';

type Tab = 'users' | 'activity' | 'model' | 'bet365' | 'checks' | 'canal';

// Administración: sólo la ven los administradores (el gateway y bets lo comprueban otra vez). Cada pestaña pide lo suyo al
// abrirse; no hay consultas periódicas
export default function AdminView() {
  const [tab, setTab] = useState<Tab>('users');
  return (
    <>
      <PageHeader title="Administración" subtitle="Cuentas de los usuarios, registro de lo que ocurre en la app, acierto del modelo, comprobaciones y canal de Telegram" />
      <div className="mb-4">
        <Tabs value={tab} onChange={setTab} items={[{ value: 'users', label: 'Usuarios' }, { value: 'activity', label: 'Actividad' }, { value: 'model', label: 'Acierto del modelo' }, { value: 'bet365', label: 'Bet365' }, { value: 'checks', label: 'Comprobaciones' }, { value: 'canal', label: 'Telegram' }]} />
      </div>
      {tab === 'users' && <UsersTab />}
      {tab === 'activity' && <ActivityTab />}
      {tab === 'model' && <ModelTab />}
      {tab === 'bet365' && <Bet365Tab />}
      {tab === 'canal' && <CanalTab />}
      {tab === 'checks' && <ChecksTab />}
    </>
  );
}

import { useEffect, useState } from 'react';
import { useApp } from '@/lib/app-context';
import { PageHeader, Tabs } from '@/components/ui';
import UsersTab from '@/views/admin/UsersTab';
import ActivityTab from '@/views/admin/ActivityTab';
import ModelTab from '@/views/admin/ModelTab';
import Bet365Tab from '@/views/admin/Bet365Tab';
import CanalTab from '@/views/admin/CanalTab';
import ChecksTab from '@/views/admin/ChecksTab';
import SourcesTab from '@/views/admin/SourcesTab';
import UsageTab from '@/views/admin/UsageTab';

type Tab = 'users' | 'activity' | 'model' | 'bet365' | 'checks' | 'canal' | 'sources' | 'usage';
// Las que tienen dirección propia (/admin/fuentes: adonde llevan los avisos de fuentes caídas; src/lib/route.ts)
const FROM_PARAM: Record<string, Tab> = { fuentes: 'sources', uso: 'usage', modelo: 'model' };

// Administración: sólo la ven los administradores (el gateway y bets lo comprueban otra vez). Cada pestaña pide lo suyo al
// abrirse; no hay consultas periódicas
export default function AdminView() {
  const { viewParam } = useApp();
  const [tab, setTab] = useState<Tab>(() => FROM_PARAM[viewParam ?? ''] ?? 'users');
  useEffect(() => { const t = FROM_PARAM[viewParam ?? '']; if (t) setTab(t); }, [viewParam]);
  return (
    <>
      <PageHeader title="Administración" subtitle="Cuentas de los usuarios, registro de lo que ocurre en la app, acierto del modelo, comprobaciones, canal de Telegram, fuentes de datos y uso" />
      <div className="mb-4">
        <Tabs value={tab} onChange={setTab} items={[{ value: 'users', label: 'Usuarios' }, { value: 'activity', label: 'Actividad' }, { value: 'model', label: 'Acierto del modelo' }, { value: 'bet365', label: 'Bet365' }, { value: 'checks', label: 'Comprobaciones' }, { value: 'canal', label: 'Telegram' }, { value: 'sources', label: 'Fuentes' }, { value: 'usage', label: 'Uso' }]} />
      </div>
      {tab === 'users' && <UsersTab />}
      {tab === 'activity' && <ActivityTab />}
      {tab === 'model' && <ModelTab />}
      {tab === 'bet365' && <Bet365Tab />}
      {tab === 'canal' && <CanalTab />}
      {tab === 'checks' && <ChecksTab />}
      {tab === 'sources' && <SourcesTab />}
      {tab === 'usage' && <UsageTab />}
    </>
  );
}

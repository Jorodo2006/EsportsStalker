import { useEffect, useState } from 'react';
import { useApp } from '@/lib/app-context';
import { PageHeader, Tabs } from '@/components/ui';
import UsersTab from '@/views/admin/UsersTab';
import ActivityTab from '@/views/admin/ActivityTab';
import ModelTab from '@/views/admin/ModelTab';
import WeeklyTab from '@/views/admin/WeeklyTab';
import Bet365Tab from '@/views/admin/Bet365Tab';
import ChecksTab from '@/views/admin/ChecksTab';
import SourcesTab from '@/views/admin/SourcesTab';
import UsageTab from '@/views/admin/UsageTab';
import '@/views/basket/moderno.css';
import '@/views/paginas.css';

// El canal de Telegram tiene su propia pantalla (TelegramView, /telegram) desde el 15-12-2026
type Tab = 'users' | 'activity' | 'weekly' | 'model' | 'bet365' | 'checks' | 'sources' | 'usage';
// Las que tienen dirección propia (/admin/fuentes: adonde llevan los avisos de fuentes caídas; src/lib/route.ts)
const FROM_PARAM: Record<string, Tab> = { fuentes: 'sources', uso: 'usage', modelo: 'model', semanal: 'weekly' };

// Administración: sólo la ven los administradores (el gateway y bets lo comprueban otra vez). Cada pestaña pide lo suyo al
// abrirse; no hay consultas periódicas
export default function AdminView() {
  const { viewParam } = useApp();
  const [tab, setTab] = useState<Tab>(() => FROM_PARAM[viewParam ?? ''] ?? 'users');
  useEffect(() => { const t = FROM_PARAM[viewParam ?? '']; if (t) setTab(t); }, [viewParam]);
  return (
    <div className="bk-moderno pg">
      <PageHeader title="Administración" subtitle="Cuentas de los usuarios, registro de lo que ocurre en la app, resumen semanal y acierto del modelo, comprobaciones, fuentes de datos y uso" />
      <div className="ui-nav pg-muchas fade-r mb-4">
        <Tabs value={tab} onChange={setTab} items={[{ value: 'users', label: 'Usuarios' }, { value: 'activity', label: 'Actividad' }, { value: 'weekly', label: 'Resumen semanal' }, { value: 'model', label: 'Acierto del modelo' }, { value: 'bet365', label: 'Bet365' }, { value: 'checks', label: 'Comprobaciones' }, { value: 'sources', label: 'Fuentes' }, { value: 'usage', label: 'Uso' }]} />
      </div>
      {tab === 'users' && <UsersTab />}
      {tab === 'activity' && <ActivityTab />}
      {tab === 'weekly' && <WeeklyTab />}
      {tab === 'model' && <ModelTab />}
      {tab === 'bet365' && <Bet365Tab />}
      {tab === 'checks' && <ChecksTab />}
      {tab === 'sources' && <SourcesTab />}
      {tab === 'usage' && <UsageTab />}
    </div>
  );
}

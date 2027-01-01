// Avisos de cuotas: la campana con su lista (caídas y subidas fuertes en lo tuyo y recomendaciones nuevas con valor, que detecta
// el servidor en server/services/bets/alerts.js) y lo que el servidor tiene que saber del cupón para vigilarlo (WatchSync).
// Un aviso nuevo llega en vivo (alerts:new) y, con la app cerrada, como notificación del sistema (src/lib/push.ts).
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Bell, BellRing, CheckCheck, MessageCircle, Newspaper, Scale, TrendingDown, TrendingUp, Sparkles } from 'lucide-react';
import { useApp } from '@/lib/app-context';
import { cn } from '@/lib/format';
import { resyncPush } from '@/lib/push';
import { parseRoute } from '@/lib/route';
import { openChatWith, setAlertFocus } from '@/lib/alert-focus';
import type { OddsAlert, OddsWatch, Sport } from '@/lib/types';
import { useMember } from './AuthGate';
import { Button, Dialog, Empty } from './ui';

const SPORT_NAME: Record<string, string> = { lol: 'Esports', basket: 'Baloncesto', tennis: 'Tenis', football: 'Fútbol', mma: 'MMA' };
const madridDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const when = (iso: string) => {
  const d = new Date(iso), m = Math.floor((Date.now() - +d) / 60e3);
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${m} min`;
  if (m < 24 * 60) return `hace ${Math.floor(m / 60)} h`;
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' });
};

export function useAlerts() {
  const member = useMember();
  const qc = useQueryClient();
  useEffect(() => window.api.onAlert(() => qc.invalidateQueries({ queryKey: ['alerts'] })), [qc]);
  return useQuery({ queryKey: ['alerts'], queryFn: () => window.api.alerts.list(), enabled: member, staleTime: 60e3, refetchInterval: 5 * 60e3 });
}

const ICON = { drop: TrendingDown, rise: TrendingUp, value: Sparkles, news: Newspaper, sure: Scale, lines: BellRing, chat: MessageCircle, settled: CheckCheck, health: Activity } as const;
const TONE = { drop: 'text-rose-300', rise: 'text-emerald-400', value: 'text-amber-400', news: 'text-sky-300', sure: 'text-emerald-400', lines: 'text-amber-400', chat: 'text-zinc-300', settled: 'text-zinc-300', health: 'text-rose-300' } as const;

// Avisos ya seguidos desde una notificación (compartido por las dos campanas)
const followed = new Set<string>();
// El ?aviso=<id> con el que se abre la app desde una notificación. Se lee al cargar, antes de que el enrutador (lib/history.ts)
// reescriba la dirección con la ruta limpia: después ya no está. Las notificaciones de ahora ya abren en la dirección del partido
// (bootAt: sólo queda marcarlo leído); las de antes llegaban a «/» y hay que buscar el aviso para saber adónde ir
let bootAviso: string | null = (() => { try { return new URL(location.href).searchParams.get('aviso'); } catch { return null; } })();
const bootAt = typeof location !== 'undefined' && location.pathname !== '/';
// La línea del aviso de valor y el chat del mensaje de un amigo (lib/alert-focus.ts), también antes de que se limpie la dirección
(() => {
  try {
    const u = new URL(location.href);
    const key = u.searchParams.get('linea'), r = key ? parseRoute(u.pathname, u.search, 'football') : null;
    if (key && r?.match) setAlertFocus(r.match, { key, out: u.searchParams.get('lado') || '' });
    const con = u.pathname === '/amigos' ? u.searchParams.get('con') : null;
    if (con) openChatWith(con);
  } catch { /* sin dirección */ }
})();

export function AlertsBell({ className }: { className?: string }) {
  const member = useMember();
  const qc = useQueryClient();
  const q = useAlerts();
  const { go, openGame, openList } = useApp();
  const [open, setOpen] = useState(false);
  const unread = q.data?.unread ?? 0;

  // Pulsar una notificación del sistema lleva a lo que avisa. La notificación trae la dirección del partido: con la app cerrada se
  // abre ya en ella; si estaba abierta, el service worker (public/sw.js) le pasa el número y la dirección, y se va directa, sin
  // esperar a nada. Sólo las notificaciones de antes (a «/», sin dirección) buscan el aviso para saber su partido
  useEffect(() => {
    if (!member) return;
    const markRead = (id: string) => window.api.alerts.read([id]).then(() => qc.invalidateQueries({ queryKey: ['alerts'] })).catch(() => {});
    const follow = async (id: string, path?: string) => {
      if (followed.has(id)) return; // hay dos campanas (la del móvil y la del menú lateral): sólo la primera lo sigue
      followed.add(id);
      setOpen(false);
      const to = path && path.startsWith('/') && !path.startsWith('//') ? new URL(path, location.origin) : null;
      if (to && to.pathname !== '/') {
        const r = parseRoute(to.pathname, to.search, 'football');
        // Surebet: a su pantalla (/surebets)
        if (r.view === 'surebets') { go('surebets', r.param); markRead(id); return; }
        // Una apuesta resuelta: a Mis apuestas de su deporte
        if (r.view === 'bets') { openList(r.app); go('bets'); markRead(id); return; }
        // Una fuente que ha dejado de funcionar: Administración → Fuentes
        if (r.view === 'admin') { go('admin', r.param); markRead(id); return; }
        if (r.view === 'matches') {
          if (r.match) {
            const key = to.searchParams.get('linea');
            if (key) setAlertFocus(r.match, { key, out: to.searchParams.get('lado') || '' });
            openGame(r.match, r.day, r.app);
          }
          else openList(r.app, r.day);
          markRead(id);
          return;
        }
      }
      const data = await qc.fetchQuery({ queryKey: ['alerts'], queryFn: () => window.api.alerts.list(), staleTime: 0 }).catch(() => null);
      const a = data?.list.find(x => x.id === id);
      if (!a?.open) { setOpen(true); return; }
      markRead(id);
      openMatch(a);
    };
    if (bootAviso) {
      const id = bootAviso; bootAviso = null;
      if (bootAt) { followed.add(id); markRead(id); } else follow(id);
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'aviso' && typeof e.data.id === 'string') follow(e.data.id, typeof e.data.path === 'string' ? e.data.path : undefined);
      // El mensaje de un amigo: su chat (public/sw.js)
      if (e.data?.type === 'chat' && typeof e.data.path === 'string') {
        const con = new URL(e.data.path, location.origin).searchParams.get('con');
        if (con) openChatWith(con);
        go('friends');
      }
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [member]); // eslint-disable-line react-hooks/exhaustive-deps

  // Abrir la lista es leerla
  useEffect(() => {
    if (!open || !unread) return;
    window.api.alerts.read().then(() => qc.invalidateQueries({ queryKey: ['alerts'] })).catch(() => {});
  }, [open, unread, qc]);

  function openMatch(a: OddsAlert) {
    setOpen(false);
    if (!a.open) return;
    if (a.open.surebets) { go('surebets', a.open.tab); return; }
    if (a.open.bets) { openList(a.open.sport); go('bets'); return; }
    if (a.open.admin) { go('admin', a.open.admin); return; }
    // El partido se abre en su dirección (src/lib/route.ts), con el día de su lista; los de LoL necesitan el partido entero, así
    // que se va a su lista
    const sport = a.open.sport as Sport, day = a.open.date ? madridDay(a.open.date) : undefined;
    if (sport !== 'lol' && a.open.id) { if (a.open.pick) setAlertFocus(a.open.id, a.open.pick); openGame(a.open.id, day, sport); }
    else openList(sport, sport === 'lol' ? undefined : day);
  }

  if (!member) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Avisos de cuotas" aria-label={unread ? `Avisos de cuotas: ${unread} sin leer` : 'Avisos de cuotas'}
        className={cn('relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 ring-1 ring-inset ring-zinc-800 transition hover:bg-zinc-900 hover:text-zinc-100', className)}>
        <Bell size={16} />
        {unread > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded bg-amber-500 px-1 text-center text-[10px] font-semibold leading-4 text-zinc-950 tnum">{unread > 9 ? '9+' : unread}</span>}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Avisos de cuotas" portal>
        {!q.data?.list.length ? (
          <Empty icon={<Bell size={20} />}>
            <p>
              Todavía no hay avisos. Te avisaremos cuando caiga o suba mucho una cuota de tus apuestas pendientes, de tu cupón o de los
              partidos de tus favoritos, cuando salga una recomendación nueva con valor y cuando haya una surebet entre Winamax, Betway y Bet365. Elige cuáles en <b>Tu cuenta</b>.
            </p>
          </Empty>
        ) : (
          <ul className="-mx-4 -my-4 divide-y divide-zinc-800/60 sm:-mx-6 sm:-my-6">
            {q.data.list.map(a => {
              const Icon = ICON[a.kind];
              return (
                <li key={a.id}>
                  <button type="button" onClick={() => openMatch(a)} disabled={!a.open}
                    className={cn('flex w-full items-start gap-3 px-4 py-3 text-left transition sm:px-6', a.open && 'cursor-pointer hover:bg-zinc-800/40', !a.read && 'bg-zinc-800/30')}>
                    <Icon size={16} className={cn('mt-0.5 shrink-0', TONE[a.kind])} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-zinc-50">{a.title}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-zinc-400">{a.body}</span>
                      <span className="mt-1 block text-[11px] text-zinc-500">{[a.sport && SPORT_NAME[a.sport], when(a.created)].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-6 flex justify-end">
          <Button variant="secondary" size="sm" onClick={() => { setOpen(false); go('account'); }}>Elegir qué avisos</Button>
        </div>
      </Dialog>
    </>
  );
}

// El servidor vigila también lo del cupón: se le manda (sólo lo que reconoce la selección) cada vez que cambia
export function WatchSync() {
  const member = useMember();
  const { slip } = useApp();
  const list = useMemo<OddsWatch[]>(() => slip.flatMap(l => (l.live ? [{
    sport: (l.live.match.sport ?? l.sport ?? 'lol') as Sport, a: l.live.match.a.name, b: l.live.match.b.name, key: l.live.key, out: l.live.out,
    ...(l.ref?.match ? { id: l.ref.match } : {}), ...(l.live.match.start ? { date: l.live.match.start } : {})
  }] : [])), [slip]);
  const sig = JSON.stringify(list);
  // Al entrar, la suscripción de este navegador a las notificaciones pasa a ser de este usuario y, si se hizo con otra clave del
  // servidor, se rehace (la clave llega con la lista de avisos, la misma consulta que la campana)
  const key = useAlerts().data?.push.key;
  useEffect(() => { if (member && key) resyncPush(key); }, [member, key]);
  useEffect(() => {
    if (!member) return;
    const t = setTimeout(() => { window.api.alerts.watch(list).catch(() => {}); }, 1500);
    return () => clearTimeout(t);
    // sig resume la lista: no hace falta mandarla otra vez si no cambia
  }, [member, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

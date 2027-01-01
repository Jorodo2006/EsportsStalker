// Avisos del navegador: apuestas resueltas solas, recomendaciones muy buenas y bajas en apuestas pendientes. Lo que se
// quiere recibir es de cada navegador (localStorage). El navegador sólo deja avisar en un sitio seguro (https, o
// 127.0.0.1 / localhost): desde el móvil por la IP de casa no se puede, y entonces el aviso sale dentro de la app.

import { pushState } from './push';

export type AlertKind = 'settled' | 'picks' | 'injuries';
export type AlertPrefs = Record<AlertKind, boolean>;
const KEY = 'avisos';
const NONE: AlertPrefs = { settled: false, picks: false, injuries: false };

export function alertPrefs(): AlertPrefs {
  try { return { ...NONE, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return NONE; }
}
export function setAlertPrefs(p: AlertPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event('avisos'));
}

export const canNotify = () => typeof window !== 'undefined' && 'Notification' in window && window.isSecureContext;
export const notifyPermission = (): NotificationPermission | 'unsupported' => (canNotify() ? Notification.permission : 'unsupported');
export async function askPermission() {
  if (!canNotify()) return 'unsupported' as const;
  return Notification.permission === 'default' ? Notification.requestPermission() : Notification.permission;
}

// Lo ya avisado (para no repetir al recargar), con fecha para olvidarlo a los 4 días
function seen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem('avisos-vistos') || '{}'); } catch { return {}; }
}
export function firstTime(id: string) {
  const s = seen();
  if (s[id]) return false;
  const now = Date.now();
  for (const [k, t] of Object.entries(s)) if (now - t > 4 * 864e5) delete s[k];
  s[id] = now;
  try { localStorage.setItem('avisos-vistos', JSON.stringify(s)); } catch { /* sin almacenamiento */ }
  return true;
}

// fallback: el aviso de dentro de la app (el toast) cuando el navegador no deja
let fallback: ((msg: string) => void) | null = null;
export const setAlertFallback = (f: ((msg: string) => void) | null) => { fallback = f; };

// Desde el service worker (public/sw.js), como los avisos de cuotas: en Android `new Notification` falla («Illegal constructor») y
// en el iPhone, con la app en la pantalla de inicio, la vía que documenta Apple es showNotification del service worker. Si no hay
// service worker (un navegador viejo), el de siempre
async function show(title: string, body: string, tag?: string) {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).catch(() => null) : null;
  // Al pulsarla, public/sw.js lleva a esta dirección: la de la pantalla en la que estaba (con '/' volvía a la portada)
  if (reg) return reg.showNotification(title, { body, tag, icon: '/icon-192.png', badge: '/favicon-32.png', data: { url: location.pathname + location.search } });
  new Notification(title, { body, tag });
}

export async function alert(kind: AlertKind, title: string, body: string, tag?: string) {
  if (!alertPrefs()[kind]) return;
  // Las resueltas y las recomendaciones ya las manda el servidor a este dispositivo, también con la app cerrada (lib/push.ts)
  if (kind !== 'injuries' && await pushState() === 'on') return;
  if (canNotify() && Notification.permission === 'granted') {
    show(title, body, tag).catch(() => fallback?.(`${title}: ${body}`));
    return;
  }
  fallback?.(`${title}: ${body}`);
}

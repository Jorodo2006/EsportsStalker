// Una pantalla (o una pieza pesada) que se baja al abrirla, con React.lazy. preload la va bajando antes (al pasar por el menú, al
// arrancar). Si ya está bajada se pinta directamente: React.lazy enseñaría un instante el hueco, y al abrir un partido la animación de la
// tarjeta a la cabecera cogería ese hueco
import { lazy, useState, type ComponentType } from 'react';
import { loadChunk } from './chunk';

export function lazyPage<P extends object>(get: () => Promise<{ default: ComponentType<P> }>) {
  let ready: ComponentType<P> | null = null;
  const keep = (m: { default: ComponentType<P> }) => { ready = m.default; return m; };
  const Lazy = lazy(() => loadChunk(get).then(keep)) as unknown as ComponentType<P>;
  function Page(props: P) {
    const [Now] = useState(() => ready); // fija mientras está en pantalla: cambiar de componente a mitad la desmontaría
    return Now ? <Now {...props} /> : <Lazy {...props} />;
  }
  // Un fallo al adelantarse no importa: al abrirla se vuelve a pedir
  Page.preload = () => { if (!ready) get().then(keep).catch(() => {}); };
  return Page;
}

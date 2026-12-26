// Las gráficas: recharts (casi la mitad del JavaScript de la app) sólo se baja donde se pinta una. Mientras llega, unas barras apagadas ocupan
// el mismo sitio, que lo pone la caja de fuera (h-52, h-64…). Uso: <Charts>{({ BarChart, Bar }) => <BarChart>…</BarChart>}</Charts>
import { Suspense, type ReactNode } from 'react';
import { lazyPage } from '@/lib/lazy-page';
import { ScreenGuard } from './ScreenGuard';

type Lib = typeof import('@/lib/charts-lib');
const Draw = lazyPage<{ children: (lib: Lib) => ReactNode }>(async () => {
  const lib = await import('@/lib/charts-lib');
  return { default: ({ children }) => children(lib) };
});

const HEIGHTS = [45, 70, 55, 85, 40, 65, 90, 60, 75, 50, 80, 58];
export function Charts({ children }: { children: (lib: Lib) => ReactNode }) {
  return (
    <ScreenGuard small>
      <Suspense fallback={<div role="status" className="flex h-full items-end gap-[3%] px-6 pb-7 pt-3"><span className="sr-only">Cargando la gráfica…</span>{HEIGHTS.map((h, i) => <span key={i} aria-hidden className="flex-1 rounded-t bg-zinc-800/50" style={{ height: `${h}%` }} />)}</div>}>
        <Draw>{children}</Draw>
      </Suspense>
    </ScreenGuard>
  );
}

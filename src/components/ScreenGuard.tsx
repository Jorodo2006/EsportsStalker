// Si una pantalla falla al pintarse, React desmonta la app entera y se queda en negro. Esto la encierra: sale un aviso con
// «Reintentar» en su sitio y el resto (menú, cupón, directo) sigue funcionando. Se reinicia al cambiar de pantalla o de deporte
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ChunkError } from '@/lib/chunk';
import { cn } from '@/lib/format';
import { Button } from './ui';

// small: para una pieza de la pantalla (una gráfica), sin tanto margen
interface Props { children: ReactNode; small?: boolean }
interface State { error: Error | null }

export class ScreenGuard extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('La pantalla ha fallado:', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    // Un trozo de la app que no se ha podido bajar ni recargando (src/lib/chunk.ts): sin conexión o a mitad de un despliegue
    const chunk = this.state.error instanceof ChunkError;
    return (
      <div className={cn('flex flex-col items-center gap-3 px-6 text-center', this.props.small ? 'h-full justify-center py-2' : 'py-16')}>
        <AlertTriangle size={22} className="text-rose-400" />
        <div className="text-sm font-medium text-zinc-100">{chunk ? 'No se ha podido cargar' : 'Esta pantalla ha fallado'}</div>
        <p className="max-w-md text-xs text-zinc-500">{chunk ? 'Comprueba tu conexión y vuelve a probar.' : this.state.error.message}</p>
        <Button variant="secondary" size="sm" onClick={() => (chunk ? location.reload() : this.setState({ error: null }))}>Reintentar</Button>
      </div>
    );
  }
}

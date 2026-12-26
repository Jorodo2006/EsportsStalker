// La app va en trozos: cada pantalla se baja al abrirla. Al desplegar, los ficheros de la versión anterior desaparecen (llevan un hash en
// el nombre y nginx contesta 404), así que quien tenga la web abierta no puede bajar una pantalla que aún no había abierto. Entonces se
// recarga la página, que ya trae la versión nueva en la misma dirección. Una sola vez por versión: si tras recargar sigue fallando, sale el
// aviso de ScreenGuard con su botón, nunca un bucle. Pruebas en chunk.test.ts
const KEY = 'recargado-por-trozo';

export class ChunkError extends Error {
  constructor(cause?: unknown) { super('No se ha podido cargar esta parte de la app', { cause }); this.name = 'ChunkError'; }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
// Apunta que esta versión ya ha recargado y dice si puede hacerlo. Sin almacenamiento no se sabría si ya se ha hecho: mejor el aviso
export function claimReload(store: Store | null, build: string): boolean {
  if (!store || !build) return false;
  try {
    const done = (store.getItem(KEY) || '').split(' ').filter(Boolean);
    if (done.includes(build)) return false;
    const next = [...done, build].join(' ');
    store.setItem(KEY, next);
    return store.getItem(KEY) === next;
  } catch { return false; }
}

// La versión que se está ejecutando: el fichero de entrada, cuyo nombre cambia con cualquier cambio de la app
const build = () => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src') ?? '';
const session = () => { try { return window.sessionStorage; } catch { return null; } };

// Sin conexión, o con el servidor reiniciándose a mitad del despliegue, recargar dejaría la página de error del navegador
async function serverUp() {
  try { return (await fetch('/index.html', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).ok; } catch { return false; }
}

let reloading = false;
export async function loadChunk<T>(get: () => Promise<T>): Promise<T> {
  try { return await get(); }
  catch (e) {
    // En desarrollo un fallo es del código que se está tocando: que se vea
    if (reloading || (import.meta.env.PROD && await serverUp() && claimReload(session(), build()))) {
      if (!reloading) { reloading = true; location.reload(); }
      return new Promise<T>(() => {}); // se queda el hueco hasta que recargue
    }
    console.error('No se ha podido cargar un trozo de la app:', e);
    throw new ChunkError(e);
  }
}

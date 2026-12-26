import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider } from '@/lib/app-context';
import { api } from '@/lib/api';
import { AuthGate } from '@/components/AuthGate';
import { parseRoute } from '@/lib/route';
import { preloadRoute } from '@/views/pages';
import App from './App';
import './index.css';

window.api = api;
// La pantalla de esta dirección se va bajando ya, sin esperar a saber si hay sesión
if (location.pathname !== '/') preloadRoute(parseRoute(location.pathname, location.search, 'football'));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthGate>
        <AppProvider>
          <App />
        </AppProvider>
      </AuthGate>
    </QueryClientProvider>
  </StrictMode>
);

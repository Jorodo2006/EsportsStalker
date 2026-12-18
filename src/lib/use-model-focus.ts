// El foco de las recomendaciones de esta semana (src/lib/focus.ts). Viene con los pesos del modelo (/api/bets/model-weights, la misma
// consulta que useBasketWeights): sin sesión no se piden y vale Equilibrado, pero las recomendaciones piden cuenta igualmente
import { useQuery } from '@tanstack/react-query';
import { useMember } from '@/components/AuthGate';
import { asFocus, type Focus } from './focus';

export function useModelFocus(): Focus {
  const member = useMember();
  const q = useQuery({ queryKey: ['bets', 'model-weights'], queryFn: () => window.api.bets.modelWeights(), enabled: member, staleTime: 60 * 60e3, retry: false });
  return asFocus(q.data?.focus);
}

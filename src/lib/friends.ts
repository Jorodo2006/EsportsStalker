// Los amigos y lo que te han pasado: las mismas consultas para la pantalla, el número del menú y el diálogo de pasar una apuesta
import { useQuery } from '@tanstack/react-query';

export const friendsError = (e: unknown) => (e as Error)?.message || 'No se ha podido';
export const useFriends = () => useQuery({ queryKey: ['friends'], queryFn: () => window.api.friends.list(), staleTime: 30e3, refetchInterval: 2 * 60e3 });
export const useInbox = () => useQuery({ queryKey: ['shared'], queryFn: () => window.api.shared.inbox(), staleTime: 30e3, refetchInterval: 2 * 60e3 });

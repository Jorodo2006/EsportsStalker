import { useQuery } from '@tanstack/react-query';

// La cabecera y el número del menú: cada minuto, y al momento tras publicar, descartar o cambiar algo (useRun recarga ['admin', 'canal'])
export const useCanalResumen = (on = true) => useQuery({ queryKey: ['admin', 'canal', 'resumen'], queryFn: () => window.api.admin.canal.resumen(), enabled: on, refetchInterval: 60e3 });

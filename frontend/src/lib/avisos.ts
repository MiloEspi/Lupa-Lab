/**
 * La Entrada: avisos internos de cada persona (por ahora, cuando la etiquetan con "@" en un caso).
 * No hay push: el contador del menú se consulta al abrir la app, al volver a la pestaña y cada
 * minuto. La S15 va a sumar push sobre la misma tabla.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, pedir, type Esquemas } from '../api/cliente'

export type AvisoEntrada = Esquemas['Aviso']

export function useContadorAvisos(activo = true) {
  return useQuery({
    queryKey: ['avisos', 'contador'],
    queryFn: () => pedir(api.GET('/api/avisos/contador')),
    enabled: activo,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

export function useAvisos() {
  return useQuery({ queryKey: ['avisos', 'lista'], queryFn: () => pedir(api.GET('/api/avisos')), refetchOnWindowFocus: true })
}

/** Marca leídos los de un caso, unos avisos sueltos o (sin nada) todos. */
export function useLeerAvisos() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (que: { caso?: string; avisos?: string[] } = {}) =>
      pedir(api.POST('/api/avisos/leer', { body: { caso: que.caso ?? null, avisos: que.avisos ?? [] } })),
    onSuccess: (r) => {
      cliente.setQueryData(['avisos', 'contador'], r)
      cliente.invalidateQueries({ queryKey: ['avisos', 'lista'] })
    },
  })
}

/** Dónde abre un aviso: el caso, con el mensaje marcado. */
export const enlaceDeAviso = (a: Pick<AvisoEntrada, 'caso' | 'mensaje'>) => `/casos/${a.caso}${a.mensaje ? `?mensaje=${a.mensaje}` : ''}`

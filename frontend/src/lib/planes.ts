import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, pedir, type Esquemas } from '../api/cliente'
import { horaDe, isoLocal } from './casos'

type Etapa = Esquemas['Etapa']

/** La primera hora que se ofrece para tener algo listo. */
export const PRIMERA_HORA = 8

/** Los planes del equipo (S14f). También dicen a quién se le puede asignar una etapa. */
export function usePlanes(activo = true) {
  return useQuery({ queryKey: ['planes'], queryFn: () => pedir(api.GET('/api/planes')), enabled: activo, staleTime: 30_000 })
}

/** Refresca todo lo que muestra quién tiene cada etapa. */
export function useRefrescar(caso?: string) {
  const cliente = useQueryClient()
  return (c?: Esquemas['Caso']) => {
    if (caso && c) cliente.setQueryData(['caso', caso], c)
    for (const clave of ['planes', 'mis-cajas', 'para-tomar', 'casos', 'tablero']) cliente.invalidateQueries({ queryKey: [clave] })
  }
}

/** La etapa en curso se toma; la que sigue, si la anterior ya tiene hora (y desde esa hora). */
export function cuandoLlega(etapas: Etapa[], e: Etapa): { tomable: boolean; desde: string | null } {
  if (e.estado === 'en_curso') return { tomable: true, desde: null }
  const anterior = [...etapas].sort((a, b) => b.orden - a.orden).find((x) => x.orden < e.orden)
  if (e.estado === 'pendiente' && anterior?.estado === 'en_curso' && anterior.compromiso) return { tomable: true, desde: anterior.compromiso }
  return { tomable: false, desde: null }
}

/** El valor del selector de momento ("2026-12-09T14:00") desde una fecha ISO del backend, en hora local. */
export const paraElegir = (iso?: string | null) => (iso ? `${isoLocal(new Date(iso))}T${horaDe(new Date(iso))}` : '')

/** El selector de momento ya tiene día y hora. */
export const completo = (v: string) => v.length === 16

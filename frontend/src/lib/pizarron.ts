/**
 * Pizarrón del día (S14d): lo que hoy se anota en el pizarrón del taller y no es un pedido (una
 * visita, una consulta, un retiro de cajas). Las notas son del día y pueden ser "para" una persona o
 * un rol. Acá van los tipos de la API y las acciones que comparten "Hoy" y "Mi día".
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, pedir, type Esquemas } from '../api/cliente'

export type Nota = Esquemas['NotaDelDia']

/** Todo lo que muestra una nota se refresca junto: el pizarrón de "Hoy", la tele y "Mi día". */
export function useRefrescarNotas() {
  const cliente = useQueryClient()
  return () => {
    for (const clave of ['hoy', 'mis-cajas', 'pizarron']) cliente.invalidateQueries({ queryKey: [clave] })
  }
}

export function useMarcarHecha() {
  const refrescar = useRefrescarNotas()
  return useMutation({
    mutationFn: ({ id, hecha }: { id: string; hecha: boolean }) =>
      pedir(api.POST('/api/pizarron/notas/{id}/hecha', { params: { path: { id } }, body: { hecha } })),
    onSuccess: refrescar,
  })
}

export function useBorrarNota() {
  const refrescar = useRefrescarNotas()
  return useMutation({
    mutationFn: (id: string) => pedir(api.DELETE('/api/pizarron/notas/{id}', { params: { path: { id } } })),
    onSuccess: refrescar,
  })
}

/** "Para Carla", "Para CAD" o nada si es para todos. */
export function paraQuien(n: Pick<Nota, 'para_nombre' | 'para_rol'>, nombreRol: (rol: string) => string) {
  if (n.para_nombre) return `Para ${n.para_nombre}`
  if (n.para_rol) return `Para ${nombreRol(n.para_rol)}`
  return null
}

/** Lo que habla con /api/portal: la sesión del odontólogo y la subida de sus archivos. */
import { useQuery } from '@tanstack/react-query'
import { api, ErrorApi, pedir, type Esquemas } from '../api/cliente'
import { sha256, type TipoArchivo } from './subir'

export type PortalYo = Esquemas['PortalYo']

/** `null` = todavía no entró. */
export function usePortalYo() {
  return useQuery({
    queryKey: ['portal', 'yo'],
    queryFn: () =>
      pedir(api.GET('/api/portal/yo')).catch((e) => {
        if (e instanceof ErrorApi && e.estado === 401) return null
        throw e
      }),
  })
}

function csrf() {
  const valor = document.cookie.split('; ').find((c) => c.startsWith('csrftoken='))?.split('=')[1]
  return valor ? decodeURIComponent(valor) : ''
}

export async function subirAlPedido(pedido: string, archivo: File, datos: { tipo: TipoArchivo; categoria?: string; comentario?: string }) {
  const { archivo: registro, subida } = await pedir(
    api.POST('/api/portal/pedidos/{id}/archivos', {
      params: { path: { id: pedido } },
      body: { categoria: '', comentario: '', ...datos, nombre: archivo.name, tamano: archivo.size, sha256: await sha256(archivo) },
    }),
  )
  const propia = subida.url.startsWith('/')
  const respuesta = await fetch(subida.url, {
    method: subida.metodo,
    body: archivo,
    headers: { ...subida.encabezados, ...(propia ? { 'X-CSRFToken': csrf() } : {}) },
    credentials: propia ? 'same-origin' : 'omit',
  })
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, { detail: `No se pudo subir ${archivo.name}.` })
  return pedir(api.POST('/api/portal/pedidos/{id}/archivos/{archivo}/listo', { params: { path: { id: pedido, archivo: registro.id } } }))
}

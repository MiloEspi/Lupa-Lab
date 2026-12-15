/**
 * El portal del odontólogo (D30): entra con su mail y carga el pedido en el mismo formulario que usa
 * Recepción (`nuevo-caso`), en modo portal.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { api, pedir } from '../api/cliente'
import { IngresoOdontologo } from '../components/IngresoOdontologo'
import { Button } from '../components/ui/button'
import { usePortalYo } from '../lib/portal'
import { Aviso, Fondo } from '../ui/marco'
import { NuevoCaso } from './nuevo-caso'

export function Portal() {
  const cliente = useQueryClient()
  const yo = usePortalYo()
  const salir = useMutation({
    mutationFn: () => pedir(api.POST('/api/portal/salir')),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['portal'] }),
  })
  if (yo.isPending) return <p className="p-6 text-ink2">Cargando…</p>
  if (yo.error) return <div className="p-6"><Aviso>{yo.error.message}</Aviso></div>
  if (!yo.data)
    return (
      <Fondo>
        <IngresoOdontologo />
      </Fondo>
    )

  return (
    <Fondo>
      <main className="relative mx-auto grid w-full max-w-[1280px] content-start gap-4 p-3 pb-10 sm:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <span className="grid leading-snug">
            <span className="rotulo">{yo.data.laboratorio}</span>
            <span className="text-[18px] font-semibold">{yo.data.profesional.nombre_completo}</span>
          </span>
          <Button variant="ghost" onClick={() => salir.mutate()} disabled={salir.isPending}>
            <LogOut aria-hidden className="size-4" />
            Salir
          </Button>
        </header>
        <NuevoCaso key={yo.data.profesional.id} portal={yo.data} />
      </main>
    </Fondo>
  )
}

/** El pedido que cargó el odontólogo (D30): Recepción le confirma la fecha y el horario, o lo rechaza. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Smartphone } from 'lucide-react'
import { useState } from 'react'
import { api, pedir } from '../api/cliente'
import type { Caso } from '../lib/casos'
import { puede, useYo } from '../lib/sesion'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Reloj } from './ui/dibujos'
import { Field } from './ui/field'

const diaLargo = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric' })

export function PedidoPorConfirmar({ caso }: { caso: Caso }) {
  const cliente = useQueryClient()
  const { data: yo } = useYo()
  const [fecha, setFecha] = useState(caso.fecha_prometida ?? caso.fecha_pedida ?? '')
  const [hora, setHora] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const despacho = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')), enabled: caso.por_confirmar })
  const horarios = despacho.data?.horarios ?? []
  const listo = () => {
    for (const k of [['caso', caso.id], ['mensajes', caso.id], ['casos']]) cliente.invalidateQueries({ queryKey: k })
  }
  const confirmar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/confirmar-pedido', { params: { path: { id: caso.id } }, body: { fecha_prometida: fecha || null, hora_despacho: fecha ? hora : null } })),
    onSuccess: listo,
  })
  const rechazar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/cancelar', { params: { path: { id: caso.id } }, body: { motivo: motivo.trim() } })),
    onSuccess: listo,
  })
  if (!caso.por_confirmar || caso.estado !== 'abierto') return null

  return (
    <Card tono="tinte" className="grid gap-4 p-5" role="region" aria-label="Pedido por confirmar">
      <div className="flex items-start gap-3">
        <span aria-hidden className="disco tono-azul">
          <Smartphone className="size-5" />
        </span>
        <div className="grid gap-0.5">
          <h2 className="m-0 text-[18px] font-semibold">Lo cargó el odontólogo: falta confirmarlo</h2>
          <span className="text-[15px] font-semibold">{caso.fecha_pedida ? `Lo necesita el ${diaLargo(caso.fecha_pedida)}` : 'No pidió un día en particular'}</span>
          <span className="text-[14px] text-ink2">La fecha prometida la ponés vos. Al confirmar pasa a Revisión técnica.</span>
        </div>
      </div>
      {puede(yo, 'crear_caso') && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Fecha prometida" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            {horarios.map((h) => (
              <button key={h} type="button" aria-pressed={hora === h} onClick={() => setHora(h)} className="chip flex min-h-11 items-center gap-2 rounded-[14px] px-3">
                <Reloj hora={h} />
                {h}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={confirmar.isPending || (!!fecha && horarios.length > 0 && !hora)} onClick={() => confirmar.mutate()}>
              Confirmar y pasar a revisión
            </Button>
            {!!fecha && horarios.length > 0 && !hora && <span className="text-[14px] text-ink2">Falta: el horario de despacho</span>}
          </div>
        </>
      )}
      {puede(yo, 'cancelar_caso') && (
        <details className="text-[14px]">
          <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-acT">No se puede tomar</summary>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Motivo" value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
            <Button variant="danger" disabled={!motivo.trim() || rechazar.isPending} onClick={() => rechazar.mutate()}>
              Cancelar el pedido
            </Button>
          </div>
        </details>
      )}
      {(confirmar.error || rechazar.error) && <Aviso>{(confirmar.error ?? rechazar.error)?.message}</Aviso>}
    </Card>
  )
}

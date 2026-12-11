/**
 * El despacho del caso: el día (y el horario) que se le promete al cliente. Lo cambia Supervisión desde
 * la herramienta "Despacho" del proceso. Las fechas de cada etapa (quién la hace, para cuándo la deja
 * lista y su fecha límite) viven en el detalle de cada etapa de la franja (QuienYCuando.tsx).
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import { useState } from 'react'
import { api, pedir } from '../api/cliente'
import { diaTexto, fechaLocal, type Caso } from '../lib/casos'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'
import { Calendario } from './ui/calendario'

const Rotulo = ({ children }: { children: string }) => <span className="font-mono text-[12px] font-medium tracking-[0.1em] text-ink3 uppercase">{children}</span>

/** "miércoles 9 a las 10:00" a partir de "2026-12-09" y "10:00". */
const despachoLargo = (fecha: string, hora?: string | null) => `${diaTexto(fechaLocal(fecha))}${hora ? ` a las ${hora}` : ''}`

/** El calendario y los horarios del despacho. Al guardar, las fechas límite de las etapas se recalculan. */
export function CambiarDespacho({ caso, onListo, onCerrar }: { caso: Caso; onListo: () => void; onCerrar: () => void }) {
  const horarios = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const [fecha, setFecha] = useState(caso.fecha_prometida ?? '')
  const [hora, setHora] = useState<string | null>(caso.hora_despacho ?? null)
  const guardar = useMutation({
    mutationFn: () =>
      pedir(api.POST('/api/casos/{id}/despacho', { params: { path: { id: caso.id } }, body: { fecha_prometida: fecha || null, hora_despacho: fecha ? hora : null } })),
    onSuccess: () => {
      onCerrar()
      onListo()
    },
  })
  return (
    <section aria-label="Cambiar el despacho" className="entra grid gap-3 rounded-[18px] border border-ln bg-sf p-4">
      <strong className="flex items-center gap-2 text-[17px] font-semibold">
        <CalendarClock aria-hidden className="size-5" /> Despacho: el día que se le promete al cliente
      </strong>
      <div className="flex flex-wrap items-start gap-4">
        <Calendario valor={fecha} onChange={setFecha} feriados={horarios.data?.feriados} />
        <div className="grid gap-1.5" role="group" aria-label="Horario del despacho">
          <Rotulo>Horario</Rotulo>
          <div className="flex flex-wrap gap-1.5">
            {(horarios.data?.horarios ?? []).map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={hora === h}
                onClick={() => setHora(hora === h ? null : h)}
                className="chip min-h-11 rounded-[12px] px-3.5 font-semibold tabular-nums"
              >
                {h}
              </button>
            ))}
          </div>
          <span className="max-w-[16rem] text-[13px] text-ink2">Sin horario, el caso vence al fin de la jornada.</span>
        </div>
      </div>
      <p className="m-0 text-[15px]">
        {fecha ? (
          <>
            Despacho el <strong>{despachoLargo(fecha, hora)}</strong>.
          </>
        ) : (
          'Elegí un día en el calendario.'
        )}{' '}
        <span className="text-ink2">Al guardar, la fecha límite de cada etapa se recalcula hacia atrás; las que se eligieron a mano no se mueven.</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => guardar.mutate()} disabled={guardar.isPending}>
          Guardar despacho
        </Button>
        <Button variant="ghost" onClick={onCerrar}>
          Cancelar
        </Button>
      </div>
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
    </section>
  )
}

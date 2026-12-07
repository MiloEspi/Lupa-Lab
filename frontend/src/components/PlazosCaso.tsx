/**
 * Plazos del caso: el día y el horario del despacho, y para cuándo tiene que estar cada etapa
 * ("el fresado, antes del martes a las 10"). Los vencimientos los calcula el backend hacia atrás
 * desde el despacho, con los días que lleva cada paso de la ruta. Supervisión mueve el despacho
 * (se recalcula todo) o fija a mano el vencimiento de una etapa; el resto del equipo los ve.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useState } from 'react'
import { api, pedir } from '../api/cliente'
import { despachoTexto, momento, type Caso, type Trabajo } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card } from './ui/card'

/** "2026-12-16T10:00:00-03:00" -> "2026-12-16T10:00" para un input datetime-local (hora local). */
function paraInput(iso?: string | null) {
  if (!iso) return ''
  const f = new Date(iso)
  const d = (n: number) => String(n).padStart(2, '0')
  return `${f.getFullYear()}-${d(f.getMonth() + 1)}-${d(f.getDate())}T${d(f.getHours())}:${d(f.getMinutes())}`
}

function CambiarDespacho({ caso, onListo }: { caso: Caso; onListo: () => void }) {
  const horarios = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const [fecha, setFecha] = useState(caso.fecha_prometida ?? '')
  const [hora, setHora] = useState<string | null>(caso.hora_despacho ?? null)
  const guardar = useMutation({
    mutationFn: () =>
      pedir(api.POST('/api/casos/{id}/despacho', { params: { path: { id: caso.id } }, body: { fecha_prometida: fecha || null, hora_despacho: fecha ? hora : null } })),
    onSuccess: onListo,
  })
  return (
    <div className="grid gap-2 rounded-[14px] border border-ln bg-sf2 p-3">
      <span className="text-[14px] font-semibold">Mover el despacho</span>
      <div className="flex flex-wrap items-end gap-2">
        <input type="date" aria-label="Día del despacho" value={fecha} onChange={(e) => setFecha(e.target.value)} className="campo min-h-11 px-3" />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Horario del despacho">
          {(horarios.data?.horarios ?? []).map((h) => (
            <button key={h} type="button" aria-pressed={hora === h} onClick={() => setHora(hora === h ? null : h)} className="chip min-h-11 rounded-[12px] px-3 font-semibold">
              {h}
            </button>
          ))}
        </div>
        <Button onClick={() => guardar.mutate()} disabled={guardar.isPending}>
          Guardar
        </Button>
      </div>
      <span className="text-[13px] text-ink3">Los vencimientos de las etapas se recalculan, menos los que se fijaron a mano.</span>
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
    </div>
  )
}

function FilaEtapa({ caso, trabajo, e, editable, onListo }: { caso: Caso; trabajo: Trabajo; e: Trabajo['etapas'][number]; editable: boolean; onListo: () => void }) {
  const [valor, setValor] = useState(paraInput(e.vence))
  const fijar = useMutation({
    mutationFn: (vence: string | null) =>
      pedir(
        api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/vence', {
          params: { path: { id: caso.id, trabajo: trabajo.id, orden: e.orden } },
          body: { vence: vence ? new Date(vence).toISOString() : null },
        }),
      ),
    onSuccess: onListo,
  })
  const hecha = e.estado === 'hecha'
  const demorada = e.estado === 'en_curso' && !!e.vence && new Date(e.vence) < new Date()
  return (
    <li className={cn('grid gap-2 border-t border-ln py-2.5 first:border-t-0 sm:grid-cols-[1fr_auto] sm:items-center', hecha && 'text-ink3')}>
      <span className="grid leading-snug">
        <span className="flex flex-wrap items-center gap-2">
          <strong className="font-semibold">{e.nombre}</strong>
          {demorada && <Badge tone="problema">Demorada</Badge>}
          {e.vence_a_mano && <Badge tone="info">Fijado a mano</Badge>}
          {e.no_llega && <Badge tone="atencion">No llega</Badge>}
        </span>
        <span className="text-[13px] text-ink2">
          {hecha ? `Hecha ${e.fin ? momento(e.fin) : ''}` : e.vence ? `${demorada ? 'Venció' : 'Antes de'} ${momento(e.vence)}` : 'Sin vencimiento'}
          {e.dias ? ` · lleva ${e.dias} ${e.dias === 1 ? 'día' : 'días'}` : ''}
        </span>
        {e.estado === 'en_curso' && e.compromiso && (
          <span className={cn('text-[13px]', e.no_llega ? 'font-medium text-wa' : 'text-ink2')}>
            {e.compromiso_por ?? 'Quien la tiene'} la termina {momento(e.compromiso)}
          </span>
        )}
      </span>
      {editable && !hecha && (
        <span className="flex flex-wrap items-center gap-1.5">
          <input type="datetime-local" aria-label={`Vencimiento de ${e.nombre}`} value={valor} onChange={(ev) => setValor(ev.target.value)} className="campo min-h-11 px-2 text-[14px]" />
          <Button variant="secondary" disabled={!valor || fijar.isPending} onClick={() => fijar.mutate(valor)}>
            Fijar
          </Button>
          {e.vence_a_mano && (
            <Button variant="ghost" disabled={fijar.isPending} onClick={() => fijar.mutate(null)}>
              Volver al cálculo
            </Button>
          )}
        </span>
      )}
      {fijar.error && <Aviso>{fijar.error.message}</Aviso>}
    </li>
  )
}

export function PlazosCaso({ caso, editable, onListo, onCerrar }: { caso: Caso; editable: boolean; onListo: () => void; onCerrar: () => void }) {
  return (
    <Card className="grid gap-3 p-4 sm:p-5" role="region" aria-label="Plazos del caso">
      <div className="flex items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 className="m-0 text-[18px] font-semibold">Plazos</h2>
          <span className="text-[14px] text-ink2">Despacho {despachoTexto(caso.fecha_prometida, caso.hora_despacho)}</span>
        </div>
        <button type="button" aria-label="Cerrar los plazos" onClick={onCerrar} className="grid size-11 place-items-center rounded-[12px] text-ink2 hover:bg-sf2">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      {editable && caso.estado === 'abierto' && <CambiarDespacho caso={caso} onListo={onListo} />}
      {caso.trabajos.map((t) => (
        <section key={t.id} aria-label={t.item_nombre} className="grid gap-1">
          {caso.trabajos.length > 1 && <h3 className="m-0 text-[15px] font-semibold">{t.item_nombre}</h3>}
          <ol className="m-0 grid list-none p-0">
            {t.etapas.map((e) => (
              <FilaEtapa key={e.orden} caso={caso} trabajo={t} e={e} editable={editable && caso.estado === 'abierto'} onListo={onListo} />
            ))}
          </ol>
        </section>
      ))}
      {!editable && <p className="m-0 text-[13px] text-ink3">Los plazos los mueve Supervisión.</p>}
    </Card>
  )
}

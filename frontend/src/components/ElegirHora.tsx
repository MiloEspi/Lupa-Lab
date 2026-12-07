/**
 * "¿Para cuándo la terminás?" (S14c, charla con Ocludent): quien tiene la etapa se compromete a una
 * hora y la etapa siguiente lo ve en "Viene en camino". La hora es libre (no son los horarios de
 * despacho) y tiene que salir en dos toques desde el celular: atajos ("en 1 h", "a fin del día"),
 * las horas en punto que quedan, otro día, o la hora exacta. Antes de guardar avisa si con esa hora
 * la etapa no llega a su vencimiento.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Clock } from 'lucide-react'
import { useState } from 'react'
import { api, pedir } from '../api/cliente'
import { esHabil, fechaCorta, horaDe, isoLocal, momento, otroDiaHabil } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'

const MINUTOS = 60_000
/** Como en el backend: más allá de esto ya es un plazo, y eso lo fija Supervisión. */
const DIAS_MAXIMOS = 14
const PRIMERA_HORA = 8

/** Redondea para arriba a los 5 minutos: "en 1 h" a las 10:52 es 11:55, no 11:52. */
const redondear = (ms: number) => new Date(Math.ceil(ms / (5 * MINUTOS)) * 5 * MINUTOS)

/** Guarda o borra el compromiso de la etapa en curso y refresca todo lo que lo muestra. */
function useComprometer(caso: string, trabajo: string, alGuardar?: () => void) {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (hora: string | null) =>
      pedir(api.POST('/api/casos/{id}/trabajos/{trabajo}/compromiso', { params: { path: { id: caso, trabajo } }, body: { hora } })),
    onSuccess: (c) => {
      cliente.setQueryData(['caso', caso], c)
      for (const clave of ['mis-cajas', 'despacho', 'casos', 'tablero']) cliente.invalidateQueries({ queryKey: [clave] })
      alGuardar?.()
    },
  })
}

type Props = {
  caso: string
  trabajo: string
  etapa: string
  /** El compromiso que ya hay, si hay ("2026-12-07T14:00:00-03:00"). */
  actual?: string | null
  vence?: string | null
  onCerrar: () => void
  /** Botones de 48 px para producción (con guantes). */
  grande?: boolean
}

export function ElegirHora({ caso, trabajo, etapa, actual, vence, onCerrar, grande }: Props) {
  const lab = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const feriados = lab.data?.feriados ?? []
  const fin = lab.data?.fin_de_jornada ?? '18:00'
  // "Ahora" se fija al abrir: así las horas que ya pasaron no cambian mientras se elige.
  const [ahora] = useState(() => Date.now())
  const hoy = isoLocal(new Date(ahora))
  const [dia, setDia] = useState(() => (actual ? isoLocal(new Date(actual)) : hoy))
  const [hora, setHora] = useState(() => (actual ? horaDe(new Date(actual)) : ''))
  const comprometer = useComprometer(caso, trabajo, onCerrar)

  const manana = otroDiaHabil(hoy, 1, feriados)
  const limite = isoLocal(new Date(ahora + DIAS_MAXIMOS * 24 * 60 * MINUTOS))
  const elegido = hora ? new Date(`${dia}T${hora}:00`) : null
  const pasada = !!elegido && elegido.getTime() <= ahora
  const noLlega = !!elegido && !!vence && elegido.getTime() > new Date(vence).getTime()
  const vencida = !!vence && new Date(vence).getTime() < ahora
  const esFeriado = dia !== hoy && !esHabil(new Date(`${dia}T12:00:00`), feriados)
  const alto = grande ? 'min-h-12 text-[16px]' : 'min-h-11'

  const elegirEn = (minutos: number) => {
    const f = redondear(ahora + minutos * MINUTOS)
    setDia(isoLocal(f))
    setHora(horaDe(f))
  }
  // Las horas en punto del día, hasta el fin de la jornada; hoy, solo las que faltan.
  const ultima = Number(fin.slice(0, 2))
  const enPunto = Array.from({ length: Math.max(ultima - PRIMERA_HORA + 1, 0) }, (_, i) => `${String(PRIMERA_HORA + i).padStart(2, '0')}:00`).filter(
    (h) => dia !== hoy || new Date(`${dia}T${h}:00`).getTime() > ahora + 10 * MINUTOS,
  )
  const finHoy = new Date(`${hoy}T${fin}:00`).getTime() > ahora

  const chip = (activo: boolean) =>
    cn('rounded-[12px] border px-3.5 font-semibold transition-colors', alto, activo ? 'border-ac bg-ac text-acI' : 'border-ctl bg-sf text-ink hover:bg-sf2')

  return (
    <div className="grid gap-3 rounded-[16px] border border-ln bg-sf2 p-3.5" role="group" aria-label={`Para cuándo terminás ${etapa}`}>
      <strong className="flex items-center gap-2 text-[16px]">
        <Clock aria-hidden className="size-4.5" /> ¿Para cuándo terminás {etapa}?
      </strong>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Atajos">
        <button type="button" className={chip(false)} onClick={() => elegirEn(30)}>
          En 30 min
        </button>
        <button type="button" className={chip(false)} onClick={() => elegirEn(60)}>
          En 1 h
        </button>
        <button type="button" className={chip(false)} onClick={() => elegirEn(120)}>
          En 2 h
        </button>
        {finHoy && (
          <button
            type="button"
            className={chip(dia === hoy && hora === fin)}
            onClick={() => {
              setDia(hoy)
              setHora(fin)
            }}
          >
            A fin del día ({fin})
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Día">
        <button type="button" aria-pressed={dia === hoy} className={chip(dia === hoy)} onClick={() => setDia(hoy)}>
          Hoy
        </button>
        <button type="button" aria-pressed={dia === manana} className={chip(dia === manana)} onClick={() => setDia(manana)}>
          {manana === isoLocal(new Date(ahora + 24 * 60 * MINUTOS)) ? 'Mañana' : fechaCorta(manana)}
        </button>
        <label className="flex items-center gap-2 text-[14px] text-ink2">
          Otro día
          <input type="date" aria-label="Otro día" className={cn('campo px-2.5', alto)} min={hoy} max={limite} value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
        </label>
      </div>

      {enPunto.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hora en punto">
          {enPunto.map((h) => (
            <button key={h} type="button" aria-pressed={hora === h} className={cn(chip(hora === h), 'px-3 tabular-nums')} onClick={() => setHora(h)}>
              {h}
            </button>
          ))}
        </div>
      )}

      <label className="flex flex-wrap items-center gap-2 text-[14px] text-ink2">
        Hora exacta
        <input type="time" step={300} aria-label="Hora exacta" className={cn('campo px-2.5 tabular-nums', alto)} value={hora} onChange={(e) => setHora(e.target.value)} />
      </label>

      {elegido && !pasada && (
        <p className="m-0 text-[15px]">
          La terminás <strong>{momento(elegido.toISOString(), new Date(ahora))}</strong>
          {esFeriado && <span className="text-wa"> (es feriado)</span>}.
        </p>
      )}
      {pasada && <p className="m-0 text-[15px] font-medium text-ba">Esa hora ya pasó: elegí una que venga.</p>}
      {noLlega && !pasada && (
        <p className="m-0 flex items-start gap-1.5 text-[15px] font-medium text-wa">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          {vencida ? `${etapa} ya venció (${momento(vence, new Date(ahora))}).` : `${etapa} vence ${momento(vence, new Date(ahora))}: con esa hora no llega.`} Se guarda igual y
          Supervisión lo ve.
        </p>
      )}
      {comprometer.error && <Aviso>{comprometer.error.message}</Aviso>}

      <div className="flex flex-wrap gap-2">
        <Button size={grande ? 'lg' : undefined} disabled={!elegido || pasada || comprometer.isPending} onClick={() => elegido && comprometer.mutate(elegido.toISOString())}>
          {comprometer.isPending ? 'Guardando…' : 'Guardar la hora'}
        </Button>
        {actual && (
          <Button variant="ghost" size={grande ? 'lg' : undefined} disabled={comprometer.isPending} onClick={() => comprometer.mutate(null)}>
            Sacar la hora
          </Button>
        )}
        <Button variant="ghost" size={grande ? 'lg' : undefined} onClick={onCerrar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

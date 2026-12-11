/**
 * Plan del día por etapa (S14f). Tomar una etapa es comprometerse: "Fresado · jueves · lista para
 * las 14:00". Se toma la etapa en curso o la que sigue, si quien tiene la anterior ya dijo para
 * cuándo la termina (y para después de esa hora), dentro de la ventana del plan (hoy y el próximo
 * día hábil, dato del laboratorio). Supervisión asigna, cambia el responsable o le mueve la hora.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarCheck, Check } from 'lucide-react'
import { useState } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { isoLocal, momento, otroDiaHabil } from '../lib/casos'
import { completo, paraElegir, PRIMERA_HORA, usePlanes, useRefrescar } from '../lib/planes'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Avatar } from './Avatar'
import { Button } from './ui/button'
import { ElegirMomento } from './ui/momento'

type Etapa = Esquemas['Etapa']
/** Lo que hace falta de una etapa para tomarla (sirve también desde Mis cajas, que no trae la etapa entera). */
export type EtapaATomar = Pick<Etapa, 'orden' | 'nombre' | 'vence' | 'compromiso'> & {
  rol?: string
  asignada_a?: Etapa['asignada_a']
}
const MINUTOS = 60_000

export type Persona = { membresia: string; nombre: string; es_quien_mira: boolean }

/** Una persona por botón, con su cara: se elige de un toque y se reconoce sin leer. */
export function ElegirPersona({
  personas,
  elegida,
  onElegir,
  etiqueta,
  grande,
}: {
  personas: Persona[]
  elegida: string | null
  onElegir: (membresia: string) => void
  etiqueta: string
  grande?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
      {personas.map((p) => (
        <button
          key={p.membresia}
          type="button"
          role="radio"
          aria-checked={elegida === p.membresia}
          onClick={() => onElegir(p.membresia)}
          className={cn('chip inline-flex items-center gap-2 rounded-full py-1 pr-4 pl-1.5 text-[15px] font-semibold', grande ? 'min-h-12' : 'min-h-11')}
        >
          <Avatar nombre={p.nombre} className="size-8 text-[11px]" />
          {p.nombre}
          {p.es_quien_mira && <span className="font-normal opacity-80">(vos)</span>}
        </button>
      ))}
    </div>
  )
}

type Props = {
  caso: string
  trabajo: string
  etapa: EtapaATomar
  onCerrar: () => void
  grande?: boolean
  /** Desde cuándo se puede: la hora en que termina la etapa anterior. */
  desde?: string | null
  /**
   * `tomar`: quien mira la toma (Supervisión, además, puede elegir a otro).
   * `responsable`: Supervisión elige quién la hace (asignar o cambiar el responsable).
   * `hora`: solo cambia "lista para"; el responsable sigue siendo el mismo.
   */
  modo?: 'tomar' | 'responsable' | 'hora'
}

/** "¿Para cuándo la tenés lista?": hoy o el próximo día hábil, a una hora. Supervisión elige además a quién. */
export function TomarEtapa({ caso, trabajo, etapa, onCerrar, grande, desde, modo = 'tomar' }: Props) {
  const { data: yo } = useYo()
  const mia = yo?.membresia_activa?.id ?? ''
  const eligeQuien = modo !== 'hora' && puede(yo, 'reasignar') && !!etapa.rol
  const planes = usePlanes(eligeQuien)
  const lab = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const feriados = lab.data?.feriados ?? []
  const fin = lab.data?.fin_de_jornada?.slice(0, 5) ?? '18:00'
  const [ahora] = useState(() => Date.now())
  const hoy = isoLocal(new Date(ahora))
  const [valor, setValor] = useState(() => paraElegir(etapa.compromiso) || `${hoy}T`)
  const [quien, setQuien] = useState<string>(etapa.asignada_a?.id ?? (modo === 'responsable' ? '' : mia))
  const refrescar = useRefrescar(caso)

  // A quién se le puede asignar: quien tiene el rol de la etapa (o Supervisión, que cubre a todos).
  const candidatos = (planes.data?.personas ?? []).filter((p) => p.roles.includes(etapa.rol ?? '') || p.roles.includes('supervision'))
  const elegido = candidatos.find((p) => p.membresia === quien)
  // En modo hora, el compromiso sigue siendo de quien la tiene: Supervisión lo manda a su nombre.
  const para = modo === 'hora' ? (etapa.asignada_a?.id ?? mia) : quien || mia

  const tomar = useMutation({
    mutationFn: (cuando: string) =>
      pedir(
        api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/tomar', {
          params: { path: { id: caso, trabajo, orden: etapa.orden } },
          body: { para: cuando, membresia: para && para !== mia ? para : null },
        }),
      ),
    onSuccess: (c) => {
      refrescar(c)
      onCerrar()
    },
  })

  const listo = completo(valor) ? new Date(valor) : null
  const minimo = Math.max(ahora + 10 * MINUTOS, desde ? new Date(desde).getTime() : 0)
  const noLlega = !!listo && !!etapa.vence && listo.getTime() > new Date(etapa.vence).getTime()
  const deOtro = modo === 'hora' && !!etapa.asignada_a && etapa.asignada_a.id !== mia
  const nombreDe = (id: string) => (id === mia ? 'vos' : (candidatos.find((p) => p.membresia === id)?.nombre ?? etapa.asignada_a?.nombre ?? ''))

  const titulo =
    modo === 'responsable' ? `¿Quién hace ${etapa.nombre} y para cuándo?` : deOtro ? `¿Para cuándo queda lista ${etapa.nombre}?` : `¿Para cuándo tenés lista ${etapa.nombre}?`
  const boton =
    modo === 'hora'
      ? 'Guardar la hora'
      : eligeQuien && quien && quien !== mia
        ? `Asignársela a ${elegido?.nombre ?? 'esa persona'}`
        : etapa.asignada_a?.id === mia
          ? 'Guardar'
          : 'Tomarla'

  return (
    <div className="grid gap-4 rounded-[16px] border border-ln bg-sf2 p-3.5 sm:p-4" role="group" aria-label={titulo}>
      <strong className="flex items-center gap-2 text-[16px]">
        <CalendarCheck aria-hidden className="size-4.5" /> {titulo}
      </strong>
      {deOtro && <p className="m-0 -mt-2 text-[14px] text-ink2">La sigue teniendo {etapa.asignada_a?.nombre}: le cambiás la hora que prometió.</p>}

      {eligeQuien && candidatos.length > 0 && (
        <div className="grid gap-1.5">
          <span className="font-mono text-[12px] font-medium tracking-[0.1em] text-ink3 uppercase">Quién la hace</span>
          <ElegirPersona personas={candidatos} elegida={quien || null} onElegir={setQuien} etiqueta={`Quién hace ${etapa.nombre}`} grande={grande} />
        </div>
      )}

      {desde && <p className="m-0 text-[14px] text-ink2">Le llega {momento(desde, new Date(ahora))}: elegí una hora posterior.</p>}
      <ElegirMomento
        etiqueta="Lista para"
        valor={valor}
        onChange={setValor}
        feriados={feriados}
        primeraHora={PRIMERA_HORA}
        finDeJornada={fin}
        dias={[hoy, otroDiaHabil(hoy, 1, feriados)]}
        minimo={minimo}
      />

      {listo && (
        <p className="m-0 flex items-center gap-x-1.5 text-[15px]">
          <Check aria-hidden className="size-4 shrink-0 text-ok" />
          <span>
            {modo === 'responsable' && quien ? <>{nombreDe(quien).replace(/^./, (l) => l.toUpperCase())} la deja lista</> : deOtro ? <>Queda lista</> : <>La dejás lista</>}{' '}
            <strong>{momento(listo.toISOString(), new Date(ahora))}</strong>.
          </span>
        </p>
      )}
      {noLlega && (
        <p className="m-0 text-[15px] font-medium text-wa">
          {new Date(etapa.vence!).getTime() < ahora
            ? `La fecha límite de ${etapa.nombre} ya pasó (${momento(etapa.vence)}): avisá si se demora más. Se guarda igual.`
            : `La fecha límite de ${etapa.nombre} es ${momento(etapa.vence)}: con esa hora no llega. Se guarda igual.`}
        </p>
      )}
      {tomar.error && <Aviso>{tomar.error.message}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <Button
          size={grande ? 'lg' : undefined}
          disabled={!listo || (modo === 'responsable' && !quien) || tomar.isPending}
          onClick={() => listo && tomar.mutate(listo.toISOString())}
        >
          {tomar.isPending ? 'Guardando…' : boton}
        </Button>
        <Button variant="ghost" size={grande ? 'lg' : undefined} onClick={onCerrar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

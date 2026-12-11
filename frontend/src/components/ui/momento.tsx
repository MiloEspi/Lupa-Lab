/**
 * Elegir un momento (día y hora) con la cara de la app. Es el mismo control para "lista para" y para la
 * fecha límite, así nadie aprende dos: el día con botones (Hoy, Mañana) o el calendario propio, y la hora
 * y los minutos con botones grandes (táctiles, sin el reloj del navegador, que cambia en cada equipo).
 *
 * El valor es texto como un datetime-local ("2026-12-09T14:00"); con el día elegido y sin hora todavía
 * queda "2026-12-09T". Las horas que ya pasaron (o anteriores a `minimo`) no se muestran: ofrecerlas
 * apagadas solo agrega ruido. Los minutos van en una pastilla al lado de la hora (identidad.css).
 */
import { CalendarDays } from 'lucide-react'
import { useState } from 'react'
import { fechaCorta, isoLocal, otroDiaHabil } from '../../lib/casos'
import { cn } from '../../lib/utils'
import { Calendario } from './calendario'

const MINUTOS = ['00', '15', '30', '45']
const dos = (n: number) => String(n).padStart(2, '0')

const Rotulo = ({ children }: { children: string }) => <span className="rotulo">{children}</span>

const CHIP = 'chip min-h-11 rounded-[12px] px-3 text-[15px] font-semibold tabular-nums disabled:pointer-events-none disabled:opacity-35'

type Props = {
  valor: string
  onChange: (v: string) => void
  feriados?: readonly string[]
  /** La primera hora que se ofrece (la jornada). */
  primeraHora?: number
  /** "18:00": la última hora que se ofrece. */
  finDeJornada?: string
  /** Solo estos días ("2026-12-09"), con botones: el plan llega hasta el próximo día hábil. Sin esto, hay calendario. */
  dias?: string[]
  /** En milisegundos: antes de esto no se puede (ahora, o cuando le llega la etapa). */
  minimo?: number
  /** Para los lectores de pantalla: "Lista para", "Fecha límite". */
  etiqueta: string
  /** Una línea debajo de las horas: por qué empiezan donde empiezan ("Le llega 11:00"). */
  aviso?: string
}

export function ElegirMomento({ valor, onChange, feriados = [], primeraHora = 8, finDeJornada = '18:00', dias, minimo = 0, etiqueta, aviso }: Props) {
  const [hoy] = useState(() => isoLocal(new Date()))
  // "Mañana" solo si el próximo día hábil es el de mañana (un viernes, el lunes se nombra por su fecha).
  const [deManana] = useState(() => isoLocal(new Date(Date.now() + 86_400_000)))
  const manana = otroDiaHabil(hoy, 1, feriados)
  const dia = valor.slice(0, 10)
  const hh = valor.slice(11, 13)
  const mm = valor.slice(14, 16)
  const atajos = dias ?? [hoy, manana]
  const [verCalendario, setVerCalendario] = useState(() => !dias && !!dia && !atajos.includes(dia))

  // Si ya tenía una hora fuera de la jornada (07:30, 20:00), se ofrece igual para no perderla.
  const desde = Math.min(primeraHora, hh ? Number(hh) : 99)
  const hasta = Math.max(Number(finDeJornada.slice(0, 2)), hh ? Number(hh) : 0)
  const horas = Array.from({ length: hasta - desde + 1 }, (_, i) => dos(desde + i))
  const minutos = mm && !MINUTOS.includes(mm) ? [...MINUTOS, mm].sort() : MINUTOS

  const ms = (d: string, h: string, m: string) => new Date(`${d}T${h}:${m}:00`).getTime()
  const pasado = (d: string, h: string, m: string) => ms(d, h, m) <= minimo
  const diaLleno = (d: string) => pasado(d, horas[horas.length - 1], '59')

  // Solo las horas que todavía se pueden elegir ese día (más la ya elegida, para no perderla).
  const horasDelDia = horas.filter((h) => h === hh || !pasado(dia || hoy, h, '59'))

  const elegirDia = (d: string) => onChange(hh && !pasado(d, hh, mm || '00') ? `${d}T${hh}:${mm || '00'}` : `${d}T`)
  const elegirHora = (h: string) => {
    const d = dia || hoy
    const m = [mm || '00', ...MINUTOS].find((x) => !pasado(d, h, x)) ?? '00'
    onChange(`${d}T${h}:${m}`)
  }
  const nombreDia = (d: string) => (d === hoy ? 'Hoy' : d === manana && manana === deManana ? 'Mañana' : fechaCorta(d))
  const otroElegido = !!dia && !atajos.includes(dia)

  return (
    <div className="grid gap-3.5" role="group" aria-label={etiqueta}>
      <div className="grid gap-1.5">
        <Rotulo>Día</Rotulo>
        <div className="flex flex-wrap gap-1.5">
          {atajos.map((d) => (
            <button key={d} type="button" aria-pressed={dia === d} disabled={diaLleno(d)} onClick={() => (elegirDia(d), setVerCalendario(false))} className={cn(CHIP, 'px-4')}>
              {nombreDia(d)}
            </button>
          ))}
          {!dias && (
            <button
              type="button"
              aria-pressed={otroElegido}
              aria-expanded={verCalendario}
              onClick={() => setVerCalendario(!verCalendario)}
              className={cn(CHIP, 'inline-flex items-center gap-1.5 px-4')}
            >
              <CalendarDays aria-hidden className="size-4" />
              {otroElegido ? fechaCorta(dia) : 'Otro día'}
            </button>
          )}
        </div>
        {verCalendario && !dias && (
          <Calendario
            valor={dia}
            min={hoy}
            atajos={false}
            feriados={feriados}
            onChange={(d) => {
              elegirDia(d)
              setVerCalendario(false)
            }}
            className="mt-1.5 max-w-sm"
          />
        )}
      </div>

      <div className="grid gap-2">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <Rotulo>Hora</Rotulo>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {horasDelDia.length === 0 ? (
              <span className="text-[14px] text-ink2">Ese día ya no quedan horas: elegí otro.</span>
            ) : (
              horasDelDia.map((h) => (
                <button key={h} type="button" aria-pressed={hh === h} aria-label={`${h} horas`} onClick={() => elegirHora(h)} className={cn(CHIP, 'min-w-14 px-1')}>
                  {h}
                </button>
              ))
            )}
          </div>
          {horasDelDia.length > 0 && (
            <div className="segmentos" role="group" aria-label="Minutos">
              {minutos.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={!!hh && mm === m}
                  aria-label={`y ${m} minutos`}
                  disabled={!hh || pasado(dia || hoy, hh, m)}
                  onClick={() => onChange(`${dia || hoy}T${hh}:${m}`)}
                  className="tabular-nums"
                >
                  :{m}
                </button>
              ))}
            </div>
          )}
        </div>
        {aviso && <p className="m-0 text-[13px] text-ink2">{aviso}</p>}
      </div>
    </div>
  )
}

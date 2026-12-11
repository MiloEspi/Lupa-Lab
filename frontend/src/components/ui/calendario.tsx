/**
 * Calendario propio (el del navegador no respeta la paleta ni el tamaño táctil) y selector de
 * fecha + hora armado encima. Va "inline" —abierto dentro del panel que lo usa— y no como
 * desplegable: no se corta contra el borde de una tarjeta y en el celular no tapa nada.
 *
 * Las fechas son texto ("2026-12-09"; con hora, "2026-12-09T12:00", como un datetime-local):
 * así no hay corrimientos de zona horaria. Teclado: flechas mueven de a un día o una semana,
 * AvPág/RePág cambian de mes.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { fechaLarga, fechaLocal, isoLocal, MESES, otroDiaHabil } from '../../lib/casos'
import { cn } from '../../lib/utils'

const SEMANA = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']

type PropsCalendario = {
  /** "2026-12-09" o vacío. */
  valor: string
  onChange: (iso: string) => void
  min?: string
  max?: string
  /** Feriados del laboratorio ("2026-12-08"): se marcan, pero se pueden elegir. */
  feriados?: readonly string[]
  /** "Hoy" y "Mañana" (el próximo día hábil) debajo del mes. */
  atajos?: boolean
  className?: string
}

export function Calendario({ valor, onChange, min, max, feriados = [], atajos = true, className }: PropsCalendario) {
  // "Hoy" se fija al abrir: el calendario no cambia de marca a mitad de camino.
  const [hoy] = useState(() => isoLocal(new Date()))
  const inicial = fechaLocal(valor || hoy)
  const [mes, setMes] = useState({ a: inicial.getFullYear(), m: inicial.getMonth() })
  const botones = useRef(new Map<string, HTMLButtonElement>())
  const pendiente = useRef<string | null>(null)

  const fuera = (iso: string) => (!!min && iso < min) || (!!max && iso > max)
  const iso = (d: number) => isoLocal(new Date(mes.a, mes.m, d))
  const diasDelMes = new Date(mes.a, mes.m + 1, 0).getDate()
  const huecos = (new Date(mes.a, mes.m, 1).getDay() + 6) % 7 // la semana empieza el lunes
  const enMes = (s: string) => s.startsWith(`${mes.a}-${String(mes.m + 1).padStart(2, '0')}-`)
  // Un solo día entra con Tab (el elegido, si no hoy, si no el 1): después se navega con flechas.
  const conTab = enMes(valor) ? valor : enMes(hoy) ? hoy : iso(1)

  const irAlMes = (delta: number) => setMes((x) => ({ a: new Date(x.a, x.m + delta, 1).getFullYear(), m: new Date(x.a, x.m + delta, 1).getMonth() }))
  const anteriorBloqueado = !!min && iso(1) <= min
  const siguienteBloqueado = !!max && iso(diasDelMes) >= max

  // Si el día al que se movió el foco está en otro mes, se enfoca cuando ese mes ya se dibujó.
  useEffect(() => {
    if (!pendiente.current) return
    botones.current.get(pendiente.current)?.focus()
    pendiente.current = null
  })

  const teclado = (e: KeyboardEvent, actual: string) => {
    const f = fechaLocal(actual)
    const destino =
      e.key === 'ArrowLeft' ? new Date(f.getFullYear(), f.getMonth(), f.getDate() - 1)
      : e.key === 'ArrowRight' ? new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1)
      : e.key === 'ArrowUp' ? new Date(f.getFullYear(), f.getMonth(), f.getDate() - 7)
      : e.key === 'ArrowDown' ? new Date(f.getFullYear(), f.getMonth(), f.getDate() + 7)
      : e.key === 'PageUp' ? new Date(f.getFullYear(), f.getMonth() - 1, f.getDate())
      : e.key === 'PageDown' ? new Date(f.getFullYear(), f.getMonth() + 1, f.getDate())
      : null
    if (!destino) return
    e.preventDefault()
    const d = isoLocal(destino)
    if (fuera(d)) return
    setMes({ a: destino.getFullYear(), m: destino.getMonth() })
    const ya = botones.current.get(d)
    if (ya) ya.focus()
    else pendiente.current = d
  }

  const manana = otroDiaHabil(hoy, 1, feriados)
  const elegirAtajo = (d: string) => {
    const f = fechaLocal(d)
    setMes({ a: f.getFullYear(), m: f.getMonth() })
    onChange(d)
  }

  return (
    <div className={cn('grid w-fit gap-2 rounded-[16px] border border-ln bg-sf p-3 shadow-[0_1px_0_rgb(255_255_255/.9)_inset,0_10px_22px_-16px_rgb(24_32_44/.35)]', className)}>
      <div className="flex items-center justify-between gap-1">
        <button type="button" aria-label="Mes anterior" disabled={anteriorBloqueado} onClick={() => irAlMes(-1)} className="grid size-11 place-items-center rounded-[12px] text-ink2 transition hover:bg-acS hover:text-acT disabled:pointer-events-none disabled:opacity-35">
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <span role="status" aria-live="polite" className="display text-[17px] font-semibold capitalize">
          {MESES[mes.m]}
          {mes.a !== fechaLocal(hoy).getFullYear() && <span className="text-ink3"> {mes.a}</span>}
        </span>
        <button type="button" aria-label="Mes siguiente" disabled={siguienteBloqueado} onClick={() => irAlMes(1)} className="grid size-11 place-items-center rounded-[12px] text-ink2 transition hover:bg-acS hover:text-acT disabled:pointer-events-none disabled:opacity-35">
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>

      <div role="grid" aria-label={`${MESES[mes.m]} ${mes.a}`} className="grid grid-cols-7 gap-y-0.5">
        {SEMANA.map((d, i) => (
          <span key={d} role="columnheader" className={cn('grid h-7 place-items-center font-mono text-[11px] font-medium tracking-[0.08em] uppercase', i > 4 ? 'text-ink3/80' : 'text-ink3')}>
            {d}
          </span>
        ))}
        {Array.from({ length: huecos }, (_, i) => (
          <span key={`h${i}`} role="gridcell" aria-hidden />
        ))}
        {Array.from({ length: diasDelMes }, (_, i) => {
          const d = i + 1
          const s = iso(d)
          const elegido = s === valor
          const esHoy = s === hoy
          const feriado = feriados.includes(s)
          const finde = [0, 6].includes(new Date(mes.a, mes.m, d).getDay())
          return (
            <span key={s} role="gridcell" className="grid place-items-center">
              <button
                ref={(el) => {
                  if (el) botones.current.set(s, el)
                  else botones.current.delete(s)
                }}
                type="button"
                tabIndex={s === conTab ? 0 : -1}
                aria-pressed={elegido}
                aria-current={esHoy ? 'date' : undefined}
                aria-label={`${fechaLarga(new Date(mes.a, mes.m, d))}${esHoy ? ', hoy' : ''}${feriado ? ', feriado' : ''}`}
                disabled={fuera(s)}
                onClick={() => onChange(s)}
                onKeyDown={(e) => teclado(e, s)}
                className={cn(
                  'relative grid size-11 place-items-center rounded-[12px] text-[15px] font-medium transition-colors',
                  'disabled:pointer-events-none disabled:opacity-30',
                  !elegido && 'hover:bg-acS hover:text-acT',
                  !elegido && finde && 'text-ink3',
                  !elegido && feriado && 'text-wa',
                  !elegido && esHoy && 'font-bold text-acT shadow-[inset_0_0_0_1.5px_var(--ac)]',
                  elegido && 'chip',
                )}
              >
                {d}
                {feriado && <span aria-hidden className={cn('absolute bottom-1.5 size-1 rounded-full', elegido ? 'bg-acI' : 'bg-wa')} />}
              </button>
            </span>
          )
        })}
      </div>

      {atajos && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-ln pt-2">
          <button type="button" disabled={fuera(hoy)} onClick={() => elegirAtajo(hoy)} className="min-h-9 rounded-[10px] px-3 text-[14px] font-medium text-acT hover:bg-acS disabled:opacity-35">
            Hoy
          </button>
          <button type="button" disabled={fuera(manana)} onClick={() => elegirAtajo(manana)} className="min-h-9 rounded-[10px] px-3 text-[14px] font-medium text-acT hover:bg-acS disabled:opacity-35">
            Próximo día hábil
          </button>
          {feriados.some(enMes) && (
            <span className="ml-auto flex items-center gap-1.5 text-[12px] text-ink2">
              <span aria-hidden className="size-1.5 rounded-full bg-wa" /> Feriado
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** "2026-12-09T12:00" en sus tres piezas; lo que falte queda vacío. */
const partes = (v: string) => ({ dia: v.slice(0, 10), hh: v.slice(11, 13), mm: v.slice(14, 16) })
const MINUTOS = ['00', '15', '30', '45']

type PropsFechaHora = {
  /** "2026-12-09T12:00" (como un input datetime-local) o vacío. */
  valor: string
  onChange: (v: string) => void
  feriados?: readonly string[]
  /** Fin de la jornada ("18:00"): la hora que se usa si el vencimiento no tenía una, y la última que se ofrece. */
  finDeJornada?: string
}

/**
 * Lo que importa de un vencimiento es el día; la hora casi nunca. Por eso se elige solo el día y
 * la hora se conserva (o es el fin de la jornada). "Cambiar la hora" la abre para quien la necesite.
 */
export function SelectorFechaHora({ valor, onChange, feriados, finDeJornada = '18:00' }: PropsFechaHora) {
  const { dia, hh, mm } = partes(valor)
  const [hoy] = useState(() => isoLocal(new Date()))
  const [verHora, setVerHora] = useState(false)
  const porDefecto = { hh: finDeJornada.slice(0, 2), mm: finDeJornada.slice(3, 5) || '00' }
  const primera = Math.min(7, hh ? Number(hh) : 7)
  const ultima = Math.max(Number(finDeJornada.slice(0, 2)), hh ? Number(hh) : 0)
  const horas = Array.from({ length: ultima - primera + 1 }, (_, i) => String(primera + i).padStart(2, '0'))
  // Si el vencimiento actual tiene minutos raros (10:07), se muestra igual para no perderlo.
  const minutos = mm && !MINUTOS.includes(mm) ? [...MINUTOS, mm].sort() : MINUTOS

  const armar = (d: string, h: string, m: string) => onChange(d ? `${d}T${h || porDefecto.hh}:${m || (h ? '00' : porDefecto.mm)}` : '')
  const diaActual = dia || hoy

  return (
    <div className="grid gap-3">
      <Calendario valor={dia} feriados={feriados} onChange={(d) => armar(d, hh, mm)} />
      {hh && (
        <div>
          <button type="button" aria-expanded={verHora} onClick={() => setVerHora(!verHora)} className="min-h-9 rounded-[10px] px-2 text-[14px] font-medium text-acT hover:bg-acS">
            {verHora ? 'Ocultar la hora' : `Cambiar la hora (${hh}:${mm || '00'})`}
          </button>
        </div>
      )}
      {verHora && (
        <div className="grid max-w-sm gap-3">
          <fieldset className="m-0 grid gap-1.5 border-0 p-0">
            <legend className="mb-1.5 p-0 font-mono text-[12px] font-medium tracking-[0.1em] text-ink3 uppercase">Hora</legend>
            <div className="grid grid-cols-4 gap-1.5">
              {horas.map((h) => (
                <button key={h} type="button" aria-pressed={hh === h} onClick={() => armar(diaActual, h, mm)} className="chip min-h-11 rounded-[12px] px-2 text-[15px] font-semibold tabular-nums">
                  {h}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="m-0 grid gap-1.5 border-0 p-0">
            <legend className="mb-1.5 p-0 font-mono text-[12px] font-medium tracking-[0.1em] text-ink3 uppercase">Minutos</legend>
            <div className="grid grid-cols-4 gap-1.5">
              {minutos.map((m) => (
                <button key={m} type="button" aria-pressed={mm === m} onClick={() => armar(diaActual, hh, m)} className="chip min-h-11 rounded-[12px] px-2 text-[15px] font-semibold tabular-nums">
                  :{m}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </div>
  )
}

/**
 * Prioridades (S14e): el "qué hago primero" del taller, para todo el equipo. Arriba los urgentes
 * (el odontólogo paga el recargo y se deja todo); después, en este orden, lo que tiene un cambio sin
 * leer, lo demorado, lo que no llega, lo atrasado y lo que está esperando. Un caso aparece una vez,
 * en su motivo más fuerte. Dentro de cada grupo va primero lo que le toca a tu rol. El orden lo decide
 * el backend (casos/prioridad.py); la pantalla solo lo dibuja y se refresca sola.
 *
 * Se ve como tablero: una columna por motivo, con su tono (IDENTIDAD.md) y su propio scroll, y la misma
 * tarjeta compacta que Mis cajas y Planes. Así entra mucho en una pantalla sin que cada caso ocupe
 * todo el ancho.
 */
import { useQuery } from '@tanstack/react-query'
import { AlarmClock, CalendarX, FilePenLine, Hourglass, Siren, TimerOff, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { TarjetaCaja, type Marca } from '../components/TarjetaCaja'
import { Kpi } from '../components/ui/kpi'
import { Portada } from '../components/Portada'
import { momento, NOMBRE_ROL } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Fila = Esquemas['FilaDePrioridad']
type Grupo = Fila['grupo']

/** Cada motivo con su tono: rojo urgente y vencido, violeta el registro (cambio), ámbar atención, tinta lo que espera. */
const GRUPOS: { id: Grupo; titulo: string; ayuda: string; tono: string; icono: LucideIcon }[] = [
  { id: 'urgente', titulo: 'Urgentes', ayuda: 'Antes que todo lo demás', tono: 'tono-rojo', icono: Siren },
  { id: 'sin_leer', titulo: 'Cambio sin leer', ayuda: 'No avanza hasta que lo lean', tono: 'tono-violeta', icono: FilePenLine },
  { id: 'demorada', titulo: 'Demoradas', ayuda: 'La etapa pasó su vencimiento', tono: 'tono-rojo', icono: TimerOff },
  { id: 'no_llega', titulo: 'No llegan', ayuda: 'La hora dicha es después del vencimiento', tono: 'tono-ambar', icono: AlarmClock },
  { id: 'atrasado', titulo: 'Atrasados', ayuda: 'Pasó la fecha prometida', tono: 'tono-rojo', icono: CalendarX },
  { id: 'esperando', titulo: 'Esperando', ayuda: 'Revisión sin tomar o falta algo del odontólogo', tono: 'tono-tinta', icono: Hourglass },
]

const SINGULAR: Record<Grupo, string> = { urgente: 'urgente', sin_leer: 'cambio sin leer', demorada: 'demorada', no_llega: 'no llega', atrasado: 'atrasado', esperando: 'esperando' }

const FRENO = { cambio: 'cambio sin leer', pausa: 'en pausa', espera: 'espera al odontólogo' } as const

/** Quién la tiene, corto: "Nico la termina mié 16:00", "en la fila de Producción", "en pausa". */
function quien(f: Fila) {
  if (!f.etapa) return null
  if (f.bloqueo) return FRENO[f.bloqueo]
  if (f.compromiso) return `${f.compromiso_por ?? 'Alguien'}, lista ${momento(f.compromiso)}`
  if (f.quien) return `la tiene ${f.quien}`
  return `en la fila de ${NOMBRE_ROL[f.rol ?? ''] ?? f.rol}`
}

function Columna({ g, filas, total, soloMias, marcarTeToca }: { g: (typeof GRUPOS)[number]; filas: Fila[]; total: number; soloMias: boolean; marcarTeToca: boolean }) {
  const Icono = g.icono
  return (
    <section aria-labelledby={`prio-${g.id}`} className={cn('grid min-w-0 content-start gap-2 rounded-[22px] border border-[var(--tB)] bg-[linear-gradient(180deg,var(--tS),color-mix(in_srgb,var(--sf)_70%,transparent)_140px)] p-2.5 shadow-[0_1px_0_rgb(255_255_255/.85)_inset]', g.tono)}>
      <header className="flex items-center gap-2.5 px-1 pt-0.5">
        <span className="disco size-9!">
          <Icono aria-hidden className="size-4.5" />
        </span>
        <span className="grid min-w-0 flex-1 leading-tight">
          <h2 id={`prio-${g.id}`} className="m-0 flex items-baseline gap-2">
            <span className="display text-[18px] font-bold tracking-tight text-[var(--tT)]">{g.titulo}</span>
            <span className="display text-[18px] font-bold text-ink">{soloMias ? filas.length : total}</span>
          </h2>
          <span className="truncate text-[12.5px] text-ink2">{g.ayuda}</span>
        </span>
      </header>
      {filas.length === 0 ? (
        <p className="m-0 rounded-[16px] border border-dashed border-ctl px-3 py-4 text-center text-[13.5px] text-ink3">Nada tuyo acá.</p>
      ) : (
        <ul className="m-0 grid max-h-[calc(100dvh-300px)] min-h-0 list-none auto-rows-max content-start gap-1.5 overflow-y-auto p-0.5 [scrollbar-width:thin]">
          {filas.map((f) => {
            // Los otros motivos, juntos en una sola etiqueta: con una por motivo la tarjeta se volvía una lista.
            const otros = f.motivos.filter((m) => m !== f.grupo && m !== 'urgente').map((m) => SINGULAR[m])
            const tambien: Marca[] = otros.length ? [{ texto: `también ${otros.join(' · ')}`, tono: 'neutro' }] : []
            return (
              <TarjetaCaja
                key={f.caso}
                compacta
                caso={f.caso}
                codigo={f.codigo}
                familia={f.familia}
                color={f.color_familia || '#80889A'}
                item={f.item}
                pieza={f.pieza}
                de={f.profesional}
                etapa={f.etapa ?? 'Terminado'}
                urgente={f.urgente}
                estado={f.le_toca && marcarTeToca ? { texto: 'Te toca', tono: 'az' } : null}
                cuando={f.vence ? `para ${momento(f.vence)}` : undefined}
                apuro={f.grupo === 'demorada' ? 'vencida' : f.grupo === 'no_llega' ? 'hoy' : 'normal'}
                viene={quien(f)}
                marcas={[...(f.urgente_motivo ? [{ texto: f.urgente_motivo, tono: 'ba' } as Marca] : []), ...tambien]}
              />
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function Prioridades() {
  const q = useQuery({
    queryKey: ['prioridades'],
    queryFn: () => pedir(api.GET('/api/vistas/prioridades')),
    // Queda abierta en el taller: un urgente nuevo tiene que aparecer sin recargar.
    refetchInterval: 60_000,
  })
  const [soloMias, setSoloMias] = useState(false)
  const datos = q.data
  const casos = (datos?.casos ?? []).filter((f) => !soloMias || f.le_toca)
  const mias = (datos?.casos ?? []).filter((f) => f.le_toca).length
  const grupos = GRUPOS.filter((g) => (datos?.totales[g.id] ?? 0) > 0)

  return (
    <div className="grid gap-4">
      <Portada titulo="Prioridades" bajada="Qué hacer primero: una columna por motivo, de la más urgente a la que espera.">
        {datos && mias < datos.casos.length && (
          <button type="button" aria-pressed={soloMias} onClick={() => setSoloMias(!soloMias)} className="chip inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold">
            Solo lo que me toca <span className="tabular-nums opacity-75">{mias}</span>
          </button>
        )}
      </Portada>
      {datos && (
        <section aria-label="Indicadores" className="grid grid-cols-3 gap-3 max-sm:gap-2">
          <Kpi label="Urgentes" valor={datos.totales.urgente} tono={datos.totales.urgente ? 'ba' : undefined} />
          <Kpi label="Demoradas" valor={datos.totales.demorada} tono={datos.totales.demorada ? 'ba' : undefined} />
          <Kpi label="Piden atención" valor={datos.casos.length} />
        </section>
      )}
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!datos && !q.error && <p className="m-0 text-ink3">Cargando…</p>}
      {datos && datos.casos.length === 0 && <Aviso tono="ok">Nada pide atención: no hay urgentes, cambios sin leer ni demoras.</Aviso>}
      {datos && grupos.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,330px),1fr))] items-start gap-3">
          {grupos.map((g) => (
            <Columna key={g.id} g={g} filas={casos.filter((f) => f.grupo === g.id)} total={datos.totales[g.id]} soloMias={soloMias} marcarTeToca={mias < datos.casos.length} />
          ))}
        </div>
      )}
    </div>
  )
}

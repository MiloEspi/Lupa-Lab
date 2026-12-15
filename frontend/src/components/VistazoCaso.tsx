/**
 * Vistazo del caso (S14f): al pasar el mouse por una caja (o al enfocarla con el teclado) aparece una
 * tarjeta con lo que sirve para reconocer el trabajo y decidir si tomarlo: la última foto, qué es,
 * de quién, lo último que se habló y por dónde va la ruta. Se pide al abrirse y queda en caché.
 * En el celular no hay hover: la flecha de cada caja abre el caso.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, CalendarClock, Package, Siren } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, pedir } from '../api/cliente'
import '../cabecera-caso.css'
import { coloresDeFamilia, fechaCorta, momento, TONOS_VITA } from '../lib/casos'
import { cn } from '../lib/utils'
import { Avatar } from './Avatar'
import { MarcaPrioridad } from './Odontologo'
import { DibujoTrabajo, DienteColor, Reloj } from './ui/dibujos'

const ANCHO = 340
const ESPERA_MS = 350

const pedirVistazo = (caso: string) => pedir(api.GET('/api/casos/{id}/vistazo', { params: { path: { id: caso } } }))

/** Envuelve una caja: al quedarse encima un instante (o al enfocarla) muestra el vistazo al costado. */
/**
 * `detalle`: lo que la tarjeta que lo envuelve no muestra para no saturar (quién la tiene, avisos
 * menores, la hora); el vistazo lo pone primero, bajo "En esta caja".
 */
export function ConVistazo({ caso, children, className, detalle }: { caso: string; children: ReactNode; className?: string; detalle?: ReactNode }) {
  const cliente = useQueryClient()
  const caja = useRef<HTMLDivElement>(null)
  const reloj = useRef<number | undefined>(undefined)
  const [donde, setDonde] = useState<{ x: number; y: number } | null>(null)

  const abrir = (conMouse: boolean) => {
    // En el celular tocar también dispara "mouseenter": ahí no hay vistazo, se abre el caso.
    if (conMouse && !window.matchMedia('(hover: hover)').matches) return
    cliente.prefetchQuery({
      queryKey: ['vistazo', caso],
      queryFn: () => pedirVistazo(caso),
      staleTime: 60_000,
    })
    window.clearTimeout(reloj.current)
    reloj.current = window.setTimeout(() => {
      const r = caja.current?.getBoundingClientRect()
      if (!r) return
      // Al costado derecho si entra; si no, a la izquierda. Sin salirse de la pantalla por abajo.
      // Una fila de lista ocupa todo el ancho: ahí va debajo de la fila, contra la derecha.
      const derecha = r.right + 12 + ANCHO < window.innerWidth
      const izquierda = r.left - ANCHO - 12 >= 8
      if (derecha || izquierda) setDonde({ x: derecha ? r.right + 12 : r.left - ANCHO - 12, y: r.top })
      else setDonde({ x: Math.max(8, Math.min(r.right, window.innerWidth) - ANCHO - 12), y: r.bottom + 8 })
    }, ESPERA_MS)
  }
  const cerrar = () => {
    window.clearTimeout(reloj.current)
    setDonde(null)
  }

  return (
    <div
      ref={caja}
      className={className}
      onMouseEnter={() => abrir(true)}
      onMouseLeave={cerrar}
      onFocus={() => abrir(false)}
      onBlur={cerrar}
      onDragStart={cerrar}
      onKeyDown={(e) => e.key === 'Escape' && cerrar()}
    >
      {children}
      {donde && createPortal(<Tarjeta caso={caso} x={donde.x} y={donde.y} detalle={detalle} />, document.body)}
    </div>
  )
}

type Etapa = { nombre: string; estado: string; quien: string | null; compromiso: string | null }

/**
 * La etapa de ahora, con la misma franja que la cabecera del caso: es lo primero que se quiere saber
 * al pasar por una caja. A este ancho va como en el celular: la etapa arriba y los tramos abajo.
 */
function Ahora({ etapas }: { etapas: Etapa[] }) {
  const i = etapas.findIndex((e) => e.estado === 'en_curso')
  const actual = etapas[i]
  const hechas = etapas.filter((e) => e.estado === 'hecha').length
  return (
    <div className="grid gap-2 rounded-[18px] border border-ln/70 bg-sf/70 p-1.5">
      {actual ? (
        <div style={{ '--t': 'var(--ac)' } as CSSProperties} className="etapa-actual grid gap-2.5 rounded-[14px] px-3.5 py-2.5 text-white">
          <span className="grid gap-1">
            <span className="font-mono text-[11px] leading-none tracking-[0.12em] uppercase">
              Ahora · {i + 1}/{etapas.length}
            </span>
            <span className="display text-[22px] leading-tight font-bold tracking-tight">{actual.nombre}</span>
          </span>
          <span className="flex items-center gap-2 border-t border-white/30 pt-2.5 text-[14px] leading-snug">
            {actual.quien ? (
              <>
                <Avatar nombre={actual.quien} className="size-8 ring-2 ring-white/70" />
                <span>
                  <strong className="font-semibold">{actual.quien}</strong> lo tiene
                  {actual.compromiso && <span className="block text-[13px]">lista {momento(actual.compromiso)}</span>}
                </span>
              </>
            ) : (
              <>
                <span aria-hidden className="size-8 shrink-0 rounded-full border-2 border-dashed border-white/80" />
                Nadie lo tomó todavía
              </>
            )}
          </span>
        </div>
      ) : (
        <span className="px-2.5 pt-1.5 text-[14px] font-semibold">{hechas === etapas.length ? 'Todas las etapas hechas' : 'Todavía no empezó'}</span>
      )}
      <div className="flex items-center gap-1 px-1 pb-1" aria-hidden>
        {etapas.map((e, n) => (
          <span
            key={`${e.nombre}-${n}`}
            className={cn(
              'h-2 flex-1 rounded-full',
              e.estado === 'en_curso' ? 'h-2.5 bg-ac' : e.estado === 'hecha' ? 'bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ok)_72%,white),var(--ok))]' : 'bg-ctl/30',
            )}
          />
        ))}
      </div>
    </div>
  )
}

/** Un dato del vistazo: a la izquierda su dibujo (reloj, persona), al lado qué es y cuál. */
function Dato({ dibujo, nombre, children }: { dibujo: ReactNode; nombre: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3">
      <span className="grid place-items-center">{dibujo}</span>
      <div className="grid">
        <dt className="rotulo">{nombre}</dt>
        <dd className="m-0 leading-snug">{children}</dd>
      </div>
    </div>
  )
}

function Tarjeta({ caso, x, y, detalle }: { caso: string; x: number; y: number; detalle?: ReactNode }) {
  const q = useQuery({
    queryKey: ['vistazo', caso],
    queryFn: () => pedirVistazo(caso),
    staleTime: 60_000,
  })
  // El alto depende de lo que trae (foto, mensaje): se corre hacia arriba lo justo para entrar entero.
  const tarjeta = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = tarjeta.current
    if (!el) return
    const ubicar = () => {
      el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8))}px`
    }
    ubicar()
    const ro = new ResizeObserver(ubicar)
    ro.observe(el)
    return () => ro.disconnect()
  }, [y])
  const v = q.data
  const t = v?.trabajos[0]
  const hechas = t?.etapas.filter((e) => e.estado === 'hecha').length ?? 0
  const marca = 'inline-flex min-h-7 items-center gap-1.5 rounded-full border border-ln/80 bg-sf/80 px-2.5 text-[13px]'

  return (
    <div
      ref={tarjeta}
      role="tooltip"
      style={{ left: x, top: y, width: ANCHO, ...(coloresDeFamilia(t?.color_familia) as CSSProperties) }}
      className="vistazo-entra vidrio-caso pointer-events-none fixed! z-50 grid overflow-hidden rounded-[22px]! bg-sf! text-[14px] shadow-[0_28px_60px_-20px_rgb(24_32_44/.45)]!"
    >
      {!v ? (
        <p className="m-0 p-4 text-ink3">{q.error ? q.error.message : 'Cargando…'}</p>
      ) : (
        <>
          {/* Qué es: el trabajo dibujado, el código y lo que lo identifica en la mesa. */}
          <div className="relative grid gap-2.5 overflow-hidden px-3.5 pt-3.5 pb-3">
            <div aria-hidden className="fondo-caso">
              {/* Más chica que en la cabecera del caso: a este ancho la luz grande apaga el encabezado. */}
              <i className="fc-tipo" style={{ width: 340, height: 220, left: -130, top: -120 }} />
              <i className="fc-avance" style={{ '--verde': `${Math.round(10 + (hechas / Math.max(t?.etapas.length ?? 1, 1)) * 30)}%` } as CSSProperties} />
              <i className="fc-grano" />
            </div>
            <div className="flex items-center gap-3">
              <DibujoTrabajo nombre={t?.familia} color={t?.color_familia} />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="cod cod-holo text-[28px]">{v.codigo}</span>
                <span className="text-[14px] leading-tight font-semibold text-acT">{t?.item || t?.familia}</span>
              </span>
              {v.urgente && (
                <span className="inline-flex items-center gap-1 self-start rounded-full bg-ba px-2 py-1 font-mono text-[11px] font-bold tracking-[0.08em] text-white uppercase">
                  <Siren aria-hidden className="size-3" /> Urgente
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {t && t.piezas.length > 0 && (
                <span className={marca}>
                  <span className="rotulo">{t.piezas.length === 1 ? 'Pieza' : 'Piezas'}</span>
                  <strong className="display text-[15px] font-bold">{t.piezas.join(' ')}</strong>
                </span>
              )}
              {t?.color && (
                <span className={marca}>
                  <DienteColor hex={TONOS_VITA[t.color] ?? 'white'} className="h-5 w-4" />
                  <strong className="font-semibold">{t.color}</strong>
                </span>
              )}
              {t?.material && t.material !== t.item && <span className={marca}>{t.material}</span>}
              {v.tiene_escaneo && (
                <span className={marca}>
                  <Box aria-hidden className="size-3.5" /> Escaneo 3D
                </span>
              )}
              {v.llega_impresion && (
                <span className={marca}>
                  <Package aria-hidden className="size-3.5" /> Impresión física
                </span>
              )}
            </div>
          </div>

          <div className="grid gap-3 px-3.5 pt-1 pb-3.5">
            {t && <Ahora etapas={t.etapas} />}

            <dl className="m-0 grid gap-2.5">
              <Dato nombre="Sale" dibujo={v.hora_despacho ? <Reloj hora={v.hora_despacho} className="size-10" /> : <CalendarClock aria-hidden className="size-6 text-ink3" />}>
                <strong className="font-semibold">
                  {fechaCorta(v.fecha_prometida)}
                  {v.hora_despacho && ` · ${v.hora_despacho.slice(0, 5)}`}
                </strong>
              </Dato>
              <Dato nombre="Pide" dibujo={<Avatar nombre={v.odontologo} className="size-9 ring-0" />}>
                <strong className="font-semibold">{v.odontologo}</strong> <MarcaPrioridad nivel={v.prioridad_odontologo} />
                <span className="block text-[13px] text-ink2">
                  {v.clinica}
                  {v.paciente && ` · paciente ${v.paciente}`}
                </span>
              </Dato>
            </dl>

            {v.cambios > 0 && <p className="m-0 rounded-[12px] bg-waS px-3 py-1.5 text-[13px] font-semibold text-wa">{v.cambios === 1 ? '1 cambio en la ficha' : `${v.cambios} cambios en la ficha`}</p>}
            {detalle && (
              <div className="grid gap-1.5">
                <span className="rotulo">En esta caja</span>
                <div className="flex flex-wrap gap-1.5">{detalle}</div>
              </div>
            )}
            {v.foto && <img src={v.foto} alt={`Foto de ${v.codigo}`} className="h-28 w-full rounded-[14px] object-cover" />}
            {(v.observaciones || v.ultimo_mensaje) && (
              <div className="grid gap-2 border-t border-ln/70 pt-3 text-[13px] leading-snug text-ink2">
                {v.observaciones && (
                  <p className="m-0 line-clamp-3">
                    <span className="rotulo mr-1.5">Indicó</span>
                    {v.observaciones}
                  </p>
                )}
                {v.ultimo_mensaje && (
                  <p className="m-0 flex gap-2">
                    <Avatar nombre={v.ultimo_mensaje.autor ?? 'Alguien'} className="size-6 text-[11px] ring-0" />
                    <span className="line-clamp-2">
                      <strong className="font-semibold text-ink">{v.ultimo_mensaje.autor ?? 'Alguien'}</strong>, {momento(v.ultimo_mensaje.creado)}: {v.ultimo_mensaje.texto}
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

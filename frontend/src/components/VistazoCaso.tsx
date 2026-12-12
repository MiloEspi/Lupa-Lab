/**
 * Vistazo del caso (S14f): al pasar el mouse por una caja (o al enfocarla con el teclado) aparece una
 * tarjeta con lo que sirve para reconocer el trabajo y decidir si tomarlo: la última foto, qué es,
 * de quién, lo último que se habló y por dónde va la ruta. Se pide al abrirse y queda en caché.
 * En el celular no hay hover: la flecha de cada caja abre el caso.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, Camera, MessageSquare, Package, Siren } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, pedir } from '../api/cliente'
import '../cabecera-caso.css'
import { coloresDeFamilia, describirPieza, fechaCorta, momento, TONOS_VITA } from '../lib/casos'
import { cn } from '../lib/utils'
import { Avatar } from './Avatar'
import { MarcaPrioridad } from './Odontologo'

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
  const actual = t?.etapas.find((e) => e.estado === 'en_curso')
  const hechas = t?.etapas.filter((e) => e.estado === 'hecha').length ?? 0
  const [prefijo, numero] = (v?.codigo ?? '').split('-')
  const etiqueta = 'rotulo text-[10px]!'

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
          {/* Cabecera con el color del tipo, como la del caso: código grande, tipo y pieza. */}
          <div className="relative grid gap-2 overflow-hidden px-4 pt-4 pb-3.5">
            <div aria-hidden className="fondo-caso">
              <i className="fc-tipo" />
              <i className="fc-avance" style={{ '--verde': `${Math.round(10 + (hechas / Math.max(t?.etapas.length ?? 1, 1)) * 30)}%` } as CSSProperties} />
              <i className="fc-grano" />
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="grid gap-1">
                <span className="cod cod-holo text-[34px]">
                  {prefijo}-{numero}
                </span>
                <span className="display text-[16px] leading-none font-bold tracking-tight text-acT">{t?.familia}</span>
              </span>
              {t && t.piezas.length > 0 && (
                <span className="grid justify-items-center rounded-[12px] border border-ac/45 bg-acS/85 px-2.5 py-1.5 text-acT shadow-[0_1px_0_rgb(255_255_255/.8)_inset]">
                  <span className="font-mono text-[9.5px] tracking-[0.1em] uppercase">Pieza</span>
                  <strong className="display text-[22px] leading-none font-bold">{t.piezas.join(' ')}</strong>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {v.urgente && (
                <span className="inline-flex items-center gap-1 rounded-full bg-ba px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] text-white uppercase">
                  <Siren aria-hidden className="size-3" /> Urgente
                </span>
              )}
              {t?.item && <span className="rounded-[8px] border border-ln/80 bg-sf/75 px-2 py-0.5 text-[13px]">{t.item}</span>}
              {t?.material && t.material !== t.item && <span className="rounded-[8px] border border-ln/80 bg-sf/75 px-2 py-0.5 text-[13px]">{t.material}</span>}
              {t?.color && (
                <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-ln/80 bg-sf/75 px-2 py-0.5 text-[13px]">
                  <span aria-hidden className="size-3 rounded-full border border-ink/25" style={{ background: TONOS_VITA[t.color] ?? 'transparent' }} />
                  {t.color}
                </span>
              )}
            </div>
          </div>

          {v.foto ? (
            <img src={v.foto} alt={`Foto de ${v.codigo}`} className="h-32 w-full object-cover" />
          ) : (
            <div className="flex items-center gap-2 border-y border-ln/70 bg-sf2/80 px-4 py-2 text-[12.5px] text-ink3">
              {v.tiene_escaneo ? <Box aria-hidden className="size-4" /> : v.llega_impresion ? <Package aria-hidden className="size-4" /> : <Camera aria-hidden className="size-4" />}
              {v.tiene_escaneo ? 'Tiene escaneo 3D' : v.llega_impresion ? 'Llega con impresión física' : 'Sin fotos todavía'}
            </div>
          )}

          <div className="grid gap-3 px-4 pt-3 pb-4">
            {detalle && (
              <div className="grid gap-1.5 border-b border-ln/70 pb-3">
                <span className={etiqueta}>En esta caja</span>
                <div className="flex flex-wrap gap-1.5">{detalle}</div>
              </div>
            )}
            <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-2.5">
              <div className="col-span-2 grid gap-0.5">
                <dt className={etiqueta}>Pide</dt>
                <dd className="m-0 font-semibold">
                  {v.odontologo} <MarcaPrioridad nivel={v.prioridad_odontologo} />
                  <span className="block text-[13px] font-normal text-ink2">
                    {v.clinica}
                    {v.paciente && ` · paciente ${v.paciente}`}
                  </span>
                </dd>
              </div>
              {t && t.piezas.length === 1 && (
                <div className="col-span-2 grid gap-0.5">
                  <dt className={etiqueta}>Diente</dt>
                  <dd className="m-0 text-[13.5px]">{describirPieza(t.piezas[0]).replace(/ \(cuadrante \d\)\.$/, '')}</dd>
                </div>
              )}
              <div className="grid gap-0.5">
                <dt className={etiqueta}>Sale</dt>
                <dd className="m-0 font-semibold">
                  {fechaCorta(v.fecha_prometida)}
                  {v.hora_despacho && <span className="font-normal text-ink2"> · {v.hora_despacho.slice(0, 5)}</span>}
                </dd>
              </div>
              {v.cambios > 0 && (
                <div className="grid gap-0.5">
                  <dt className={etiqueta}>Ficha</dt>
                  <dd className="m-0 font-semibold text-wa">{v.cambios === 1 ? '1 cambio' : `${v.cambios} cambios`}</dd>
                </div>
              )}
            </dl>
            {v.observaciones && <p className="m-0 line-clamp-3 rounded-[14px] border border-ac/25 bg-acS/60 px-3 py-2 text-[13px] text-ink2 italic shadow-[0_1px_0_rgb(255_255_255/.8)_inset]">“{v.observaciones}”</p>}
            {v.ultimo_mensaje && (
              <p className="m-0 flex gap-1.5 text-[13px] text-ink2">
                <MessageSquare aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span className="line-clamp-2">
                  <strong className="font-semibold text-ink">{v.ultimo_mensaje.autor ?? 'Alguien'}</strong>, {momento(v.ultimo_mensaje.creado)}: {v.ultimo_mensaje.texto}
                </span>
              </p>
            )}
            {t && (
              <div className="grid gap-2 rounded-[14px] border border-ln/80 bg-sf2/70 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={etiqueta}>
                    Ruta · {Math.min(hechas + 1, t.etapas.length)}/{t.etapas.length}
                  </span>
                  {actual && <span className="truncate rounded-full bg-ac px-2 py-0.5 text-[12px] font-semibold text-acI">{actual.nombre}</span>}
                </div>
                <div className="flex items-center gap-1" aria-label="Ruta del trabajo">
                  {t.etapas.map((e) => (
                    <span
                      key={e.nombre}
                      title={`${e.nombre}${e.quien ? ` · ${e.quien}` : ''}`}
                      className={cn('flex-1 rounded-full', e.estado === 'en_curso' ? 'h-2.5 bg-ac' : 'h-1.5', e.estado === 'hecha' ? 'bg-ok' : e.estado !== 'en_curso' && 'bg-ln')}
                    />
                  ))}
                </div>
                {actual && (
                  <span className="flex items-center gap-1.5 text-[13px] text-ink2">
                    {actual.quien ? (
                      <>
                        <Avatar nombre={actual.quien} className="size-5 text-[9px] ring-0" /> <strong className="font-semibold text-ink">{actual.quien}</strong> la tiene
                        {actual.compromiso && `, lista ${momento(actual.compromiso)}`}
                      </>
                    ) : (
                      'Nadie la tomó todavía'
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

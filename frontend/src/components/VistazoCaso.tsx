/**
 * Vistazo del caso (S14f): al pasar el mouse por una caja (o al enfocarla con el teclado) aparece una
 * tarjeta con lo que sirve para reconocer el trabajo y decidir si tomarlo: la última foto, qué es,
 * de quién, lo último que se habló y por dónde va la ruta. Se pide al abrirse y queda en caché.
 * En el celular no hay hover: la flecha de cada caja abre el caso.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, Camera, MessageSquare, Package } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api, pedir } from '../api/cliente'
import { describirPieza, fechaCorta, momento, TONOS_VITA } from '../lib/casos'
import { cn } from '../lib/utils'
import { Avatar, MarcaFamilia } from './Avatar'
import { MarcaPrioridad } from './Odontologo'

const ANCHO = 340
const ESPERA_MS = 350

const pedirVistazo = (caso: string) => pedir(api.GET('/api/casos/{id}/vistazo', { params: { path: { id: caso } } }))

/** Envuelve una caja: al quedarse encima un instante (o al enfocarla) muestra el vistazo al costado. */
export function ConVistazo({ caso, children, className }: { caso: string; children: ReactNode; className?: string }) {
  const cliente = useQueryClient()
  const caja = useRef<HTMLDivElement>(null)
  const reloj = useRef<number | undefined>(undefined)
  const [donde, setDonde] = useState<{ x: number; y: number } | null>(null)

  const abrir = () => {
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
      const x = r.right + 12 + ANCHO < window.innerWidth ? r.right + 12 : Math.max(8, r.left - ANCHO - 12)
      const y = Math.min(r.top, window.innerHeight - 460)
      setDonde({ x, y: Math.max(8, y) })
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
      onMouseEnter={abrir}
      onMouseLeave={cerrar}
      onFocus={abrir}
      onBlur={cerrar}
      onDragStart={cerrar}
      onKeyDown={(e) => e.key === 'Escape' && cerrar()}
    >
      {children}
      {donde && createPortal(<Tarjeta caso={caso} x={donde.x} y={donde.y} />, document.body)}
    </div>
  )
}

function Tarjeta({ caso, x, y }: { caso: string; x: number; y: number }) {
  const q = useQuery({
    queryKey: ['vistazo', caso],
    queryFn: () => pedirVistazo(caso),
    staleTime: 60_000,
  })
  const v = q.data
  const t = v?.trabajos[0]
  const actual = t?.etapas.find((e) => e.estado === 'en_curso')

  return (
    <div
      role="tooltip"
      style={{ left: x, top: y, width: ANCHO }}
      className="pointer-events-none fixed z-50 grid gap-2.5 overflow-hidden rounded-[18px] border border-ln bg-sf p-0 text-[14px] shadow-[0_18px_40px_-12px_rgb(24_32_44/.35)]"
    >
      {!v ? (
        <p className="m-0 p-4 text-ink3">{q.error ? q.error.message : 'Cargando…'}</p>
      ) : (
        <>
          {v.foto ? (
            <img src={v.foto} alt={`Foto de ${v.codigo}`} className="h-36 w-full object-cover" />
          ) : (
            <div
              className="flex h-20 items-center justify-center gap-2 text-ink3"
              style={{
                background: `color-mix(in srgb, ${t?.color_familia ?? '#888'} 12%, white)`,
              }}
            >
              {v.tiene_escaneo ? (
                <Box aria-hidden className="size-5" />
              ) : v.llega_impresion ? (
                <Package aria-hidden className="size-5" />
              ) : (
                <Camera aria-hidden className="size-5" />
              )}
              <span className="text-[13px]">{v.tiene_escaneo ? 'Tiene escaneo 3D' : v.llega_impresion ? 'Llega con impresión física' : 'Sin fotos todavía'}</span>
            </div>
          )}
          <div className="grid gap-2 px-3.5 pb-3.5">
            <div className="flex items-center gap-2.5">
              {t && <MarcaFamilia codigo={v.codigo} color={t.color_familia} familia={t.familia} />}
              <span className="grid min-w-0 leading-tight">
                <strong className="text-[16px]">
                  {v.codigo}
                  {v.urgente && <span className="ml-1.5 text-[12px] font-bold text-ba uppercase">urgente</span>}
                </strong>
                <span className="truncate text-ink2">
                  {t?.familia} · {t?.item}
                </span>
              </span>
            </div>
            {t && (
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-ink3">Pieza</dt>
                <dd className="m-0">
                  {t.piezas.join(', ') || '—'}
                  {t.piezas.length === 1 && (
                    <span className="text-ink3">
                      {' '}
                      ·{' '}
                      {describirPieza(t.piezas[0])
                        .replace(/ \(cuadrante \d\)\.$/, '')
                        .toLowerCase()}
                    </span>
                  )}
                </dd>
                {(t.material || t.color) && (
                  <>
                    <dt className="text-ink3">Material</dt>
                    <dd className="m-0 flex items-center gap-1.5">
                      {t.material || '—'}
                      {t.color && (
                        <>
                          {' · '}
                          <span
                            aria-hidden
                            className="inline-block size-3.5 rounded-full border border-ln"
                            style={{
                              background: TONOS_VITA[t.color] ?? 'transparent',
                            }}
                          />
                          {t.color}
                        </>
                      )}
                    </dd>
                  </>
                )}
                <dt className="text-ink3">De</dt>
                <dd className="m-0">
                  {v.odontologo} <MarcaPrioridad nivel={v.prioridad_odontologo} />
                  <span className="block text-[13px] text-ink3">
                    {v.clinica}
                    {v.paciente && ` · paciente ${v.paciente}`}
                  </span>
                </dd>
                <dt className="text-ink3">Sale</dt>
                <dd className="m-0">
                  {fechaCorta(v.fecha_prometida)}
                  {v.hora_despacho && ` a las ${v.hora_despacho.slice(0, 5)}`}
                  {v.cambios > 0 && <span className="text-wa"> · {v.cambios === 1 ? '1 cambio de ficha' : `${v.cambios} cambios de ficha`}</span>}
                </dd>
              </dl>
            )}
            {v.observaciones && <p className="m-0 line-clamp-3 rounded-[10px] bg-sf2 px-2.5 py-1.5 text-[13px] text-ink2 italic">“{v.observaciones}”</p>}
            {v.ultimo_mensaje && (
              <p className="m-0 flex gap-1.5 text-[13px] text-ink2">
                <MessageSquare aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span className="line-clamp-2">
                  <strong className="font-semibold text-ink">{v.ultimo_mensaje.autor ?? 'Alguien'}</strong>, {momento(v.ultimo_mensaje.creado)}: {v.ultimo_mensaje.texto}
                </span>
              </p>
            )}
            {t && (
              <div className="grid gap-1.5 border-t border-ln pt-2">
                <div className="flex items-center gap-1" aria-label="Ruta del trabajo">
                  {t.etapas.map((e) => (
                    <span
                      key={e.nombre}
                      title={`${e.nombre}${e.quien ? ` · ${e.quien}` : ''}`}
                      className={cn('h-2 flex-1 rounded-full', e.estado === 'hecha' ? 'bg-ok' : e.estado === 'en_curso' ? 'bg-ac' : 'bg-ln')}
                      style={e.estado === 'en_curso' ? { background: t.color_familia } : undefined}
                    />
                  ))}
                </div>
                {actual && (
                  <span className="flex items-center gap-1.5 text-[13px] text-ink2">
                    Está en <strong className="text-ink">{actual.nombre}</strong>
                    {actual.quien ? (
                      <>
                        {' · '}
                        <Avatar nombre={actual.quien} className="size-5 text-[9px] ring-0" /> {actual.quien}
                        {actual.compromiso && `, lista ${momento(actual.compromiso)}`}
                      </>
                    ) : (
                      ' · nadie la tomó'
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

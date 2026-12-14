import { Camera, MapPin, Send } from 'lucide-react'
import { useId, useState } from 'react'
import { cn } from '../lib/utils'
import { esImagen } from '../lib/fotos'
import { Avatar, Foto, type FotoData } from './ui/avatar-foto'
import { Badge } from './ui/badge'

export type EtapaRecorrido = { nombre: string; quien: string; cuando: string; texto: string; meta: string; fotos: FotoData[] }
export type ComentarioEtapa = { id: string; ini: string; autor: string; rol: string; hora: string; texto: string; odontologo: boolean; respuestas: number }

/**
 * Lo que pasó en una etapa: resumen, notas del escaneo, comentarios (con su campo) y fotos del avance.
 * Se usa en el recorrido del caso (`ancho`: en dos columnas).
 */
export function DetalleEtapa({
  id,
  e,
  pendiente,
  comentarios,
  notas,
  onFoto,
  onComentar,
  onAbrirFoto,
  ancho = false,
  className,
}: {
  id?: string
  e: EtapaRecorrido
  pendiente: boolean
  comentarios: ComentarioEtapa[]
  notas: number
  onFoto: (f: File) => void
  onComentar: (texto: string) => void
  onAbrirFoto: (f: FotoData) => void
  ancho?: boolean
  className?: string
}) {
  const propio = useId()
  id = id ?? propio
  const [borrador, setBorrador] = useState('')
  const enviar = () => {
    if (!borrador.trim()) return
    onComentar(borrador.trim())
    setBorrador('')
  }
  return (
    <div id={id} className={cn('grid gap-3 rounded-[16px] bg-sf2 p-3.5', ancho && 'gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start', className)}>
      <div className="grid gap-3">
      <p className={cn('m-0 text-[15px] leading-snug', pendiente && 'text-ink2')}>{e.texto}</p>

      {notas > 0 && (
        <a href="#escaneo-caso" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-acT">
          <MapPin aria-hidden className="size-4" />
          {notas} {notas === 1 ? 'nota' : 'notas'} sobre el escaneo en esta etapa · Ver en el escaneo
        </a>
      )}

      {!pendiente && (
        <div className="grid gap-2">
          <span className="font-mono text-[10.5px] tracking-[0.1em] text-ink3 uppercase">Comentarios de la etapa</span>
          {comentarios.length === 0 ? (
            <p className="m-0 text-[14px] text-ink3">Todavía no hay comentarios en esta etapa.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2.5 p-0">
              {comentarios.map((c) => (
                <li key={c.id} className="flex gap-2.5">
                  <Avatar ini={c.ini} className="size-8 text-[12px]" />
                  <div className="grid min-w-0 gap-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <strong className="text-[14.5px] font-semibold">{c.autor}</strong>
                      <span className="text-[12.5px] text-ink3">
                        {c.rol}, {c.hora}
                      </span>
                      {c.odontologo && <Badge tone="ok" className="text-[11px]">Lo ve el odontólogo</Badge>}
                    </div>
                    <p className="m-0 text-[14.5px] leading-snug">{c.texto}</p>
                    {c.respuestas > 0 && (
                      <a href="#conversacion-caso" className="text-[12.5px] text-acT">
                        {c.respuestas} {c.respuestas === 1 ? 'respuesta' : 'respuestas'} en la conversación
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-com`} className="sr-only">
              Comentar en {e.nombre}
            </label>
            <input
              id={`${id}-com`}
              value={borrador}
              onChange={(ev) => setBorrador(ev.target.value)}
              onKeyDown={(ev) => ev.key === 'Enter' && enviar()}
              placeholder={`Comentar en ${e.nombre}`}
              className="campo min-h-10 w-full px-3 text-[14.5px]"
            />
            <button type="button" aria-label="Enviar comentario" onClick={enviar} disabled={!borrador.trim()} className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-ac text-acI shadow-boton transition enabled:hover:-translate-y-0.5 disabled:opacity-40">
              <Send aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      )}

      </div>

      {!pendiente && (
        <div className="grid gap-2">
          <span className="font-mono text-[10.5px] tracking-[0.1em] text-ink3 uppercase">Fotos del avance</span>
          <div className="flex flex-wrap gap-2">
            {e.fotos.map((f) => (
              <Foto key={f.nombre + (f.src ?? '')} {...f} onAbrir={() => onAbrirFoto(f)} className="h-[84px] w-[116px]" />
            ))}
            {/* Sube una foto de verdad: en el celular abre la cámara. */}
            <label className="focus-within:outline-fo flex h-[84px] w-[116px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border border-dashed border-ctl bg-sf text-[13.5px] font-medium text-ink transition hover:-translate-y-0.5 hover:bg-acS focus-within:outline-3 focus-within:outline-offset-2">
              <Camera aria-hidden className="size-5 text-acT" strokeWidth={1.7} />
              Agregar foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(ev) => {
                  const f = ev.target.files?.[0]
                  if (f && esImagen(f)) onFoto(f)
                  ev.target.value = ''
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}

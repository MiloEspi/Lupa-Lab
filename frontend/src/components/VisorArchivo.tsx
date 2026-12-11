/**
 * Ver un archivo ahí mismo (S14f): un PDF o una imagen se abren en grande sobre la página, sin irse a
 * otra pestaña. El archivo se pide con fetch y se muestra desde un blob: así anda igual con el almacén
 * local (Django manda X-Frame-Options: DENY y no deja meter la URL en un iframe) y con R2 (redirige a
 * una URL firmada que ya tiene CORS, como la que usa el visor 3D). Lo que no se puede ver en el
 * navegador (ZIP, escaneos STL/PLY/OBJ) sigue abriéndose como antes: se descarga.
 */
import { Download, ExternalLink, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/utils'

type Clase = 'pdf' | 'imagen' | 'otro'
type Fuente = { nombre: string; url?: string; archivo?: File }

const IMAGENES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif']

/** Qué se puede mostrar de un archivo, por su nombre (o su tipo, si es uno recién elegido). */
function claseDe(nombre: string, tipo?: string): Clase {
  const ext = nombre.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf' || tipo === 'application/pdf') return 'pdf'
  if (IMAGENES.includes(ext) || tipo?.startsWith('image/')) return 'imagen'
  return 'otro'
}

const boton = 'inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 text-[14px] font-semibold text-white transition hover:bg-white/25'

function VisorArchivo({ fuente, onCerrar }: { fuente: Fuente; onCerrar: () => void }) {
  const { nombre, url, archivo } = fuente
  const clase = claseDe(nombre, archivo?.type)
  const cerrar = useRef<HTMLButtonElement>(null)
  const [vista, setVista] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [onCerrar])

  useEffect(() => {
    let vivo = true
    let creada: string | null = null
    const mostrar = (b: Blob) => {
      if (!vivo) return
      // El tipo explícito hace que el navegador lo dibuje como PDF aunque el servidor mande otro.
      creada = URL.createObjectURL(clase === 'pdf' && b.type !== 'application/pdf' ? new Blob([b], { type: 'application/pdf' }) : b)
      setVista(creada)
    }
    if (archivo) mostrar(archivo)
    else if (url)
      fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status))
          return r.blob()
        })
        .then(mostrar)
        .catch(() => vivo && setError('No se pudo abrir el archivo. Probá descargarlo.'))
    return () => {
      vivo = false
      if (creada) URL.revokeObjectURL(creada)
    }
  }, [archivo, url, clase])

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Archivo ${nombre}`}
      onClick={onCerrar}
      className="fixed inset-0 z-[60] grid grid-rows-[auto_minmax(0,1fr)] gap-3 bg-[rgb(10_16_26/.8)] p-3 backdrop-blur-sm sm:p-6"
    >
      <div onClick={(e) => e.stopPropagation()} className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2">
        <strong className="min-w-0 truncate font-mono text-[13px] font-medium text-white/90">{nombre}</strong>
        <span className="flex flex-wrap gap-2">
          {vista && (
            <a href={vista} target="_blank" rel="noreferrer" className={boton}>
              <ExternalLink aria-hidden className="size-4" /> Otra pestaña
            </a>
          )}
          {(vista || url) && (
            <a href={vista ?? url} download={nombre} className={boton}>
              <Download aria-hidden className="size-4" /> Descargar
            </a>
          )}
          <button ref={cerrar} type="button" onClick={onCerrar} className={boton}>
            <X aria-hidden className="size-4" /> Cerrar
          </button>
        </span>
      </div>
      <div className="mx-auto grid size-full max-w-5xl min-h-0 place-items-center">
        {error ? (
          <p onClick={(e) => e.stopPropagation()} className="m-0 rounded-[14px] bg-sf px-5 py-4 text-[15px]">
            {error}
          </p>
        ) : !vista ? (
          <p className="m-0 text-[15px] text-white/90" role="status">
            Abriendo {nombre}…
          </p>
        ) : clase === 'pdf' ? (
          <iframe
            onClick={(e) => e.stopPropagation()}
            title={`PDF ${nombre}`}
            src={vista}
            className="size-full rounded-[14px] border-0 bg-white shadow-[0_30px_80px_-20px_rgb(0_0_0/.7)]"
          />
        ) : (
          <img
            onClick={(e) => e.stopPropagation()}
            src={vista}
            alt={nombre}
            className="max-h-full max-w-full rounded-[14px] object-contain shadow-[0_30px_80px_-20px_rgb(0_0_0/.7)]"
          />
        )}
      </div>
    </div>,
    document.body,
  )
}

/**
 * Un archivo que se toca para verlo: si es PDF o imagen abre el visor; si no, se abre como siempre
 * (otra pestaña, que lo descarga). `archivo` es uno recién elegido que todavía no se mandó.
 */
export function ArchivoConVista({ nombre, url, archivo, className, children }: Fuente & { className?: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const disparador = useRef<HTMLButtonElement>(null)
  const cerrar = useCallback(() => {
    setAbierto(false)
    disparador.current?.focus()
  }, [])
  if (claseDe(nombre, archivo?.type) === 'otro') {
    if (!url) return <span className={className}>{children}</span>
    return (
      <a href={url} target="_blank" rel="noreferrer" className={className}>
        {children}
      </a>
    )
  }
  return (
    <>
      <button ref={disparador} type="button" aria-haspopup="dialog" title={`Ver ${nombre}`} onClick={() => setAbierto(true)} className={cn('cursor-pointer text-left', className)}>
        {children}
      </button>
      {abierto && <VisorArchivo fuente={{ nombre, url, archivo }} onCerrar={cerrar} />}
    </>
  )
}

/** Miniatura de una foto recién elegida, antes de subirla: se toca y se ve en grande. */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Lightbox } from './ui/lightbox'

const SE_VE = /\.(jpe?g|png|webp)$/i

/** Si no es una imagen que el navegador sepa mostrar, deja el ícono que le pasen. */
export function VistaArchivo({ archivo, icono }: { archivo: File; icono: ReactNode }) {
  const [src, setSrc] = useState<string>()
  const [abierta, setAbierta] = useState(false)
  useEffect(() => {
    if (!SE_VE.test(archivo.name)) return
    const url = URL.createObjectURL(archivo)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [archivo])
  const cerrar = useCallback(() => setAbierta(false), [])
  if (!src) return icono
  return (
    <>
      <button type="button" aria-label={`Ver ${archivo.name} en grande`} onClick={() => setAbierta(true)} className="size-16 shrink-0 overflow-hidden rounded-[14px] border border-ln">
        <img src={src} alt="" className="size-full object-cover" />
      </button>
      {/* En el body: dentro de la tarjeta, la vista grande quedaba tapada por lo que sigue. */}
      {createPortal(<Lightbox foto={abierta ? { nombre: archivo.name, bg: '', src } : null} onClose={cerrar} />, document.body)}
    </>
  )
}

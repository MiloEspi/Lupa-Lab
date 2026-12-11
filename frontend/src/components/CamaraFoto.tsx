/**
 * Cámara dentro del navegador: se ve lo que ve la cámara y se saca la foto sin pasar por el
 * selector de archivos. En el celular conviene el <input capture> (abre la cámara del sistema,
 * con su enfoque y flash), así que esto es para la compu del taller. Se pueden sacar varias
 * fotos seguidas; cada una vuelve por `onFoto` y queda en quien la pidió.
 */
import { Camera, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './ui/button'

/** ¿Conviene la cámara del navegador? Sí con mouse; en pantallas táctiles es mejor la del sistema. */
export const hayCamaraWeb = () =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)

export function CamaraFoto({ onFoto, onCerrar, alNoHaber }: { onFoto: (f: File) => void; onCerrar: () => void; alNoHaber: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [lista, setLista] = useState(false)
  const [error, setError] = useState('')
  const [sacadas, setSacadas] = useState(0)
  const [destello, setDestello] = useState(false)

  useEffect(() => {
    let flujo: MediaStream | undefined
    let vigente = true
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false })
      .then(async (f) => {
        if (!vigente) return f.getTracks().forEach((t) => t.stop())
        flujo = f
        const el = video.current
        if (!el) return
        el.srcObject = f
        await el.play()
        setLista(true)
      })
      .catch(() => setError('No se pudo abrir la cámara. Revisá el permiso del navegador o elegí una imagen del equipo.'))
    return () => {
      vigente = false
      flujo?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  useEffect(() => {
    const cerrarConEsc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', cerrarConEsc)
    return () => window.removeEventListener('keydown', cerrarConEsc)
  }, [onCerrar])

  const sacar = () => {
    const el = video.current
    if (!el || !el.videoWidth) return
    const lienzo = document.createElement('canvas')
    lienzo.width = el.videoWidth
    lienzo.height = el.videoHeight
    lienzo.getContext('2d')?.drawImage(el, 0, 0)
    lienzo.toBlob(
      (b) => {
        if (!b) return
        onFoto(new File([b], `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`, { type: 'image/jpeg' }))
        setSacadas((n) => n + 1)
        setDestello(true)
        window.setTimeout(() => setDestello(false), 140)
      },
      'image/jpeg',
      0.9,
    )
  }

  // En un portal: la lámina del caso tiene desenfoque de fondo y eso ataría el "fixed" a ella.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Sacar una foto" className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4">
      <div className="grid w-full max-w-[720px] gap-3 rounded-[20px] border border-ln bg-sf p-4 shadow-[0_30px_70px_-20px_rgb(0_0_0/.6)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-[18px] font-semibold">Sacar una foto</h2>
          <button type="button" aria-label="Cerrar la cámara" onClick={onCerrar} className="grid size-11 place-items-center rounded-[12px] text-ink2 hover:bg-sf2">
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {error ? (
          <div className="grid gap-3 rounded-[14px] bg-baS p-4 text-ba">
            <span className="text-[15px] font-medium">{error}</span>
            <Button variant="secondary" className="justify-self-start" onClick={alNoHaber}>
              Elegir una imagen
            </Button>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-[16px] bg-black">
            <video ref={video} muted playsInline aria-label="Vista de la cámara" className="aspect-video w-full object-cover" />
            {!lista && <span className="absolute inset-0 grid place-items-center text-[15px] text-white">Abriendo la cámara…</span>}
            {destello && <span aria-hidden className="absolute inset-0 bg-white/80" />}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span role="status" className="text-[14px] text-ink2">
            {sacadas === 0 ? 'Apuntá a la pieza y sacá la foto.' : `${sacadas} ${sacadas === 1 ? 'foto agregada' : 'fotos agregadas'} al comentario.`}
          </span>
          <div className="flex gap-2">
            <Button size="lg" disabled={!lista} onClick={sacar} autoFocus>
              <Camera aria-hidden className="size-5" /> Sacar foto
            </Button>
            <Button size="lg" variant="secondary" onClick={onCerrar}>
              Listo
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

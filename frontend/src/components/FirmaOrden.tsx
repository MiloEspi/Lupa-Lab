/**
 * El odontólogo lee la orden y la firma con el dedo o el mouse. Sale una imagen con lo que decía
 * el pedido, quién y cuándo. Si después cambia algo del pedido, la firma se borra: no vale para
 * otra cosa que la que se leyó. No es una firma digital certificada.
 */
import { Eraser } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'

export type Renglon = [string, string]

const ANCHO = 900
const ALTO_TRAZO = 260

export function FirmaOrden({ renglones, firmante, onFirma }: { renglones: Renglon[]; firmante: string; onFirma: (f: File | null) => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const dibujando = useRef(false)
  const [firmada, setFirmada] = useState(false)
  const loLeido = renglones.map((r) => r.join(': ')).join('\n')
  const firmadoSobre = useRef(loLeido)

  const limpiar = () => {
    lienzo.current?.getContext('2d')?.clearRect(0, 0, ANCHO, ALTO_TRAZO)
    setFirmada(false)
    onFirma(null)
  }
  useEffect(() => {
    if (firmadoSobre.current !== loLeido) limpiar()
    firmadoSobre.current = loLeido
    // Solo cuando cambia lo que dice la orden.
  }, [loLeido]) // eslint-disable-line react-hooks/exhaustive-deps

  const punto = (e: PointerEvent<HTMLCanvasElement>) => {
    const caja = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - caja.left) * ANCHO) / caja.width, ((e.clientY - caja.top) * ALTO_TRAZO) / caja.height] as const
  }
  const empezar = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d')!
    e.currentTarget.setPointerCapture(e.pointerId)
    dibujando.current = true
    ctx.strokeStyle = '#18202C'
    ctx.lineWidth = 3.5
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(...punto(e))
  }
  const seguir = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return
    const ctx = e.currentTarget.getContext('2d')!
    ctx.lineTo(...punto(e))
    ctx.stroke()
  }

  const terminar = () => {
    if (!dibujando.current) return
    dibujando.current = false
    setFirmada(true)
    const hoja = document.createElement('canvas')
    const alto = 110 + renglones.length * 34 + ALTO_TRAZO + 60
    hoja.width = ANCHO
    hoja.height = alto
    const ctx = hoja.getContext('2d')!
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, ANCHO, alto)
    ctx.fillStyle = '#18202C'
    ctx.font = 'bold 30px sans-serif'
    ctx.fillText('Orden de trabajo', 30, 50)
    ctx.font = '22px sans-serif'
    renglones.forEach(([k, v], i) => ctx.fillText(`${k}: ${v}`, 30, 100 + i * 34, ANCHO - 60))
    const base = 110 + renglones.length * 34
    ctx.drawImage(lienzo.current!, 0, base)
    ctx.fillRect(30, base + ALTO_TRAZO, ANCHO - 60, 1)
    ctx.fillText(`Firmó ${firmante} el ${new Date().toLocaleString('es-AR')}`, 30, base + ALTO_TRAZO + 36)
    hoja.toBlob((b) => b && onFirma(new File([b], 'orden-firmada.png', { type: 'image/png' })), 'image/png')
  }

  return (
    <div className="grid gap-3">
      <dl className="lamina m-0 grid gap-1.5 rounded-[18px] p-4 shadow-none">
        {renglones.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 text-[15px]">
            <dt className="text-ink2">{k}</dt>
            <dd className="m-0 text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <canvas
        ref={lienzo}
        width={ANCHO}
        height={ALTO_TRAZO}
        role="img"
        aria-label={firmada ? 'Tu firma' : 'Espacio para firmar con el dedo o el mouse'}
        onPointerDown={empezar}
        onPointerMove={seguir}
        onPointerUp={terminar}
        onPointerCancel={terminar}
        className="w-full cursor-crosshair touch-none rounded-[18px] border-2 border-dashed border-ctl bg-sf"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-ink2">{firmada ? `Firmada por ${firmante}. Se guarda al enviar el pedido.` : 'Firmá en el recuadro. Si cambiás el pedido, hay que firmar de nuevo.'}</span>
        {firmada && (
          <button type="button" onClick={limpiar} className="flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-acT">
            <Eraser aria-hidden className="size-4" />
            Borrar firma
          </button>
        )}
      </div>
    </div>
  )
}

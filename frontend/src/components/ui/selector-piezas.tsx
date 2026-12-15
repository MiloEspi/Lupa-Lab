import { X } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import { useCelular } from '../../lib/pantalla'
import { cn } from '../../lib/utils'
import { anchoDiente, Diente } from './diente'

export const SUPERIOR = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28].map(String)
export const INFERIOR = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38].map(String)
const TODAS = new Set([...SUPERIOR, ...INFERIOR])

/** Saca las piezas FDI válidas de un texto libre: "21, 22 y 23" -> ['21','22','23']. */
export const leerPiezas = (texto: string) => [...new Set((texto.match(/\b[1-4][1-8]\b/g) ?? []).filter((n) => TODAS.has(n)))]

/**
 * Selector de piezas FDI. Al pasar el mouse (o el dedo) por una fila, las piezas cercanas se agrandan
 * como una lupa, igual que el odontograma de Lupa Dental: apuntar es fácil aunque haya 16 botones.
 */
export function SelectorPiezas({
  seleccion,
  onToggle,
  onCambiar,
  multiple,
  onEnter,
}: {
  seleccion: string[]
  onToggle: (n: string) => void
  onCambiar: (piezas: string[]) => void
  multiple: boolean
  /** Enter en el campo escrito: seguir sin soltar el teclado. */
  onEnter?: () => void
}) {
  const [texto, setTexto] = useState('')
  const celular = useCelular()
  const botones = useRef(new Map<string, HTMLButtonElement>())

  const lupa = (e: PointerEvent<HTMLDivElement>, piezas: string[]) => {
    piezas.forEach((n) => {
      const b = botones.current.get(n)
      if (!b) return
      const r = b.getBoundingClientRect()
      const d = Math.abs(e.clientX - (r.left + r.width / 2))
      const s = 1 + 0.72 * Math.exp(-(d * d) / (2 * 30 * 30))
      b.style.transform = `scale(${s.toFixed(3)})`
      b.style.zIndex = String(Math.round(s * 10))
    })
  }
  const soltar = (piezas: string[]) =>
    piezas.forEach((n) => {
      const b = botones.current.get(n)
      if (b) {
        b.style.transform = ''
        b.style.zIndex = ''
      }
    })

  const fila = (piezas: string[], etiquetas?: [string, string], arriba = false) => (
    <div className="grid gap-1.5 max-sm:gap-0.5">
      {etiquetas && arriba && (
        <div className="grid grid-cols-2 gap-3 font-mono text-[11px] tracking-[0.1em] text-ink2 uppercase">
          <span className="text-center">{etiquetas[0]}</span>
          <span className="text-center">{etiquetas[1]}</span>
        </div>
      )}
      <div
        className="flex gap-0.5 py-1.5"
        onPointerMove={(e) => lupa(e, piezas)}
        onPointerLeave={() => soltar(piezas)}
        onPointerCancel={() => soltar(piezas)}
      >
        {piezas.map((n, i) => (
          <span key={n} className="contents">
            {i === 8 && <span aria-hidden className="mx-1.5 w-px shrink-0 self-stretch bg-gradient-to-b from-transparent via-ctl/50 to-transparent" />}
            <button
              ref={(b) => {
                if (b) botones.current.set(n, b)
                else botones.current.delete(n)
              }}
              type="button"
              aria-pressed={seleccion.includes(n)}
              aria-label={`Pieza ${n}`}
              onClick={() => onToggle(n)}
              className="pieza"
              data-abajo={n[0] >= '3' || undefined}
              style={{ flexGrow: anchoDiente(n) }}
            >
              <Diente n={n} />
              <span className="numero">{n}</span>
            </button>
          </span>
        ))}
      </div>
      {etiquetas && !arriba && (
        <div className="grid grid-cols-2 gap-3 font-mono text-[11px] tracking-[0.1em] text-ink2 uppercase">
          <span className="text-center">{etiquetas[0]}</span>
          <span className="text-center">{etiquetas[1]}</span>
        </div>
      )}
    </div>
  )

  /** En el celular, un cuadrante por renglón: los 16 dientes no entran de un lado al otro sin correr la pantalla. */
  const cuadrante = (piezas: string[], etiqueta: string) => (
    <div className="grid">
      <span className="font-mono text-[11px] tracking-[0.08em] text-ink2 uppercase">{etiqueta}</span>
      {fila(piezas)}
    </div>
  )

  return (
    <div className="grid gap-3">
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <span className="text-[14px] text-ink2">{seleccion.length ? (multiple ? 'Piezas:' : 'Pieza:') : multiple ? 'Ninguna pieza elegida. Tocá todos los dientes que alcanza el trabajo.' : 'Ninguna pieza elegida.'}</span>
        {seleccion.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onToggle(n)}
            aria-label={`Quitar la pieza ${n}`}
            className="chip inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 font-mono text-[14px] font-semibold"
            aria-pressed
            data-sin-tilde
          >
            {n}
            <X aria-hidden className="size-3.5" />
          </button>
        ))}
        {seleccion.length > 0 && (
          <button type="button" onClick={() => onCambiar([])} className="ml-auto min-h-9 rounded-[12px] px-2 text-[13px] font-medium text-acT hover:bg-acS">
            Limpiar
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-[18px] border border-ln bg-[radial-gradient(90%_100%_at_50%_0%,color-mix(in_srgb,var(--sf)_70%,transparent),transparent),linear-gradient(180deg,color-mix(in_srgb,var(--bg2)_70%,var(--sf)),color-mix(in_srgb,var(--bg2)_90%,var(--sf)))] p-3 shadow-[inset_0_2px_10px_rgb(24_32_44/.08),0_1px_0_rgb(255_255_255/.8)]">
        <div role="group" aria-label="Piezas dentales" className="grid gap-1 sm:min-w-[500px]">
          {celular ? (
            <>
              {cuadrante(SUPERIOR.slice(0, 8), '1 · Superior derecho')}
              {cuadrante(SUPERIOR.slice(8), '2 · Superior izquierdo')}
              {cuadrante(INFERIOR.slice(8), '3 · Inferior izquierdo')}
              {cuadrante(INFERIOR.slice(0, 8), '4 · Inferior derecho')}
            </>
          ) : (
            <>
              {fila(SUPERIOR, ['1 · Superior derecho', '2 · Superior izquierdo'], true)}
              <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-ctl/50 to-transparent" />
              {fila(INFERIOR, ['4 · Inferior derecho', '3 · Inferior izquierdo'], false)}
            </>
          )}
        </div>
      </div>

      <label className={cn('flex items-center gap-3 text-[14px] text-ink2')}>
        <span className="shrink-0">{multiple ? 'O escribilas' : 'O escribila'}</span>
        <input
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            const n = leerPiezas(e.target.value)
            onCambiar(multiple ? n : n.slice(0, 1))
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') onEnter?.() }}
          placeholder={multiple ? '21, 22, 23' : '36'}
          inputMode="numeric"
          className="campo min-h-11 min-w-0 flex-1 px-3.5 font-mono text-[15px]"
        />
      </label>
    </div>
  )
}

/** Probar un plazo: se elige cuántos días y se ve qué parte de los casos ya entregados entraba. */
import { Minus, Plus } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { COLOR, colorTipo, dias, entero, pct, type Indicadores } from './datos'
import { Vacio } from './piezas'

export function ProbarPlazo({ d, conTipo }: { d: Indicadores; conTipo?: boolean }) {
  const [tipo, setTipo] = useState('')
  const [elegido, setElegido] = useState<number | null>(null)
  const uno = d.tipos.find((t) => t.nombre === tipo)
  const curva = (uno ?? d).plazos
  if (!curva.length) return <Vacio>No se entregaron casos en este período.</Vacio>
  const prometido = uno?.dias_prometidos
  const n = Math.min(Math.max(1, elegido ?? Math.round(prometido ?? Math.ceil((uno ?? d.titulares).dias_mediana ?? 1))), curva.length)
  return (
    <div className="grid content-between gap-4">
      {conTipo && d.tipos.length > 1 && (
        <select aria-label="Tipo de trabajo para probar" value={tipo} onChange={(e) => { setTipo(e.target.value); setElegido(null) }} className="campo min-h-11 justify-self-start px-3 text-[15px]">
          <option value="">Todos los trabajos</option>
          {d.tipos.map((t) => <option key={t.nombre}>{t.nombre}</option>)}
        </select>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="m-0 grid gap-1" aria-live="polite">
          <span className="numero numero-grande">{pct(curva[n - 1]).replace(' %', '')}<span className="numero-unidad">%</span></span>
          <span className="max-w-[26ch] text-[15px] leading-snug text-ink2">de {entero(uno?.entregados ?? d.titulares.entregados)} casos salió en {dias(n)} {n === 1 ? 'hábil' : 'hábiles'} o menos</span>
        </p>
        <div role="group" aria-label="Plazo en días hábiles" className="paso">
          <button type="button" aria-label="Un día menos" disabled={n <= 1} onClick={() => setElegido(n - 1)}><Minus size={17} /></button>
          <strong>{dias(n)}</strong>
          <button type="button" aria-label="Un día más" disabled={n >= curva.length} onClick={() => setElegido(n + 1)}><Plus size={17} /></button>
        </div>
      </div>
      <div className="plazo-dias" data-grande={!!conTipo} style={{ '--c': uno ? colorTipo(uno.color) : COLOR.trabajo } as CSSProperties}>
        {curva.map((p, i) => (
          <button key={i} type="button" tabIndex={-1} aria-hidden title={`${dias(i + 1)}: ${pct(p)}`} data-entra={i < n} onClick={() => setElegido(i + 1)}>
            {conTipo && curva.length <= 16 && <em>{pct(p)}</em>}
            <i style={{ height: `${Math.max(p * (conTipo ? 78 : 88), 3)}%` }} />
            <span>{curva.length <= 16 || i % 5 === 4 || i === 0 ? i + 1 : ''}</span>
          </button>
        ))}
      </div>
      <span aria-hidden className="-mt-2.5 text-center text-[14px] text-ink2">Días hábiles desde que entra el caso</span>
      {prometido != null && <p className="m-0 text-[15px] text-ink2">Hoy se prometen {dias(prometido)} en la mitad de los casos de {uno?.nombre}.</p>}
    </div>
  )
}

import { cn } from '../../lib/utils'

// Siluetas con la raíz arriba, como los dientes de arriba. Los de abajo se dan vuelta.
const FORMAS = {
  incisivo: { ancho: 30, raiz: 'M10 27C10 14 12 4 15 4s5 10 5 23Z', corona: 'M9 26q6-3 12 0l3 19q-9 4-18 0Z' },
  canino: { ancho: 30, raiz: 'M10 27C9 12 12 1 15 1s6 11 5 26Z', corona: 'M9 26q6-3 12 0c3 6 4 12 2 17l-8 7-8-7c-2-5-1-11 2-17Z' },
  premolar: { ancho: 30, raiz: 'M9 28C8 15 10 5 13 5l2 5 2-5c3 0 5 10 4 23Z', corona: 'M7 27q8-4 16 0c3 7 3 14 0 19q-4 3-8 0-4 3-8 0c-3-5-3-12 0-19Z' },
  molar: { ancho: 40, raiz: 'M7 29C5 17 6 6 10 5c4 1 6 13 8 19h4c2-6 4-18 8-19 4 1 5 12 3 24Z', corona: 'M6 27q14-5 28 0c4 7 4 15 0 20q-7 3-14 0-7 3-14 0c-4-5-4-13 0-20Z' },
}

/** Qué diente es según la numeración FDI: la segunda cifra cuenta desde el centro de la boca. */
const formaDe = (n: string) => FORMAS[n[1] <= '2' ? 'incisivo' : n[1] === '3' ? 'canino' : n[1] <= '5' ? 'premolar' : 'molar']

/** Cuánto ocupa en la fila: un molar es más ancho que un incisivo. */
export const anchoDiente = (n: string) => (n[1] >= '6' ? 1.3 : 1)

/** La silueta de una pieza FDI. `soloCorona` es para los tamaños chicos, donde la raíz no se lee. */
export function Diente({ n, soloCorona, className }: { n: string; soloCorona?: boolean; className?: string }) {
  const f = formaDe(n)
  return (
    <svg aria-hidden viewBox={soloCorona ? `0 21 ${f.ancho} 31` : `0 0 ${f.ancho} 52`} className={cn('diente', n[0] >= '3' && 'rotate-180', className)}>
      {!soloCorona && <path className="raiz" d={f.raiz} />}
      <path className="corona" d={f.corona} />
    </svg>
  )
}

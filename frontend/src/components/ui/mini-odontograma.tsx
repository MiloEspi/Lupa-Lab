import { cn } from '../../lib/utils'
import { anchoDiente, Diente } from './diente'
import { INFERIOR, SUPERIOR } from './selector-piezas'

/**
 * Odontograma en miniatura: las 32 piezas en dos arcadas y las piezas del pedido resaltadas.
 * Sirve para ver de un vistazo dónde va el trabajo, sin leer números.
 */
export function MiniOdontograma({ piezas, className }: { piezas: string[]; className?: string }) {
  const fila = (lista: string[]) => (
    <div className="flex gap-px">
      {lista.map((n, i) => {
        const on = piezas.includes(n)
        return (
          <span key={n} className="contents">
            {i === 8 && <span aria-hidden className="w-1.5 shrink-0" />}
            <span
              aria-hidden
              data-on={on}
              style={{ flexGrow: anchoDiente(n) }}
              className={cn('mini-diente min-w-0 basis-0 transition-transform duration-300', on && 'z-10 scale-[1.35]')}
            >
              <Diente n={n} soloCorona className="h-[22px] w-full" />
            </span>
          </span>
        )
      })}
    </div>
  )
  return (
    <div role="img" aria-label={piezas.length ? `Pieza ${piezas.join(', ')} resaltada en el odontograma` : 'Ninguna pieza elegida'} className={cn('grid gap-1.5 py-1', className)}>
      {fila(SUPERIOR)}
      <div aria-hidden className="my-0.5 h-px bg-gradient-to-r from-transparent via-ctl/40 to-transparent" />
      {fila(INFERIOR)}
    </div>
  )
}

import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'
import { Button } from './button'

/**
 * Cada herramienta del caso con su color: se la reconoce por el color y el ícono antes de leerla (nunca solo color: lleva texto).
 * Los colores son los tonos de la identidad (identidad.css), los mismos que usan las fichas.
 */
export type TonoHerramienta = 'violeta' | 'ambar' | 'azul' | 'agua' | 'rojo' | 'verde' | 'tinta'

export function Herramienta({ tono, className, ...p }: { tono: TonoHerramienta } & ComponentProps<typeof Button>) {
  return <Button variant="secondary" className={cn('boton-tono min-h-11 px-3.5 text-[14px] font-semibold', `tono-${tono}`, className)} {...p} />
}

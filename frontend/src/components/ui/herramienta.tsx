import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'
import { Button } from './button'

/** Cada herramienta del caso con su color: se la reconoce por el color y el ícono antes de leerla (nunca solo color: lleva texto). */
const TONOS_HERRAMIENTA = {
  violeta: 'border-[#CBC6F2] bg-none bg-[#EEEDFE] text-[#3C3489] hover:border-[#9C94E3] hover:bg-[#E3E0FC]',
  ambar: 'border-[#E9C98F] bg-none bg-waS text-wa hover:border-[#D9A94F] hover:bg-[#F7E4BD]',
  azul: 'border-[#BDD0F4] bg-none bg-acS text-acT hover:border-[#8FB0EC] hover:bg-[#DAE5FB]',
  agua: 'border-[#A8D8CE] bg-none bg-infoS text-info hover:border-[#6DBBAB] hover:bg-[#CFEBE5]',
  rojo: 'border-[#E9B4AF] bg-none bg-baS text-ba hover:border-[#D98A83] hover:bg-[#F6D5D1]',
} as const

export function Herramienta({ tono, className, ...p }: { tono: keyof typeof TONOS_HERRAMIENTA } & ComponentProps<typeof Button>) {
  return <Button variant="secondary" className={cn('min-h-11 px-3.5 text-[14px] font-semibold', TONOS_HERRAMIENTA[tono], className)} {...p} />
}

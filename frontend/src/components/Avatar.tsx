/**
 * Quién tiene algo, en chiquito: las iniciales en un círculo de color fijo por persona (siempre el
 * mismo para la misma persona, así se reconoce de un vistazo). Cuando cada uno tenga su foto de
 * perfil, va acá en lugar de las iniciales.
 */
import { cn } from '../lib/utils'

const TONOS = ['#5A48D0', '#0F7B6C', '#B4532A', '#9B2C6E', '#2F6DB5', '#6B7A1E', '#8A4FBF', '#A3402E']

function tonoDe(nombre: string) {
  let h = 0
  for (const letra of nombre) h = (h * 31 + letra.charCodeAt(0)) >>> 0
  return TONOS[h % TONOS.length]
}

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

export function Avatar({ nombre, className, titulo }: { nombre: string; className?: string; titulo?: string }) {
  return (
    <span
      title={titulo ?? nombre}
      aria-label={titulo ?? nombre}
      role="img"
      className={cn('inline-grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ring-2 ring-sf', className)}
      style={{ background: tonoDe(nombre) }}
    >
      {iniciales(nombre)}
    </span>
  )
}

/** La letra de la familia (C, L, M...) sobre su color del catálogo, como en el resto de la app. */
export function MarcaFamilia({ codigo, color, familia, className }: { codigo: string; color: string; familia?: string; className?: string }) {
  return (
    <span title={familia} className={cn('inline-grid size-8 shrink-0 place-items-center rounded-[9px] text-[14px] font-bold text-white', className)} style={{ background: color }}>
      {codigo.split('-')[0]}
    </span>
  )
}

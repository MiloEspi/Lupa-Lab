import { cn } from '../../lib/utils'
import { Card } from './card'

type Props = {
  label: string
  valor: number | string
  de?: number
  hint?: string
  /** Color del número cuando pide atención. Siempre va con su rótulo: nunca solo color. */
  tono?: 'ok' | 'wa' | 'ba'
  /** Con `onClick` el indicador además filtra, y `activo` dice si es el filtro puesto. */
  onClick?: () => void
  activo?: boolean
}

const TONO = { ok: 'text-ok', wa: 'text-wa', ba: 'text-ba' }

/** Indicador con barra de capacidad opcional (ej.: 62 de ~70 trabajos del día). */
export function Kpi({ label, valor, de, hint, tono, onClick, activo }: Props) {
  const pct = de && typeof valor === 'number' ? Math.min(100, Math.round((valor / de) * 100)) : null
  const cuerpo = (
    <>
      <span className="block text-[13px] font-medium text-ink2">{label}</span>
      <span className={cn('mt-1 flex items-baseline gap-1.5 text-[32px] leading-none font-semibold tracking-tight', tono && TONO[tono])}>
        {valor}
        {de && <span className="text-[15px] font-normal text-ink3">/ {de}</span>}
      </span>
      {pct !== null && (
        <span
          role="meter"
          aria-valuenow={Number(valor)}
          aria-valuemin={0}
          aria-valuemax={de}
          aria-label={label}
          className="mt-3 block h-2 overflow-hidden rounded-full bg-bg2"
        >
          <span className="block h-full rounded-full bg-gradient-to-r from-ac to-[color-mix(in_srgb,var(--ac)_60%,white)]" style={{ width: `${pct}%` }} />
        </span>
      )}
      {hint && <span className="mt-2 block text-[13px] text-ink3">{hint}</span>}
    </>
  )
  if (!onClick) return <Card className="p-4">{cuerpo}</Card>
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      data-tono="base"
      className="lamina content-start p-4 text-left text-ink transition hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-fo aria-pressed:outline-2 aria-pressed:outline-ac"
    >
      {cuerpo}
    </button>
  )
}

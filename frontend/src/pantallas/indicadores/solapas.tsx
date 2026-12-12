/**
 * Las solapas del tablero, como las de un navegador: la elegida es la misma superficie que la cabecera.
 * Un velo cubre la tira menos la solapa elegida, recortado a medida; al cambiar, el recorte se desliza.
 */
import { Activity, History, LayoutGrid, Layers, Stethoscope, Timer, TriangleAlert, UsersRound, type LucideIcon } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Vista } from './datos'
import { Luces } from './piezas'

const SOLAPAS: { id: Vista; texto: string; icono: LucideIcon }[] = [
  { id: 'ahora', texto: 'Ahora', icono: Activity },
  { id: 'resumen', texto: 'Resumen', icono: LayoutGrid },
  { id: 'tiempos', texto: 'Tiempos', icono: Timer },
  { id: 'equipo', texto: 'Equipo', icono: UsersRound },
  { id: 'trabajos', texto: 'Trabajos', icono: Layers },
  { id: 'odontologos', texto: 'Odontólogos', icono: Stethoscope },
  { id: 'problemas', texto: 'Problemas', icono: TriangleAlert },
  { id: 'trazabilidad', texto: 'Historia', icono: History },
]

const R = 13 // Radio de las esquinas de la solapa, arriba y en la curva donde se une a la cabecera.
const ARRIBA = 7

/** El velo menos la solapa: un rectángulo con un agujero de punta redonda que se abre en la base. */
const recorte = ({ x, w, total, alto }: { x: number; w: number; total: number; alto: number }) =>
  `path(evenodd, "M0,0H${total}V${alto}H0Z M${x - R},${alto}Q${x},${alto} ${x},${alto - R}V${ARRIBA + R}Q${x},${ARRIBA} ${x + R},${ARRIBA}H${x + w - R}Q${x + w},${ARRIBA} ${x + w},${ARRIBA + R}V${alto - R}Q${x + w},${alto} ${x + w + R},${alto}Z")`

export function Solapas({ vista, enlace }: { vista: Vista; enlace: (v: string) => string }) {
  const tira = useRef<HTMLElement>(null)
  const [medida, setMedida] = useState<Parameters<typeof recorte>[0] | null>(null)

  useLayoutEffect(() => {
    const nav = tira.current
    const hoja = nav?.firstElementChild as HTMLElement | null
    const elegida = nav?.querySelector<HTMLElement>('[aria-current]')
    if (!nav || !hoja || !elegida) return
    const medir = () => setMedida({ x: elegida.offsetLeft, w: elegida.offsetWidth, total: hoja.offsetWidth, alto: hoja.offsetHeight })
    medir()
    // En el celular no entran todas: la elegida se trae al medio.
    nav.scrollLeft = elegida.offsetLeft - (nav.clientWidth - elegida.offsetWidth) / 2
    const ro = new ResizeObserver(medir)
    ro.observe(hoja)
    ro.observe(elegida)
    return () => ro.disconnect()
  }, [vista])

  return (
    <nav ref={tira} aria-label="Pantallas del tablero" className="solapas">
      <div className="solapas-hoja">
        <span aria-hidden className="solapas-velo" style={medida ? { clipPath: recorte(medida) } : undefined} />
        {SOLAPAS.map(({ id, texto, icono: Icono }) => (
          <Link key={id} to={enlace(id)} aria-current={id === vista ? 'page' : undefined} className="solapa">
            <Icono size={16} aria-hidden />
            {texto}
          </Link>
        ))}
      </div>
    </nav>
  )
}

/** La cabecera de vidrio con sus luces y, pegadas arriba, las solapas. */
export function Ventana({ vista, enlace, children }: { vista: Vista; enlace: (v: string) => string; children: ReactNode }) {
  return (
    <section aria-label="Cabecera del tablero" className="vidrio-caso ventana">
      <Luces />
      <Solapas vista={vista} enlace={enlace} />
      <div className="cabecera-tablero">{children}</div>
    </section>
  )
}

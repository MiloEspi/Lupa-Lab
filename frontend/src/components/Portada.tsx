/**
 * La cabecera de una pantalla, con la misma superficie que el tablero: vidrio con las luces de la
 * app, el título en grande y una línea que dice para qué es. Los números van abajo, en tarjetas `Kpi`.
 */
import type { ReactNode } from 'react'
import '../cabecera-caso.css'
import '../pantallas/indicadores/indicadores.css'
import { Luces } from '../pantallas/indicadores/piezas'
import { cn } from '../lib/utils'

export function Portada({ titulo, bajada, pie, children, className }: { titulo: string; bajada: ReactNode; pie?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={cn('vidrio-caso ventana', className)}>
      <Luces />
      <div className="cabecera-tablero">
        <div className="cabecera-titulo">
          <h1 className="m-0 min-w-0">
            <span className="cod cod-holo titulo-tablero">{titulo}</span>
          </h1>
          {children}
          <p className="m-0 grid w-full gap-1.5">
            <span className="text-[18px] leading-snug font-medium">{bajada}</span>
            {pie && <span className="text-[15px] text-ink2">{pie}</span>}
          </p>
        </div>
      </div>
    </header>
  )
}

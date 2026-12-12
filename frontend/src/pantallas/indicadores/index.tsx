/**
 * Tablero: "Ahora" dice cómo viene el día; las otras solapas miran meses. La solapa, el período, el
 * tipo de trabajo y la comparación van en la dirección: se comparte exactamente lo que se ve.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { GitCompareArrows } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import { api, pedir } from '../../api/cliente'
import { Segmented } from '../../components/ui/segmented'
import { cn } from '../../lib/utils'
import { Aviso } from '../../ui/marco'
import { TableroPantalla } from '../tablero'
import { Cabecera } from './cabecera'
import { DETALLES, type Indicadores } from './datos'
import { Equipo } from './equipo'
import { Odontologos } from './odontologos'
import { Problemas } from './problemas'
import { Resumen } from './resumen'
import { Ventana } from './solapas'
import { Tiempos } from './tiempos'
import { Trabajos } from './trabajos'
import { Trazabilidad } from './trazabilidad'
import '../../cabecera-caso.css'
import './indicadores.css'

type Periodo = Indicadores['periodo']
const PERIODOS: { id: Periodo; label: string }[] = [
  { id: '30', label: '30 días' },
  { id: '90', label: '90 días' },
  { id: '180', label: '180 días' },
]

export function TableroConIndicadores() {
  const [params, setParams] = useSearchParams()
  // "Ahora" trae su propia cabecera: la pone acá adentro, así las solapas no se vuelven a montar y el foco no se pierde.
  const [hueco, setHueco] = useState<HTMLElement | null>(null)
  const detalle = DETALLES.find((v) => v === params.get('vista')) ?? null
  const vista = detalle ?? 'ahora'
  const periodo = PERIODOS.find((p) => p.id === params.get('periodo'))?.id ?? '90'
  const familia = params.get('tipo') ?? ''
  const comparar = params.get('comparar') !== 'no'

  const con = (cambios: Record<string, string>) => {
    const p = new URLSearchParams(params)
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor) p.set(clave, valor)
      else p.delete(clave)
    }
    return p
  }
  const enlace = (v: string) => `?${con({ vista: v })}`
  const filtrar = (cambios: Record<string, string>) => setParams(con(cambios), { replace: true })

  const q = useQuery({
    queryKey: ['indicadores', periodo, familia],
    queryFn: () => pedir(api.GET('/api/vistas/indicadores', { params: { query: { periodo, ...(familia && { familia }) } } })),
    enabled: detalle !== null,
    staleTime: 300_000,
    placeholderData: keepPreviousData,
  })
  const d = q.data

  const filtros = (
    <div className="filtros">
      {d && (
        <select aria-label="Tipo de trabajo" value={familia} onChange={(e) => filtrar({ tipo: e.target.value })} className="campo min-h-11 min-w-0 max-w-full px-3 text-[15px]">
          <option value="">Todos los trabajos</option>
          {d.familias.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
        </select>
      )}
      <Segmented<Periodo> label="Período" value={periodo} onChange={(p) => filtrar({ periodo: p })} options={PERIODOS} />
      {/* Siempre en su lugar: si apareciera y desapareciera, los filtros saltarían al cambiar de solapa. */}
      <button type="button" aria-pressed={comparar && !!d?.previos} disabled={!d?.previos} title={`Contra los ${periodo} días anteriores`} onClick={() => filtrar({ comparar: comparar ? 'no' : '' })} className="detalle-chip">
        <GitCompareArrows size={16} aria-hidden /> Comparar
      </button>
    </div>
  )

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4.5">
      <Ventana vista={vista} enlace={enlace}>
        {detalle === null ? <div ref={setHueco} /> : <Cabecera vista={detalle} periodo={periodo} d={d} comparar={comparar} filtros={filtros} />}
      </Ventana>
      {detalle === null ? (
        <TableroPantalla marco={(cabecera) => hueco && createPortal(cabecera, hueco)} />
      ) : (
        <>
          {q.error && <Aviso>{q.error.message}</Aviso>}
          {!d && !q.error && <p role="status" className="m-0 text-ink3">Calculando los indicadores…</p>}
          {d && (
            <div key={detalle} className={cn('vista-entra grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4.5', q.isPlaceholderData && 'tablero-recargando')} aria-busy={q.isPlaceholderData}>
              {detalle === 'resumen' && <Resumen d={d} comparar={comparar} enlace={enlace} />}
              {detalle === 'tiempos' && <Tiempos d={d} comparar={comparar} />}
              {detalle === 'equipo' && <Equipo d={d} />}
              {detalle === 'trabajos' && <Trabajos d={d} />}
              {detalle === 'odontologos' && <Odontologos d={d} />}
              {detalle === 'problemas' && <Problemas d={d} />}
              {detalle === 'trazabilidad' && <Trazabilidad d={d} />}
            </div>
          )}
        </>
      )}
    </div>
  )
}

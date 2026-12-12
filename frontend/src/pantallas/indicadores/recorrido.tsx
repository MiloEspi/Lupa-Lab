/**
 * El recorrido: una columna por etapa, en el orden en que pasa el trabajo. El alto son horas: lleno lo
 * que se trabajó, rayado lo que la pieza esperó quieta. El color es el área que la hace. Al pasar por
 * una columna se ve su detalle.
 */
import { useState, type CSSProperties } from 'react'
import { COLOR, colorArea, entero, fondoDe, horas, pct, type Indicadores } from './datos'
import { Leyenda, LeyendaDeAreas, Vacio } from './piezas'

type Etapa = Indicadores['etapas'][number]
export type Comparacion = { d: Indicadores; comparar: boolean }

const ANCHO = 0.8 // De cada columna, cuánto ocupa la barra; el resto es el pasaje a la siguiente.

export function Recorrido({ d, comparar }: Comparacion) {
  const filas = d.etapas.flatMap((e: Etapa) => {
    if (e.fila_prom == null || e.trabajo_prom == null) return []
    const antes = comparar && e.fila_antes != null && e.trabajo_antes != null ? e.fila_antes + e.trabajo_antes : null
    return [{ ...e, fila: e.fila_prom, trabajo: e.trabajo_prom, total: e.fila_prom + e.trabajo_prom, antes }]
  })
  const [elegida, setElegida] = useState('')
  if (!filas.length) return <Vacio>Ninguna etapa se inició con el botón en este período, y sin eso no se separa la espera del trabajo.</Vacio>
  const h = (n: number | null) => horas(n, d.horas_por_dia)
  const actual = filas.find((f) => f.nombre === elegida) ?? filas.reduce((a, b) => (b.total > a.total ? b : a))
  const tope = Math.max(...filas.flatMap((f) => [f.total, f.antes ?? 0]), 0.1)
  const alto = (n: number) => (n / tope) * 100
  const hayAntes = filas.some((f) => f.antes != null)
  const detalle: [string, string][] = [
    ['Espera en la fila', h(actual.fila)],
    ['Se trabaja', h(actual.trabajo)],
    ...(actual.antes != null ? ([['Total, período anterior', h(actual.antes)]] as [string, string][]) : []),
    ['Ahora en la fila', entero(actual.en_fila)],
    ['Ahora en mano', entero(actual.en_mano)],
    ['La hacen', `${actual.personas} ${actual.personas === 1 ? 'persona' : 'personas'}`],
    ['Se pasó del plazo', pct(actual.fuera_de_plazo)],
  ]
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div className="recorrido-claves">
        <div><span>El color es el área</span><LeyendaDeAreas etapas={filas} /></div>
        <div>
          <span>El alto es el tiempo</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <Leyenda partes={[{ nombre: 'Lleno: se trabaja', color: COLOR.gris }, { nombre: 'Rayado: espera en la fila', color: COLOR.gris, rayado: true }]} />
            {hayAntes && <span className="inline-flex items-center gap-1.5 text-[14px] text-ink2"><span aria-hidden className="w-4 border-t-2 border-dashed border-ink2" />Período anterior</span>}
          </div>
        </div>
      </div>
      <div className="recorrido" style={{ '--n': filas.length } as CSSProperties}>
        <div className="recorrido-hoja">
          <svg aria-hidden viewBox={`0 0 ${filas.length} 100`} preserveAspectRatio="none" className="recorrido-paso">
            {filas.slice(1).map((f, i) => {
              const [x0, x1] = [i + 0.5 + ANCHO / 2, i + 1.5 - ANCHO / 2]
              return <path key={f.nombre} d={`M${x0},${100 - alto(filas[i].total)}L${x1},${100 - alto(f.total)}V100H${x0}Z`} />
            })}
          </svg>
          {filas.map((f) => (
            <button
              key={f.nombre}
              type="button"
              className="recorrido-etapa"
              style={{ '--c': colorArea(f.rol) } as CSSProperties}
              aria-pressed={f.nombre === actual.nombre}
              aria-label={`${f.nombre}: espera ${h(f.fila)}, se trabaja ${h(f.trabajo)}`}
              onMouseEnter={() => setElegida(f.nombre)}
              onFocus={() => setElegida(f.nombre)}
              onClick={() => setElegida(f.nombre)}
            >
              <span className="recorrido-valor">{h(f.total)}</span>
              <span className="recorrido-barra" style={{ '--ancho': `${ANCHO * 100}%` } as CSSProperties}>
                <i style={{ height: `${alto(f.fila)}%`, background: fondoDe({ color: colorArea(f.rol), rayado: true }) }} />
                <i className="recorrido-lleno" style={{ height: `${alto(f.trabajo)}%` }} />
                {f.antes != null && <b style={{ bottom: `${alto(f.antes)}%` }} />}
              </span>
              <span className="recorrido-nombre">{f.nombre}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="recorrido-detalle" style={{ '--c': colorArea(actual.rol) } as CSSProperties}>
        <p className="m-0 grid gap-1">
          <strong className="display text-[22px] leading-tight font-bold">{actual.nombre}</strong>
          <span className="inline-flex items-center gap-1.5 text-[14px] text-ink2"><span aria-hidden className="size-3 rounded-[3px] bg-[var(--c)]" />{actual.rol_nombre}</span>
        </p>
        <dl>
          {detalle.map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
        </dl>
      </div>
    </div>
  )
}

/**
 * Equipo: cuánta jornada tuvo ocupada cada rol, qué cambia con más o menos gente y quién hace cada
 * etapa. No compara a nadie con nadie: quién fue más rápido rompe la confianza en los datos.
 */
import { Minus, Plus, UserRound } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { cn } from '../../lib/utils'
import { colorArea, entero, pct, plural, tonoArea, type Indicadores } from './datos'
import { LeyendaDeAreas, Numero, Rayitas, Seccion, Vacio } from './piezas'

function Ocupacion({ d }: { d: Indicadores }) {
  // Cuántas personas se prueban de más o de menos en cada rol: solo en la pantalla, no guarda nada.
  const [extra, setExtra] = useState<Record<string, number>>({})
  const roles = d.roles.flatMap((r) => {
    if (r.ocupacion == null) return []
    const gente = r.personas + (extra[r.rol] ?? 0)
    return [{ ...r, hoy: r.ocupacion, gente, parte: (r.ocupacion * r.personas) / gente }]
  })
  const probando = roles.some((r) => r.gente !== r.personas)
  return (
    <Seccion
      titulo="Cuánto de la jornada está ocupada cada área"
      nota={`El porcentaje es el tiempo con algún trabajo en la mano. Sumá o sacá personas para ver cómo cambiaría.${d.familia ? ' Cuenta todos los trabajos, aunque hayas elegido un tipo.' : ''}`}
      accion={probando && <button type="button" onClick={() => setExtra({})} className="detalle-chip">Volver a lo real</button>}
    >
      {roles.length === 0 ? (
        <Vacio>Todavía no hay etapas terminadas para medir la ocupación.</Vacio>
      ) : (
        <>
          <ul className="roles">
            {roles.map((r) => {
              const mover = (n: number) => setExtra({ ...extra, [r.rol]: r.gente + n - r.personas })
              const cambio = r.gente !== r.personas
              const pie = cambio ? `hoy ${pct(r.hoy)}${r.parte > 1 ? '; no entra en la jornada' : ''}` : `${entero(r.horas_trabajadas)} de ${entero(r.horas_disponibles)} horas`
              return (
                <li key={r.rol} data-probando={cambio} style={tonoArea(r.rol)}>
                  <strong className="display inline-flex items-center gap-2 text-[19px] font-bold"><span aria-hidden className="size-3.5 flex-none rounded-[4px] bg-[var(--t)]" />{r.nombre}</strong>
                  <div aria-live="polite"><Numero pie={pie}>{pct(r.parte)}</Numero></div>
                  <Rayitas color={colorArea(r.rol)} parte={r.parte} marca={cambio ? r.hoy : undefined} />
                  <div role="group" aria-label={`Personas en ${r.nombre}`} className="paso">
                    <button type="button" disabled={r.gente <= 1} onClick={() => mover(-1)} aria-label={`Una persona menos en ${r.nombre}`}><Minus size={17} /></button>
                    <strong>{plural(r.gente, 'persona', 'personas')}</strong>
                    <button type="button" onClick={() => mover(1)} aria-label={`Una persona más en ${r.nombre}`}><Plus size={17} /></button>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="m-0 text-[14px] text-ink2">La prueba supone que entra el mismo trabajo y que todos rinden igual. Las etapas que nadie inició con el botón se estiman.</p>
        </>
      )}
    </Seccion>
  )
}

function Cobertura({ d }: { d: Indicadores }) {
  const { etapas, personas } = d.cobertura
  const rol = etapas.map((n) => d.etapas.find((e) => e.nombre === n)?.rol)
  const cuantos = etapas.map((_, i) => personas.filter((p) => p.hechas[i] > 0).length)
  const tope = etapas.map((_, i) => Math.max(1, ...personas.map((p) => p.hechas[i])))
  // Lo mismo que dice la grilla, sin tener que buscarlo. Con pocas hechas sería casualidad.
  const solas = d.etapas.filter((e) => e.terminadas >= 10 && e.principal && (e.principal_parte ?? 0) >= 0.9)
  return (
    <Seccion
      titulo="Quién hace cada etapa"
      nota="Cada número es cuántas veces esa persona hizo la etapa; más oscuro, más veces. No mide quién trabaja mejor ni más rápido."
    >
      {solas.length > 0 && (
        <div className="grid gap-2.5">
          <h3 className="m-0 font-sans text-[16px] font-semibold tracking-normal">Etapas que hace una sola persona</h3>
          <ul className="fichas">
            {solas.map((e) => (
              <li key={e.nombre} className="ficha" style={tonoArea(e.rol)}>
                <span className="disco"><UserRound size={18} aria-hidden /></span>
                <span className="grid"><span className="ficha-valor">{e.nombre}</span><span className="ficha-pie">{e.principal}: {pct(e.principal_parte)} de las veces</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {personas.length === 0 ? (
        <Vacio>Todavía no hay etapas terminadas con responsable.</Vacio>
      ) : (
        <>
          <LeyendaDeAreas etapas={d.etapas} />
          <div className="overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="Quién hizo cada etapa">
            <table className="cobertura">
              <thead>
                <tr>
                  <th scope="row" className="!bg-transparent"><span className="sr-only">Persona</span></th>
                  {etapas.map((e, i) => <th key={e} scope="col" style={{ '--c': colorArea(rol[i]) } as CSSProperties}><span>{e}</span></th>)}
                </tr>
              </thead>
              <tbody>
                {personas.map((p) => (
                  <tr key={p.nombre}>
                    <th scope="row">{p.nombre}<span className="ml-1.5 font-normal text-ink3 max-sm:hidden">{p.roles.join(', ')}</span></th>
                    {p.hechas.map((n, i) => {
                      // Hasta 55 %: más oscuro, el número dejaría de leerse.
                      const fuerza = Math.round(12 + (n / tope[i]) * 43)
                      return (
                        <td key={etapas[i]} title={n ? `${p.nombre}: ${entero(n)} de ${etapas[i]}` : undefined} className={cn(!n && 'text-ink3')} style={n ? { background: `color-mix(in srgb, ${colorArea(rol[i])} ${fuerza}%, white)` } : undefined}>
                          {n || <span aria-label="ninguna">·</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr>
                  <th scope="row">Cuántas personas la hacen</th>
                  {cuantos.map((n, i) => <td key={etapas[i]} className="font-semibold">{n}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </Seccion>
  )
}

export const Equipo = ({ d }: { d: Indicadores }) => (
  <>
    <Ocupacion d={d} />
    <Cobertura d={d} />
  </>
)

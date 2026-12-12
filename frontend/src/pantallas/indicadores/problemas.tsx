/** Problemas: por qué se sale tarde, por qué vuelven piezas y qué falta en los pedidos. */
import { COLOR, PARTES, colorArea, entero, pct, plural, type Indicadores } from './datos'
import { Barras, Conteo, Leyenda, LeyendaDeAreas, Seccion, Vacio } from './piezas'

export function Problemas({ d }: { d: Indicadores }) {
  const { retrasos, reclamos, faltantes, cambios, en_produccion, rehechos, cancelados } = d.problemas
  const partes = [...new Set(retrasos.causas.map((c) => c.parte))]
  const conProblemas = d.etapas.filter((e) => en_produccion.some((f) => f.nombre === e.nombre))
  const cuantosCambios = cambios.reduce((n, x) => n + x.cantidad, 0)
  return (
    <>
      <Seccion
        titulo="Dónde se demoraron los casos que salieron tarde"
        nota={`Salieron tarde ${entero(retrasos.tarde)} de ${entero(retrasos.entregados)} casos. Cada uno se cuenta una vez, en el lugar donde más tiempo perdió.`}
      >
        {retrasos.causas.length === 0 ? (
          <Vacio>No hay retrasos para explicar en este período.</Vacio>
        ) : (
          <>
            {partes.length > 1 && <Leyenda partes={partes.map((p) => PARTES[p])} />}
            <Barras
              filas={retrasos.causas.map((c) => ({
                clave: `${c.parte}-${c.nombre}`,
                nombre: c.parte === 'sin_detalle' ? PARTES.sin_detalle.nombre : c.nombre,
                pie: c.parte === 'sin_detalle' ? 'nadie tocó “Iniciar”' : undefined,
                tramos: [{ valor: c.casos, ...PARTES[c.parte], etiqueta: `${c.nombre}: ${plural(c.casos, 'caso', 'casos')} (${PARTES[c.parte].nombre.toLowerCase()})` }],
                texto: `${c.casos} (${pct(c.casos / retrasos.tarde)})`,
              }))}
            />
          </>
        )}
      </Seccion>
      <div className="grid gap-4.5 lg:grid-cols-2">
        <Seccion
          titulo="Por qué vuelven las piezas"
          nota={`${plural(reclamos.total, 'pieza volvió', 'piezas volvieron')} del consultorio.${reclamos.rehechos ? ` Hubo que rehacer ${reclamos.rehechos}.` : ''}`}
        >
          {reclamos.por_motivo.length ? <Conteo filas={reclamos.por_motivo} unidad={['reclamo', 'reclamos']} total={reclamos.total} /> : <Vacio>No hubo reclamos en este período.</Vacio>}
        </Seccion>
        <Seccion titulo="Qué falta cuando llega un pedido" nota={`Cuántas veces faltó cada cosa, en ${entero(faltantes.revisados)} casos revisados.`}>
          {faltantes.puntos.length ? <Conteo filas={faltantes.puntos} color={COLOR.odontologo} unidad={['caso', 'casos']} /> : <Vacio>No faltó nada en lo revisado.</Vacio>}
        </Seccion>
        <Seccion titulo="Qué se cambia con el caso ya empezado" nota={cambios.length ? `${plural(cuantosCambios, 'cambio', 'cambios')} con el caso ya en producción.` : undefined}>
          {cambios.length ? <Conteo filas={cambios} color={COLOR.frenado} unidad={['cambio', 'cambios']} /> : <Vacio>Ningún caso cambió una vez empezado.</Vacio>}
        </Seccion>
        <Seccion titulo="En qué etapa aparecen los problemas" nota={`Los que avisó el taller. ${plural(rehechos, 'trabajo volvió', 'trabajos volvieron')} a una etapa anterior${cancelados ? ` y ${plural(cancelados, 'caso se canceló', 'casos se cancelaron')}` : ''}.`}>
          {en_produccion.length ? <><LeyendaDeAreas etapas={conProblemas} /><Conteo filas={en_produccion.map((f) => ({ ...f, color: colorArea(d.etapas.find((e) => e.nombre === f.nombre)?.rol) }))} unidad={['problema', 'problemas']} /></> : <Vacio>Nadie avisó problemas en este período.</Vacio>}
        </Seccion>
      </div>
    </>
  )
}

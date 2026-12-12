/** Tiempos: en qué se va un trabajo, qué pasa en cada etapa y cómo cambia semana a semana. */
import { COLOR, colorArea, dias, entero, horas, pct, semanaCorta, tonoArea, type Indicadores } from './datos'
import { BarraDelTiempo, Barras, ConTabla, LeyendaDeAreas, Lineas, Seccion, Tabla, Vacio } from './piezas'
import { Recorrido, type Comparacion } from './recorrido'

type Etapa = Indicadores['etapas'][number]

/** Las etapas con más espera, en grande y en fila: dónde se junta el trabajo. Qué hacer ahí lo decide el laboratorio. */
function DondeSeEspera({ d }: { d: Indicadores }) {
  const filas = d.etapas.filter((e) => e.fila_prom != null && e.fila_total > 0).sort((a, b) => b.fila_total - a.fila_total)
  if (filas.length < 2) return null
  const [primera] = filas
  const h = (n: number | null) => horas(n, d.horas_por_dia)
  return (
    <section aria-labelledby="donde-se-espera" className="lamina-edicion espera" style={tonoArea(primera.rol)}>
      <div className="grid content-center gap-7">
        <div className="grid gap-2">
          <h2 id="donde-se-espera" className="m-0 font-sans text-[18px] font-semibold tracking-tight">La etapa con más espera</h2>
          <strong className="display espera-nombre">{primera.nombre}</strong>
        </div>
        <dl className="espera-datos">
          <div><dd>{pct(primera.parte_de_la_espera)}</dd><dt>de toda la espera</dt></div>
          <div><dd>{h(primera.fila_prom)}</dd><dt>espera cada trabajo</dt></div>
          <div><dd>{entero(primera.en_fila)}</dd><dt>en la fila ahora</dt></div>
        </dl>
      </div>
      <div className="grid content-center gap-3">
        <div className="grid gap-1.5"><span className="text-[16px] font-semibold">Cómo se reparte la espera entre las etapas</span><LeyendaDeAreas etapas={filas.slice(0, 6)} /></div>
        <Barras
          filas={filas.slice(0, 6).map((e) => ({
            clave: e.nombre,
            nombre: e.nombre,
            tramos: [{ valor: e.parte_de_la_espera, color: colorArea(e.rol), rayado: true, etiqueta: `${e.nombre}: cada trabajo espera ${h(e.fila_prom)}; 85 de cada 100, hasta ${h(e.fila_p85)}` }],
            texto: pct(e.parte_de_la_espera),
          }))}
        />
      </div>
    </section>
  )
}

export function Tiempos({ d, comparar }: Comparacion) {
  const h = (n: number | null) => horas(n, d.horas_por_dia)
  return (
    <>
      <Seccion titulo="Cuánto tiempo pasa un trabajo en cada etapa" nota="Promedio por trabajo, en horas de laboratorio abierto. Pasá por una columna para ver su detalle.">
        <Recorrido d={d} comparar={comparar} />
      </Seccion>
      <DondeSeEspera d={d} />
      <Seccion
        titulo={d.reparto.dias == null ? 'En qué se va el tiempo' : `En qué se van los ${dias(d.reparto.dias)} de un trabajo`}
        nota={`Promedio de ${entero(d.reparto.trabajos)} trabajos entregados. Solo cuenta el horario en que el laboratorio está abierto: ${d.horas_por_dia.toLocaleString('es-AR')} h por día hábil.`}
      >
        {d.reparto.trabajos ? <BarraDelTiempo partes={d.reparto.partes} porDia={d.horas_por_dia} /> : <Vacio>No se entregó ningún trabajo en este período.</Vacio>}
      </Seccion>
      {d.semanas.length > 1 && (
        <div className="grid gap-4.5 xl:grid-cols-2">
        <Seccion titulo="Casos que entran y que salen" nota="Por semana. La primera y la última pueden estar incompletas.">
          <Lineas
            eje="Cantidad de casos"
            semanas={d.semanas.map((s) => s.semana)}
            formato={entero}
            series={[
              { nombre: 'Entran', color: COLOR.entran, valores: d.semanas.map((s) => s.entran) },
              { nombre: 'Salen', color: COLOR.trabajo, valores: d.semanas.map((s) => s.salen) },
            ]}
          />
        </Seccion>
        <ConTabla
          titulo="Cuánto tarda un caso, semana a semana"
          nota="Desde que entra hasta que sale. La mitad de los casos tarda esto o menos."
          grafico={<Lineas eje="Días hábiles" semanas={d.semanas.map((s) => s.semana)} formato={dias} series={[{ nombre: 'Tarda', color: COLOR.trabajo, valores: d.semanas.map((s) => s.dias_mediana) }]} />}
          tabla={
            <Tabla
              rotulo="Días por semana"
              filas={d.semanas}
              clave={(s) => s.semana}
              columnas={[
                { id: 's', titulo: 'Semana del', celda: (s) => semanaCorta(s.semana) },
                { id: 'e', titulo: 'Entran', celda: (s) => s.entran, numero: true },
                { id: 'l', titulo: 'Salen', celda: (s) => s.salen, numero: true },
                { id: 'd', titulo: 'Tardó', celda: (s) => dias(s.dias_mediana), numero: true },
                { id: 't', titulo: 'En fecha', celda: (s) => pct(s.a_tiempo), numero: true },
              ]}
            />
          }
        />
        </div>
      )}
      <Seccion titulo="Todos los números, etapa por etapa" nota="Tocá un encabezado para ordenar. “Se pasó” es la parte que tardó más de lo previsto para esa etapa.">
        <Tabla<Etapa>
          rotulo="Todas las etapas"
          filas={d.etapas}
          clave={(e) => e.nombre}
          columnas={[
            { id: 'n', titulo: 'Etapa', celda: (e) => <span className="inline-flex items-center gap-2 font-semibold"><span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: colorArea(e.rol) }} />{e.nombre}</span> },
            { id: 'c', titulo: 'Hechas', celda: (e) => entero(e.terminadas), orden: (e) => e.terminadas, numero: true },
            { id: 'f', titulo: 'Espera', celda: (e) => h(e.fila_prom), orden: (e) => e.fila_prom, numero: true },
            { id: 't', titulo: 'Se trabaja', celda: (e) => h(e.trabajo_prom), orden: (e) => e.trabajo_prom, numero: true },
            { id: 'p', titulo: 'Previsto', celda: (e) => dias(e.dias_previstos), orden: (e) => e.dias_previstos, numero: true },
            { id: 'r', titulo: 'Real', celda: (e) => dias(e.dias_reales), orden: (e) => e.dias_reales, numero: true },
            { id: 'x', titulo: 'Se pasó', celda: (e) => pct(e.fuera_de_plazo), orden: (e) => e.fuera_de_plazo, numero: true },
            { id: 'a', titulo: 'En fila ahora', celda: (e) => e.en_fila, orden: (e) => e.en_fila, numero: true },
          ]}
        />
      </Seccion>
    </>
  )
}

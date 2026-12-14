/** Resumen: el laboratorio en tarjetas. Muestra cómo funciona; qué hacer con eso lo decide el laboratorio. */
import { UserRound } from 'lucide-react'
import { COLOR, PARTES, colorArea, colorTipo, dias, entero, fondoDe, horas, pct, plural, semanaCorta, type Indicadores } from './datos'
import { Leyenda, Lineas, Numero, Rayitas, Tarjeta, Vacio } from './piezas'
import { ProbarPlazo } from './plazo'
import { Recorrido } from './recorrido'

type Props = { d: Indicadores; comparar: boolean; enlace: (vista: string) => string }

/** Renglones con su barra fina debajo: nombre a la izquierda, dato a la derecha. */
function Renglones({ filas }: { filas: { nombre: string; texto: string; parte: number; color: string; rayado?: boolean }[] }) {
  return (
    <ul className="renglones">
      {filas.map((f) => (
        <li key={f.nombre}>
          <span>{f.nombre}</span>
          <strong>{f.texto}</strong>
          <i aria-hidden><b style={{ width: `${Math.max(f.parte * 100, 1)}%`, background: fondoDe(f) }} /></i>
        </li>
      ))}
    </ul>
  )
}

const Tiempo = ({ d }: { d: Indicadores }) => (
  <>
    <Numero pie="hábiles pasa un trabajo en el laboratorio">{dias(d.reparto.dias)}</Numero>
    <Renglones
      filas={d.reparto.partes
        .filter((p) => p.proporcion >= 0.005)
        .map((p) => ({ ...PARTES[p.parte], nombre: PARTES[p.parte].nombre, texto: `${horas(p.horas, d.horas_por_dia)} · ${pct(p.proporcion)}`, parte: p.proporcion }))}
    />
  </>
)

const Equipo = ({ d }: { d: Indicadores }) => (
  <ul className="m-0 grid list-none content-between gap-3.5 p-0">
    {d.roles.flatMap((r) =>
      r.ocupacion == null ? [] : [
        <li key={r.rol} className="grid gap-1.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className="text-[15px] font-medium">{r.nombre}</span>
            <span className="inline-flex items-center gap-1 text-[13.5px] text-ink2"><UserRound size={13} aria-hidden />{plural(r.personas, 'persona', 'personas')}</span>
            <strong className="display ml-auto text-[19px] leading-none font-bold">{pct(r.ocupacion)}</strong>
          </span>
          <Rayitas color={colorArea(r.rol)} parte={r.ocupacion} />
        </li>,
      ],
    )}
  </ul>
)

function Trabajos({ d }: { d: Indicadores }) {
  const tipos = d.tipos.slice(0, 6)
  const mayor = Math.max(...tipos.map((t) => t.entregados), 1)
  return tipos.length ? (
    <Renglones filas={tipos.map((t) => ({ nombre: t.nombre, texto: `${plural(t.entregados, 'caso', 'casos')} · ${dias(t.dias_mediana)}`, parte: t.entregados / mayor, color: colorTipo(t.color) }))} />
  ) : (
    <Vacio>No se entregaron casos en este período.</Vacio>
  )
}

function Odontologos({ d }: { d: Indicadores }) {
  const { filas, total, cinco_primeros } = d.odontologos
  const mayor = Math.max(...filas.map((f) => f.casos), 1)
  return (
    <>
      <Numero pie={total > 5 ? `de los casos los mandan cinco de los ${total}` : `${total === 1 ? 'odontólogo mandó' : 'odontólogos mandaron'} casos`}>{total > 5 ? pct(cinco_primeros) : entero(total)}</Numero>
      <Renglones filas={filas.slice(0, 5).map((f) => ({ nombre: f.nombre, texto: plural(f.casos, 'caso', 'casos'), parte: f.casos / mayor, color: COLOR.trabajo }))} />
    </>
  )
}

function Problemas({ d }: { d: Indicadores }) {
  const { retrasos, reclamos } = d.problemas
  const mayor = Math.max(...retrasos.causas.map((c) => c.casos), 1)
  return (
    <>
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <Numero pie="casos salieron tarde">{entero(retrasos.tarde)}</Numero>
        <Numero pie={reclamos.total === 1 ? 'pieza volvió' : 'piezas volvieron'}>{entero(reclamos.total)}</Numero>
      </div>
      {retrasos.causas.length > 0 && (
        <div className="grid gap-2.5">
          <span className="text-[15px] font-semibold">Dónde se demoraron los que salieron tarde</span>
          <Renglones filas={retrasos.causas.slice(0, 3).map((c) => ({ ...PARTES[c.parte], nombre: c.nombre, texto: plural(c.casos, 'caso', 'casos'), parte: c.casos / mayor }))} />
        </div>
      )}
    </>
  )
}

function Historia({ d }: { d: Indicadores }) {
  const e = d.trazabilidad.ejemplo
  if (!e) return <Vacio>Cuando salga el primer caso medido de punta a punta, acá se ve su historia.</Vacio>
  const total = Math.max(e.horas, 0.1)
  const tramos = [...e.bloqueos, ...e.etapas.flatMap((x) => x.tramos)]
  return (
    <>
      <p className="m-0 grid gap-1">
        <span className="numero">{e.codigo}</span>
        <span className="text-[14px] text-ink2">{e.item}: {plural(e.etapas.length, 'etapa', 'etapas')} en {horas(e.horas, d.horas_por_dia)}</span>
      </p>
      <span aria-hidden className="relative block h-16 overflow-hidden rounded-[12px] bg-bg2">
        {tramos.map((t, i) => (
          <i key={i} className="absolute inset-y-0 rounded-[3px]" style={{ left: `${(t.desde / total) * 100}%`, width: `calc(${((t.hasta - t.desde) / total) * 100}% - 2px)`, minWidth: 2, background: fondoDe(PARTES[t.parte]) }} />
        ))}
      </span>
      <Leyenda partes={[...new Set(tramos.map((t) => t.parte))].map((p) => PARTES[p])} />
    </>
  )
}

export function Resumen({ d, comparar, enlace }: Props) {
  const s = d.semanas
  return (
    <div className="resumen">
      <Tarjeta titulo="Cuánto tiempo pasa un trabajo en cada etapa" nota="Promedio por trabajo, en horas de laboratorio abierto." a={enlace('tiempos')}><div className="tarjeta-arriba"><Recorrido d={d} comparar={comparar} /></div></Tarjeta>
      <Tarjeta titulo="En qué se va el tiempo de un trabajo" nota="De que entra a que sale, en promedio." a={enlace('tiempos')} className="t-media"><Tiempo d={d} /></Tarjeta>
      <Tarjeta titulo="Cuánto está ocupada cada área" nota="Parte de la jornada con algún trabajo en la mano." a={enlace('equipo')} className="t-media"><Equipo d={d} /></Tarjeta>
      <Tarjeta titulo="¿Cuántos casos salen en cada plazo?" nota="Elegí los días y mirá qué parte salió en ese tiempo." a={enlace('trabajos')} gradiente className="t-media"><div className="tarjeta-arriba"><ProbarPlazo d={d} /></div></Tarjeta>
      <Tarjeta titulo="Casos que entran y que salen" nota="Por semana." a={enlace('tiempos')} className="t-media">
        {s.length > 1 ? (
          <div className="tarjeta-arriba"><Lineas eje="Cantidad de casos" alto={230} semanas={s.map((x) => x.semana)} formato={entero} series={[{ nombre: 'Entran', color: COLOR.entran, valores: s.map((x) => x.entran) }, { nombre: 'Salen', color: COLOR.trabajo, valores: s.map((x) => x.salen) }]} /></div>
        ) : (
          <Vacio>Hace falta más de una semana{s[0] && ` (la primera, del ${semanaCorta(s[0].semana)})`}.</Vacio>
        )}
      </Tarjeta>
      <Tarjeta titulo="Qué tipos de trabajo se entregan" nota="Cuántos casos, y en cuántos días sale la mitad." a={enlace('trabajos')} className="t-media"><Trabajos d={d} /></Tarjeta>
      <Tarjeta titulo="Quién manda más casos" nota="Los cinco odontólogos con más casos." a={enlace('odontologos')} className="t-media"><Odontologos d={d} /></Tarjeta>
      <Tarjeta titulo="Casos tarde y piezas que vuelven" nota="En todo el período." a={enlace('problemas')} className="t-chica"><Problemas d={d} /></Tarjeta>
      <Tarjeta titulo="La historia de un caso, hora por hora" nota="Un caso de ejemplo: cuándo se trabajó y cuándo esperó." a={enlace('trazabilidad')} className="t-grande"><Historia d={d} /></Tarjeta>
    </div>
  )
}

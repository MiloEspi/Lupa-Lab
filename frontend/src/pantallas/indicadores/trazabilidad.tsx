/**
 * Trazabilidad: lo que se sabe por tener todo registrado. La prueba es un caso reconstruido hora por
 * hora: nadie lo escribió, salió de que cada uno tocó "Iniciar" y "Terminar".
 */
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { PARTES, fondoDe, horas, pct, plural, type Indicadores } from './datos'
import { Leyenda, Marca, Seccion, Vacio } from './piezas'

type Ejemplo = NonNullable<Indicadores['trazabilidad']['ejemplo']>

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

function Historia({ e, porDia }: { e: Ejemplo; porDia: number }) {
  const total = Math.max(e.horas, 0.1)
  const en = (h: number) => `${(h / total) * 100}%`
  const partes = [...new Set([...e.etapas.flatMap((x) => x.tramos), ...e.bloqueos].map((t) => t.parte))]
  const jornadas = Array.from({ length: Math.floor(total / porDia) }, (_, i) => (i + 1) * porDia)
  const filas: { nombre: string; quien: string | null; tramos: Ejemplo['bloqueos'] }[] = [...e.etapas]
  if (e.bloqueos.length) filas.push({ nombre: 'Frenado', quien: null, tramos: e.bloqueos })
  return (
    <Seccion
      titulo={`Qué pasó con el caso ${e.codigo}, hora por hora`}
      nota={`${e.item}, de ${e.profesional}. Entró el ${dia(e.ingreso)} y salió el ${dia(e.entrega)}${e.a_tiempo == null ? '' : e.a_tiempo ? ', en fecha' : ', tarde'}. Quedaron ${plural(e.movimientos, 'movimiento', 'movimientos')} con hora y responsable.`}
      accion={<Link to={`/casos/${e.caso}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-acT">Abrir el caso <ArrowRight size={17} aria-hidden /></Link>}
    >
      <Leyenda partes={partes.map((p) => PARTES[p])} />
      <ol className="m-0 grid list-none gap-1 p-0">
        {filas.map((f, i) => (
          <li key={`${f.nombre}-${i}`} className="grid gap-x-4 gap-y-1 py-0.5 sm:grid-cols-[230px_minmax(0,1fr)] sm:items-center">
            <span className="text-[15px] leading-snug"><strong className="font-semibold">{f.nombre}</strong>{f.quien && <span className="text-ink2"> · {f.quien}</span>}</span>
            <span className="historia-pista">
              {jornadas.map((j) => <span key={j} aria-hidden className="absolute inset-y-0 border-l border-ctl" style={{ left: en(j) }} />)}
              {f.tramos.map((t) => (
                <Marca
                  key={`${t.desde}-${t.parte}`}
                  etiqueta={`${f.nombre}: ${PARTES[t.parte].nombre.toLowerCase()}, ${horas(t.hasta - t.desde, porDia)}`}
                  className="historia-tramo !absolute"
                  style={{ left: en(t.desde), width: en(t.hasta - t.desde), background: fondoDe(PARTES[t.parte]) }}
                />
              ))}
            </span>
          </li>
        ))}
        <li aria-hidden className="grid gap-x-4 sm:grid-cols-[230px_minmax(0,1fr)]">
          <span className="max-sm:hidden" />
          <span className="relative h-6 text-[13.5px] font-medium whitespace-nowrap text-ink2">
            <span className="absolute left-0">Entra</span>
            {jornadas.filter((j) => j < total * 0.9 && (total / porDia <= 5 || j % (2 * porDia) === 0)).map((j) => <span key={j} className="absolute -translate-x-1/2" style={{ left: en(j) }}>{plural(Math.round(j / porDia), 'día', 'días')}</span>)}
            <span className="absolute right-0">Sale</span>
          </span>
        </li>
      </ol>
      <p className="m-0 text-[14px] text-ink2">Cada renglón es una etapa y el tiempo pasa de izquierda a derecha. Solo cuenta el laboratorio abierto: en total, {horas(e.horas, porDia)}.</p>
    </Seccion>
  )
}

export function Trazabilidad({ d }: { d: Indicadores }) {
  const t = d.trazabilidad
  return (
    <>
      {t.ejemplo ? <Historia e={t.ejemplo} porDia={d.horas_por_dia} /> : <Vacio>Cuando salga el primer caso medido de punta a punta, acá se ve su historia hora por hora.</Vacio>}
      <div className="grid gap-4.5 lg:grid-cols-2">
        <Seccion titulo="Qué preguntas contesta este registro">
          <dl className="preguntas">
            <div><dt>¿Dónde está mi caso?</dt><dd>La etapa, quién lo tiene y para cuándo.</dd></div>
            <div><dt>¿Por qué salió tarde?</dt><dd>En qué etapa esperó, y si fue en el taller o con el odontólogo.</dd></div>
            <div><dt>¿Quién pidió ese color?</dt><dd>Cada cambio guarda cuándo se pidió y quién lo leyó.</dd></div>
          </dl>
        </Seccion>
        <Seccion titulo="Qué no se registra">
          <ul className="m-0 grid list-disc gap-2.5 pl-4.5 text-[15px] text-ink2">
            <li><strong className="text-ink">Las etapas sin “Iniciar”.</strong> {t.con_detalle == null ? 'Sin ese toque no se sabe si la pieza esperó o se trabajó.' : `En el ${pct(1 - Math.round(t.con_detalle * 100) / 100)} no se sabe si la pieza esperó o se trabajó.`}</li>
            <li><strong className="text-ink">Las máquinas.</strong> El sistema sabe quién trabajó, no qué fresadora u horno usó.</li>
            <li><strong className="text-ink">La plata.</strong> Costos y facturación viven en el sistema de gestión y no se muestran acá.</li>
          </ul>
        </Seccion>
      </div>
    </>
  )
}

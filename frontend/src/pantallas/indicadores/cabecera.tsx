/** La cabecera de cada pantalla del tablero: el título en grande, los filtros y sus números. */
import { ArrowDown, ArrowUp, Equal } from 'lucide-react'
import type { ReactNode } from 'react'
import { antesDe, dias, entero, horas, pct, type Detalle, type Indicadores } from './datos'
import { Numero } from './piezas'

type Campo = Parameters<typeof antesDe>[1]
type Cifra = { rotulo: string; valor: string; pie: string; campo?: Campo }

/** El título y, en una frase, qué se ve en la pantalla. */
const PANTALLAS: Record<Detalle, [string, string]> = {
  resumen: ['El laboratorio', 'Un adelanto de cada tema. Tocá una tarjeta para verlo completo.'],
  tiempos: ['Tiempos', 'Cuánto tarda un trabajo y en qué etapas espera.'],
  equipo: ['Equipo', 'Cuánto de la jornada está ocupada cada área y quién hace cada etapa.'],
  trabajos: ['Trabajos', 'Cuánto tarda cada tipo de trabajo y cuánto se promete.'],
  odontologos: ['Odontólogos', 'Cuántos casos manda cada uno y cómo llegan sus pedidos.'],
  problemas: ['Problemas', 'Por qué un caso sale tarde, vuelve o llega incompleto.'],
  trazabilidad: ['Historia', 'Todo lo que queda registrado de un caso, hora por hora.'],
}

/** Los números que abren cada pantalla. Los que se miden igual en el período anterior se comparan. */
function cifrasDe(vista: Detalle, d: Indicadores): Cifra[] {
  const t = d.titulares
  const parte = (p: string) => d.reparto.partes.find((x) => x.parte === p)?.proporcion
  const entregados: Cifra = { rotulo: 'Casos entregados', valor: entero(t.entregados), pie: `y entraron ${entero(t.ingresados)}`, campo: 'entregados' }
  const demora: Cifra = { rotulo: 'Cuánto tarda un caso', valor: dias(t.dias_mediana), pie: 'hábiles o menos en la mitad de los casos', campo: 'dias_mediana' }
  const enFecha: Cifra = { rotulo: 'Entregados en fecha', valor: pct(t.a_tiempo), pie: 'salieron el día prometido o antes', campo: 'a_tiempo' }
  const enMano: Cifra = { rotulo: 'Tiempo de trabajo', valor: pct(t.trabajando), pie: 'del total; el resto, la pieza espera', campo: 'trabajando' }
  const reclamos: Cifra = { rotulo: 'Piezas que volvieron', valor: pct(t.reclamos_parte), pie: `de lo entregado (${entero(t.reclamos)})`, campo: 'reclamos_parte' }
  switch (vista) {
    case 'resumen':
      return [entregados, demora, enFecha, enMano, reclamos]
    case 'tiempos':
      return [
        demora,
        enMano,
        { rotulo: 'Espera en el taller', valor: pct(parte('fila')), pie: 'del total, en la fila de una etapa' },
        { rotulo: 'Con el odontólogo', valor: pct(parte('odontologo')), pie: 'del total, en pruebas o esperando respuesta' },
      ]
    case 'equipo': {
      const ocupadas = d.roles.reduce((n, r) => n + r.horas_trabajadas, 0)
      const libres = d.roles.reduce((n, r) => n + r.horas_disponibles, 0)
      return [
        { rotulo: 'Personas', valor: entero(d.cobertura.personas.length), pie: 'trabajan en las etapas' },
        { rotulo: 'Jornada ocupada', valor: pct(libres ? ocupadas / libres : null), pie: 'sumando a todo el equipo' },
        { rotulo: 'Etapas terminadas', valor: entero(d.trazabilidad.etapas), pie: 'en el período' },
      ]
    }
    case 'trabajos': {
      const escaneo = d.entradas.find((e) => e.como === 'escaneo')?.entregados ?? 0
      const total = d.entradas.reduce((n, e) => n + e.entregados, 0)
      return [entregados, demora, enFecha, { rotulo: 'Llegaron con escaneo', valor: pct(total ? escaneo / total : null), pie: 'de lo entregado' }]
    }
    case 'odontologos':
      return [
        { rotulo: 'Odontólogos', valor: entero(d.odontologos.total), pie: 'mandaron casos' },
        { rotulo: 'Casos que entraron', valor: entero(t.ingresados), pie: 'en el período' },
        { rotulo: 'Los 5 que más mandan', valor: pct(d.odontologos.cinco_primeros), pie: 'de todos los casos' },
        reclamos,
      ]
    case 'problemas':
      return [
        { rotulo: 'Salieron tarde', valor: entero(d.problemas.retrasos.tarde), pie: `de ${entero(d.problemas.retrasos.entregados)} entregados` },
        { ...reclamos, valor: entero(t.reclamos), pie: 'por un reclamo', campo: undefined },
        { rotulo: 'Se rehicieron', valor: entero(d.problemas.rehechos), pie: 'volvieron a una etapa anterior' },
        { rotulo: 'Se cancelaron', valor: entero(d.problemas.cancelados), pie: 'casos en el período' },
      ]
    case 'trazabilidad': {
      const x = d.trazabilidad
      return [
        { rotulo: 'Movimientos guardados', valor: entero(x.movimientos), pie: 'cada uno con su hora' },
        { rotulo: 'Movimientos por caso', valor: x.movimientos_por_caso == null ? 'sin datos' : entero(x.movimientos_por_caso), pie: 'en promedio' },
        { rotulo: 'Con responsable', valor: pct(x.con_responsable), pie: `de las ${entero(x.etapas)} etapas hechas` },
        { rotulo: 'Con hora de inicio', valor: pct(x.con_detalle), pie: 'alguien tocó “Iniciar”' },
        { rotulo: 'En leer un cambio', valor: horas(x.cambios.horas_hasta_leer, d.horas_por_dia), pie: 'o menos, la mitad de las veces' },
      ]
    }
  }
}

function UnaCifra({ c, d }: { c: Cifra; d: Indicadores | null }) {
  const antes = d && c.campo && antesDe(d, c.campo)
  const Flecha = !antes || antes.sentido === 0 ? Equal : antes.sentido > 0 ? ArrowUp : ArrowDown
  return (
    <div className="grid content-start gap-1.5">
      <span className="cifra-nombre">{c.rotulo}</span>
      <Numero pie={c.pie}>{c.valor}</Numero>
      {antes && (
        <span className="cabecera-antes">
          <Flecha size={14} aria-label={antes.sentido > 0 ? 'Subió' : antes.sentido < 0 ? 'Bajó' : 'Igual'} /> antes {antes.texto}
        </span>
      )}
    </div>
  )
}

type Props = { vista: Detalle; periodo: string; d?: Indicadores; comparar: boolean; filtros: ReactNode }

export function Cabecera({ vista, periodo, d, comparar, filtros }: Props) {
  const [titulo, que] = PANTALLAS[vista]
  return (
    <>
      <div className="cabecera-titulo">
        <h1 className="m-0 min-w-0"><span className="cod cod-holo titulo-tablero">{titulo}</span></h1>
        {filtros}
        <p className="m-0 grid w-full gap-1.5">
          <span className="text-[18px] leading-snug font-medium">{que}</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[15px] text-ink2">
            Últimos {periodo} días
            {d?.simulado && <span className="aviso-demo" title="La historia se generó para la demo: no es de un laboratorio real.">Historia simulada</span>}
          </span>
        </p>
      </div>
      {d && (
        <div className="cifras">
          {cifrasDe(vista, d).map((c) => <UnaCifra key={c.rotulo} c={c} d={comparar ? d : null} />)}
        </div>
      )}
    </>
  )
}

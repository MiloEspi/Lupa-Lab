/** Tipos de trabajo: cuánto tarda cada uno al lado de lo que se promete, y escaneo al lado de impresión. */
import { Layers, ScanLine } from 'lucide-react'
import { COLOR, colorTipo, dias, entero, pct, type Indicadores } from './datos'
import { Luces, Marca, Seccion, Tabla, Vacio } from './piezas'
import { ProbarPlazo } from './plazo'

type Tipo = Indicadores['tipos'][number]
type Entrada = Indicadores['entradas'][number]

const sinUnidad = (n: number) => dias(n).split(' ')[0]

/** Lo que tarda (de la mitad a 85 de cada 100) contra lo que se promete, en la misma escala. */
function Plazos({ tipos }: { tipos: Tipo[] }) {
  const tope = Math.ceil(Math.max(1, ...tipos.flatMap((t) => [t.dias_p85 ?? 0, t.dias_prometidos ?? 0])))
  const en = (n: number) => `${(n / tope) * 100}%`
  return (
    <div className="grid gap-3">
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-[14px] text-ink2">
        <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-6 rounded-full" style={{ background: COLOR.gris }} /> Lo que suele tardar</li>
        <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-4 w-[3px] rounded bg-ink" /> Lo que se promete</li>
      </ul>
      <ul className="m-0 grid list-none gap-1 p-0">
        {tipos.map((t) => {
          if (t.dias_mediana == null || t.dias_p85 == null) return null
          return (
            <li key={t.familia} className="barra-fila barra-ancha">
              <span className="grid leading-snug">
                <span className="text-[15px] font-semibold">{t.nombre}</span>
                <span className="text-[13.5px] text-ink2">tarda {sinUnidad(t.dias_mediana)} a {dias(t.dias_p85)}{t.dias_prometidos != null && `; se promete ${sinUnidad(t.dias_prometidos)}`}</span>
              </span>
              <span className="barra-pista">
                <Marca
                  etiqueta={`${t.nombre}: la mitad sale en ${dias(t.dias_mediana)}; 85 de cada 100, en ${dias(t.dias_p85)}. Se prometen ${dias(t.dias_prometidos)}.`}
                  className="!absolute h-3.5 min-w-3.5 rounded-full"
                  style={{ left: en(t.dias_mediana), width: en(t.dias_p85 - t.dias_mediana), background: colorTipo(t.color) }}
                />
                {t.dias_prometidos != null && <span aria-hidden className="pointer-events-none absolute h-6 w-[3px] -translate-x-1/2 rounded bg-ink ring-2 ring-sf" style={{ left: en(t.dias_prometidos) }} />}
              </span>
              <span className="text-right text-[15px] font-semibold whitespace-nowrap">{pct(t.a_tiempo)}<span className="font-normal text-ink2"> en fecha</span></span>
            </li>
          )
        })}
      </ul>
      <div className="barra-fila barra-ancha !min-h-0 text-[13.5px] text-ink2" aria-hidden>
        <span className="max-sm:hidden" />
        <span className="relative h-4">
          {Array.from({ length: tope + 1 }, (_, i) => i).filter((i) => i % Math.ceil(tope / 8) === 0).map((i) => <span key={i} className="absolute -translate-x-1/2" style={{ left: en(i) }}>{i}</span>)}
        </span>
        <span className="text-right max-sm:hidden">días hábiles</span>
      </div>
    </div>
  )
}

const COMPARADO: [string, (e: Entrada) => string][] = [
  ['Hubo que pedir algo', (e) => pct(e.con_pedido)],
  ['Volvió por un reclamo', (e) => pct(e.con_reclamo)],
  ['Salió en fecha', (e) => pct(e.a_tiempo)],
  ['Tardó, la mitad o menos', (e) => dias(e.dias_mediana)],
]

function Entradas({ d }: { d: Indicadores }) {
  const escaneo = d.entradas.find((e) => e.como === 'escaneo')
  const impresion = d.entradas.find((e) => e.como === 'impresion')
  const hay = escaneo && impresion && escaneo.entregados >= 10 && impresion.entregados >= 10
  return (
    <Seccion
      titulo="Casos con escaneo y casos con impresión"
      nota="Los mismos datos según cómo llegó la boca. También influye qué odontólogos y qué trabajos usan cada forma."
    >
      {!hay ? (
        <Vacio>Hacen falta al menos diez casos entregados de cada forma para compararlas.</Vacio>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {([['Escaneo digital', ScanLine, escaneo, 'tono-azul'], ['Impresión física', Layers, impresion, 'tono-agua']] as const).map(([nombre, Icono, e, tono]) => (
            <div key={nombre} className={`lamina-edicion grid gap-3.5 p-4 ${tono}`}>
              <div className="flex items-center gap-3">
                <span className="disco"><Icono size={18} aria-hidden /></span>
                <span className="grid leading-snug"><strong className="display text-[18px]">{nombre}</strong><span className="text-[13px] text-ink2">{entero(e.entregados)} casos entregados</span></span>
              </div>
              <dl className="m-0 grid grid-cols-2 gap-3">
                {COMPARADO.map(([rotulo, v]) => (
                  <div key={rotulo} className="grid content-start"><dt className="text-[14px] text-ink2">{rotulo}</dt><dd className="display m-0 text-[30px] leading-tight font-bold">{v(e)}</dd></div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
    </Seccion>
  )
}

export function Trabajos({ d }: { d: Indicadores }) {
  // Solo se dibuja un plazo con casos suficientes: con dos carillas cualquier número es casualidad.
  const firmes = d.tipos.filter((t) => t.entregados >= 10)
  return (
    <>
      <section aria-labelledby="probar-plazo" className="vidrio-caso tarjeta">
        <Luces />
        <h2 id="probar-plazo" className="m-0 text-[21px] leading-tight font-semibold tracking-tight">¿Cuántos casos salen en cada plazo?</h2>
        <p className="m-0 -mt-3 text-[15px] text-ink2">Elegí una cantidad de días y mirá qué parte de lo ya entregado salió en ese tiempo.</p>
        <ProbarPlazo d={d} conTipo />
      </section>
      <Seccion
        titulo="Cuánto tarda cada tipo de trabajo y cuánto se promete"
        nota="La barra empieza cuando ya salió la mitad de los casos y termina cuando ya salieron 85 de cada 100."
      >
        {firmes.length ? <Plazos tipos={firmes} /> : <Vacio>Todavía no hay diez entregas de ningún tipo en este período.</Vacio>}
      </Seccion>
      <Entradas d={d} />
      <Seccion titulo="Todos los números, por tipo de trabajo" nota="Tocá un encabezado para ordenar.">
        <Tabla<Tipo>
          rotulo="Tipos de trabajo"
          filas={d.tipos}
          clave={(t) => t.familia}
          inicial={{ id: 'e', desc: true }}
          columnas={[
            { id: 'n', titulo: 'Tipo', celda: (t) => <span className="inline-flex items-center gap-2 font-semibold"><span aria-hidden className="size-2.5 flex-none rounded-full" style={{ background: colorTipo(t.color) }} />{t.nombre}</span> },
            { id: 'e', titulo: 'Entregados', celda: (t) => entero(t.entregados), orden: (t) => t.entregados, numero: true },
            { id: 'a', titulo: 'En fecha', celda: (t) => pct(t.a_tiempo), orden: (t) => t.a_tiempo, numero: true },
            { id: 'm', titulo: 'Tarda', celda: (t) => dias(t.dias_mediana), orden: (t) => t.dias_mediana, numero: true },
            { id: 'r', titulo: 'Con reclamo', celda: (t) => pct(t.con_reclamo), orden: (t) => t.con_reclamo, numero: true },
            { id: 'p', titulo: 'Hubo que pedir', celda: (t) => pct(t.con_pedido), orden: (t) => t.con_pedido, numero: true },
            { id: 'w', titulo: 'Donde más espera', celda: (t) => t.mayor_espera ?? 'sin datos' },
          ]}
        />
      </Seccion>
    </>
  )
}

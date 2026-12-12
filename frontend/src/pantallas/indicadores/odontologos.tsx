/** Odontólogos: cuánto trabajo trae cada uno y cómo llegan sus pedidos. Se elige qué mirar. */
import { MessageCircleQuestion, PencilLine, Undo2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Segmented } from '../../components/ui/segmented'
import { COLOR, dias, entero, horas, pct, type Indicadores } from './datos'
import { Barras, Seccion, Tabla, Vacio } from './piezas'

type Fila = Indicadores['odontologos']['filas'][number]
type Mirada = 'casos' | 'pedido' | 'cambio' | 'reclamo'

const MIRADAS: Record<Mirada, { label: string; titulo: string; que: string; color: string; valor: (f: Fila) => number; texto: (f: Fila) => string }> = {
  casos: { label: 'Casos', titulo: 'Cuántos casos mandó cada odontólogo', que: 'El número es la cantidad de casos del período.', color: COLOR.trabajo, valor: (f) => f.casos, texto: (f) => entero(f.casos) },
  pedido: { label: 'Consultas', titulo: 'A quién hubo que consultarle algo', que: 'El porcentaje es la parte de sus casos en la que faltaba algo para seguir.', color: COLOR.odontologo, valor: (f) => f.con_pedido ?? 0, texto: (f) => pct(f.con_pedido) },
  cambio: { label: 'Cambios', titulo: 'Quién cambió algo con el caso empezado', que: 'El porcentaje es la parte de sus casos que cambió después de empezar.', color: COLOR.frenado, valor: (f) => f.con_cambio ?? 0, texto: (f) => pct(f.con_cambio) },
  reclamo: { label: 'Reclamos', titulo: 'De quién volvieron piezas', que: 'Cuántas volvieron, sobre los casos que mandó. La barra compara la proporción.', color: COLOR.entran, valor: (f) => f.reclamos / f.casos, texto: (f) => `${f.reclamos} de ${f.casos}` },
}
const OPCIONES = (Object.keys(MIRADAS) as Mirada[]).map((id) => ({ id, label: MIRADAS[id].label }))

/** Dónde más se repite cada cosa, entre quienes mandaron diez casos o más. */
function MasSeRepite({ filas }: { filas: Fila[] }) {
  const firmes = filas.filter((f) => f.casos >= 10)
  const fichas: [Mirada, string, LucideIcon, string][] = [
    ['pedido', 'Más consultas', MessageCircleQuestion, 'tono-agua'],
    ['cambio', 'Más cambios con el caso empezado', PencilLine, 'tono-violeta'],
    ['reclamo', 'Más piezas que volvieron', Undo2, 'tono-ambar'],
  ]
  if (!firmes.length) return null
  return (
    <section aria-label="Dónde más se repite" className="fichas">
      {fichas.map(([id, rotulo, Icono, tono]) => {
        const m = MIRADAS[id]
        const f = firmes.reduce((a, b) => (m.valor(b) > m.valor(a) ? b : a))
        const hay = m.valor(f) > 0
        return (
          <div key={id} className={`ficha ${hay ? tono : 'tono-tinta'}`} data-vacia={!hay}>
            <span className={hay ? 'disco' : 'disco-vacio'}><Icono size={18} aria-hidden /></span>
            <span className="grid gap-0.5">
              <span className="text-[14px] font-medium text-ink2">{rotulo}</span>
              {hay ? <Link to={`/profesionales/${f.id}`} className="ficha-valor py-1">{f.nombre}</Link> : <span className="ficha-valor">No hubo</span>}
              {hay && <span className="ficha-pie">{id === 'reclamo' ? `${m.texto(f)} casos` : `en el ${m.texto(f)} de sus casos`}</span>}
            </span>
          </div>
        )
      })}
    </section>
  )
}

export function Odontologos({ d }: { d: Indicadores }) {
  const [mirada, setMirada] = useState<Mirada>('casos')
  const { filas, total } = d.odontologos
  if (!filas.length) return <Vacio>No entraron casos en este período.</Vacio>
  const m = MIRADAS[mirada]
  // Con menos de diez casos un porcentaje alto es casualidad: en las proporciones no se muestran.
  const puestas = filas
    .filter((f) => mirada === 'casos' || f.casos >= 10)
    .sort((a, b) => m.valor(b) - m.valor(a))
    .slice(0, 12)
  return (
    <>
      <MasSeRepite filas={filas} />
      <Seccion
        titulo={m.titulo}
        nota={`${m.que}${mirada === 'casos' ? '' : ' Solo quienes mandaron diez casos o más.'}`}
        accion={<Segmented<Mirada> label="Qué mirar" value={mirada} onChange={setMirada} options={OPCIONES} />}
      >
        {puestas.length ? (
          <Barras
            filas={puestas.map((f) => ({
              clave: f.id,
              nombre: f.nombre,
              tramos: [{ valor: m.valor(f), color: m.color, etiqueta: `${f.nombre}: ${m.texto(f)}, sobre ${entero(f.casos)} casos` }],
              texto: m.texto(f),
            }))}
          />
        ) : (
          <Vacio>Todavía ningún odontólogo mandó diez casos en este período.</Vacio>
        )}
      </Seccion>
      <Seccion
        titulo="Todos los números, por odontólogo"
        nota={`${total > filas.length ? `Los ${filas.length} con más casos, de ${total}. ` : ''}Tocá un encabezado para ordenar, o un nombre para ver su perfil.`}
      >
        <Tabla<Fila>
          rotulo="Odontólogos"
          filas={filas}
          clave={(f) => f.id}
          inicial={{ id: 'c', desc: true }}
          columnas={[
            { id: 'n', titulo: 'Odontólogo', celda: (f) => <Link to={`/profesionales/${f.id}`} className="inline-flex min-h-11 items-center font-semibold whitespace-nowrap text-acT">{f.nombre}</Link>, orden: (f) => f.nombre },
            { id: 'c', titulo: 'Casos', celda: (f) => entero(f.casos), orden: (f) => f.casos, numero: true },
            { id: 'p', titulo: 'Hubo que pedir', celda: (f) => pct(f.con_pedido), orden: (f) => f.con_pedido, numero: true },
            { id: 'e', titulo: 'Espera sumada', celda: (f) => horas(f.espera_horas, d.horas_por_dia), orden: (f) => f.espera_horas, numero: true },
            { id: 'x', titulo: 'Con cambios', celda: (f) => pct(f.con_cambio), orden: (f) => f.con_cambio, numero: true },
            { id: 'r', titulo: 'Reclamos', celda: (f) => f.reclamos, orden: (f) => f.reclamos, numero: true },
            { id: 'a', titulo: 'En fecha', celda: (f) => pct(f.a_tiempo), orden: (f) => f.a_tiempo, numero: true },
            { id: 'd', titulo: 'Tarda', celda: (f) => dias(f.dias_mediana), orden: (f) => f.dias_mediana, numero: true },
          ]}
        />
      </Seccion>
    </>
  )
}

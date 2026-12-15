/**
 * Elegir el trabajo del catálogo (Nuevo caso y el pedido del odontólogo). Se busca como lo dice el
 * odontólogo, no como se cobra: primero el grupo ("Dientes fijos"), después qué es ("Puente") y al
 * final el tipo ("Zirconio monolítico"). El tarifario no cambia: cada camino termina en el mismo ítem.
 * También se puede escribir cualquier palabra, o tocar uno de los que más se cargan.
 */
import { useState } from 'react'
import type { Esquemas } from '../api/cliente'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { BuscadorOpciones, coincide, type OpcionBuscada } from './ui/buscador-opciones'
import { rotuloDeTrabajo } from '../lib/casos'
import { DibujoTrabajo } from './ui/dibujos'

type Item = Esquemas['Item']
type Familia = Esquemas['Familia']

const GRUPOS = [
  { id: 'fijos', nombre: 'Dientes fijos', explica: 'Coronas, puentes, carillas, incrustaciones y pernos', dibujo: 'corona', color: '#1F5BD8' },
  { id: 'removible', nombre: 'Prótesis removible', explica: 'Completas y parciales: el paciente se la saca', dibujo: 'acrilico', color: '#B4532A' },
  { id: 'implantes', nombre: 'Sobre implantes', explica: 'Híbridas, barras y pilares', dibujo: 'implante', color: '#0F7B6C' },
  { id: 'placas', nombre: 'Placas y protectores', explica: 'Bruxismo, blanqueamiento y deporte', dibujo: 'placa', color: '#475163' },
  { id: 'arreglos', nombre: 'Arreglos', explica: 'Reparar o agregarle algo a una prótesis', dibujo: 'reparacion', color: '#8A5300' },
  { id: 'consultorio', nombre: 'Para el consultorio', explica: 'Modelos, guías, rodetes y cubetas', dibujo: 'impresion', color: '#5A48D0' },
] as const

/** Dentro de cada grupo, lo más pedido primero. Lo que el laboratorio sume aparece después. */
const ORDEN_QUE_ES = ['Corona', 'Puente', 'Carilla', 'Incrustación', 'Perno', 'Completa', 'Parcial', 'Híbrida', 'Barra', 'Sobredentadura', 'Pilar o UCLA', 'Placa']

const AVISO_DEL_GRUPO: Record<string, string> = {
  implantes: 'Una corona o un puente sobre implante van en Dientes fijos: ahí se elige "sobre implante".',
}

const dias = (n?: number) => (n === 1 ? '1 día hábil' : `${n ?? 3} días hábiles`)
const posicion = (q: string) => (ORDEN_QUE_ES.includes(q) ? ORDEN_QUE_ES.indexOf(q) : ORDEN_QUE_ES.length)

export function SelectorTrabajo({ familias, items, itemId, frecuentes, tituloFrecuentes, destacar, onItem, onCambiar }: {
  familias: Familia[]
  items: Item[]
  /** Ya no se elige la familia sola: se mantiene para quien todavía la pasa. */
  familiaId?: string | null
  itemId: string | null
  /** Ids de los trabajos que más se cargan, del más al menos repetido. */
  frecuentes: string[]
  tituloFrecuentes: string
  /** Los frecuentes son la respuesta probable (salieron del mensaje del odontólogo): van grandes. */
  destacar?: boolean
  onFamilia?: (id: string) => void
  onItem: (i: Item) => void
  onCambiar: () => void
}) {
  const [busca, setBusca] = useState('')
  const [grupoElegido, setGrupo] = useState<string | null>(null)
  const [queEsElegido, setQueEs] = useState<string | null>(null)
  const activos = items.filter((i) => i.activo !== false && familias.some((f) => f.id === i.familia))
  const deFamilia = (i: Item) => familias.find((f) => f.id === i.familia)!
  const queEs = (i: Item) => i.que_es || deFamilia(i).nombre
  const grupos = GRUPOS.map((g) => ({ ...g, items: activos.filter((i) => (i.grupo || 'consultorio') === g.id) })).filter((g) => g.items.length)
  const grupo = grupos.find((g) => g.id === grupoElegido) ?? null
  const elegido = activos.find((i) => i.id === itemId)

  /** El dibujo de "Puente" o "Placa" sale de la palabra; el de "Corona", de su familia. */
  const marca = (i: Item, nombre = queEs(i), className?: string) => <DibujoTrabajo queEs={nombre} nombre={deFamilia(i).nombre} color={deFamilia(i).color} className={className} />

  const elegir = (i: Item) => {
    onItem(i)
    setBusca('')
  }

  if (elegido) {
    const f = deFamilia(elegido)
    return (
      <div className="ficha tono-azul flex-wrap">
        {marca(elegido)}
        <span className="grid min-w-[160px] flex-1 gap-0.5">
          <span className="rotulo">{rotuloDeTrabajo(queEs(elegido), f.nombre)}</span>
          <span className="ficha-valor">{elegido.nombre}</span>
          <span className="ficha-pie">Lleva {dias(elegido.dias_minimos)} como mínimo</span>
        </span>
        <Button variant="ghost" onClick={onCambiar}>Cambiar trabajo</Button>
      </div>
    )
  }

  const opcion = (i: Item): OpcionBuscada => ({
    id: i.id,
    titulo: i.nombre,
    detalle: rotuloDeTrabajo(queEs(i), deFamilia(i).nombre),
    dato: dias(i.dias_minimos),
    marca: marca(i, queEs(i), 'size-11'),
    onElegir: () => elegir(i),
  })
  const usados = frecuentes.flatMap((id) => activos.find((i) => i.id === id) ?? []).slice(0, 4)
  const texto = busca.trim()
  const resultados = GRUPOS.map((g) => ({
    titulo: g.nombre,
    opciones: activos.filter((i) => (i.grupo || 'consultorio') === g.id && coincide(`${queEs(i)} ${deFamilia(i).nombre} ${i.nombre} ${(i.materiales ?? []).join(' ')}`, texto)).map(opcion),
  }))

  // Lo que es cada trabajo del grupo abierto ("Corona", "Puente"...), con sus tipos.
  const delGrupo = grupo?.items ?? []
  const nombres = [...new Set(delGrupo.map(queEs))].sort((a, b) => posicion(a) - posicion(b))
  const tipos = delGrupo.filter((i) => queEs(i) === queEsElegido)
  // Los tipos se rotulan por familia solo si son de más de una ("Libres de metal", "Metalocerámicas").
  const porFamilia = familias.map((f) => ({ familia: f, items: tipos.filter((i) => i.familia === f.id) })).filter((x) => x.items.length)

  return (
    <div className="grid gap-5">
      <BuscadorOpciones
        etiqueta="Buscar trabajo"
        placeholder="Escribí el trabajo o el material: puente zirconio, placa"
        valor={busca}
        onValor={setBusca}
        grupos={texto ? resultados : [{ titulo: tituloFrecuentes, opciones: usados.map(opcion) }]}
        vacio={texto ? 'Ningún trabajo del catálogo coincide. Probá con otra palabra o buscalo por grupo, acá abajo.' : 'Escribí para buscar en todo el catálogo.'}
      />

      {/* Atajos: chicos y arriba, así no compiten con los grupos ni se corren cuando uno se despliega. */}
      {usados.length > 0 && (
        <div className="grid gap-2" role="group" aria-label={tituloFrecuentes}>
          <span className="rotulo">{tituloFrecuentes}</span>
          <div className={destacar ? 'grid gap-2.5 sm:grid-cols-2' : 'flex flex-wrap gap-2'}>
            {usados.map((i) => (
              <button key={i.id} type="button" onClick={() => elegir(i)} className={cn('chip flex items-center text-left', destacar ? 'gap-3 rounded-[18px] p-2 pr-3.5' : 'min-h-11 gap-2 rounded-full py-1 pr-3.5 pl-1.5')}>
                {marca(i, queEs(i), destacar ? '' : 'size-9')}
                <span className="grid min-w-0 leading-tight">
                  <span className={destacar ? 'text-[15px] font-semibold' : 'text-[14px] font-medium'}>{i.nombre}</span>
                  <span className="text-[13px] text-ink2">{i.nombre === queEs(i) ? deFamilia(i).nombre : queEs(i)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3">
        <h3 className="lamina-titulo m-0">{destacar ? 'Si no es ninguno de esos, ¿qué es?' : '¿Qué es?'}</h3>
        {/* Con un grupo abierto se achican a una línea: lo que se despliega queda a la vista. */}
        <div className={cn('grid grid-cols-2 gap-2.5', grupo ? 'sm:grid-cols-3' : 'xl:grid-cols-3')} role="group" aria-label="Grupo de trabajos">
          {grupos.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={grupo?.id === g.id}
              onClick={() => {
                setGrupo(g.id)
                setQueEs(null)
              }}
              className={cn('chip rounded-[18px] text-left', grupo ? 'flex items-center gap-2.5 p-2' : 'grid content-start gap-1.5 p-4')}
            >
              <DibujoTrabajo dibujo={g.dibujo} color={g.color} className={cn('transition-[width,height] duration-300', grupo ? 'size-11' : 'size-[64px]')} />
              <span className={cn('leading-tight font-semibold', grupo ? 'text-[14px]' : 'text-[18px]')}>{g.nombre}</span>
              {!grupo && <span className="text-[14px] leading-snug text-ink2">{g.explica}</span>}
            </button>
          ))}
        </div>
      </div>

      {grupo && (
        <div key={grupo.id} className="lamina-edicion tono-azul entra grid gap-4 p-4">
          <div className="grid gap-2.5">
            <h3 className="lamina-titulo m-0">{grupo.nombre}: ¿qué hay que hacer?</h3>
            <div className="flex flex-wrap gap-2.5" role="group" aria-label={`Qué es, en ${grupo.nombre.toLowerCase()}`}>
              {nombres.map((n) => {
                const deEste = delGrupo.filter((i) => queEs(i) === n)
                const unico = deEste.length === 1 ? deEste[0] : null
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={!unico && queEsElegido === n}
                    // Si hay un solo tipo ("Rebasado"), elegirlo ya es elegir el trabajo.
                    onClick={() => (unico ? elegir(unico) : setQueEs(n))}
                    className="chip flex min-h-14 items-center gap-2 rounded-[18px] p-1.5 pr-3.5 text-left"
                  >
                    {marca(deEste[0], n, 'size-11')}
                    <span className="grid leading-tight">
                      <span className="text-[15px] font-semibold">{n}</span>
                      <span className="text-[13px] text-ink2">{unico ? dias(unico.dias_minimos) : `${deEste.length} tipos`}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {AVISO_DEL_GRUPO[grupo.id] && <p className="m-0 text-[14px] text-ink2">{AVISO_DEL_GRUPO[grupo.id]}</p>}
          </div>
          {tipos.length > 0 && (
            <div key={queEsElegido} className="entra grid gap-3" role="group" aria-label={`Tipo de ${queEsElegido?.toLowerCase()}`}>
              <span className="rotulo">¿De qué tipo?</span>
              {porFamilia.map(({ familia, items: deFam }) => (
                <div key={familia.id} className="grid gap-1">
                  {porFamilia.length > 1 && <span className="text-[13px] font-semibold text-ink2">{familia.nombre}</span>}
                  <ul className="m-0 grid list-none gap-x-4 p-0 sm:grid-cols-2">
                    {deFam.map((i) => (
                      <li key={i.id}>
                        <button type="button" onClick={() => elegir(i)} className="flex min-h-12 w-full items-center gap-3 rounded-[12px] border-b border-ln px-2 py-1.5 text-left text-[15px] transition-colors hover:bg-acS hover:text-acT">
                          <span className="min-w-0 flex-1 font-medium">{i.nombre}</span>
                          <span className="shrink-0 text-[13px] text-ink2">{dias(i.dias_minimos)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

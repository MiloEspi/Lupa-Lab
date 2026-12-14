/**
 * Elegir el trabajo del catálogo (Nuevo caso). El catálogo crece con el laboratorio, así que no se muestra
 * entero como botones sueltos. Hay tres caminos, del más corto al más largo: escribir cualquier palabra,
 * tocar uno de los que más se cargan, o ir de la rama a la familia y al tipo, cada una con su dibujo.
 */
import { useState } from 'react'
import type { Esquemas } from '../api/cliente'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { BuscadorOpciones, coincide, type OpcionBuscada } from './ui/buscador-opciones'
import { DibujoTrabajo } from './ui/dibujos'

type Item = Esquemas['Item']
type Familia = Esquemas['Familia']

const RAMAS = [
  { id: 'fija', nombre: 'Prótesis fija', explica: 'Queda cementada en la boca', dibujo: 'corona', color: '#1F5BD8' },
  { id: 'removible', nombre: 'Prótesis removible', explica: 'El paciente se la saca', dibujo: 'acrilico', color: '#B4532A' },
  { id: 'implantes', nombre: 'Sobre implantes', explica: 'Va sostenida por implantes', dibujo: 'implante', color: '#0F7B6C' },
  { id: 'otros', nombre: 'Otros trabajos', explica: 'Placas, arreglos e impresos', dibujo: 'impresion', color: '#5A48D0' },
] as const

const dias = (n?: number) => (n === 1 ? '1 día hábil' : `${n ?? 3} días hábiles`)

export function SelectorTrabajo({ familias, items, familiaId, itemId, frecuentes, tituloFrecuentes, destacar, onFamilia, onItem, onCambiar }: {
  familias: Familia[]
  items: Item[]
  familiaId: string | null
  itemId: string | null
  /** Ids de los trabajos que más se cargan, del más al menos repetido. */
  frecuentes: string[]
  tituloFrecuentes: string
  /** Los frecuentes son la respuesta probable (salieron del mensaje del odontólogo): van grandes. */
  destacar?: boolean
  onFamilia: (id: string) => void
  onItem: (i: Item) => void
  onCambiar: () => void
}) {
  const [busca, setBusca] = useState('')
  const familia = familias.find((f) => f.id === familiaId) ?? null
  const [ramaElegida, setRama] = useState<string | null>(null)
  const ramas = RAMAS.map((r) => ({ ...r, familias: familias.filter((f) => (f.categoria ?? 'otros') === r.id) })).filter((r) => r.familias.length)
  const rama = ramas.find((r) => r.id === (ramaElegida ?? familia?.categoria)) ?? null
  const activos = items.filter((i) => i.activo !== false && familias.some((f) => f.id === i.familia))
  const deFamilia = (i: Item) => familias.find((f) => f.id === i.familia)!
  const elegido = activos.find((i) => i.id === itemId)

  if (elegido) {
    const f = deFamilia(elegido)
    return (
      <div className="ficha tono-azul flex-wrap">
        <DibujoTrabajo nombre={f.nombre} color={f.color} />
        <span className="grid min-w-[160px] flex-1 gap-0.5">
          <span className="rotulo">{f.nombre}</span>
          <span className="ficha-valor">{elegido.nombre}</span>
          <span className="ficha-pie">Lleva {dias(elegido.dias_minimos)} como mínimo</span>
        </span>
        <Button variant="ghost" onClick={onCambiar}>Cambiar trabajo</Button>
      </div>
    )
  }

  const opcion = (i: Item): OpcionBuscada => {
    const f = deFamilia(i)
    return { id: i.id, titulo: i.nombre, detalle: f.nombre, dato: dias(i.dias_minimos), marca: <DibujoTrabajo nombre={f.nombre} color={f.color} className="size-11" />, onElegir: () => { onItem(i); setBusca('') } }
  }
  const usados = frecuentes.flatMap((id) => activos.find((i) => i.id === id) ?? []).slice(0, 4)
  const texto = busca.trim()
  const grupos = texto
    ? familias.map((f) => ({ titulo: f.nombre, opciones: activos.filter((i) => i.familia === f.id && coincide(`${f.nombre} ${i.nombre} ${(i.materiales ?? []).join(' ')}`, texto)).map(opcion) }))
    : [{ titulo: tituloFrecuentes, opciones: usados.map(opcion) }]
  const tipos = activos.filter((i) => i.familia === familia?.id)

  return (
    <div className="grid gap-5">
      <BuscadorOpciones
        etiqueta="Buscar trabajo"
        placeholder="Escribí el trabajo o el material: corona zirconio, placa"
        valor={busca}
        onValor={setBusca}
        grupos={grupos}
        vacio={texto ? 'Ningún trabajo del catálogo coincide. Probá con otra palabra o buscalo por rama, acá abajo.' : 'Escribí para buscar en todo el catálogo.'}
      />

      {/* Atajos: chicos y arriba, así no compiten con las ramas ni se corren cuando una rama se despliega. */}
      {usados.length > 0 && (
        <div className="grid gap-2" role="group" aria-label={tituloFrecuentes}>
          <span className="rotulo">{tituloFrecuentes}</span>
          <div className={destacar ? 'grid gap-2.5 sm:grid-cols-2' : 'flex flex-wrap gap-2'}>
            {usados.map((i) => {
              const f = deFamilia(i)
              return (
                <button key={i.id} type="button" onClick={() => onItem(i)} className={cn('chip flex items-center text-left', destacar ? 'gap-3 rounded-[18px] p-2 pr-3.5' : 'min-h-11 gap-2 rounded-full py-1 pr-3.5 pl-1.5')}>
                  <DibujoTrabajo nombre={f.nombre} color={f.color} className={destacar ? '' : 'size-9'} />
                  <span className="grid min-w-0 leading-tight">
                    <span className={destacar ? 'text-[15px] font-semibold' : 'text-[14px] font-medium'}>{i.nombre}</span>
                    <span className="text-[13px] text-ink2">{f.nombre}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid gap-3">
        <h3 className="lamina-titulo m-0">{destacar ? 'Si no es ninguno de esos, ¿de qué rama es?' : '¿De qué rama es?'}</h3>
        {/* Con una rama abierta las cuatro se achican a una línea: lo que se despliega queda a la vista. */}
        <div className={cn('grid grid-cols-2 gap-2.5', rama ? 'lg:grid-cols-4' : 'xl:grid-cols-4')} role="group" aria-label="Rama">
          {ramas.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={rama?.id === r.id}
              onClick={() => {
                setRama(r.id)
                if (familia && familia.categoria !== r.id) onCambiar()
              }}
              className={cn('chip rounded-[18px] text-left', rama ? 'flex items-center gap-2.5 p-2' : 'grid content-start gap-1.5 p-4')}
            >
              <DibujoTrabajo dibujo={r.dibujo} color={r.color} className={cn('transition-[width,height] duration-300', rama ? 'size-11' : 'size-[72px]')} />
              <span className={cn('leading-tight font-semibold', rama ? 'text-[14px]' : 'text-[18px]')}>{r.nombre}</span>
              {!rama && <span className="text-[14px] leading-snug text-ink2">{r.explica}</span>}
            </button>
          ))}
        </div>
      </div>

      {rama && (
        <div key={rama.id} className="lamina-edicion tono-azul entra grid gap-4 p-4">
          <div className="grid gap-2.5">
            <h3 className="lamina-titulo m-0">¿Qué trabajo de {rama.nombre.toLowerCase()}?</h3>
            <div className="flex flex-wrap gap-2.5" role="group" aria-label="Familia de trabajo">
              {rama.familias.map((f) => (
                <button key={f.id} type="button" aria-pressed={f.id === familia?.id} onClick={() => onFamilia(f.id)} className="chip flex min-h-14 items-center gap-2 rounded-[18px] p-1.5 pr-3.5 text-left text-[15px] font-semibold">
                  <DibujoTrabajo nombre={f.nombre} color={f.color} className="size-11" />
                  {f.nombre}
                </button>
              ))}
            </div>
          </div>
          {familia && familia.categoria === rama.id && (
            <div className="entra grid gap-1.5" role="group" aria-label={`Tipo de ${familia.nombre}`}>
              <span className="rotulo">¿De qué tipo?</span>
              <ul className="m-0 grid list-none gap-x-4 p-0 sm:grid-cols-2">
                {tipos.map((i) => (
                  <li key={i.id}>
                    <button type="button" onClick={() => onItem(i)} className="flex min-h-12 w-full items-center gap-3 rounded-[12px] border-b border-ln px-2 py-1.5 text-left text-[15px] transition-colors hover:bg-acS hover:text-acT">
                      <span className="min-w-0 flex-1 font-medium">{i.nombre}</span>
                      <span className="shrink-0 text-[13px] text-ink2">{dias(i.dias_minimos)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

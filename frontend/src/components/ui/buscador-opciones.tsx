import { Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

export type OpcionBuscada = { id: string; titulo: string; detalle?: string; marca?: ReactNode; dato?: string; onElegir: () => void; /** La lista sigue abierta después de elegir (ej.: un cliente, que muestra sus odontólogos). */ sigue?: boolean }
export type GrupoBuscado = { titulo: string; opciones: OpcionBuscada[] }

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Todas las palabras escritas tienen que estar, en cualquier orden: "zirconio corona" encuentra "Coronas · zirconio". */
export const coincide = (texto: string, busqueda: string) => {
  const t = plano(texto)
  return plano(busqueda).split(/\s+/).filter(Boolean).every((p) => t.includes(p))
}

/** Marca en negrita lo que coincide con la primera palabra escrita, así se ve por qué apareció cada opción. */
function Resaltado({ texto, busqueda }: { texto: string; busqueda: string }) {
  const palabra = plano(busqueda).split(/\s+/).find((p) => p && plano(texto).includes(p))
  // Con caracteres que cambian de largo al sacar tildes no se puede ubicar el corte: se muestra sin marcar.
  if (!palabra || plano(texto).length !== texto.length) return texto
  const i = plano(texto).indexOf(palabra)
  return (
    <>
      {texto.slice(0, i)}
      <mark className="rounded-[4px] bg-acS text-acT">{texto.slice(i, i + palabra.length)}</mark>
      {texto.slice(i + palabra.length)}
    </>
  )
}

/**
 * Buscador con opciones en vivo: la pieza para elegir UNA cosa de una lista larga (odontólogo, trabajo).
 * Al enfocarlo propone lo más probable; al escribir, filtra. Se maneja entero con el teclado: flechas,
 * Enter para elegir y Escape para cerrar (patrón combobox de ARIA).
 */
export function BuscadorOpciones({
  etiqueta,
  placeholder,
  valor,
  onValor,
  grupos,
  buscando = false,
  vacio,
  pie,
}: {
  etiqueta: string
  placeholder: string
  valor: string
  onValor: (v: string) => void
  grupos: GrupoBuscado[]
  buscando?: boolean
  vacio: ReactNode
  pie?: ReactNode
}) {
  const id = useId()
  const caja = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [activa, setActiva] = useState(0)
  const conOpciones = grupos.filter((g) => g.opciones.length > 0)
  const todas = conOpciones.flatMap((g) => g.opciones)
  const indice = Math.min(activa, Math.max(todas.length - 1, 0))

  useEffect(() => {
    if (abierto) document.getElementById(`${id}-${indice}`)?.scrollIntoView({ block: 'nearest' })
  }, [abierto, id, indice])

  const elegir = (o: OpcionBuscada) => {
    o.onElegir()
    setActiva(0)
    if (!o.sigue) setAbierto(false)
  }

  let n = -1
  return (
    <div
      ref={caja}
      className="relative"
      onBlur={(e) => {
        if (!caja.current?.contains(e.relatedTarget)) setAbierto(false)
      }}
    >
      <div className="campo flex min-h-12 items-center gap-2.5 px-3.5">
        <Search aria-hidden className="size-4 shrink-0 text-ink3" />
        <input
          ref={entrada}
          role="combobox"
          aria-label={etiqueta}
          aria-expanded={abierto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={abierto && todas.length ? `${id}-${indice}` : undefined}
          autoComplete="off"
          value={valor}
          placeholder={placeholder}
          onFocus={() => setAbierto(true)}
          onClick={() => setAbierto(true)}
          onChange={(e) => {
            onValor(e.target.value)
            setActiva(0)
            setAbierto(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (!abierto) setAbierto(true)
              else if (todas.length) setActiva((indice + (e.key === 'ArrowDown' ? 1 : todas.length - 1)) % todas.length)
            } else if (e.key === 'Enter' && abierto && todas[indice] && !buscando) {
              e.preventDefault()
              elegir(todas[indice])
            } else if (e.key === 'Escape' && abierto) {
              e.preventDefault()
              setAbierto(false)
            }
          }}
          // El halo de foco lo dibuja .campo alrededor de todo el buscador.
          className="buscador-entrada min-w-0 flex-1 self-stretch bg-transparent text-[15px] text-ink placeholder:text-ink3"
        />
        {valor && (
          <button
            type="button"
            aria-label="Borrar la búsqueda"
            onClick={() => {
              onValor('')
              setActiva(0)
              entrada.current?.focus()
            }}
            className="-mr-2.5 grid size-11 shrink-0 place-items-center rounded-[12px] text-ink3 hover:text-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>

      {abierto && (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-[18px] border border-ln bg-sf shadow-ficha">
          <div id={`${id}-lista`} role="listbox" aria-label={etiqueta} aria-busy={buscando} className="max-h-[336px] overflow-y-auto p-1.5">
            {conOpciones.map((g) => (
              <div key={g.titulo} role="group" aria-label={g.titulo}>
                <span aria-hidden className="rotulo block px-2.5 pt-2.5 pb-1.5">{g.titulo}</span>
                {g.opciones.map((o) => {
                  n += 1
                  const i = n
                  return (
                    <div
                      key={o.id}
                      id={`${id}-${i}`}
                      role="option"
                      aria-selected={i === indice}
                      // El foco se queda en el campo: si no, el blur cerraría la lista antes del click.
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => i !== indice && setActiva(i)}
                      onClick={() => elegir(o)}
                      className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-[12px] px-2.5 py-1.5', i === indice && 'bg-acS')}
                    >
                      {o.marca}
                      <span className="grid min-w-0 flex-1 leading-snug">
                        <span className="text-[15px] font-semibold text-ink"><Resaltado texto={o.titulo} busqueda={valor} /></span>
                        {o.detalle && <span className="truncate text-[13px] text-ink2"><Resaltado texto={o.detalle} busqueda={valor} /></span>}
                      </span>
                      {o.dato && <span className="shrink-0 text-[13px] text-ink2">{o.dato}</span>}
                    </div>
                  )
                })}
              </div>
            ))}
            {todas.length === 0 && <p role="status" className="m-0 px-2.5 py-3 text-[14px] text-ink2">{buscando ? 'Buscando…' : vacio}</p>}
          </div>
          {pie && <div className="border-t border-ln bg-sf2 px-4 py-2 text-[13px] text-ink2">{pie}</div>}
        </div>
      )}
    </div>
  )
}

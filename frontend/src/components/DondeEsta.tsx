/**
 * Dónde está el problema de cada caso (S14e, docs/14 §6): lo que Ocludent dijo que es lo más
 * importante. El semáforo con una frase arriba del caso, las esperas de cada etapa (cuánto estuvo
 * en la fila y cuánto se trabajó) y el buscador de todas las pantallas (Ctrl+K), que contesta en una
 * línea dónde está un caso. La frase la arma el backend (casos/donde.py): acá solo se muestra.
 */
import { useQuery } from '@tanstack/react-query'
import { Archive, ChevronDown, CircleCheck, OctagonAlert, Search, Siren, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { momento } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Semaforo = Esquemas['Semaforo']

/** Color, fondo e ícono de cada luz. Siempre con texto e ícono: el color solo no alcanza. */
const LUZ: Record<Semaforo['color'], { clase: string; icono: typeof CircleCheck; nombre: string }> = {
  bien: { clase: 'border-ok/40 bg-okS text-ok', icono: CircleCheck, nombre: 'Va bien' },
  atencion: { clase: 'border-wa/40 bg-waS text-wa', icono: TriangleAlert, nombre: 'Atención' },
  problema: { clase: 'border-ba/40 bg-baS text-ba', icono: OctagonAlert, nombre: 'Problema' },
  cerrado: { clase: 'border-ln bg-bg2 text-ink2', icono: Archive, nombre: 'Cerrado' },
}

/** La frase arriba del caso: qué le pasa, dicho en una línea. */
export function SemaforoCaso({ semaforo, className }: { semaforo: Semaforo; className?: string }) {
  const luz = LUZ[semaforo.color]
  const Icono = luz.icono
  return (
    <p role="status" className={cn('m-0 flex items-center gap-2.5 rounded-ficha border px-4 py-2.5 text-[15.5px] font-semibold', luz.clase, className)}>
      <Icono aria-hidden className="size-5 shrink-0" strokeWidth={2.2} />
      <span className="sr-only">{luz.nombre}: </span>
      <span className="text-ink">{semaforo.frase}</span>
    </p>
  )
}

/** El punto de color de una fila (buscador, listas), con el nombre para lectores de pantalla. */
export function PuntoSemaforo({ semaforo }: { semaforo: Semaforo }) {
  const luz = LUZ[semaforo.color]
  const Icono = luz.icono
  return <Icono role="img" aria-label={luz.nombre} className={cn('size-4 shrink-0', luz.clase.split(' ').find((c) => c.startsWith('text-')))} strokeWidth={2.4} />
}

/** "45 min", "2 h 10 min", "3 d 4 h": tiempo corrido, no hábil (es lo que se esperó de verdad). */
function duracion(minutos?: number | null) {
  if (minutos == null) return '—'
  if (minutos < 60) return `${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`
  const dias = Math.floor(horas / 24)
  return horas % 24 ? `${dias} d ${horas % 24} h` : `${dias} d`
}

/**
 * La línea de tiempo con esperas. Cerrada muestra solo dónde se esperó más; abierta, cada etapa con
 * una barra: la parte rayada es la fila (llegó y nadie la tomó) y la llena es el trabajo.
 */
export function EsperasCaso({ casoId }: { casoId: string }) {
  const [abierto, setAbierto] = useState(false)
  const idPanel = useId()
  const tiempos = useQuery({
    queryKey: ['caso', casoId, 'tiempos'],
    queryFn: () => pedir(api.GET('/api/casos/{id}/tiempos', { params: { path: { id: casoId } } })),
  })
  if (tiempos.error) return <Aviso>{tiempos.error.message}</Aviso>
  const trabajos = tiempos.data?.trabajos ?? []
  const peor = trabajos
    .flatMap((t) => t.etapas.map((e) => ({ ...e, item: t.item })))
    .filter((e) => e.espera_min)
    .sort((a, b) => (b.espera_min ?? 0) - (a.espera_min ?? 0))[0]
  const resumen = peor ? `Esperó más en ${peor.nombre}: ${duracion(peor.espera_min)} en la fila` : 'Todavía no hay esperas medidas'
  const mayor = Math.max(1, ...trabajos.flatMap((t) => t.etapas.map((e) => e.total_min ?? 0)))

  return (
    <section aria-label="Tiempos por etapa" className="lamina grid gap-3 rounded-ficha p-4" data-tono="base">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idPanel}
        onClick={() => setAbierto(!abierto)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[12px] text-left"
      >
        <span className="grid gap-0.5">
          <span className="font-mono text-[12px] tracking-[0.1em] text-ink3 uppercase">Tiempos por etapa</span>
          <span className="text-[15px] font-semibold">{tiempos.isLoading ? 'Calculando…' : resumen}</span>
        </span>
        <ChevronDown aria-hidden className={cn('size-5 shrink-0 text-ink2 transition', abierto && 'rotate-180')} />
      </button>
      {abierto && (
        <div id={idPanel} className="grid gap-4">
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink2">
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden className="barra-espera inline-block h-2.5 w-5 rounded-full" /> En la fila: llegó y nadie la tomó
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i aria-hidden className="inline-block h-2.5 w-5 rounded-full bg-ac" /> Trabajándola
            </span>
          </p>
          {trabajos.map((t) => (
            <div key={t.trabajo} className="grid gap-2">
              {trabajos.length > 1 && <h3 className="m-0 text-[15px] font-semibold">{t.item}</h3>}
              <ol className="m-0 grid list-none gap-1.5 p-0">
                {t.etapas.map((e) => (
                  <FilaDeTiempo key={e.orden} e={e} mayor={mayor} esLaPeor={t.mayor_espera === e.nombre} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function FilaDeTiempo({ e, mayor, esLaPeor }: { e: Esquemas['TiempoDeEtapa']; mayor: number; esLaPeor: boolean }) {
  const pendiente = e.estado === 'pendiente'
  const enCurso = e.estado === 'en_curso'
  const espera = e.espera_min ?? 0
  // Si se cerró sin "Iniciar" no se puede separar la fila del trabajo: la barra va entera, sin rayas.
  const trabajo = e.trabajo_min ?? (e.espera_min == null ? (e.total_min ?? 0) : 0)
  const detalle = pendiente
    ? 'Todavía no llegó'
    : [
        e.espera_min != null && `fila ${duracion(e.espera_min)}`,
        e.trabajo_min != null && `trabajo ${duracion(e.trabajo_min)}`,
        e.espera_min == null && e.trabajo_min == null && e.total_min != null && `${duracion(e.total_min)} (sin iniciar: no se sabe cuánto fue fila)`,
        enCurso && 'sigue corriendo',
      ]
        .filter(Boolean)
        .join(' · ')
  return (
    <li className={cn('grid gap-1 rounded-[12px] px-3 py-2 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:items-center sm:gap-3', esLaPeor && 'bg-waS', pendiente && 'opacity-70')}>
      <span className="grid min-w-0 leading-tight">
        <strong className="truncate text-[14.5px] font-semibold">{e.nombre}</strong>
        <span className="truncate text-[12.5px] text-ink2">{[e.quien, e.fin ? `cerró ${momento(e.fin)}` : enCurso && e.llego ? `llegó ${momento(e.llego)}` : null].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="grid gap-1">
        {!pendiente && (
          <span aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-bg2">
            {espera > 0 && <i className="barra-espera block h-full" style={{ width: `${(espera / mayor) * 100}%` }} />}
            {trabajo > 0 && <i className="block h-full bg-ac" style={{ width: `${(trabajo / mayor) * 100}%` }} />}
          </span>
        )}
        <span className="text-[13px] text-ink2">
          {esLaPeor && <strong className="mr-2 font-semibold text-wa">La que más esperó ·</strong>}
          {detalle}
          {e.tarde && <strong className="ml-2 font-semibold text-ba">cerró tarde</strong>}
        </span>
      </span>
    </li>
  )
}

// --- Buscador (Ctrl+K) --------------------------------------------------------------------------

/** Se abre con Ctrl+K (⌘K en Mac) desde cualquier pantalla del equipo. "/" no: es el atajo del
 * buscador propio de la lista de Casos. */
export function Buscador() {
  const [abierto, setAbierto] = useState(false)
  const dialogo = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const atajo = (ev: KeyboardEvent) => {
      if (ev.key.toLowerCase() === 'k' && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault()
        setAbierto(true)
      }
    }
    window.addEventListener('keydown', atajo)
    return () => window.removeEventListener('keydown', atajo)
  }, [])

  useEffect(() => {
    const d = dialogo.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    if (!abierto && d.open) d.close()
  }, [abierto])

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="campo flex min-h-11 w-full items-center gap-2.5 px-3 text-left text-[14.5px] text-ink2"
        aria-keyshortcuts="Control+K"
      >
        <Search aria-hidden className="size-4.5 shrink-0" />
        <span className="flex-1">Buscar un caso</span>
        <kbd className="rounded-md border border-ln bg-sf2 px-1.5 font-mono text-[11px] text-ink3">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialogo}
        aria-label="Buscar un caso"
        onClose={() => setAbierto(false)}
        onClick={(ev) => ev.target === dialogo.current && setAbierto(false)}
        className="m-auto mt-[12vh] w-[min(640px,calc(100vw-24px))] rounded-[20px] border border-ln bg-sf p-0 text-ink shadow-[0_30px_80px_-20px_rgba(24,32,44,.45)] backdrop:bg-ink/35 backdrop:backdrop-blur-sm"
      >
        {abierto && <PanelDeBusqueda onCerrar={() => setAbierto(false)} />}
      </dialog>
    </>
  )
}

function useDemorado(valor: string, ms = 180) {
  const [demorado, setDemorado] = useState(valor)
  useEffect(() => {
    const id = setTimeout(() => setDemorado(valor), ms)
    return () => clearTimeout(id)
  }, [valor, ms])
  return demorado
}

function PanelDeBusqueda({ onCerrar }: { onCerrar: () => void }) {
  const [texto, setTexto] = useState('')
  const [activo, setActivo] = useState(0)
  const q = useDemorado(texto.trim())
  const navegar = useNavigate()
  const idLista = useId()
  const busqueda = useQuery({
    queryKey: ['buscar', q],
    queryFn: () => pedir(api.GET('/api/buscar', { params: { query: { q } } })),
    enabled: q.length > 0,
    placeholderData: (anterior) => anterior,
  })
  const resultados = q ? (busqueda.data?.resultados ?? []) : []


  function abrir(id: string) {
    onCerrar()
    navegar(`/casos/${id}`)
  }

  function teclas(ev: React.KeyboardEvent) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      setActivo((i) => Math.min(i + 1, resultados.length - 1))
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      setActivo((i) => Math.max(i - 1, 0))
    } else if (ev.key === 'Enter' && resultados[activo]) {
      ev.preventDefault()
      abrir(resultados[activo].caso)
    }
  }

  return (
    <div className="grid">
      <div className="flex items-center gap-2 border-b border-ln px-4">
        <Search aria-hidden className="size-5 shrink-0 text-ink2" />
        <input
          autoFocus
          role="combobox"
          aria-expanded={resultados.length > 0}
          aria-controls={idLista}
          aria-activedescendant={resultados[activo] ? `${idLista}-${activo}` : undefined}
          aria-label="Número, paciente, odontólogo, clínica o pieza"
          placeholder="Número, paciente, odontólogo, clínica o pieza"
          value={texto}
          onChange={(ev) => (setTexto(ev.target.value), setActivo(0))}
          onKeyDown={teclas}
          className="min-h-14 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink3"
        />
        <button type="button" aria-label="Cerrar el buscador" onClick={onCerrar} className="grid size-11 place-items-center rounded-[12px] text-ink2 hover:bg-bg2">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <ul id={idLista} role="listbox" aria-label="Casos encontrados" className="m-0 grid max-h-[55vh] list-none gap-0.5 overflow-y-auto p-2">
        {resultados.map((r, i) => (
          <li
            key={r.caso}
            id={`${idLista}-${i}`}
            role="option"
            aria-selected={i === activo}
            onMouseEnter={() => setActivo(i)}
            onClick={() => abrir(r.caso)}
            className={cn('grid cursor-pointer gap-0.5 rounded-[12px] px-3 py-2.5', i === activo && 'bg-acS')}
          >
            <span className="flex items-center gap-2 text-[15px] font-semibold">
              <PuntoSemaforo semaforo={r.semaforo} />
              <span className="min-w-0 flex-1 truncate">{r.linea}</span>
              {r.urgente && <Siren role="img" aria-label="Urgente" className="size-4 shrink-0 text-ba" />}
            </span>
            <span className="truncate pl-6 text-[13px] text-ink2">
              {[r.profesional, r.paciente && `paciente ${r.paciente}`, r.semaforo.color !== 'bien' && r.semaforo.frase].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      {q && !busqueda.isFetching && resultados.length === 0 && <p className="m-0 px-5 pb-4 text-[14px] text-ink2">No hay casos con "{q}".</p>}
      {busqueda.error && (
        <div className="px-4 pb-4">
          <Aviso>{busqueda.error.message}</Aviso>
        </div>
      )}
      {!q && <p className="m-0 px-5 pb-4 text-[13.5px] text-ink2">Probá con "C-0412", "412", las iniciales del paciente, el apellido del odontólogo o una pieza (36). ↑↓ para elegir, Enter para abrir.</p>}
    </div>
  )
}

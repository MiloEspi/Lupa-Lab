/**
 * Dónde está el problema de cada caso (S14e, docs/14 §6): lo que Ocludent dijo que es lo más
 * importante. El semáforo con una frase arriba del caso, las esperas de cada etapa (cuánto estuvo
 * en la fila y cuánto se trabajó) y el buscador de todas las pantallas (Ctrl+K), que contesta en una
 * línea dónde está un caso. La frase la arma el backend (casos/donde.py): acá solo se muestra.
 */
import { useQuery } from '@tanstack/react-query'
import { Archive, ArrowRight, ChevronDown, CircleCheck, CornerDownLeft, OctagonAlert, Search, Siren, Truck, TriangleAlert, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { coloresDeFamilia, momento } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { useGruposVisibles, type Enlace } from '../ui/navegacion'

type Semaforo = Esquemas['Semaforo']

/** Color, fondo e ícono de cada luz. Siempre con texto e ícono: el color solo no alcanza. */
const LUZ: Record<Semaforo['color'], { clase: string; icono: typeof CircleCheck; nombre: string }> = {
  bien: { clase: 'border-ok/40 bg-okS text-ok', icono: CircleCheck, nombre: 'Va bien' },
  atencion: { clase: 'border-wa/40 bg-waS text-wa', icono: TriangleAlert, nombre: 'Atención' },
  problema: { clase: 'border-ba/40 bg-baS text-ba', icono: OctagonAlert, nombre: 'Problema' },
  cerrado: { clase: 'border-ln bg-bg2 text-ink2', icono: Archive, nombre: 'Cerrado' },
}

/** El tono de IDENTIDAD.md de cada luz: hecho verde, atención ámbar, vencido rojo, sin dato tinta. */
const TONO: Record<Semaforo['color'], string> = { bien: 'tono-verde', atencion: 'tono-ambar', problema: 'tono-rojo', cerrado: 'tono-tinta' }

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
        aria-label="Buscar un caso o una pantalla"
      >
        <Search aria-hidden className="size-4.5 shrink-0" />
        <span className="flex-1 truncate">
          Buscar<span className="lg:hidden"> caso o pantalla</span>…
        </span>
        <kbd className="rounded-md border border-ln bg-sf2 px-1.5 font-mono text-[11px] text-ink3 max-lg:hidden">Ctrl K</kbd>
      </button>
      <dialog
        ref={dialogo}
        aria-label="Buscar caso o pantalla"
        onClose={() => setAbierto(false)}
        onClick={(ev) => ev.target === dialogo.current && setAbierto(false)}
        className="buscador-dialogo m-auto mt-[10vh] w-[min(720px,calc(100vw-24px))] overflow-hidden rounded-[22px] border border-ln/70 bg-sf p-0 text-ink shadow-[0_30px_80px_-20px_rgba(24,32,44,.45)] backdrop:bg-ink/35 backdrop:backdrop-blur-sm"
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

/** Sin tildes ni mayúsculas: "produccion" encuentra "Producción". */
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Las pantallas que coinciden con lo escrito (por nombre o por sus alias). Con números no: eso es un caso. */
function usePantallas(texto: string): Enlace[] {
  const { grupos, extras } = useGruposVisibles()
  const t = plano(texto)
  if (t.length < 2 || /^(c-?)?\d/.test(t)) return []
  return [...grupos.flatMap((g) => g.enlaces), ...extras].filter((e) => plano(`${e.texto} ${e.alias ?? ''}`).split(/\s+/).some((p) => p.startsWith(t)) || plano(e.texto).includes(t)).slice(0, 4)
}

function PanelDeBusqueda({ onCerrar }: { onCerrar: () => void }) {
  const [texto, setTexto] = useState('')
  const [activo, setActivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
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
  const pantallas = usePantallas(texto.trim())
  // Una sola lista para las flechas: primero las pantallas ("Ir a…"), después los casos.
  const total = pantallas.length + resultados.length

  // La fila elegida con las flechas siempre a la vista, aunque la lista tenga scroll.
  useEffect(() => {
    document.getElementById(`${idLista}-${activo}`)?.scrollIntoView({ block: 'nearest' })
  }, [activo, idLista])

  function abrir(id: string) {
    onCerrar()
    navegar(`/casos/${id}`)
  }

  function ir(a: string) {
    onCerrar()
    navegar(a)
  }

  function elegir(i: number) {
    if (i < pantallas.length) ir(pantallas[i]!.a)
    else if (resultados[i - pantallas.length]) abrir(resultados[i - pantallas.length]!.caso)
  }

  function probar(ejemplo: string) {
    setTexto(ejemplo)
    setActivo(0)
    entrada.current?.focus()
  }

  function teclas(ev: React.KeyboardEvent) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      setActivo((i) => Math.min(i + 1, total - 1))
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      setActivo((i) => Math.max(i - 1, 0))
    } else if (ev.key === 'Enter' && activo < total) {
      ev.preventDefault()
      elegir(activo)
    }
  }

  return (
    <div className="grid">
      {/* El foco se marca con la línea de abajo, no con un recuadro: el campo es todo el encabezado. */}
      <div className="buscador-cabeza flex items-center gap-3 border-b border-ln px-5">
        <Search aria-hidden className="size-5 shrink-0 text-ink3" strokeWidth={2.2} />
        <input
          ref={entrada}
          autoFocus
          role="combobox"
          aria-expanded={total > 0}
          aria-controls={idLista}
          aria-activedescendant={activo < total ? `${idLista}-${activo}` : undefined}
          aria-label="Caso (número, paciente, odontólogo, pieza) o pantalla"
          placeholder="Buscá un caso o una pantalla"
          value={texto}
          onChange={(ev) => (setTexto(ev.target.value), setActivo(0))}
          onKeyDown={teclas}
          className="buscador-entrada min-h-16 min-w-0 flex-1 bg-transparent text-[18px] font-medium placeholder:font-normal placeholder:text-ink3"
        />
        {busqueda.isFetching && <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-ln border-t-ac" />}
        <button
          type="button"
          aria-label="Cerrar el buscador"
          onClick={onCerrar}
          className="grid h-11 min-w-11 place-items-center rounded-[12px] px-1 text-ink2 hover:bg-bg2"
        >
          <kbd className="rounded-md border border-ln bg-sf2 px-1.5 py-0.5 font-mono text-[11px] text-ink2">Esc</kbd>
        </button>
      </div>

      <ul id={idLista} role="listbox" aria-label="Resultados" className="m-0 grid max-h-[60vh] list-none gap-1 overflow-y-auto p-2 empty:hidden">
        {pantallas.length > 0 && <Rotulo>Ir a</Rotulo>}
        {pantallas.map((e, i) => {
          const Icono = e.icono
          return (
            <li
              key={e.a}
              id={`${idLista}-${i}`}
              role="option"
              aria-selected={i === activo}
              onMouseEnter={() => setActivo(i)}
              onClick={() => ir(e.a)}
              className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] px-3 text-[15px] font-semibold', i === activo && 'bg-acS')}
            >
              <span className="disco tono-violeta size-9!">
                <Icono aria-hidden className="size-4.5" />
              </span>
              <span className="flex-1">{e.texto}</span>
              <ArrowRight aria-hidden className="size-4 text-ink3" />
            </li>
          )
        })}
        {resultados.length > 0 && (
          <Rotulo>
            Casos · {resultados.length}
          </Rotulo>
        )}
        {resultados.map((r, j) => {
          const i = j + pantallas.length
          return <FilaDeCaso key={r.caso} r={r} id={`${idLista}-${i}`} activo={i === activo} onEncima={() => setActivo(i)} onAbrir={() => abrir(r.caso)} />
        })}
      </ul>

      {q && !busqueda.isFetching && total === 0 && (
        <div className="grid justify-items-center gap-1 px-5 py-8 text-center">
          <Search aria-hidden className="size-7 text-ink3" />
          <p className="m-0 text-[15px] font-semibold">Nada con "{q}"</p>
          <p className="m-0 text-[13.5px] text-ink2">Probá con el número, las iniciales del paciente o el apellido del odontólogo.</p>
        </div>
      )}
      {busqueda.error && (
        <div className="px-4 pb-4">
          <Aviso>{busqueda.error.message}</Aviso>
        </div>
      )}
      {!q && (
        <div className="grid gap-2.5 px-5 py-4">
          <span className="rotulo">Podés buscar por</span>
          <div className="flex flex-wrap gap-2">
            {EJEMPLOS.map(([ejemplo, que]) => (
              <button
                key={ejemplo}
                type="button"
                onClick={() => probar(ejemplo)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ln bg-sf2 px-3.5 text-[14px] hover:border-ac/40 hover:bg-acS"
              >
                <span className="font-semibold">{ejemplo}</span>
                <span className="text-ink2">{que}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ln bg-bg2/60 px-5 py-2.5 text-[12.5px] text-ink2">
        <span className="inline-flex items-center gap-1.5">
          <Tecla>↑</Tecla>
          <Tecla>↓</Tecla> elegir
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Tecla>
            <CornerDownLeft aria-hidden className="size-3" />
          </Tecla>{' '}
          abrir
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Tecla>Esc</Tecla> cerrar
        </span>
      </footer>
    </div>
  )
}

const EJEMPLOS: [string, string][] = [
  ['C-0412', 'número'],
  ['Pérez', 'odontólogo'],
  ['36', 'pieza'],
  ['Despacho', 'pantalla'],
]

function Rotulo({ children }: { children: React.ReactNode }) {
  return (
    <li role="presentation" className="rotulo px-3 pt-2 pb-1">
      {children}
    </li>
  )
}

function Tecla({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-grid h-5 min-w-5 place-items-center rounded-md border border-ln bg-sf px-1 font-mono text-[11px] text-ink2">{children}</kbd>
}

/** Dos letras para el avatar: "Carla CAD" -> "CC". */
const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

/**
 * Un caso como ficha: a la izquierda el semáforo, al centro qué es y dónde está (etapa, quién la
 * tiene), a la derecha cuándo sale. Lo mismo que la línea del backend, pero se lee de un vistazo.
 */
function FilaDeCaso({ r, id, activo, onEncima, onAbrir }: { r: Esquemas['Resultado']; id: string; activo: boolean; onEncima: () => void; onAbrir: () => void }) {
  const luz = LUZ[r.semaforo.color]
  const Icono = luz.icono
  const tono = TONO[r.semaforo.color]
  const cerrado = r.semaforo.color === 'cerrado'
  const enEtapa = !cerrado && r.donde && r.donde !== 'Listo para despachar'
  return (
    <li
      id={id}
      role="option"
      aria-selected={activo}
      onMouseEnter={onEncima}
      onClick={onAbrir}
      className={cn(
        'fila-buscador grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-[18px] px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]',
        activo && 'activa',
      )}
    >
      <span className={cn('disco', tono)}>
        <Icono role="img" aria-label={luz.nombre} className="size-5" strokeWidth={2.3} />
      </span>

      <span className="grid min-w-0 gap-1.5">
        <span className="flex min-w-0 items-baseline gap-2">
          <strong className="display shrink-0 text-[17px] leading-tight font-bold whitespace-nowrap">{r.codigo}</strong>
          {r.trabajo && (
            <span className="truncate text-[14px] text-ink2">
              {r.trabajo}
              {r.mas_trabajos > 0 && ` +${r.mas_trabajos}`}
            </span>
          )}
          {r.urgente && (
            <span className="tono-rojo inline-flex shrink-0 items-center gap-1 self-center rounded-full border border-(--tB) bg-(--tS) px-2 py-0.5 text-[11.5px] font-semibold text-(--tT)">
              <Siren aria-hidden className="size-3.5" /> Urgente
            </span>
          )}
        </span>

        <span className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold', enEtapa ? 'border-ac/25 bg-acS text-acT' : cn(tono, 'border-(--tB) bg-(--tS) text-(--tT)'))}
            style={enEtapa ? (coloresDeFamilia(r.color_familia || undefined) as CSSProperties) : undefined}
          >
            {enEtapa && <i aria-hidden className="size-2 shrink-0 rounded-full bg-ac" />}
            <span className="truncate">{r.donde || 'Sin etapa'}</span>
          </span>
          {enEtapa &&
            (r.quien ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-ink">
                <span aria-hidden className="grid size-5 place-items-center rounded-full bg-ink/80 text-[9.5px] font-bold text-sf">
                  {iniciales(r.quien)}
                </span>
                {r.quien}
              </span>
            ) : (
              <span className="tono-ambar inline-flex items-center gap-1 rounded-full border-2 border-dashed border-(--tBh) px-2 py-0.5 text-[12.5px] font-semibold text-(--tT)">
                <UserRound aria-hidden className="size-3.5" /> Nadie la tomó
              </span>
            ))}
          {enEtapa && r.termina && <span className="text-[13px] text-ink2">· la termina {r.termina}</span>}
        </span>

        <span className="truncate text-[12.5px] text-ink2">{[r.profesional, r.paciente && `paciente ${r.paciente}`].filter(Boolean).join(' · ')}</span>
        {(r.semaforo.color === 'problema' || r.semaforo.color === 'atencion') && (
          <span className={cn('text-[12.5px] font-semibold', r.semaforo.color === 'problema' ? 'text-ba' : 'text-wa')}>{r.semaforo.frase}</span>
        )}
      </span>

      {!cerrado && (
        <span
          data-vacia={!r.despacho}
          className={cn(
            'dato-despacho col-start-2 inline-flex items-center gap-2 justify-self-start rounded-[14px] border px-3 py-1.5 sm:col-start-3 sm:row-start-1 sm:grid sm:justify-items-end sm:gap-0.5 sm:text-right',
            r.despacho_vencido ? 'tono-rojo' : r.despacho ? 'tono-azul' : 'tono-tinta',
          )}
        >
          <span className="rotulo inline-flex items-center gap-1 text-(--tT)!">
            <Truck aria-hidden className="size-3.5" /> {r.despacho_vencido ? 'Despacho vencido' : 'Despacho'}
          </span>
          <span className="display text-[15px] leading-tight font-bold whitespace-nowrap text-(--tT)">{r.despacho ?? 'Sin fecha'}</span>
        </span>
      )}
    </li>
  )
}

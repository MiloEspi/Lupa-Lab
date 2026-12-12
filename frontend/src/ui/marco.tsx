import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, EllipsisVertical, LogOut, Plus, Star, X, Zap } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router'
import { api, pedir } from '../api/cliente'
import { Buscador } from '../components/DondeEsta'
import { Card } from '../components/ui/card'
import { ToothIcon } from '../components/ui/tooth'
import { useContadorAvisos } from '../lib/avisos'
import { useSinMenuFijo } from '../lib/pantalla'
import { puede, useYo } from '../lib/sesion'
import { useFijados, useGruposVisibles, type Enlace, type Grupo } from './navegacion'
import { cn } from '../lib/utils'

/** Fondo de la app: velos de color, malla de puntos y orbes (igual que el prototipo). */
export function Fondo({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('fondo-app min-h-dvh', className)}>
      <div aria-hidden className="orbes">
        <i />
        <i />
        <i />
      </div>
      {children}
    </div>
  )
}

/** Pantallas sin sesión (ingreso, invitación, contraseña): una tarjeta centrada. */
export function PantallaPublica({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Fondo className="grid place-items-center px-4 py-10">
      <main className="w-full max-w-[420px]">
        <Marca className="mb-6 justify-center" />
        <Card className="entra p-6 sm:p-8">
          <h1 className="m-0 mb-5 text-[26px]">{titulo}</h1>
          {children}
        </Card>
      </main>
    </Fondo>
  )
}

/** La muela con el degradado del color de acción: el sello del prototipo. */
function Sello() {
  return (
    <span className="grid size-[38px] shrink-0 place-items-center rounded-[13px] bg-gradient-to-br from-[color-mix(in_srgb,var(--ac)_80%,white)] via-ac to-[color-mix(in_srgb,var(--ac)_80%,black)] text-acI shadow-boton">
      <ToothIcon className="size-5" />
    </span>
  )
}

export function Marca({ className, nombre }: { className?: string; nombre?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <Sello />
      <span className="grid leading-none">
        <span className="display text-[22px] font-bold tracking-tight">{nombre ?? 'Lupa Lab'}</span>
        {nombre && <span className="mt-0.5 font-mono text-[10px] tracking-[0.1em] text-ink3 uppercase">Lupa Lab</span>}
      </span>
    </div>
  )
}

const TONO_ICONO = { ac: 'text-acT', wa: 'text-wa', ink3: 'text-ink3' } as const

function Item({ a, texto, icono: Icono, numero, fin, tono, fijado, onFijar, cuenta }: Enlace & { numero?: number; tono: Grupo['tono']; fijado: boolean; onFijar: () => void }) {
  return (
    <div className="group/item relative shrink-0">
      <NavLink
        to={a}
        end={fin}
        className={({ isActive }) =>
          cn(
            'flex min-h-[44px] items-center gap-2.5 rounded-[14px] px-3 text-[15px] whitespace-nowrap text-ink2 no-underline transition duration-200 hover:translate-x-0.5 hover:bg-sf/55 hover:text-ink',
            isActive && 'bg-gradient-to-r from-acS to-[color-mix(in_srgb,var(--acS)_40%,transparent)] font-semibold text-acT shadow-[inset_3px_0_0_var(--ac),0_8px_16px_-12px_var(--ac)] hover:bg-acS hover:text-acT',
          )
        }
      >
        {({ isActive }) => (
          <>
            <Icono aria-hidden className={cn('size-5 shrink-0', isActive ? 'text-acT' : TONO_ICONO[tono])} strokeWidth={1.8} />
            <span className="min-w-0 flex-1 truncate">{texto}</span>
            {!!numero && (
              <span
                className={cn(
                  'min-w-[22px] rounded-full px-[7px] py-px text-center text-[12px] lg:group-hover/item:opacity-0 lg:group-focus-within/item:opacity-0',
                  // Lo que te dejaron a vos resalta: es lo único del menú que es personal.
                  cuenta === 'avisos' ? 'bg-[#5A48D0] font-semibold text-white' : 'bg-bg2 text-ink2',
                )}
              >
                {numero}
                <span className="sr-only">{cuenta === 'avisos' ? ' sin leer' : ' casos esperan'}</span>
              </span>
            )}
          </>
        )}
      </NavLink>
      {/* La estrella aparece al pasar el mouse (o con foco); si ya está fijado, queda a la vista en la sección Fijados. */}
      <button
        type="button"
        onClick={onFijar}
        aria-pressed={fijado}
        aria-label={fijado ? `Quitar ${texto} de fijados` : `Fijar ${texto} arriba`}
        title={fijado ? 'Quitar de fijados' : 'Fijar arriba'}
        className={cn(
          'absolute top-0 right-0 hidden h-11 w-11 place-items-center rounded-r-[14px] bg-gradient-to-l from-sf from-55% to-transparent text-ink3 opacity-0 transition hover:text-wa focus-visible:opacity-100 group-hover/item:opacity-100 lg:grid',
          fijado && 'text-wa',
        )}
      >
        <Star aria-hidden className="size-4" fill={fijado ? 'currentColor' : 'none'} strokeWidth={2} />
      </button>
    </div>
  )
}

/** Título chico de cada grupo: alcanza para que el ojo encuentre las cosas por zona. */
function TituloDeGrupo({ children, primero }: { children: ReactNode; primero?: boolean }) {
  return <span className={cn('mb-1 block px-3 font-mono text-[10.5px] tracking-[0.12em] text-ink3 uppercase', primero ? 'mt-1' : 'mt-4 max-lg:mt-2.5')}>{children}</span>
}

/** "Nuevo caso" y "Alta rápida" son la misma intención: un botón partido, la alta rápida al costado. */
function BotonNuevo() {
  const clase = ({ isActive }: { isActive: boolean }) => cn('flex min-h-11 items-center gap-2 text-[15px] font-semibold text-acI no-underline transition hover:brightness-110', isActive && 'brightness-90')
  return (
    <div className="flex shrink-0 overflow-hidden rounded-[14px] bg-ac shadow-boton">
      <NavLink to="/nuevo" end className={(p) => cn(clase(p), 'flex-1 px-3.5')}>
        <Plus aria-hidden className="size-5" strokeWidth={2.2} />
        Nuevo caso
      </NavLink>
      <NavLink to="/nuevo/rapida" title="Alta rápida" aria-label="Alta rápida" className={(p) => cn(clase(p), 'w-12 justify-center border-l border-acI/25')}>
        <Zap aria-hidden className="size-4.5" strokeWidth={2.2} />
      </NavLink>
    </div>
  )
}

const iniciales = (texto: string) =>
  texto
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

/**
 * El menú del celular: un panel que entra desde la derecha, donde está el botón ⋮. Es un <dialog>, así
 * el foco queda adentro y se cierra con Esc, tocando afuera o al elegir una sección.
 */
function PanelLateral({ abierto, onCerrar, children }: { abierto: boolean; onCerrar: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = panel.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    if (!abierto && d.open) d.close()
  }, [abierto])
  return (
    <dialog
      ref={panel}
      id="menu-celular"
      aria-label="Menú"
      onClose={onCerrar}
      onClick={(e) => {
        const tocado = e.target as HTMLElement
        if (tocado === panel.current || tocado.closest('a')) onCerrar()
      }}
      className="panel-lateral fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-[min(320px,86vw)] max-w-none overflow-y-auto rounded-l-[24px] border-0 bg-sf p-0 text-ink shadow-[-24px_0_60px_-20px_rgb(24_32_44/.45)] backdrop:bg-ink/35 backdrop:backdrop-blur-sm"
    >
      <div className="flex min-h-full flex-col gap-3 p-3.5">{children}</div>
    </dialog>
  )
}

/** Marco de la app del equipo: menú lateral de vidrio fijo en PC; en el celular, una sola barra y el menú en un panel. */
export function Marco({ children }: { children: ReactNode }) {
  const { data: yo } = useYo()
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const membresia = yo?.membresia_activa
  const varios = (yo?.membresias.length ?? 0) > 1
  const { grupos, puedeCrear } = useGruposVisibles()
  const { fijados, alternar } = useFijados()
  // Los fijados salen de su grupo y van arriba, en el orden en que se fijaron (con el tono de su grupo).
  const fijadosVisibles = fijados.flatMap((a) => grupos.flatMap((g) => g.enlaces.filter((e) => e.a === a).map((e) => ({ e, tono: g.tono }))))
  // Cuántos casos esperan revisión técnica: la misma consulta que la lista de casos (se comparte el caché).
  const puedeRevisar = puede(yo, 'revisar')
  const abiertos = useQuery({
    queryKey: ['casos', 'abiertos'],
    queryFn: () => pedir(api.GET('/api/casos', { params: { query: { estado: 'abierto', limit: 500 } } })),
    enabled: puedeRevisar,
  })
  const porRevisar = (abiertos.data?.results ?? []).filter((c) => !c.en_espera && c.trabajos.some((t) => t.etapa_actual?.rol === 'revision')).length
  // Menciones sin leer: no hay push, se ven al abrir la app (el contador se refresca solo cada minuto).
  const avisos = useContadorAvisos(!!membresia)
  const sinLeer = avisos.data?.no_leidos ?? 0
  const cuenta = (e: Enlace) => (e.cuenta === 'revision' ? porRevisar : e.cuenta === 'avisos' ? sinLeer : undefined)
  const rol = membresia?.roles?.map((r) => yo?.roles_disponibles.find((x) => x.valor === r)?.nombre ?? r).join(' · ')

  const sinMenuFijo = useSinMenuFijo()
  const [menu, setMenu] = useState(false)

  async function salir() {
    await api.POST('/api/auth/salir')
    cliente.clear()
    navegar('/ingresar', { replace: true })
  }

  // Las mismas secciones y la misma ficha de la persona, en la barra fija de la PC y en el panel del celular.
  const secciones = (
    <>
      {fijadosVisibles.length > 0 && (
        <>
          <TituloDeGrupo primero>Fijados</TituloDeGrupo>
          {fijadosVisibles.map(({ e, tono }) => (
            <Item key={`fijado-${e.a}`} {...e} tono={tono} numero={cuenta(e)} fijado onFijar={() => alternar(e.a)} />
          ))}
        </>
      )}
      {grupos.map((g, i) => {
        const resto = g.enlaces.filter((e) => !fijados.includes(e.a))
        if (!resto.length) return null
        return (
          <div key={g.id} role="group" aria-label={g.titulo} className="contents">
            <TituloDeGrupo primero={i === 0 && fijadosVisibles.length === 0}>{g.titulo}</TituloDeGrupo>
            {resto.map((e) => (
              <Item key={e.a} {...e} tono={g.tono} numero={cuenta(e)} fijado={false} onFijar={() => alternar(e.a)} />
            ))}
          </div>
        )
      })}
    </>
  )
  const persona = (
    <div className="lamina mt-auto grid gap-2.5 rounded-[16px] p-3" data-tono="base">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[color-mix(in_srgb,var(--ac)_60%,white)] to-ac text-[13px] font-semibold text-acI shadow-boton">
          {iniciales(yo?.usuario.nombre_visible ?? '')}
        </span>
        {/* "Mi perfil" salió del menú: se entra tocando el nombre. */}
        <NavLink to="/perfil" title="Mi perfil" className="grid min-w-0 rounded-[8px] leading-tight text-ink no-underline hover:text-acT">
          <strong className="truncate font-semibold">{yo?.usuario.nombre || yo?.usuario.email}</strong>
          <span className="truncate text-[13px] text-ink3">{rol}</span>
        </NavLink>
      </div>
      <div className="flex flex-wrap gap-1">
        {varios && (
          <NavLink to="/elegir-laboratorio" className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-medium text-acT hover:bg-acS max-lg:min-h-11">
            <Building2 aria-hidden className="size-3.5" /> Cambiar
          </NavLink>
        )}
        <button onClick={salir} className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] px-2 text-[13px] font-medium text-ink2 hover:bg-bg2 max-lg:min-h-11">
          <LogOut aria-hidden className="size-3.5" /> Salir
        </button>
      </div>
    </div>
  )

  return (
    <Fondo>
      <div className="relative isolate grid min-h-dvh grid-cols-[minmax(0,1fr)] max-lg:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[256px_minmax(0,1fr)]">
        {/* Manchas de color que viajan con el contenido: al hacer scroll pasan por detrás del vidrio de la barra. */}
        <div aria-hidden className="ambiente" />
        {/* Se arma una sola de las dos: el buscador escucha Ctrl+K y no puede estar repetido. */}
        {sinMenuFijo ? (
          <>
            <header className="vidrio-lateral sticky top-0 z-30 flex items-center gap-2 border-0! border-b! px-3 py-1.5">
              <NavLink to="/casos" aria-label={`Ir a Casos, ${membresia?.laboratorio.nombre ?? 'Lupa Lab'}`} className="grid size-11 shrink-0 place-items-center text-ink no-underline">
                <Sello />
              </NavLink>
              <div className="min-w-0 flex-1">
                <Buscador />
              </div>
              <button type="button" aria-label={sinLeer ? `Menú, ${sinLeer} menciones sin leer` : 'Menú'} aria-expanded={menu} aria-controls="menu-celular" onClick={() => setMenu(true)} className="relative grid size-11 shrink-0 place-items-center rounded-[12px] text-ink transition hover:bg-sf/55">
                <EllipsisVertical aria-hidden className="size-6" />
                {sinLeer > 0 && <span aria-hidden className="absolute top-1 right-0.5 min-w-[18px] rounded-full bg-[#5A48D0] px-1 text-center text-[11px] leading-[18px] font-semibold text-white">{sinLeer}</span>}
              </button>
            </header>
            <PanelLateral abierto={menu} onCerrar={() => setMenu(false)}>
              <div className="flex items-center justify-between gap-2">
                <Marca nombre={membresia?.laboratorio.nombre} />
                <button type="button" aria-label="Cerrar el menú" onClick={() => setMenu(false)} className="grid size-11 shrink-0 place-items-center rounded-[12px] text-ink2 hover:bg-bg2">
                  <X aria-hidden className="size-5" />
                </button>
              </div>
              {puedeCrear && <BotonNuevo />}
              <nav aria-label="Principal" className="flex flex-col">
                {secciones}
              </nav>
              {persona}
            </PanelLateral>
          </>
        ) : (
          <aside className="vidrio-lateral sticky top-3 z-10 m-3 mr-0 flex h-[calc(100vh-24px)] flex-col gap-5 self-start overflow-y-auto rounded-[24px] p-5 px-3.5">
            <NavLink to="/casos" className="px-2 text-ink no-underline">
              <Marca nombre={membresia?.laboratorio.nombre} />
            </NavLink>
            {/* El buscador de casos (S14e) está en todas las pantallas; la cuenta de la tele no lo usa. */}
            <Buscador />
            {puedeCrear && <BotonNuevo />}
            <nav aria-label="Principal" className="-mt-1 flex flex-col gap-0.5 overflow-x-auto">
              {secciones}
            </nav>
            {persona}
          </aside>
        )}
        <main className="relative z-10 flex min-w-0 flex-col gap-3 p-3 sm:gap-4 sm:p-6 lg:px-7 lg:pb-10">{children}</main>
      </div>
    </Fondo>
  )
}

export function Titulo({ rotulo, children, accion }: { rotulo?: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <header className="mb-2 flex flex-wrap items-end justify-between gap-3">
      <div>
        {rotulo && <p className="m-0 font-mono text-[12px] tracking-wider text-ink3 uppercase">{rotulo}</p>}
        <h1 className="m-0 text-[30px] leading-tight">{children}</h1>
      </div>
      {accion}
    </header>
  )
}

export function Aviso({ tono = 'problema', children }: { tono?: 'problema' | 'ok' | 'info'; children: ReactNode }) {
  const tonos = { problema: 'bg-baS text-ba', ok: 'bg-okS text-ok', info: 'bg-infoS text-info' }
  return (
    <p role={tono === 'problema' ? 'alert' : 'status'} className={cn('m-0 rounded-xl px-3.5 py-2.5 text-[14px] font-medium', tonos[tono])}>
      {children}
    </p>
  )
}

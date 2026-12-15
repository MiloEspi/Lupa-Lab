/**
 * Todos los casos del laboratorio: buscador, filtros y la etapa de cada caso a la vista.
 * Es la pantalla "Casos" del prototipo, con los datos de la API.
 */
import { PedidosPorConfirmar } from '../components/PedidosPorConfirmar'
import { useQuery } from '@tanstack/react-query'
import { AlarmClock, AlertCircle, CalendarClock, LayoutGrid, Rows3, Search, Stethoscope, X } from 'lucide-react'
import { useEffect, useRef, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { api, pedir } from '../api/cliente'
import { Portada } from '../components/Portada'
import { CintaUrgente } from '../components/Urgente'
import { ConVistazo } from '../components/VistazoCaso'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Kpi } from '../components/ui/kpi'
import { ProgresoEtapas } from '../components/ui/progreso-etapas'
import { Segmented } from '../components/ui/segmented'
import {
  contarFiltro,
  estadoCaso,
  fechaCorta,
  FILTROS,
  filtrar,
  indiceEtapa,
  nombresEtapas,
  ordenar,
  piezasDe,
  TONO_ESTADO,
  tituloTrabajo,
  useVistaCasos,
  vistaCasos,
  type Caso,
  type FiltroCasos,
} from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

function Estado({ c }: { c: Caso }) {
  const est = estadoCaso(c)
  return (
    <span className={cn('flex items-center gap-1.5', TONO_ESTADO[est.tono])}>
      {est.tono === 'frenado' || est.tono === 'vencido' ? <AlertCircle aria-hidden className="size-4 shrink-0" /> : est.tono === 'alerta' ? <AlarmClock aria-hidden className="size-4 shrink-0" /> : null}
      {est.texto}
    </span>
  )
}

/** El código con la letra del tipo en su color: C-0412. */
function Codigo({ c, className }: { c: Caso; className?: string }) {
  const [letra, numero] = c.codigo.split('-')
  return (
    <span className={cn('display inline-flex items-baseline gap-0.5 leading-none font-bold tracking-tight', className)}>
      <span style={{ color: c.trabajos[0]?.color_familia }}>{letra}-</span>
      <span>{numero}</span>
    </span>
  )
}

/** Tarjeta de un caso: el código en grande, la etapa en tramos y lo que importa para decidir si abrirlo. */
function TarjetaCaso({ c, i }: { c: Caso; i: number }) {
  const t = c.trabajos[0]
  const tono = estadoCaso(c).tono
  return (
    <Link
      to={`/casos/${c.id}`}
      data-tono={tono === 'normal' ? 'base' : 'calido'}
      style={{ '--d': Math.min(i, 12) } as CSSProperties}
      className={cn('lamina entra grid content-between gap-3.5 p-4 text-ink no-underline transition duration-200 hover:-translate-y-0.5', c.urgente && 'shadow-[0_0_0_2px_color-mix(in_srgb,var(--ba)_60%,transparent),var(--shadow-ficha)]')}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="grid justify-items-start gap-2">
          <Codigo c={c} className="gap-1 text-[34px]" />
          {c.urgente && <CintaUrgente />}
        </span>
        <span className="grid min-w-[52px] justify-items-center rounded-[14px] bg-gradient-to-b from-[color-mix(in_srgb,var(--ac)_80%,white)] to-ac px-2.5 py-1.5 text-acI shadow-boton">
          <span className="font-mono text-[9.5px] tracking-[0.1em] uppercase opacity-85">Pieza</span>
          <span className="display text-[22px] leading-none font-bold">{piezasDe(t)}</span>
        </span>
      </span>

      <span className="grid gap-0.5">
        <strong className="text-[16px] leading-snug font-semibold">{tituloTrabajo(t)}</strong>
        <span className="flex items-center gap-1.5 text-[14px] text-ink2">
          <Stethoscope aria-hidden className="size-3.5 shrink-0 text-acT" />
          {c.profesional.nombre} · {c.cliente.nombre}
        </span>
      </span>

      <ProgresoEtapas etapas={nombresEtapas(t)} etapa={indiceEtapa(t)} frenado={!!c.cambio_pendiente || c.pausado} />

      <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-ln pt-2.5 text-[13.5px]">
        <Estado c={c} />
        <span className="flex items-center gap-1.5 text-ink2">
          <CalendarClock aria-hidden className="size-4 text-ink3" />
          Entrega {fechaCorta(c.fecha_prometida)}
        </span>
      </span>
    </Link>
  )
}

const COLUMNAS = 'md:grid-cols-[minmax(150px,1.05fr)_minmax(0,1.5fr)_minmax(190px,1.3fr)_minmax(140px,1fr)]'

function FilaCaso({ c }: { c: Caso }) {
  const t = c.trabajos[0]
  return (
    <Link to={`/casos/${c.id}`} className={cn('relative grid items-center gap-x-5 gap-y-2 border-b border-ln/70 px-4 py-3 text-ink no-underline hover:bg-acS/50', COLUMNAS)}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Codigo c={c} className="text-[24px]" />
        <span className="rounded-md bg-bg2/80 px-1.5 py-0.5 font-mono text-[12px] font-semibold text-ink2">{piezasDe(t)}</span>
        {c.urgente && <CintaUrgente className="-my-1" />}
      </span>
      <span className="grid min-w-0">
        <span className="truncate text-[15px] font-medium">{tituloTrabajo(t)}</span>
        <span className="truncate text-[13.5px] text-ink2">
          {c.profesional.nombre} · {c.cliente.nombre}
        </span>
      </span>
      <ProgresoEtapas etapas={nombresEtapas(t)} etapa={indiceEtapa(t)} frenado={!!c.cambio_pendiente || c.pausado} />
      <span className="grid gap-0.5 text-[13.5px]">
        <Estado c={c} />
        <span className="text-ink2">Entrega {fechaCorta(c.fecha_prometida)}</span>
      </span>
    </Link>
  )
}

/** Los filtros que en pantallas anchas ya son una tarjeta con su número. */
const EN_TARJETA: FiltroCasos[] = ['urgentes', 'atrasados', 'pronto']

export function Casos() {
  const v = useVistaCasos()
  const buscador = useRef<HTMLInputElement>(null)
  const pedido = useQuery({
    queryKey: ['casos', 'abiertos'],
    queryFn: () => pedir(api.GET('/api/casos', { params: { query: { estado: 'abierto', limit: 500 } } })),
  })

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  // Con "/" se salta al buscador desde cualquier lado.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !/^(input|textarea|select)$/i.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault()
        buscador.current?.focus()
      }
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [])

  const casos = ordenar(pedido.data?.results ?? [])
  const lista = filtrar(casos, v)
  const urgentes = contarFiltro(casos, 'urgentes')
  const atrasados = contarFiltro(casos, 'atrasados')
  const pronto = contarFiltro(casos, 'pronto')
  const hayFiltro = v.filtro !== 'todos' || !!v.q
  // Tocar el número muestra esos casos; tocarlo de nuevo vuelve a todos.
  const medida = (filtro: FiltroCasos) => ({
    activo: v.filtro === filtro,
    onClick: () => vistaCasos.poner({ filtro: v.filtro === filtro ? 'todos' : filtro }),
  })

  return (
    <>
      <PedidosPorConfirmar />
      {/* En el celular, la lista va primero: sin portada ni segundo buscador (el de arriba ya busca casos). */}
      <Portada titulo="Casos" bajada="Todo lo que hay en el laboratorio y en qué etapa está cada uno." className="max-sm:hidden" />
      <section aria-label="Filtrar por estado" className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3 max-sm:hidden">
        <Kpi label="Casos activos" valor={casos.length} hint="abiertos en el laboratorio" {...medida('todos')} activo={false} />
        <Kpi label="Urgentes" valor={urgentes} tono={urgentes ? 'ba' : undefined} hint={urgentes ? 'van primero' : 'ninguno'} {...medida('urgentes')} />
        <Kpi label="Atrasados" valor={atrasados} tono={atrasados ? 'ba' : undefined} hint={atrasados ? 'pasaron su fecha' : 'ninguno'} {...medida('atrasados')} />
        <Kpi label="Vencen pronto" valor={pronto} tono={pronto ? 'wa' : undefined} hint={pronto ? 'salen en estos días' : 'ninguno'} {...medida('pronto')} />
      </section>

      <div className={cn(!v.q && 'max-sm:hidden')}>
        <label data-tono="base" className="lamina flex min-h-14 items-center gap-3 px-5 focus-within:outline-3 focus-within:outline-fo">
          <Search aria-hidden className="size-5 shrink-0 text-acT" />
          <span className="sr-only">Buscar caso</span>
          <input
            ref={buscador}
            type="search"
            value={v.q}
            onChange={(e) => vistaCasos.poner({ q: e.target.value })}
            placeholder="Buscar caso: 0417, Gómez, 46, zirconio…"
            autoComplete="off"
            className="min-h-11 w-full bg-transparent text-[18px] outline-none! placeholder:text-ink3 [&::-webkit-search-cancel-button]:hidden"
          />
          {v.q ? (
            <button type="button" aria-label="Borrar la búsqueda" onClick={() => vistaCasos.poner({ q: '' })} className="grid size-9 shrink-0 place-items-center rounded-full text-ink2 transition hover:bg-bg2">
              <X aria-hidden className="size-4" />
            </button>
          ) : (
            <kbd aria-hidden className="hidden shrink-0 rounded-md border border-ctl/60 bg-bg2/70 px-2 py-0.5 font-mono text-[12px] text-ink3 sm:block">/</kbd>
          )}
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="display m-0 text-[28px] leading-none font-bold tracking-tight sm:hidden">Casos</h1>
        <div role="group" aria-label="Filtros" className="flex flex-wrap gap-2 max-sm:order-last max-sm:w-full max-sm:gap-1.5">
          {FILTROS.map((f) => (
            <button key={f.id} type="button" aria-pressed={v.filtro === f.id} onClick={() => vistaCasos.poner({ filtro: f.id })} className={cn('chip min-h-11 rounded-full px-3.5 text-[14px] font-medium max-sm:px-3', EN_TARJETA.includes(f.id) && 'sm:hidden')}>
              {f.label}
              <span className="ml-1.5 font-mono text-[12px] opacity-75">{contarFiltro(casos, f.id)}</span>
            </button>
          ))}
        </div>
        <Segmented
          label="Cómo ver los casos"
          value={v.modo}
          onChange={(modo) => vistaCasos.poner({ modo })}
          compacto
          className="w-[250px] max-sm:w-[210px]"
          options={[
            { id: 'tarjetas', label: 'Tarjetas', icon: <LayoutGrid aria-hidden className="size-4" /> },
            { id: 'lista', label: 'Lista', icon: <Rows3 aria-hidden className="size-4" /> },
          ]}
        />
      </div>

      {pedido.error && <Aviso>{pedido.error.message}</Aviso>}
      <p role="status" className="m-0 font-mono text-[12px] tracking-[0.08em] text-ink3 uppercase max-sm:sr-only">
        {pedido.isPending ? 'Cargando…' : lista.length === casos.length ? `${lista.length} casos` : `${lista.length} de ${casos.length} casos`}
      </p>

      {pedido.isPending ? null : lista.length === 0 ? (
        <Card className="grid justify-items-center gap-3 p-10 text-center">
          <strong className="display text-[22px] font-semibold">{casos.length ? 'Ningún caso coincide' : 'Todavía no hay casos'}</strong>
          <span className="max-w-[420px] text-ink2">{casos.length ? 'Probá con otro número, doctor o pieza, o sacá el filtro.' : 'Cargá el primero desde "Nuevo caso".'}</span>
          {hayFiltro && (
            <Button variant="secondary" onClick={() => vistaCasos.poner({ filtro: 'todos', q: '' })}>
              Ver todos los casos
            </Button>
          )}
        </Card>
      ) : v.modo === 'tarjetas' ? (
        <section aria-label="Casos" className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr))]">
          {lista.map((c, i) => (
            <ConVistazo key={c.id} caso={c.id} className="grid">
              <TarjetaCaso c={c} i={i} />
            </ConVistazo>
          ))}
        </section>
      ) : (
        <section aria-label="Casos" className="lamina overflow-hidden p-0" data-tono="base">
          <div aria-hidden className={cn('hidden gap-x-5 border-b border-ln px-4 py-2.5 font-mono text-[10.5px] tracking-[0.1em] text-ink3 uppercase md:grid', COLUMNAS)}>
            <span>Caso</span>
            <span>Trabajo y odontólogo</span>
            <span>Etapa</span>
            <span>Estado</span>
          </div>
          {lista.map((c) => (
            <ConVistazo key={c.id} caso={c.id}>
              <FilaCaso c={c} />
            </ConVistazo>
          ))}
        </section>
      )}
    </>
  )
}

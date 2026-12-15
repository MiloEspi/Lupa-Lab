/**
 * Catálogo: qué hace el laboratorio, por qué etapas pasa cada trabajo y qué se revisa.
 * Todos lo leen; Administración lo edita. Cambiar una ruta no toca los casos ya creados.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { fechaCorta, fechaLocal, isoLocal } from '../lib/casos'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Field } from '../components/ui/field'
import { Aviso, Titulo } from '../ui/marco'

type Catalogo = Esquemas['Catalogo']
type Paso = Esquemas['Paso']
type Rol = Esquemas['Rol']

export function CatalogoPantalla() {
  const { data: yo } = useYo()
  const editable = puede(yo, 'gestionar_catalogo')
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: () => pedir(api.GET('/api/catalogo')) })
  const [elegida, setElegida] = useState<string | null>(null)

  if (catalogo.isPending) return <p className="text-ink3">Cargando…</p>
  if (catalogo.error) return <Aviso>{catalogo.error.message}</Aviso>
  const datos = catalogo.data
  const familia = datos.familias.find((f) => f.id === elegida) ?? datos.familias[0]

  return (
    <>
      <Titulo rotulo="Qué hace el laboratorio">Catálogo</Titulo>
      <Aviso tono="info">
        Los trabajos salen del tarifario de octubre de 2026. Las rutas de etapas, los checklists, los códigos y los plazos son un borrador
        con el flujo habitual de cada trabajo: se confirman con el laboratorio y se pueden cambiar acá.
      </Aviso>
      <div className="grid gap-x-5 lg:grid-cols-2">
        <HorariosDespacho editable={puede(yo, 'configurar_laboratorio')} />
        <Feriados editable={puede(yo, 'configurar_laboratorio')} />
        <TiposDeNota editable={puede(yo, 'configurar_laboratorio')} />
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[280px_1fr]">
        <nav aria-label="Familias" className="grid content-start gap-2">
          {datos.familias.map((f) => {
            const activa = f.id === familia?.id
            return (
              <button
                key={f.id}
                onClick={() => setElegida(f.id)}
                aria-current={activa}
                className={cn(
                  'flex min-h-14 items-center gap-3 rounded-2xl border px-3 text-left transition-colors',
                  activa ? 'border-ink bg-sf' : 'border-ln bg-sf/60 hover:bg-sf',
                )}
              >
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-xl font-mono text-[15px] font-semibold text-white"
                  style={{ background: f.color }}
                >
                  {f.letra}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{f.nombre}</span>
                  <span className="block truncate text-[12px] text-ink3">
                    {datos.items.filter((i) => i.familia === f.id).length} trabajos
                  </span>
                </span>
              </button>
            )
          })}
        </nav>
        {familia && <DetalleFamilia key={familia.id} familia={familia} datos={datos} editable={editable} />}
      </div>
    </>
  )
}

/** Los días que el laboratorio no trabaja, además de sábados y domingos (S14c). Los plazos los
 * saltean, el alta no los ofrece y al cambiarlos se recalculan los casos abiertos. Cada laboratorio
 * carga los suyos: los feriados cambian por año y cada uno decide qué hace con los puentes. */
function Feriados({ editable }: { editable: boolean }) {
  const cliente = useQueryClient()
  const datos = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const [nuevo, setNuevo] = useState('')
  const [hoy] = useState(() => isoLocal(new Date()))
  const guardar = useMutation({
    mutationFn: (feriados: string[]) => pedir(api.PUT('/api/laboratorio/despacho', { body: { horarios: datos.data?.horarios ?? [], feriados } })),
    onSuccess: (r) => {
      cliente.setQueryData(['horarios-despacho'], r)
      // Los vencimientos de los casos abiertos se recalcularon.
      for (const clave of ['casos', 'caso', 'mis-cajas', 'despacho', 'tablero']) cliente.invalidateQueries({ queryKey: [clave] })
      setNuevo('')
    },
  })
  const todos = datos.data?.feriados ?? []
  const proximos = todos.filter((f) => f >= hoy)
  const pasados = todos.length - proximos.length

  return (
    <Card className="mt-5 grid content-start gap-3 p-5">
      <h2 className="m-0 text-[19px]">Feriados</h2>
      <p className="m-0 text-[13px] text-ink3">
        Días que no se trabaja además de sábados y domingos. Los plazos de las etapas los saltean y no se promete un despacho para un feriado.
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {proximos.map((f) => (
          <li key={f} className="flex items-center gap-1 rounded-xl border border-ln bg-sf2 py-1 pr-1 pl-3 font-semibold">
            {fechaCorta(f)}
            {fechaLocal(f).getFullYear() !== fechaLocal(hoy).getFullYear() && <span className="font-normal text-ink3">/{fechaLocal(f).getFullYear()}</span>}
            {editable && (
              <Button type="button" variant="ghost" size="icon" aria-label={`Quitar el feriado del ${fechaCorta(f)}`} disabled={guardar.isPending} onClick={() => guardar.mutate(todos.filter((x) => x !== f))}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </li>
        ))}
        {proximos.length === 0 && <li className="text-ink3">Sin feriados cargados: los plazos solo saltean los fines de semana.</li>}
      </ul>
      {pasados > 0 && <p className="m-0 text-[13px] text-ink3">Y {pasados} que ya pasaron.</p>}
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1.5 text-[14px] font-semibold">
            Sumar feriado
            <input type="date" min={hoy} className="campo min-h-11 px-3" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          </label>
          <Button type="button" variant="secondary" disabled={!nuevo || guardar.isPending} onClick={() => guardar.mutate([...todos, nuevo])}>
            <Plus aria-hidden className="size-4" /> Sumar
          </Button>
        </div>
      )}
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
    </Card>
  )
}

/** Los horarios en que sale el despacho del día. En el alta se elige uno; los vencimientos de las
 * etapas se cuentan desde ahí. Los cambia Administración y no tocan los casos ya prometidos. */
function HorariosDespacho({ editable }: { editable: boolean }) {
  const cliente = useQueryClient()
  const datos = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const [editando, setEditando] = useState<string[] | null>(null)
  const [nuevo, setNuevo] = useState('')
  const guardar = useMutation({
    mutationFn: (horarios: string[]) => pedir(api.PUT('/api/laboratorio/despacho', { body: { horarios } })),
    onSuccess: (r) => {
      cliente.setQueryData(['horarios-despacho'], r)
      setEditando(null)
    },
  })
  const horarios = datos.data?.horarios ?? []
  const lista = editando ?? horarios

  return (
    <Card className="mt-5 grid gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[19px]">Horarios de despacho</h2>
        {editable && editando === null && (
          <Button variant="ghost" onClick={() => setEditando(horarios)}>
            <Pencil aria-hidden className="size-4" /> Editar horarios
          </Button>
        )}
      </div>
      <p className="m-0 text-[13px] text-ink3">
        El despacho sale todos los días hábiles en estos horarios. Al cargar un caso se elige el día y uno de ellos.
        {datos.data && ` Un caso sin horario vence a las ${datos.data.fin_de_jornada}.`}
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {lista.map((h) => (
          <li key={h} className="flex items-center gap-1 rounded-xl border border-ln bg-sf2 px-3 py-2 font-semibold">
            {h}
            {editando && (
              <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${h}`} onClick={() => setEditando(lista.filter((x) => x !== h))}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </li>
        ))}
        {lista.length === 0 && <li className="text-ink3">Sin horarios: los casos se prometen solo por día.</li>}
      </ul>
      {editando && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1.5 text-[14px] font-semibold">
            Sumar horario
            <input type="time" step={900} className="campo min-h-11 px-3" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          </label>
          <Button
            type="button"
            variant="secondary"
            disabled={!nuevo}
            onClick={() => {
              setEditando([...new Set([...lista, nuevo])].sort())
              setNuevo('')
            }}
          >
            <Plus aria-hidden className="size-4" /> Sumar
          </Button>
          <Button onClick={() => guardar.mutate(lista)} disabled={guardar.isPending}>
            Guardar horarios
          </Button>
          <Button variant="ghost" onClick={() => setEditando(null)}>
            Cancelar
          </Button>
        </div>
      )}
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
    </Card>
  )
}

/** Los tipos de nota del pizarrón del día (visita, consulta, retiro...). Son del laboratorio: cada uno
 * anota lo que anotaba en su pizarrón. Sacar un tipo no borra las notas que ya lo tenían. */
function TiposDeNota({ editable }: { editable: boolean }) {
  const cliente = useQueryClient()
  const datos = useQuery({ queryKey: ['pizarron', 'config'], queryFn: () => pedir(api.GET('/api/laboratorio/pizarron')) })
  const [editando, setEditando] = useState<string[] | null>(null)
  const [nuevo, setNuevo] = useState('')
  const guardar = useMutation({
    mutationFn: (tipos: string[]) => pedir(api.PUT('/api/laboratorio/pizarron', { body: { tipos } })),
    onSuccess: (r) => {
      cliente.setQueryData(['pizarron', 'config'], r)
      setEditando(null)
    },
  })
  const tipos = datos.data?.tipos ?? []
  const lista = editando ?? tipos
  const sumar = () => {
    const t = nuevo.trim()
    if (t && !lista.some((x) => x.toLowerCase() === t.toLowerCase())) setEditando([...lista, t])
    setNuevo('')
  }

  return (
    <Card className="mt-5 grid gap-3 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[19px]">Tipos de nota del pizarrón</h2>
        {editable && editando === null && (
          <Button variant="ghost" onClick={() => setEditando(tipos)}>
            <Pencil aria-hidden className="size-4" /> Editar tipos
          </Button>
        )}
      </div>
      <p className="m-0 text-[13px] text-ink3">Lo que se anota en el pizarrón del día: una visita, una consulta, un retiro de cajas. Cada nota elige uno de estos tipos.</p>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {lista.map((t) => (
          <li key={t} className="flex items-center gap-1 rounded-xl border border-ln bg-sf2 px-3 py-2 font-semibold">
            {t}
            {editando && (
              <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${t}`} onClick={() => setEditando(lista.filter((x) => x !== t))}>
                <Trash2 aria-hidden className="size-4" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {editando && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1.5 text-[14px] font-semibold">
            Sumar tipo
            <input
              className="campo min-h-11 px-3 font-normal"
              value={nuevo}
              maxLength={40}
              onChange={(e) => setNuevo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  sumar()
                }
              }}
            />
          </label>
          <Button type="button" variant="secondary" disabled={!nuevo.trim()} onClick={sumar}>
            <Plus aria-hidden className="size-4" /> Sumar
          </Button>
          <Button onClick={() => guardar.mutate(lista)} disabled={guardar.isPending || lista.length === 0}>
            Guardar tipos
          </Button>
          <Button variant="ghost" onClick={() => setEditando(null)}>
            Cancelar
          </Button>
        </div>
      )}
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
    </Card>
  )
}

function DetalleFamilia({ familia, datos, editable }: { familia: Esquemas['Familia']; datos: Catalogo; editable: boolean }) {
  const items = datos.items.filter((i) => i.familia === familia.id)
  const rutaIds = [...new Set(items.map((i) => i.plantilla_etapas))]
  const checklistIds = [...new Set(items.map((i) => i.plantilla_checklist).filter(Boolean))] as string[]
  return (
    <div className="grid min-w-0 content-start gap-6">
      <Card className="p-5">
        <h2 className="m-0 mb-3 text-[19px]">Trabajos y códigos</h2>
        <ul className="m-0 grid list-none gap-2 p-0">
          {items.map((i) => (
            <FilaItem key={i.id} item={i} datos={datos} editable={editable} />
          ))}
        </ul>
        {editable && <NuevoItem familia={familia} datos={datos} />}
      </Card>
      {rutaIds.map((id) => {
        const ruta = datos.plantillas_etapas.find((r) => r.id === id)
        if (!ruta) return null
        const usadaPor = datos.items
          .filter((i) => i.plantilla_etapas === id)
          .map((i) => (i.familia === familia.id ? i.nombre : `${datos.familias.find((f) => f.id === i.familia)?.nombre ?? ''} · ${i.nombre}`))
        return <EditorRuta key={id} ruta={ruta} usadaPor={usadaPor} editable={editable} />
      })}
      {checklistIds.map((id) => {
        const lista = datos.plantillas_checklist.find((c) => c.id === id)
        if (!lista) return null
        const usadoPor = datos.items
          .filter((i) => i.plantilla_checklist === id)
          .map((i) => (i.familia === familia.id ? i.nombre : `${datos.familias.find((f) => f.id === i.familia)?.nombre ?? ''} · ${i.nombre}`))
        return <EditorChecklist key={id} checklist={lista} usadoPor={usadoPor} editable={editable} />
      })}
      {items[0]?.datos_pedidos?.length ? (
        <Card className="p-5">
          <h2 className="m-0 mb-3 text-[19px]">Datos que pide el pedido</h2>
          <div className="flex flex-wrap gap-2">
            {items[0].datos_pedidos.map((d) => (
              <Badge key={d}>{d}</Badge>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  )
}

function useGuardarCatalogo<T>(fn: () => Promise<T>, alTerminar?: () => void) {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['catalogo'] })
      alTerminar?.()
    },
  })
}

function EditorRuta({ ruta, usadaPor, editable }: { ruta: Esquemas['PlantillaEtapas']; usadaPor: string[]; editable: boolean }) {
  const { data: yo } = useYo()
  const roles = yo?.roles_disponibles ?? []
  const nombreRol = (r: string) => roles.find((x) => x.valor === r)?.nombre ?? r
  const [editando, setEditando] = useState(false)
  const [pasos, setPasos] = useState<Paso[]>(ruta.pasos)
  const guardar = useGuardarCatalogo(
    () => pedir(api.PATCH('/api/catalogo/rutas/{id}', { params: { path: { id: ruta.id } }, body: { pasos } })),
    () => setEditando(false),
  )
  const cambiar = (i: number, cambio: Partial<Paso>) => setPasos((ps) => ps.map((p, j) => (j === i ? { ...p, ...cambio } : p)))
  const mover = (i: number, d: -1 | 1) =>
    setPasos((ps) => {
      const copia = [...ps]
      ;[copia[i], copia[i + d]] = [copia[i + d], copia[i]]
      return copia
    })

  return (
    <Card className="p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[19px]">Ruta de etapas</h2>
        {editable && !editando && (
          <Button variant="ghost" onClick={() => setEditando(true)}>
            <Pencil aria-hidden className="size-4" /> Editar ruta
          </Button>
        )}
      </div>
      <p className="mt-0 mb-4 text-[13px] text-ink3">
        {ruta.nombre} · se copia a cada caso nuevo
        {usadaPor.length > 0 &&
          ` · la usan: ${usadaPor.slice(0, 6).join(', ')}${usadaPor.length > 6 ? ` y ${usadaPor.length - 6} más` : ''}`}
      </p>
      <p className="mt-0 mb-4 text-[13px] text-ink3">
        Plazo total: {ruta.pasos.reduce((n, p) => n + (p.dias ?? 0), 0)} días hábiles. Cada etapa vence tantos días antes del despacho como
        llevan las que vienen después.
      </p>
      {!editando ? (
        <ol className="m-0 flex list-none flex-wrap gap-2 p-0">
          {ruta.pasos.map((p, i) => (
            <li key={i} className={cn('rounded-xl border px-3 py-2', p.en_consultorio ? 'border-wa/40 bg-waS' : 'border-ln bg-sf2')}>
              <span className="font-mono text-[12px] text-ink3">{String(i + 1).padStart(2, '0')}</span>{' '}
              <span className="font-semibold">{p.nombre}</span>
              <span className="block text-[12px] text-ink3">
                {p.en_consultorio ? 'En el consultorio' : nombreRol(p.rol)}
                {p.dias ? ` · ${p.dias} ${p.dias === 1 ? 'día' : 'días'}` : ''}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="grid gap-2">
          {pasos.map((p, i) => (
            <div key={i} className="grid items-end gap-2 rounded-xl bg-sf2 p-2 sm:grid-cols-[1fr_180px_96px_auto]">
              <Field label={`Etapa ${i + 1}`} value={p.nombre} onChange={(e) => cambiar(i, { nombre: e.target.value })} />
              <label className="grid gap-1.5 text-[14px] font-semibold">
                Quién la tiene
                <select className="campo min-h-11 px-3" value={p.rol} onChange={(e) => cambiar(i, { rol: e.target.value as Rol })}>
                  {roles.map((r) => (
                    <option key={r.valor} value={r.valor}>
                      {r.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-[14px] font-semibold">
                Días hábiles
                <input
                  type="number"
                  min={0}
                  max={30}
                  inputMode="numeric"
                  className="campo min-h-11 px-3"
                  value={p.dias ?? 0}
                  onChange={(e) => cambiar(i, { dias: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })}
                />
              </label>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="icon" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Bajar" disabled={i === pasos.length - 1} onClick={() => mover(i, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar ${p.nombre}`}
                  onClick={() => setPasos((ps) => ps.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </div>
              <label className="flex items-center gap-2 text-[13px] text-ink2 sm:col-span-4">
                <input type="checkbox" checked={!!p.en_consultorio} onChange={(e) => cambiar(i, { en_consultorio: e.target.checked })} />
                Prueba en el consultorio (el trabajo sale y vuelve)
              </label>
            </div>
          ))}
          <Button type="button" variant="secondary" className="justify-self-start" onClick={() => setPasos((ps) => [...ps, { nombre: '', rol: 'produccion', dias: 0 }])}>
            <Plus aria-hidden className="size-4" /> Sumar etapa
          </Button>
          {usadaPor.length > 1 && (
            <Aviso tono="info">
              Esta ruta la comparten {usadaPor.length} trabajos: el cambio les llega a todos. Para cambiar solo uno, editá ese trabajo y
              pedí una copia de la ruta.
            </Aviso>
          )}
          {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
          <div className="flex gap-2">
            <Button onClick={() => guardar.mutate()} disabled={guardar.isPending}>
              Guardar ruta
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPasos(ruta.pasos)
                setEditando(false)
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

type PuntoEditable = { clave: number; texto: string }

/**
 * El checklist de revisión técnica como tarjetas: se agregan, se quitan y se reordenan
 * arrastrando o con las flechas (el teclado y la pantalla táctil no arrastran bien). El
 * orden importa: es el orden en que Revisión técnica los recorre en el caso.
 */
function EditorChecklist({
  checklist,
  usadoPor,
  editable,
}: {
  checklist: Esquemas['PlantillaChecklist']
  usadoPor: string[]
  editable: boolean
}) {
  const [editando, setEditando] = useState(false)
  const [puntos, setPuntos] = useState<PuntoEditable[]>([])
  const [nuevo, setNuevo] = useState('')
  const [arrastrando, setArrastrando] = useState<number | null>(null)
  // Solo se arrastra desde la manija: si no, seleccionar texto en el campo mueve la tarjeta.
  const [agarrada, setAgarrada] = useState<number | null>(null)
  const items = puntos.map((p) => p.texto.trim()).filter(Boolean)
  const guardar = useGuardarCatalogo(
    () => pedir(api.PATCH('/api/catalogo/checklists/{id}', { params: { path: { id: checklist.id } }, body: { items } })),
    () => setEditando(false),
  )
  const abrir = () => {
    setPuntos(checklist.items.map((texto, i) => ({ clave: i, texto })))
    setNuevo('')
    setEditando(true)
  }
  const mover = (desde: number, hasta: number) =>
    setPuntos((ps) => {
      if (hasta < 0 || hasta >= ps.length || desde === hasta) return ps
      const copia = [...ps]
      const [p] = copia.splice(desde, 1)
      copia.splice(hasta, 0, p)
      return copia
    })
  const sumar = () => {
    const texto = nuevo.trim()
    if (!texto) return
    setPuntos((ps) => [...ps, { clave: Math.max(-1, ...ps.map((p) => p.clave)) + 1, texto }])
    setNuevo('')
  }
  const repetidos = new Set(items.filter((t, i) => items.indexOf(t) !== i))

  return (
    <Card className="p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-[19px]">Checklist de revisión técnica</h2>
        {editable && !editando && (
          <Button variant="ghost" onClick={abrir}>
            <Pencil aria-hidden className="size-4" /> Editar checklist
          </Button>
        )}
      </div>
      <p className="mt-0 mb-4 text-[13px] text-ink3">
        {checklist.nombre} · {checklist.items.length} {checklist.items.length === 1 ? 'punto' : 'puntos'}
        {usadoPor.length > 0 &&
          ` · lo usan: ${usadoPor.slice(0, 6).join(', ')}${usadoPor.length > 6 ? ` y ${usadoPor.length - 6} más` : ''}`}
      </p>
      {!editando ? (
        <ol className="m-0 grid list-none gap-2 p-0 xl:grid-cols-2">
          {checklist.items.map((texto, i) => (
            <li key={`${i}-${texto}`} className="ficha tono-violeta min-h-12 py-2">
              <span className="disco size-8 font-mono text-[12px]">{String(i + 1).padStart(2, '0')}</span>
              <span className="text-[15px] font-semibold">{texto}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="lamina-edicion tono-violeta grid gap-3 p-4">
          <p className="lamina-titulo m-0">¿Qué tiene que revisar quien sabe antes de aprobar el caso?</p>
          <p className="m-0 text-[13px] text-ink2">Arrastrá las tarjetas o usá las flechas para cambiar el orden.</p>
          <ol className="m-0 grid list-none gap-2 p-0">
            {puntos.map((p, i) => (
              <li
                key={p.clave}
                draggable={agarrada === p.clave}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  setArrastrando(i)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (arrastrando !== null && arrastrando !== i) {
                    mover(arrastrando, i)
                    setArrastrando(i)
                  }
                }}
                onDragEnd={() => {
                  setArrastrando(null)
                  setAgarrada(null)
                }}
                className={cn('ficha tono-violeta min-h-14 flex-wrap gap-2 py-2 pr-2', arrastrando === i && 'opacity-50')}
              >
                <span
                  aria-hidden
                  className="grid min-h-11 cursor-grab place-items-center text-ink3 active:cursor-grabbing"
                  onPointerDown={() => setAgarrada(p.clave)}
                  onPointerUp={() => setAgarrada(null)}
                >
                  <GripVertical className="size-5" />
                </span>
                <span className="disco size-8 font-mono text-[12px]">{String(i + 1).padStart(2, '0')}</span>
                <input
                  className={cn('campo min-h-11 min-w-48 flex-1 px-3', repetidos.has(p.texto.trim()) && 'border-wa')}
                  aria-label={`Punto ${i + 1}`}
                  value={p.texto}
                  maxLength={160}
                  onChange={(e) => setPuntos((ps) => ps.map((x) => (x.clave === p.clave ? { ...x, texto: e.target.value } : x)))}
                />
                <div className="ml-auto flex shrink-0">
                  <Button type="button" variant="ghost" size="icon" aria-label={`Subir ${p.texto}`} disabled={i === 0} onClick={() => mover(i, i - 1)}>
                    <ArrowUp aria-hidden className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Bajar ${p.texto}`}
                    disabled={i === puntos.length - 1}
                    onClick={() => mover(i, i + 1)}
                  >
                    <ArrowDown aria-hidden className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar ${p.texto}`}
                    onClick={() => setPuntos((ps) => ps.filter((x) => x.clave !== p.clave))}
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
            <li className="ficha tono-tinta min-h-14 flex-wrap gap-2 py-2 pr-2" data-vacia="true">
              <span className="disco-vacio size-8">
                <Plus aria-hidden className="size-4" />
              </span>
              <input
                className="campo min-h-11 min-w-48 flex-1 px-3"
                aria-label="Nuevo punto"
                placeholder="Nuevo punto, por ejemplo: Fotos con guía de color"
                value={nuevo}
                maxLength={160}
                onChange={(e) => setNuevo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    sumar()
                  }
                }}
              />
              <Button type="button" variant="secondary" disabled={!nuevo.trim()} onClick={sumar}>
                Sumar
              </Button>
            </li>
          </ol>
          {usadoPor.length > 1 && (
            <Aviso tono="info">
              Este checklist lo comparten {usadoPor.length} trabajos: el cambio les llega a todos. Los casos ya revisados no cambian.
            </Aviso>
          )}
          {repetidos.size > 0 && <Aviso tono="info">Hay puntos repetidos: revisalos antes de guardar.</Aviso>}
          {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => guardar.mutate()} disabled={guardar.isPending || items.length === 0}>
              Guardar {items.length} {items.length === 1 ? 'punto' : 'puntos'}
            </Button>
            <Button variant="ghost" onClick={() => setEditando(false)}>
              Cancelar
            </Button>
          </div>
          {items.length === 0 && <p className="m-0 text-[13px] text-ink2">El checklist necesita al menos un punto.</p>}
        </div>
      )}
    </Card>
  )
}

/** Un trabajo del catálogo: se ve con su ruta y, para Administración, se edita en el lugar. */
function FilaItem({ item, datos, editable }: { item: Esquemas['Item']; datos: Catalogo; editable: boolean }) {
  const [editando, setEditando] = useState(false)
  const ruta = datos.plantillas_etapas.find((r) => r.id === item.plantilla_etapas)
  const [nombre, setNombre] = useState(item.nombre)
  const [codigo, setCodigo] = useState(item.codigo)
  const [materiales, setMateriales] = useState((item.materiales ?? []).join(', '))
  const [dias, setDias] = useState(String(item.dias_minimos ?? 3))
  const [rutaId, setRutaId] = useState(item.plantilla_etapas)
  const [checklistId, setChecklistId] = useState(item.plantilla_checklist ?? '')
  const [activo, setActivo] = useState(item.activo ?? true)
  const parametros = { params: { path: { id: item.id } } }
  const guardar = useGuardarCatalogo(
    () =>
      pedir(
        api.PATCH('/api/catalogo/items/{id}', {
          ...parametros,
          body: {
            nombre,
            codigo,
            materiales: materiales.split(',').map((m) => m.trim()).filter(Boolean),
            dias_minimos: Number(dias),
            plantilla_etapas: rutaId,
            plantilla_checklist: checklistId || null,
            activo,
          },
        }),
      ),
    () => setEditando(false),
  )
  // Una ruta solo para este trabajo: se edita sin tocar a los demás que hoy comparten la actual.
  const copiarRuta = useGuardarCatalogo(async () => {
    const actual = datos.plantillas_etapas.find((r) => r.id === rutaId)
    if (!actual) return
    const nueva = await pedir(
      api.POST('/api/catalogo/rutas', { body: { nombre: `${actual.nombre} · ${item.nombre}`.slice(0, 80), pasos: actual.pasos } }),
    )
    await pedir(api.PATCH('/api/catalogo/items/{id}', { ...parametros, body: { plantilla_etapas: nueva.id } }))
    setRutaId(nueva.id)
  })
  const cuantosComparten = datos.items.filter((i) => i.plantilla_etapas === rutaId).length - (rutaId === item.plantilla_etapas ? 1 : 0)

  if (!editando)
    return (
      <li className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-sf2 px-3 py-2.5', !(item.activo ?? true) && 'opacity-60')}>
        <span className="font-mono text-[13px] font-semibold text-ink2">{item.codigo}</span>
        <span className="font-semibold">{item.nombre}</span>
        <span className="text-[13px] text-ink3">{item.materiales?.join(', ')}</span>
        {!(item.activo ?? true) && <Badge>Inactivo</Badge>}
        <span className="ml-auto flex items-center gap-2 text-[12px] text-ink3">
          {ruta && <span>Ruta: {ruta.nombre}</span>}
          {editable && (
            <Button variant="ghost" size="icon" aria-label={`Editar ${item.nombre}`} onClick={() => setEditando(true)}>
              <Pencil aria-hidden className="size-4" />
            </Button>
          )}
        </span>
      </li>
    )

  return (
    <li className="list-none rounded-xl border border-ln bg-sf2 p-3">
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault()
          guardar.mutate()
        }}
      >
        <Field label="Nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <Field label="Código" required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        <Field label="Materiales" hint="Separados por coma. Vacío: cualquiera." value={materiales} onChange={(e) => setMateriales(e.target.value)} />
        <Field label="Días mínimos" type="number" min={0} value={dias} onChange={(e) => setDias(e.target.value)} />
        <label className="grid content-start gap-1.5 text-[14px] font-semibold">
          Ruta de etapas
          <select className="campo min-h-11 px-3" value={rutaId} onChange={(e) => setRutaId(e.target.value)}>
            {datos.plantillas_etapas.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="grid content-start gap-1.5 text-[14px] font-semibold">
          Checklist de revisión
          <select className="campo min-h-11 px-3" value={checklistId} onChange={(e) => setChecklistId(e.target.value)}>
            <option value="">Sin checklist</option>
            {datos.plantillas_checklist.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[13px] text-ink2 sm:col-span-2">
          <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
          El laboratorio hace este trabajo
        </label>
        <div className="sm:col-span-3">
          {cuantosComparten > 0 && (
            <p className="m-0 mb-2 text-[13px] text-ink3">
              Esa ruta también la usan otros {cuantosComparten} trabajos. Si querés cambiarla solo para este, copiala primero.
            </p>
          )}
          <Button type="button" variant="secondary" disabled={copiarRuta.isPending} onClick={() => copiarRuta.mutate()}>
            Copiar la ruta solo para este trabajo
          </Button>
        </div>
        {(guardar.error || copiarRuta.error) && (
          <div className="sm:col-span-3">
            <Aviso>{(guardar.error ?? copiarRuta.error)?.message}</Aviso>
          </div>
        )}
        <div className="flex gap-2 sm:col-span-3">
          <Button type="submit" disabled={guardar.isPending}>
            Guardar trabajo
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditando(false)}>
            Cancelar
          </Button>
        </div>
      </form>
    </li>
  )
}

function NuevoItem({ familia, datos }: { familia: Esquemas['Familia']; datos: Catalogo }) {
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState('')
  const [codigo, setCodigo] = useState('')
  const [materiales, setMateriales] = useState('')
  const modelo = datos.items.find((i) => i.familia === familia.id)
  const guardar = useGuardarCatalogo(
    () =>
      pedir(
        api.POST('/api/catalogo/items', {
          body: {
            familia: familia.id,
            nombre,
            codigo,
            materiales: materiales.split(',').map((m) => m.trim()).filter(Boolean),
            datos_pedidos: modelo?.datos_pedidos ?? [],
            // Y cómo se pide: un tipo más de corona sigue siendo una corona, en una pieza.
            grupo: modelo?.grupo ?? '',
            que_es: modelo?.que_es ?? '',
            donde: modelo?.donde ?? '',
            // Un trabajo nuevo hereda la ruta y el checklist de su familia; se cambian después.
            plantilla_etapas: modelo?.plantilla_etapas ?? datos.plantillas_etapas[0].id,
            plantilla_checklist: modelo?.plantilla_checklist ?? null,
          },
        }),
      ),
    () => {
      setAbierto(false)
      setNombre('')
      setCodigo('')
      setMateriales('')
    },
  )
  if (!abierto)
    return (
      <Button variant="ghost" className="mt-3" onClick={() => setAbierto(true)}>
        <Plus aria-hidden className="size-4" /> Sumar un trabajo
      </Button>
    )
  return (
    <form
      className="mt-4 grid gap-3 rounded-xl border border-ln p-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault()
        guardar.mutate()
      }}
    >
      <Field label="Nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} />
      <Field label="Código" required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
      <Field label="Materiales" hint="Separados por coma." value={materiales} onChange={(e) => setMateriales(e.target.value)} />
      {guardar.error && <div className="sm:col-span-3"><Aviso>{guardar.error.message}</Aviso></div>}
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" disabled={guardar.isPending}>
          Guardar trabajo
        </Button>
        <Button type="button" variant="ghost" onClick={() => setAbierto(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

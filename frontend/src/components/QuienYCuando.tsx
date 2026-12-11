/**
 * Quién y cuándo de una etapa, en el detalle de la franja del proceso: todo lo de la ruta en un solo
 * lugar (antes estaba repartido entre "Plazos" y "Quién tiene cada etapa").
 *
 * Tres datos, cada uno con su dueño:
 *  - Quién la hace: el responsable (quien la tomó o a quien Supervisión se la asignó) y, si la hacen
 *    entre varios, los colaboradores. Suma colaboradores el responsable o Supervisión.
 *  - Lista para: la hora que promete el responsable. La cambia él o Supervisión.
 *  - Fecha límite: sale hacia atrás desde el despacho. La mueve solo Supervisión.
 * Cada dato es una ficha (identidad.css). Si quien mira lo puede cambiar, la ficha es el botón: se
 * toca y se abre su editor debajo. Así no hay una fila de botones que repite lo mismo que las fichas.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock, Clock3, Flag, Hand, Pencil, Plus, UserPlus, UserRound, Undo2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { diasDesde, diaTexto, fechaCorta, horaDe, isoLocal, momento, NOMBRE_ROL, type Caso } from '../lib/casos'
import { completo, cuandoLlega, paraElegir, usePlanes, useRefrescar } from '../lib/planes'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Avatar } from './Avatar'
import { TomarEtapa } from './PlanEtapas'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Herramienta } from './ui/herramienta'
import { ElegirMomento } from './ui/momento'

type Etapa = Esquemas['Etapa']
type Trabajo = Caso['trabajos'][number]
type Editor = 'tomar' | 'responsable' | 'sumar' | 'lista' | 'limite' | null
type Tono = 'azul' | 'violeta' | 'ambar' | 'rojo' | 'verde' | 'tinta'

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * "Hoy 14:00" / "Mañana 09:30" / "Jueves 17 14:00": es lo que se busca con la vista. A más de una
 * semana, corto ("Mié 25/11 09:00"), para que entre en la ficha.
 */
function diaYHora(iso: string) {
  const f = new Date(iso)
  const n = diasDesde(f)
  const dia = n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : n === -1 ? 'Ayer' : Math.abs(n) <= 6 ? mayuscula(diaTexto(f)) : mayuscula(fechaCorta(isoLocal(f)))
  return `${dia} ${horaDe(f)}`
}

/**
 * Un dato de la etapa como ficha: disco, rótulo, valor y pie. Con `onClick` es un botón que abre su
 * editor y muestra qué hace ("Cambiar", "Asignar") para que se entienda también en pantallas táctiles.
 */
export function Ficha({
  tono,
  vacia,
  disco,
  rotulo,
  valor,
  pie,
  accion,
  abierta,
  onClick,
}: {
  tono: Tono
  vacia?: boolean
  disco: ReactNode
  rotulo: ReactNode
  valor: ReactNode
  pie?: ReactNode
  accion?: string
  abierta?: boolean
  onClick?: () => void
}) {
  const cuerpo = (
    <>
      {disco}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="rotulo inline-flex flex-wrap items-center gap-1.5">{rotulo}</span>
        <span className="ficha-valor line-clamp-2">{valor}</span>
        {pie && <span className="ficha-pie">{pie}</span>}
      </span>
      {onClick && accion && (
        <span className="ficha-lapiz inline-flex items-center gap-1 text-[12.5px] font-semibold">
          <Pencil aria-hidden className="size-3.5" /> {accion}
        </span>
      )}
    </>
  )
  const clase = cn('ficha', `tono-${tono}`)
  return onClick ? (
    <button type="button" className={clase} data-vacia={vacia || undefined} aria-expanded={abierta} onClick={onClick}>
      {cuerpo}
    </button>
  ) : (
    <div className={clase} data-vacia={vacia || undefined}>
      {cuerpo}
    </div>
  )
}

type PropsQyC = { caso: Caso; t: Trabajo; e: Etapa }

/** Una instancia por etapa: al tocar otra etapa de la franja, el editor que estaba abierto se cierra. */
export function QuienYCuando(p: PropsQyC) {
  return <QuienYCuandoDeEtapa key={`${p.t.id}-${p.e.orden}`} {...p} />
}

function QuienYCuandoDeEtapa({ caso, t, e }: PropsQyC) {
  const { data: yo } = useYo()
  const mia = yo?.membresia_activa?.id
  const roles = yo?.membresia_activa?.roles ?? []
  const refrescar = useRefrescar(caso.id)
  const [editor, setEditor] = useState<Editor>(null)
  const [ahora] = useState(() => new Date())
  const ruta = { id: caso.id, trabajo: t.id, orden: e.orden }

  const soltar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/soltar', { params: { path: ruta } })),
    onSuccess: refrescar,
  })
  const sacar = useMutation({
    mutationFn: (membresia: string) =>
      pedir(api.DELETE('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/colaboradores/{membresia}', { params: { path: { ...ruta, membresia } } })),
    onSuccess: refrescar,
  })

  const hecha = e.estado === 'hecha'
  const abierto = caso.estado === 'abierto'
  const resp = e.asignada_a
  const esResp = !!resp && resp.id === mia
  const supervisa = puede(yo, 'reasignar')
  const { tomable, desde } = cuandoLlega(t.etapas, e)
  const activa = abierto && !hecha && !e.en_consultorio

  // Quién puede qué (lo mismo que decide el backend en casos/plan.py; el front solo esconde lo que no aplica).
  const puedeTomar = activa && tomable && !resp && roles.includes(e.rol) && puede(yo, 'planificar_dia')
  const puedeAsignar = activa && tomable && supervisa
  const puedeSumar = activa && !!resp && (esResp || supervisa) && puede(yo, 'sumar_colaborador')
  const puedeHora = activa && !!resp && (esResp || supervisa)
  const puedeLimite = activa && puede(yo, 'cambiar_fecha')
  const puedeSoltar = activa && !!resp && (esResp || supervisa)
  const puedeSacar = (id: string) => activa && (esResp || supervisa || id === mia)

  const vence = e.vence ? new Date(e.vence) : null
  const vencida = !hecha && !!vence && vence < ahora
  const abrir = (x: Exclude<Editor, null>) => () => setEditor(editor === x ? null : x)

  // Qué abre cada ficha. Sin responsable, "Lista para" abre lo mismo que "Quién": la hora la dice quien la toma.
  const abreQuien: Editor = puedeAsignar ? 'responsable' : puedeTomar ? 'tomar' : null
  const abreLista: Editor = puedeHora ? 'lista' : abreQuien

  const quien = hecha ? (
    <Ficha
      tono="verde"
      disco={<Avatar nombre={e.hecha_por ?? '?'} className="size-9 text-[12px]" />}
      rotulo="La hizo"
      valor={e.hecha_por ?? 'Sin dato'}
      pie={e.fin ? `Terminó ${momento(e.fin, ahora)}` : 'Hecha'}
    />
  ) : resp ? (
    <Ficha
      tono="violeta"
      disco={<Avatar nombre={resp.nombre} className="size-9 text-[12px]" />}
      rotulo="Quién la hace"
      valor={
        <>
          {resp.nombre}
          {esResp && <span className="font-sans text-[14px] font-normal text-ink2"> (vos)</span>}
        </>
      }
      pie="Responsable · promete la hora"
      accion="Cambiar"
      abierta={editor === abreQuien && !!abreQuien}
      onClick={abreQuien ? abrir(abreQuien) : undefined}
    />
  ) : e.en_consultorio ? (
    <Ficha tono="tinta" vacia disco={<span className="disco-vacio"><UserRound aria-hidden className="size-4" /></span>} rotulo="Quién la hace" valor="En el consultorio" pie="La cierra Recepción cuando vuelve" />
  ) : (
    <Ficha
      tono={tomable ? 'ambar' : 'tinta'}
      vacia
      disco={<span className="disco-vacio"><UserRound aria-hidden className="size-4" /></span>}
      rotulo="Quién la hace"
      valor="Nadie la tomó"
      pie={`La hace ${NOMBRE_ROL[e.rol] ?? e.rol}${desde ? ` · le llega ${momento(desde, ahora)}` : !tomable ? ' · se toma cuando le llegue' : ''}`}
      accion={abreQuien === 'tomar' ? 'Tomarla' : 'Asignar'}
      abierta={editor === abreQuien && !!abreQuien}
      onClick={abreQuien ? abrir(abreQuien) : undefined}
    />
  )

  const lista =
    !hecha &&
    (e.compromiso ? (
      <Ficha
        tono={e.no_llega ? 'ambar' : 'azul'}
        disco={<span className="disco"><Clock3 aria-hidden className="size-4.5" /></span>}
        rotulo="Lista para"
        valor={diaYHora(e.compromiso)}
        pie={e.no_llega ? 'No llega a la fecha límite' : `Lo prometió ${esResp ? 'vos' : (e.compromiso_por ?? resp?.nombre ?? 'quien la tiene')}`}
        accion="Cambiar"
        abierta={editor === abreLista && !!abreLista}
        onClick={abreLista ? abrir(abreLista) : undefined}
      />
    ) : (
      <Ficha
        tono="tinta"
        vacia
        disco={<span className="disco-vacio"><Clock3 aria-hidden className="size-4" /></span>}
        rotulo="Lista para"
        valor={resp ? 'Sin hora todavía' : 'La dice quien la tome'}
        accion="Poner hora"
        abierta={editor === abreLista && !!abreLista}
        onClick={abreLista ? abrir(abreLista) : undefined}
      />
    ))

  const tonoLimite: Tono = vencida ? 'rojo' : e.no_llega ? 'ambar' : 'azul'
  const limite =
    !hecha && (
      <Ficha
        tono={vence ? tonoLimite : 'tinta'}
        vacia={!vence}
        disco={vence ? <span className="disco"><Flag aria-hidden className="size-4.5" /></span> : <span className="disco-vacio"><Flag aria-hidden className="size-4" /></span>}
        rotulo={
          <>
            {vencida ? 'Venció' : 'Fecha límite'}
            {e.vence_a_mano && <Badge tone="info">a mano</Badge>}
          </>
        }
        valor={vence ? diaYHora(e.vence!) : 'Sin fecha límite'}
        pie={vence ? (vencida ? 'Está demorada' : e.dias ? `Lleva ${e.dias} ${e.dias === 1 ? 'día' : 'días'} de trabajo` : undefined) : undefined}
        accion={vence ? 'Cambiar' : 'Poner fecha'}
        abierta={editor === 'limite'}
        onClick={puedeLimite ? abrir('limite') : undefined}
      />
    )

  const hayAcciones = puedeTomar || puedeSumar || puedeSoltar

  return (
    <section aria-label={`Quién y cuándo: ${e.nombre}`} className="grid gap-3">
      <div className={cn('grid gap-2.5', hecha ? 'sm:grid-cols-2' : 'md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]')}>
        {quien}
        {lista}
        {limite}
      </div>

      {e.colaboradores.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0" aria-label="La hacen también">
          <li className="rotulo mr-1">{hecha ? 'Colaboraron' : 'Colaboran'}</li>
          {e.colaboradores.map((c) => (
            <li key={c.id} className="tono-violeta inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--tB)] bg-[var(--tS)] py-1 pr-1 pl-1.5 text-[14px] font-semibold text-[var(--tT)]">
              <Avatar nombre={c.nombre} className="size-8 text-[11px]" />
              {c.nombre}
              {c.id === mia && <span className="font-normal opacity-80">(vos)</span>}
              {puedeSacar(c.id) ? (
                <button
                  type="button"
                  aria-label={c.id === mia ? `Salirme de ${e.nombre}` : `Sacar a ${c.nombre} de ${e.nombre}`}
                  title={c.id === mia ? 'Salirme' : `Sacar a ${c.nombre}`}
                  disabled={sacar.isPending}
                  onClick={() => sacar.mutate(c.id)}
                  className="grid size-9 place-items-center rounded-full transition hover:bg-baS hover:text-ba"
                >
                  <X aria-hidden className="size-4" />
                </button>
              ) : (
                <span className="w-2" />
              )}
            </li>
          ))}
        </ul>
      )}

      {hayAcciones && editor === null && (
        <div className="flex flex-wrap items-center gap-2">
          {puedeTomar && (
            <Button onClick={abrir('tomar')}>
              <Hand aria-hidden className="size-4" /> Tomarla
            </Button>
          )}
          {puedeSumar && (
            <Herramienta tono="violeta" onClick={abrir('sumar')}>
              <UserPlus aria-hidden className="size-4" /> Sumar a alguien
            </Herramienta>
          )}
          {puedeSoltar && (
            <Button variant="ghost" disabled={soltar.isPending} onClick={() => soltar.mutate()}>
              <Undo2 aria-hidden className="size-4" /> {esResp ? 'Soltarla' : 'Dejarla libre'}
            </Button>
          )}
        </div>
      )}

      {editor === 'tomar' && <TomarEtapa caso={caso.id} trabajo={t.id} etapa={e} desde={desde} onCerrar={() => setEditor(null)} />}
      {editor === 'responsable' && <TomarEtapa caso={caso.id} trabajo={t.id} etapa={e} desde={desde} modo="responsable" onCerrar={() => setEditor(null)} />}
      {editor === 'lista' && <TomarEtapa caso={caso.id} trabajo={t.id} etapa={e} desde={desde} modo="hora" onCerrar={() => setEditor(null)} />}
      {editor === 'limite' && <CambiarLimite caso={caso} t={t} e={e} onCerrar={() => setEditor(null)} />}
      {editor === 'sumar' && resp && <SumarColaborador caso={caso} t={t} e={e} onCerrar={() => setEditor(null)} />}

      {activa && !supervisa && <p className="m-0 text-[13px] text-ink3">La hora la promete quien la tiene. El responsable y la fecha límite los cambia Supervisión.</p>}
      {soltar.error && <Aviso>{soltar.error.message}</Aviso>}
      {sacar.error && <Aviso>{sacar.error.message}</Aviso>}
    </section>
  )
}

/** Sumar a alguien que la hace junto con el responsable: un toque por persona. */
function SumarColaborador({ caso, t, e, onCerrar }: { caso: Caso; t: Trabajo; e: Etapa; onCerrar: () => void }) {
  const planes = usePlanes()
  const refrescar = useRefrescar(caso.id)
  const sumar = useMutation({
    mutationFn: (membresia: string) =>
      pedir(api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/colaboradores', { params: { path: { id: caso.id, trabajo: t.id, orden: e.orden } }, body: { membresia } })),
    onSuccess: refrescar,
  })
  const ya = new Set([e.asignada_a?.id, ...e.colaboradores.map((c) => c.id)])
  const candidatos = (planes.data?.personas ?? []).filter((p) => (p.roles.includes(e.rol) || p.roles.includes('supervision')) && !ya.has(p.membresia))
  return (
    <div className="lamina-edicion tono-violeta grid gap-3 p-3.5 sm:p-4" role="group" aria-label={`Sumar a alguien a ${e.nombre}`}>
      <strong className="lamina-titulo flex items-center gap-2">
        <UserPlus aria-hidden className="size-4.5" /> ¿Quién hace {e.nombre} con {e.asignada_a?.nombre}?
      </strong>
      <p className="m-0 -mt-1.5 text-[14px] text-ink2">
        Cualquiera de los que la hacen la puede empezar y terminar; la hora la sigue prometiendo {e.asignada_a?.nombre}. Cuenten en el comentario de la etapa qué parte hizo cada
        uno.
      </p>
      {planes.isPending ? (
        <p className="m-0 text-[14px] text-ink3">Cargando el equipo…</p>
      ) : candidatos.length === 0 ? (
        <p className="m-0 text-[14px] text-ink2">No hay nadie más que haga {e.nombre}.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {candidatos.map((p) => (
            <button
              key={p.membresia}
              type="button"
              disabled={sumar.isPending}
              onClick={() => sumar.mutate(p.membresia)}
              className="chip inline-flex min-h-11 items-center gap-2 rounded-full py-1 pr-3.5 pl-1.5 text-[15px] font-semibold"
            >
              <Avatar nombre={p.nombre} className="size-8 text-[11px]" />
              {p.nombre}
              {p.es_quien_mira && <span className="font-normal opacity-80">(vos)</span>}
              <Plus aria-hidden className="size-4 text-acT" />
            </button>
          ))}
        </div>
      )}
      {sumar.error && <Aviso>{sumar.error.message}</Aviso>}
      <div>
        <Button variant="secondary" onClick={onCerrar}>
          Listo
        </Button>
      </div>
    </div>
  )
}

function CambiarLimite({ caso, t, e, onCerrar }: { caso: Caso; t: Trabajo; e: Etapa; onCerrar: () => void }) {
  const refrescar = useRefrescar(caso.id)
  const lab = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const [valor, setValor] = useState(() => paraElegir(e.vence))
  const [ahora] = useState(() => Date.now())
  const fijar = useMutation({
    mutationFn: (vence: string | null) =>
      pedir(
        api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/vence', {
          params: { path: { id: caso.id, trabajo: t.id, orden: e.orden } },
          body: { vence: vence ? new Date(vence).toISOString() : null },
        }),
      ),
    onSuccess: (c) => {
      refrescar(c)
      onCerrar()
    },
  })
  const elegido = completo(valor) ? new Date(valor) : null
  return (
    <div className="lamina-edicion tono-azul grid gap-4 p-3.5 sm:p-4" role="group" aria-label={`Fecha límite de ${e.nombre}`}>
      <strong className="lamina-titulo flex items-center gap-2">
        <CalendarClock aria-hidden className="size-4.5" /> ¿Para cuándo tiene que estar {e.nombre}?
      </strong>
      <ElegirMomento etiqueta="Fecha límite" valor={valor} onChange={setValor} feriados={lab.data?.feriados} finDeJornada={lab.data?.fin_de_jornada?.slice(0, 5)} minimo={ahora} />
      <p className="m-0 text-[15px]">
        {elegido ? (
          <>
            Tiene que estar <strong>{momento(elegido.toISOString())}</strong>.{' '}
          </>
        ) : (
          'Elegí el día y la hora. '
        )}
        <span className="text-ink2">Queda fija: no se mueve si cambia el despacho.</span>
      </p>
      {fijar.error && <Aviso>{fijar.error.message}</Aviso>}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!elegido || valor === paraElegir(e.vence) || fijar.isPending} onClick={() => fijar.mutate(valor)}>
          {fijar.isPending ? 'Guardando…' : 'Guardar la fecha límite'}
        </Button>
        <Button variant="ghost" onClick={onCerrar}>
          Cancelar
        </Button>
        {e.vence_a_mano && (
          <Button variant="ghost" disabled={fijar.isPending} onClick={() => fijar.mutate(null)}>
            Volver a la automática
          </Button>
        )}
      </div>
    </div>
  )
}

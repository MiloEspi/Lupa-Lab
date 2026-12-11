/**
 * Quién y cuándo de una etapa, en el detalle de la franja del proceso: todo lo de la ruta en un solo
 * lugar (antes estaba repartido entre "Plazos" y "Quién tiene cada etapa").
 *
 * Tres datos, cada uno con su dueño:
 *  - Quién la hace: el responsable (quien la tomó o a quien Supervisión se la asignó) y, si la hacen
 *    entre varios, los colaboradores. Suma colaboradores el responsable o Supervisión.
 *  - Lista para: la hora que promete el responsable. La cambia él o Supervisión.
 *  - Fecha límite: sale hacia atrás desde el despacho. La mueve solo Supervisión.
 * Los botones aparecen solo si quien mira puede usarlos; abajo se dice en una línea quién decide qué.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock, Hand, Plus, Undo2, UserCog, UserPlus, UserRoundCheck, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { diasDesde, diaTexto, horaDe, momento, NOMBRE_ROL, type Caso } from '../lib/casos'
import { completo, cuandoLlega, paraElegir, usePlanes, useRefrescar } from '../lib/planes'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Avatar } from './Avatar'
import { TomarEtapa } from './PlanEtapas'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { ElegirMomento } from './ui/momento'
import { Segmented } from './ui/segmented'

type Etapa = Esquemas['Etapa']
type Trabajo = Caso['trabajos'][number]
type Editor = 'tomar' | 'responsable' | 'sumar' | 'fechas' | null
type Tono = 'normal' | 'atencion' | 'problema' | 'apagado'

const Rotulo = ({ children }: { children: ReactNode }) => <span className="font-mono text-[11.5px] font-medium tracking-[0.1em] text-ink3 uppercase">{children}</span>
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "Hoy" / "Mañana" / "Jueves 17" en grande, y debajo la hora: es lo que se busca con la vista. */
function Fecha({ iso, tono = 'normal', pie }: { iso: string; tono?: Tono; pie?: ReactNode }) {
  const f = new Date(iso)
  const n = diasDesde(f)
  const dia = n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : n === -1 ? 'Ayer' : mayuscula(diaTexto(f))
  return (
    <span className="grid gap-0.5 leading-tight">
      <strong className={cn('display text-[21px] font-bold', tono === 'atencion' && 'text-wa', tono === 'problema' && 'text-ba', tono === 'apagado' && 'text-ink2')}>
        {dia} <span className="font-semibold tabular-nums">{horaDe(f)}</span>
      </strong>
      {pie && <span className="text-[13.5px] text-ink2">{pie}</span>}
    </span>
  )
}

function Bloque({ rotulo, tono = 'normal', children }: { rotulo: ReactNode; tono?: Tono; children: ReactNode }) {
  return (
    <div
      className={cn(
        'grid content-start gap-1.5 rounded-[14px] border-l-4 bg-sf2/70 py-2.5 pr-3 pl-3',
        tono === 'normal' && 'border-ac',
        tono === 'atencion' && 'border-wa',
        tono === 'problema' && 'border-ba',
        tono === 'apagado' && 'border-ctl',
      )}
    >
      <Rotulo>{rotulo}</Rotulo>
      {children}
    </div>
  )
}

function Persona({ nombre, detalle, vos, accion }: { nombre: string; detalle: string; vos?: boolean; accion?: ReactNode }) {
  return (
    <li className="flex min-h-11 items-center gap-2.5">
      <Avatar nombre={nombre} className="size-9 text-[12px]" />
      <span className="grid min-w-0 flex-1 leading-tight">
        <strong className="truncate text-[15.5px] font-semibold">
          {nombre}
          {vos && <span className="font-normal text-ink2"> (vos)</span>}
        </strong>
        <span className="text-[13px] text-ink2">{detalle}</span>
      </span>
      {accion}
    </li>
  )
}

export function QuienYCuando({ caso, t, e }: { caso: Caso; t: Trabajo; e: Etapa }) {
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
  const tonoLimite: Tono = hecha ? 'apagado' : vencida ? 'problema' : e.no_llega ? 'atencion' : 'normal'
  const botonFechas = puedeHora && puedeLimite ? 'Cambiar fechas' : puedeHora ? 'Cambiar la hora' : 'Cambiar la fecha límite'

  const quien = (
    <Bloque rotulo={hecha ? 'La hizo' : 'Quién la hace'} tono={hecha ? 'apagado' : resp ? 'normal' : 'atencion'}>
      <ul className="m-0 grid list-none gap-1 p-0">
        {hecha ? (
          <Persona nombre={e.hecha_por ?? 'Sin dato'} detalle={e.fin ? `Terminó ${momento(e.fin, ahora)}` : 'Hecha'} vos={false} />
        ) : resp ? (
          <Persona nombre={resp.nombre} vos={esResp} detalle="Responsable · promete la hora" />
        ) : e.en_consultorio ? (
          <li className="text-[15px]">En el consultorio: la cierra Recepción cuando vuelve.</li>
        ) : (
          <li className="flex min-h-11 items-center gap-2.5">
            <span aria-hidden className="size-9 shrink-0 rounded-full border-2 border-dashed border-ctl" />
            <span className="grid leading-tight">
              <strong className="text-[15.5px] font-semibold">Nadie la tomó</strong>
              <span className="text-[13px] text-ink2">
                La hace {NOMBRE_ROL[e.rol] ?? e.rol}
                {desde ? ` · le llega ${momento(desde, ahora)}` : !tomable && !hecha ? ' · se toma cuando le llegue' : ''}
              </span>
            </span>
          </li>
        )}
        {e.colaboradores.map((c) => (
          <Persona
            key={c.id}
            nombre={c.nombre}
            vos={c.id === mia}
            detalle={hecha ? 'Colaboró' : 'Colabora'}
            accion={
              puedeSacar(c.id) && (
                <button
                  type="button"
                  aria-label={c.id === mia ? `Salirme de ${e.nombre}` : `Sacar a ${c.nombre} de ${e.nombre}`}
                  title={c.id === mia ? 'Salirme' : `Sacar a ${c.nombre}`}
                  disabled={sacar.isPending}
                  onClick={() => sacar.mutate(c.id)}
                  className="grid size-11 shrink-0 place-items-center rounded-[12px] text-ink2 transition hover:bg-baS hover:text-ba"
                >
                  <X aria-hidden className="size-5" />
                </button>
              )
            }
          />
        ))}
      </ul>
    </Bloque>
  )

  const lista = !hecha && (
    <Bloque rotulo="Lista para" tono={!e.compromiso ? 'apagado' : e.no_llega ? 'atencion' : 'normal'}>
      {e.compromiso ? (
        <Fecha
          iso={e.compromiso}
          tono={e.no_llega ? 'atencion' : 'normal'}
          pie={e.no_llega ? 'No llega a la fecha límite' : `Lo prometió ${esResp ? 'vos' : (e.compromiso_por ?? resp?.nombre ?? 'quien la tiene')}`}
        />
      ) : (
        <span className="text-[15px] text-ink2">{resp ? 'Sin hora todavía' : 'La dice quien la tome'}</span>
      )}
    </Bloque>
  )

  const limite = !hecha && (
    <Bloque
      rotulo={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {vencida ? 'Venció' : 'Fecha límite'}
          {e.vence_a_mano && <Badge tone="info">a mano</Badge>}
        </span>
      }
      tono={tonoLimite}
    >
      {vence ? (
        <Fecha iso={e.vence!} tono={tonoLimite} pie={vencida ? 'Está demorada' : e.dias ? `Lleva ${e.dias} ${e.dias === 1 ? 'día' : 'días'} de trabajo` : undefined} />
      ) : (
        <span className="text-[15px] text-ink2">Sin fecha límite</span>
      )}
    </Bloque>
  )

  const hayAcciones = puedeTomar || puedeAsignar || puedeSumar || puedeHora || puedeLimite || puedeSoltar
  const abrir = (x: Editor) => setEditor(editor === x ? null : x)

  return (
    <section aria-label={`Quién y cuándo: ${e.nombre}`} className="grid gap-3">
      <div className={cn('grid gap-2.5', hecha ? 'sm:grid-cols-2' : 'md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]')}>
        {quien}
        {lista}
        {limite}
      </div>

      {hayAcciones && editor === null && (
        <div className="flex flex-wrap items-center gap-2">
          {puedeTomar && (
            <Button onClick={() => abrir('tomar')}>
              <Hand aria-hidden className="size-4" /> Tomarla
            </Button>
          )}
          {puedeAsignar && (
            <Button variant="secondary" onClick={() => abrir('responsable')}>
              {resp ? <UserCog aria-hidden className="size-4" /> : <UserRoundCheck aria-hidden className="size-4" />}
              {resp ? 'Cambiar responsable' : 'Asignar'}
            </Button>
          )}
          {puedeSumar && (
            <Button variant="secondary" onClick={() => abrir('sumar')}>
              <UserPlus aria-hidden className="size-4" /> Sumar a alguien
            </Button>
          )}
          {(puedeHora || puedeLimite) && (
            <Button variant="secondary" onClick={() => abrir('fechas')}>
              <CalendarClock aria-hidden className="size-4" /> {botonFechas}
            </Button>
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
      {editor === 'sumar' && resp && <SumarColaborador caso={caso} t={t} e={e} onCerrar={() => setEditor(null)} />}
      {editor === 'fechas' && <CambiarFechas caso={caso} t={t} e={e} puedeHora={puedeHora} puedeLimite={puedeLimite} desde={desde} onCerrar={() => setEditor(null)} />}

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
    <div className="grid gap-3 rounded-[16px] border border-ln bg-sf2 p-3.5 sm:p-4" role="group" aria-label={`Sumar a alguien a ${e.nombre}`}>
      <strong className="flex items-center gap-2 text-[16px]">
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

/**
 * Un solo botón para las dos fechas de la etapa. Si quien mira puede cambiar las dos (Supervisión),
 * elige arriba cuál; las dos usan el mismo selector de día y hora.
 */
function CambiarFechas({
  caso,
  t,
  e,
  puedeHora,
  puedeLimite,
  desde,
  onCerrar,
}: {
  caso: Caso
  t: Trabajo
  e: Etapa
  puedeHora: boolean
  puedeLimite: boolean
  desde: string | null
  onCerrar: () => void
}) {
  const [cual, setCual] = useState<'lista' | 'limite'>(puedeHora ? 'lista' : 'limite')
  return (
    <div className="grid gap-3">
      {puedeHora && puedeLimite && (
        <Segmented<'lista' | 'limite'>
          label="Qué fecha cambiar"
          value={cual}
          onChange={setCual}
          className="max-w-md"
          options={[
            { id: 'lista', label: 'Lista para' },
            { id: 'limite', label: 'Fecha límite' },
          ]}
        />
      )}
      {cual === 'lista' ? (
        <TomarEtapa key="lista" caso={caso.id} trabajo={t.id} etapa={e} desde={desde} modo="hora" onCerrar={onCerrar} />
      ) : (
        <CambiarLimite key="limite" caso={caso} t={t} e={e} onCerrar={onCerrar} />
      )}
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
    <div className="grid gap-4 rounded-[16px] border border-ln bg-sf2 p-3.5 sm:p-4" role="group" aria-label={`Fecha límite de ${e.nombre}`}>
      <strong className="flex items-center gap-2 text-[16px]">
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

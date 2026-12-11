/**
 * Lo interno del odontólogo (S14e, docs/14 §7): la prioridad que pone Supervisión (alta, normal o baja,
 * con motivo), la nota del equipo ("siempre pide A2 y después cambia a A3") y los reclamos después de
 * entregar. Todo es del laboratorio: sale de endpoints que solo lee el equipo y nunca ve el odontólogo.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, MessageSquareWarning, NotebookPen, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir } from '../api/cliente'
import { fechaCorta, isoLocal, momento } from '../lib/casos'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'
import { Card } from './ui/card'

type Nivel = 'alta' | 'normal' | 'baja'

/** "Prioridad alta" / "Prioridad baja" al lado del código. Normal no se marca: es lo de siempre. */
export function MarcaPrioridad({ nivel, motivo, className }: { nivel?: Nivel | string | null; motivo?: string; className?: string }) {
  if (nivel !== 'alta' && nivel !== 'baja') return null
  const alta = nivel === 'alta'
  const Icono = alta ? ArrowUp : ArrowDown
  return (
    <span
      title={motivo || undefined}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 align-middle text-[12px] font-semibold',
        alta ? 'bg-acS text-acT' : 'bg-bg2 text-ink2',
        className,
      )}
    >
      <Icono aria-hidden className="size-3.5" strokeWidth={2.6} />
      Prioridad {nivel}
      {motivo && <span className="sr-only">: {motivo}</span>}
    </span>
  )
}

function useInterno(profesional: string) {
  return useQuery({
    queryKey: ['profesional-interno', profesional],
    queryFn: () => pedir(api.GET('/api/profesionales/{id}/interno', { params: { path: { id: profesional } } })),
    staleTime: 60_000,
  })
}

/** En el caso: lo que el equipo tiene que saber de este odontólogo. Si no hay nada, no ocupa lugar. */
export function NotaDelEquipo({ profesional, nombre }: { profesional: string; nombre: string }) {
  const q = useInterno(profesional)
  const d = q.data
  if (!d || (!d.nota_interna && d.prioridad === 'normal')) return null
  return (
    <section aria-label={`Lo que el equipo sabe de ${nombre}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-ficha border border-ln bg-sf px-4 py-2.5 text-[14.5px]">
      <NotebookPen aria-hidden className="size-4.5 shrink-0 text-ink2" />
      <strong className="font-semibold">{nombre}</strong>
      <MarcaPrioridad nivel={d.prioridad} motivo={d.prioridad_motivo} />
      {d.prioridad !== 'normal' && d.prioridad_motivo && <span className="text-ink2">({d.prioridad_motivo})</span>}
      {d.nota_interna && <span className="min-w-0 flex-[1_1_260px] text-ink">{d.nota_interna}</span>}
      <Link to={`/profesionales/${profesional}`} className="ml-auto inline-flex min-h-11 items-center text-[13.5px] font-medium text-acT">
        Ver perfil
      </Link>
    </section>
  )
}

const NIVELES: { valor: 'alta' | 'normal' | 'baja'; texto: string }[] = [
  { valor: 'alta', texto: 'Alta' },
  { valor: 'normal', texto: 'Normal' },
  { valor: 'baja', texto: 'Baja' },
]

/** En el perfil: la prioridad (la cambia Supervisión) y la nota interna (la escribe el equipo). */
export function EditarInterno({ profesional }: { profesional: string }) {
  const { data: yo } = useYo()
  const cliente = useQueryClient()
  const q = useInterno(profesional)
  const d = q.data
  const [nivel, setNivel] = useState<'alta' | 'normal' | 'baja' | null>(null)
  const [motivo, setMotivo] = useState<string | null>(null)
  const [nota, setNota] = useState<string | null>(null)
  const refrescar = () => {
    cliente.invalidateQueries({ queryKey: ['profesional-interno', profesional] })
    cliente.invalidateQueries({ queryKey: ['perfil-profesional', profesional] })
  }
  const guardarPrioridad = useMutation({
    mutationFn: () =>
      pedir(
        api.POST('/api/profesionales/{id}/prioridad', {
          params: { path: { id: profesional } },
          body: { prioridad: nivel ?? d!.prioridad, motivo: (motivo ?? d!.prioridad_motivo).trim() },
        }),
      ),
    onSuccess: () => (setNivel(null), setMotivo(null), refrescar()),
  })
  const guardarNota = useMutation({
    mutationFn: () => pedir(api.POST('/api/profesionales/{id}/nota-interna', { params: { path: { id: profesional } }, body: { texto: nota ?? '' } })),
    onSuccess: () => (setNota(null), refrescar()),
  })
  if (!d) return null
  const puedePrioridad = puede(yo, 'cambiar_prioridad_odontologo')
  const puedeNota = puede(yo, 'editar_nota_interna')
  const nivelVisto = nivel ?? d.prioridad
  const motivoVisto = motivo ?? d.prioridad_motivo
  const notaVista = nota ?? d.nota_interna

  return (
    <Card className="grid content-start gap-4 p-5" aria-label="Solo para el equipo">
      <div className="grid gap-0.5">
        <h2 className="m-0 text-[18px] font-semibold">Solo para el equipo</h2>
        <span className="text-[13.5px] text-ink2">El odontólogo nunca ve esto.</span>
      </div>

      <fieldset className="m-0 grid gap-2 border-0 p-0">
        <legend className="mb-1.5 text-[14px] font-semibold">Prioridad</legend>
        <p className="m-0 text-[13.5px] text-ink2">Con el mismo vencimiento, sus casos van antes (alta) o después (baja). Nunca adelanta algo que vence más tarde.</p>
        <div role="group" aria-label="Prioridad" className="flex flex-wrap gap-1.5">
          {NIVELES.map((n) => (
            <button
              key={n.valor}
              type="button"
              disabled={!puedePrioridad}
              onClick={() => setNivel(n.valor)}
              className="chip min-h-11 rounded-full px-4 text-[14px] disabled:opacity-70"
              aria-pressed={nivelVisto === n.valor}
            >
              {n.texto}
            </button>
          ))}
        </div>
        {nivelVisto !== 'normal' && (
          <label className="grid gap-1.5 text-[14px] font-semibold">
            Por qué
            <input
              value={motivoVisto}
              onChange={(e) => setMotivo(e.target.value)}
              readOnly={!puedePrioridad}
              maxLength={200}
              placeholder="Lo lee el equipo: cliente grande, cambia todo..."
              className="campo min-h-11 px-3.5 text-[15px] font-normal"
            />
          </label>
        )}
        {d.prioridad_por && (
          <span className="text-[13px] text-ink3">
            La puso {d.prioridad_por}
            {d.prioridad_desde ? ` ${momento(d.prioridad_desde)}` : ''}.
          </span>
        )}
        {!puedePrioridad && <span className="text-[13px] text-ink3">La prioridad la decide Supervisión.</span>}
        {guardarPrioridad.error && <Aviso>{guardarPrioridad.error.message}</Aviso>}
        {puedePrioridad && (nivel !== null || motivo !== null) && (
          <Button className="justify-self-start" disabled={guardarPrioridad.isPending} onClick={() => guardarPrioridad.mutate()}>
            Guardar la prioridad
          </Button>
        )}
      </fieldset>

      <div className="grid gap-2">
        <label className="grid gap-1.5 text-[14px] font-semibold">
          Nota interna
          <textarea
            value={notaVista}
            onChange={(e) => setNota(e.target.value)}
            readOnly={!puedeNota}
            maxLength={2000}
            rows={3}
            placeholder='"Siempre pide A2 y después cambia a A3", "Mandar foto antes de glasear"'
            className="campo px-3.5 py-2.5 text-[15px] font-normal"
          />
        </label>
        {d.nota_interna_por && (
          <span className="text-[13px] text-ink3">
            La escribió {d.nota_interna_por}
            {d.nota_interna_en ? ` ${momento(d.nota_interna_en)}` : ''}. Se ve en sus casos y en Revisión.
          </span>
        )}
        {guardarNota.error && <Aviso>{guardarNota.error.message}</Aviso>}
        {puedeNota && nota !== null && nota !== d.nota_interna && (
          <Button className="justify-self-start" disabled={guardarNota.isPending} onClick={() => guardarNota.mutate()}>
            Guardar la nota
          </Button>
        )}
      </div>
    </Card>
  )
}

// --- Reclamos ------------------------------------------------------------------------------------

/** En el caso: si rehace otro, de cuál viene; si está entregado, sus reclamos y el botón para registrar uno. */
export function ReclamosCaso({ caso }: { caso: { id: string; estado: string } }) {
  const { data: yo } = useYo()
  const [registrando, setRegistrando] = useState(false)
  const q = useQuery({
    queryKey: ['caso', caso.id, 'reclamos'],
    queryFn: () => pedir(api.GET('/api/casos/{id}/reclamos', { params: { path: { id: caso.id } } })),
  })
  const d = q.data
  if (!d) return null
  const entregado = caso.estado === 'entregado'
  const puedeRegistrar = puede(yo, 'registrar_reclamo')

  return (
    <>
      {d.rehace && (
        <p role="note" className="m-0 flex flex-wrap items-center gap-2 rounded-ficha border border-wa/50 bg-waS px-4 py-2.5 text-[14.5px]">
          <RotateCcw aria-hidden className="size-4.5 shrink-0 text-wa" />
          <span>
            <strong className="font-semibold">Rehace </strong>
            <Link to={`/casos/${d.rehace.caso}`} className="font-semibold">
              {d.rehace.codigo}
            </Link>
            : reclamo por {d.rehace.motivo.toLowerCase()}
            {d.rehace.detalle ? `. ${d.rehace.detalle}` : ''}
          </span>
        </p>
      )}
      {(entregado || d.reclamos.length > 0) && (
        <Card className="grid gap-3 p-5" aria-label="Reclamos">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 flex items-center gap-2 text-[18px] font-semibold">
              <MessageSquareWarning aria-hidden className="size-5 text-ink2" /> Reclamos
            </h2>
            {entregado && puedeRegistrar && !registrando && (
              <Button variant="secondary" onClick={() => setRegistrando(true)}>
                Registrar un reclamo
              </Button>
            )}
          </div>
          {d.reclamos.length === 0 && !registrando && <p className="m-0 text-[14px] text-ink2">Sin reclamos. Si el odontólogo vuelve con la pieza, registralo acá: sale en su perfil.</p>}
          {d.reclamos.length > 0 && (
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {d.reclamos.map((r) => (
                <li key={r.id} className="grid gap-0.5 rounded-[12px] border border-ln bg-sf2 px-3 py-2 text-[14px]">
                  <span>
                    <strong className="font-semibold">{r.motivo}</strong>
                    {r.detalle && <span className="text-ink2"> · {r.detalle}</span>}
                  </span>
                  <span className="text-[13px] text-ink3">
                    {r.registrado_por} · {momento(r.creado)}
                    {r.caso_rehecho && (
                      <>
                        {' · se rehace en '}
                        <Link to={`/casos/${r.caso_rehecho.id}`} className="font-semibold">
                          {r.caso_rehecho.codigo}
                        </Link>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {registrando && <NuevoReclamo casoId={caso.id} onCerrar={() => setRegistrando(false)} />}
        </Card>
      )}
    </>
  )
}

function NuevoReclamo({ casoId, onCerrar }: { casoId: string; onCerrar: () => void }) {
  const cliente = useQueryClient()
  const motivos = useQuery({ queryKey: ['motivos-de-reclamo'], queryFn: () => pedir(api.GET('/api/laboratorio/reclamos')), staleTime: 5 * 60_000 })
  const [motivo, setMotivo] = useState('')
  const [detalle, setDetalle] = useState('')
  const [rehacer, setRehacer] = useState(false)
  const [fecha, setFecha] = useState('')
  const [hoy] = useState(() => isoLocal(new Date()))
  const guardar = useMutation({
    mutationFn: () =>
      pedir(
        api.POST('/api/casos/{id}/reclamos', {
          params: { path: { id: casoId } },
          body: { motivo, detalle: detalle.trim(), rehacer, fecha_prometida: rehacer && fecha ? fecha : null },
        }),
      ),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['caso', casoId] })
      cliente.invalidateQueries({ queryKey: ['casos'] })
      onCerrar()
    },
  })
  return (
    <div className="grid gap-3 rounded-[14px] border border-ln bg-sf p-4" role="region" aria-label="Registrar un reclamo">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[14px] text-ink2">Qué pasó con la pieza entregada. Queda en el caso, en la conversación y en el perfil del odontólogo.</span>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="grid size-11 shrink-0 place-items-center rounded-[12px] text-ink2 hover:bg-bg2">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div role="group" aria-label="Motivo" className="flex flex-wrap gap-1.5">
        {(motivos.data?.motivos ?? []).map((m) => (
          <button key={m} type="button" aria-pressed={motivo === m} onClick={() => setMotivo(m)} className="chip min-h-11 rounded-full px-4 text-[14px]">
            {m}
          </button>
        ))}
      </div>
      <label className="grid gap-1.5 text-[14px] font-semibold">
        Detalle (opcional)
        <input value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={500} placeholder="Qué dijo el odontólogo" className="campo min-h-11 px-3.5 text-[15px] font-normal" />
      </label>
      <label className="flex min-h-11 items-center gap-2.5 text-[15px]">
        <input type="checkbox" checked={rehacer} onChange={(e) => setRehacer(e.target.checked)} className="size-5" />
        Hay que rehacerla: abrir un caso nuevo con la misma ficha
      </label>
      {rehacer && (
        <label className="grid gap-1.5 text-[14px] font-semibold">
          Para cuándo se promete (opcional)
          <input type="date" min={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} className="campo min-h-11 w-fit px-3.5 text-[15px] font-normal" />
          {fecha && <span className="text-[13px] font-normal text-ink2">{fechaCorta(fecha)}</span>}
        </label>
      )}
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
      <Button className="justify-self-start" disabled={!motivo || guardar.isPending} onClick={() => guardar.mutate()}>
        {rehacer ? 'Registrar y abrir el caso nuevo' : 'Registrar el reclamo'}
      </Button>
    </div>
  )
}

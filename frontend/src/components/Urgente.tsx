/**
 * Urgentes (S14e): el odontólogo pidió la pieza con prioridad (y paga un recargo) y el laboratorio
 * deja todo para hacerla primero. La cinta roja se ve igual en la caja, el caso, el Despacho, "Hoy" y
 * la tele; marcar lo hace Recepción o Supervisión y sacar la marca, solo Supervisión. Lupa Lab no
 * maneja plata (D7): "con recargo" es una constancia, el cobro es del ERP.
 */
import { useMutation } from '@tanstack/react-query'
import { Siren, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { momento, saleTexto, type Caso } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'
import { Card } from './ui/card'

/**
 * La cinta: texto y ícono además del color, siempre. `bg-ba text-bg` da contraste suficiente en los
 * cuatro temas claros y en el oscuro (donde --ba es un salmón claro y --bg es casi negro).
 */
export function CintaUrgente({ conRecargo = false, grande = false, className }: { conRecargo?: boolean; grande?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-ba font-bold tracking-wide text-bg uppercase',
        grande ? 'px-4 py-1.5 text-[18px]' : 'px-2.5 py-1 text-[12px]',
        className,
      )}
    >
      <Siren aria-hidden className={grande ? 'size-5' : 'size-3.5'} />
      Urgente
      {conRecargo && <span className="font-semibold normal-case opacity-90">· con recargo</span>}
    </span>
  )
}

const MOTIVOS = ['Viene el paciente', 'Se le rompió el provisorio', 'Cirugía programada', 'Lo pidió el odontólogo']

/** Marcar el caso como urgente: el motivo y el recargo son opcionales, pero quedan en la conversación. */
export function MarcarUrgente({ casoId, onListo, onCerrar }: { casoId: string; onListo: () => void; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [conRecargo, setConRecargo] = useState(true)
  const guardar = useMutation({
    mutationFn: () =>
      pedir(api.POST('/api/casos/{id}/urgente', { params: { path: { id: casoId } }, body: { motivo: motivo.trim(), con_recargo: conRecargo } })),
    onSuccess: onListo,
  })
  return (
    <Card tono="calido" className="entra grid gap-3 p-5" role="region" aria-label="Marcar el caso como urgente">
      <div className="flex items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 className="m-0 text-[18px] font-semibold">Marcar como urgente</h2>
          <span className="text-[14px] text-ink2">Pasa al principio de todo: de la caja de cada uno, del Despacho y de Prioridades. Se avisa en la conversación.</span>
        </div>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="grid size-11 shrink-0 place-items-center rounded-[12px] text-ink2 hover:bg-sf">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MOTIVOS.map((m) => (
          <button key={m} type="button" onClick={() => setMotivo(m)} className="chip min-h-9 rounded-full px-3 text-[13px]">
            {m}
          </button>
        ))}
      </div>
      <label className="grid gap-1.5 text-[14px] font-semibold">
        Motivo (opcional)
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Para cuándo lo necesita y por qué" className="campo min-h-11 px-3.5 text-[15px] font-normal" />
      </label>
      <label className="flex min-h-11 items-center gap-2.5 text-[15px]">
        <input type="checkbox" checked={conRecargo} onChange={(e) => setConRecargo(e.target.checked)} className="size-5" />
        Con recargo
        <span className="text-[13px] text-ink3">(queda anotado; el cobro lo hace el ERP)</span>
      </label>
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
      <Button className="justify-self-start" disabled={guardar.isPending} onClick={() => guardar.mutate()}>
        <Siren aria-hidden className="size-4" /> Marcar como urgente
      </Button>
    </Card>
  )
}

/** Arriba del caso: quién lo pidió urgente, cuándo y por qué. Supervisión puede sacar la marca. */
export function BannerUrgente({ caso, puedeQuitar, onListo }: { caso: Caso; puedeQuitar: boolean; onListo: () => void }) {
  const quitar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/urgente/quitar', { params: { path: { id: caso.id } } })),
    onSuccess: onListo,
  })
  return (
    <section role="region" aria-label="Caso urgente" className="grid gap-2 rounded-[16px] border border-ba bg-baS p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CintaUrgente conRecargo={caso.urgente_con_recargo} grande />
        {puedeQuitar && (
          <Button variant="secondary" className="min-h-11" disabled={quitar.isPending} onClick={() => quitar.mutate()}>
            Sacar la marca
          </Button>
        )}
      </div>
      <p className="m-0 text-[15px] text-ink">
        {caso.urgente_motivo ? <strong className="font-semibold">{caso.urgente_motivo}. </strong> : null}
        <span className="text-ink2">
          Lo marcó {caso.urgente_por ?? 'alguien del equipo'}
          {caso.urgente_desde ? ` ${momento(caso.urgente_desde)}` : ''}. Se hace antes que todo lo demás.
        </span>
      </p>
      {quitar.error && <Aviso>{quitar.error.message}</Aviso>}
    </section>
  )
}

type UrgenteDeHoy = Esquemas['UrgenteDeHoy']

const FRENO = { cambio: 'cambio sin leer', pausa: 'en pausa', espera: 'esperando al odontólogo' } as const

/** Dónde está un urgente y quién lo tiene, en una línea: "En Fresado, la tiene Pablo". */
function dondeEsta(u: UrgenteDeHoy) {
  const donde = u.etapa ? `En ${u.etapa}` : 'Terminado'
  const quien = u.quien ? `, la tiene ${u.quien}` : ''
  const freno = u.bloqueo ? ` · ${FRENO[u.bloqueo]}` : ''
  return `${donde}${quien}${freno}`
}

/**
 * Los urgentes de ahora, el último marcado primero. En "Hoy" son enlaces; en la tele (`tele`) no hay
 * nada que tocar y la letra es grande: es lo primero que se ve al mirar la pantalla del taller.
 */
export function ListaDeUrgentes({ filas, tele = false }: { filas: UrgenteDeHoy[]; tele?: boolean }) {
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {filas.map((u) => {
        const contenido = (
          <>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <CintaUrgente conRecargo={u.con_recargo} grande={tele} />
              <strong className={cn('font-bold', tele ? 'text-[36px] leading-tight' : 'text-[17px]')}>{u.codigo}</strong>
              <span className={cn('text-ink2', tele ? 'text-[30px]' : 'text-[15px]')}>
                {u.item} {u.pieza} · {u.profesional}
              </span>
            </span>
            <span className={cn('font-semibold text-ba', tele ? 'text-[28px]' : 'text-[14px]')}>
              {dondeEsta(u)}
              {u.fecha_prometida ? ` · ${saleTexto(u.fecha_prometida, u.hora_despacho)}` : ''}
              {u.motivo ? ` · ${u.motivo}` : ''}
            </span>
          </>
        )
        const clase = cn('grid gap-1 rounded-[16px] border-2 border-ba bg-baS text-ink no-underline', tele ? 'px-5 py-3' : 'px-3.5 py-2.5 hover:bg-baS/70')
        return (
          <li key={u.caso}>
            {tele ? (
              <div className={clase}>{contenido}</div>
            ) : (
              <Link to={`/casos/${u.caso}`} className={clase}>
                {contenido}
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}

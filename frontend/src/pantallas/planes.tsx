/**
 * Planes del equipo (S14f): qué etapa tomó cada uno para hoy y el próximo día hábil, y para cuándo
 * la tiene lista. Lo ve todo el equipo, así cada uno se organiza con lo que viene (el de Maquillaje
 * ve a qué hora sale el Fresado). Si se cumplió (a tiempo, tarde, no llegó) lo ve solo Supervisión.
 */
import { CalendarCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { type Esquemas } from '../api/cliente'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { horaDe, isoLocal, momento, NOMBRE_ROL } from '../lib/casos'
import { usePlanes } from '../lib/planes'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Persona = Esquemas['PlanDePersona']
type Item = Esquemas['ItemDePlan']

const CUMPLIMIENTO: Record<string, { texto: string; tono: 'ok' | 'neutral' | 'problema' }> = {
  a_tiempo: { texto: 'A tiempo', tono: 'ok' },
  tarde: { texto: 'Tarde', tono: 'neutral' },
  no_llego: { texto: 'No llegó', tono: 'problema' },
}

/** En qué grupo va: lo hecho hoy, lo de hoy, lo del próximo día o lo que ya pasó sin terminar. */
function grupo(i: Item, hoy: string) {
  if (i.hecha) return 'Hecho hoy'
  if (!i.para) return 'Sin hora'
  const dia = isoLocal(new Date(i.para))
  if (dia < hoy) return 'Se pasó'
  return dia === hoy ? 'Hoy' : momento(i.para).replace(/ \d{1,2}:\d\d$/, '')
}

function Renglon({ i, conCumplimiento }: { i: Item; conCumplimiento: boolean }) {
  const c = i.cumplimiento ? CUMPLIMIENTO[i.cumplimiento] : null
  return (
    <li className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2.5 py-1.5">
      <span className={cn('text-[15px] font-semibold tabular-nums', i.hecha ? 'text-ink3' : 'text-ink')}>{i.hecha ? horaDe(new Date(i.hecha)) : i.para ? horaDe(new Date(i.para)) : '—'}</span>
      <span className="grid min-w-0 leading-tight">
        <span className="truncate">
          <Link to={`/casos/${i.caso}`} className="font-semibold">
            {i.codigo}
          </Link>{' '}
          · {i.etapa}
          {i.urgente && <span className="font-semibold text-ba"> · urgente</span>}
        </span>
        <span className="truncate text-[13px] text-ink3">
          {i.item}
          {i.pieza && ` · ${i.pieza}`}
          {i.hecha ? ' · terminada' : i.iniciada ? ' · en marcha' : i.estado === 'pendiente' ? ' · todavía no le llegó' : ''}
          {i.no_llega && !i.hecha && <span className="text-wa"> · no llega al vencimiento</span>}
        </span>
      </span>
      {conCumplimiento && c ? <Badge tone={c.tono}>{c.texto}</Badge> : <span />}
    </li>
  )
}

function PlanDe({ p, conCumplimiento, hoy }: { p: Persona; conCumplimiento: boolean; hoy: string }) {
  const grupos = new Map<string, Item[]>()
  for (const i of p.items) grupos.set(grupo(i, hoy), [...(grupos.get(grupo(i, hoy)) ?? []), i])
  const orden = ['Se pasó', 'Hoy', ...[...grupos.keys()].filter((g) => !['Se pasó', 'Hoy', 'Sin hora', 'Hecho hoy'].includes(g)), 'Sin hora', 'Hecho hoy']
  return (
    <Card className={cn('grid content-start gap-2 p-4', p.es_quien_mira && 'ring-2 ring-ac/40')} aria-label={`Plan de ${p.nombre}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[17px] font-semibold">{p.es_quien_mira ? `Tu plan` : p.nombre}</h2>
        <span className="text-[13px] text-ink3">{p.roles.map((r) => NOMBRE_ROL[r] ?? r).join(' · ')}</span>
      </div>
      {conCumplimiento && p.cumplimiento && p.cumplimiento.a_tiempo + p.cumplimiento.tarde + p.cumplimiento.no_llego > 0 && (
        <p className="m-0 text-[13.5px] text-ink2">
          {p.cumplimiento.a_tiempo} a tiempo · {p.cumplimiento.tarde} tarde · {p.cumplimiento.no_llego} no llegó
        </p>
      )}
      {p.items.length === 0 ? (
        <p className="m-0 text-[14px] text-ink3">{p.es_quien_mira ? 'Todavía no tomaste etapas. Tomalas desde Mis cajas o desde el caso.' : 'Todavía no planificó.'}</p>
      ) : (
        orden
          .filter((g) => grupos.has(g))
          .map((g) => (
            <section key={g} aria-label={g}>
              <h3 className={cn('m-0 font-mono text-[11px] tracking-[0.12em] uppercase', g === 'Se pasó' ? 'text-ba' : 'text-ink3')}>{g}</h3>
              <ul className="m-0 grid list-none divide-y divide-ln p-0">
                {grupos.get(g)!.map((i) => (
                  <Renglon key={`${i.trabajo}-${i.orden}`} i={i} conCumplimiento={conCumplimiento} />
                ))}
              </ul>
            </section>
          ))
      )}
    </Card>
  )
}

export function Planes() {
  const q = usePlanes()
  const d = q.data
  const [hoy] = useState(() => isoLocal(new Date()))
  return (
    <div className="grid gap-4.5">
      <header>
        <span className="font-mono text-[11px] tracking-[0.12em] text-ink3 uppercase">Plan del día</span>
        <h1 className="m-0 flex items-center gap-2 text-[30px] leading-tight font-semibold tracking-tight">
          <CalendarCheck aria-hidden className="size-6 text-acT" /> Planes del equipo
        </h1>
        <p className="m-0 text-ink2">
          Qué etapa tomó cada uno y para cuándo la tiene lista{d ? `, hasta ${momento(d.hasta)}` : ''}. Organizá tu día con lo que viene.
          {d?.con_cumplimiento && ' Si se cumplió lo ves solo vos (Supervisión).'}
        </p>
      </header>
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!d && !q.error && <p className="m-0 text-ink3">Cargando los planes…</p>}
      {d && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] items-start gap-4">
          {d.personas.map((p) => (
            <PlanDe key={p.membresia} p={p} conCumplimiento={d.con_cumplimiento} hoy={hoy} />
          ))}
        </div>
      )}
    </div>
  )
}

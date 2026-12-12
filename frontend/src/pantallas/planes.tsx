/**
 * Planes del equipo (S14f): qué etapa tomó cada uno para hoy y el próximo día hábil, y para cuándo
 * la tiene lista. Lo ve todo el equipo, así cada uno se organiza con lo que viene (el de Maquillaje
 * ve a qué hora sale el Fresado). Si se cumplió (a tiempo, tarde, no llegó) lo ve solo Supervisión.
 * Cada etapa usa la misma tarjeta que Mis cajas (TarjetaCaja), con la hora del plan a la izquierda.
 */
import { Check } from 'lucide-react'
import { useState } from 'react'
import { type Esquemas } from '../api/cliente'
import { Avatar } from '../components/Avatar'
import { TarjetaCaja } from '../components/TarjetaCaja'
import { Card } from '../components/ui/card'
import { Rotulo } from '../components/ui/flotante'
import { CampoLuz, CodigoVivo } from '../components/ui/luz'
import { horaDe, isoLocal, momento, NOMBRE_ROL } from '../lib/casos'
import { estadoDePlan } from '../lib/para-tomar'
import { usePlanes } from '../lib/planes'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Persona = Esquemas['PlanDePersona']
type Item = Esquemas['ItemDePlan']

/** En qué grupo va: lo hecho hoy, lo de hoy, lo del próximo día o lo que ya pasó sin terminar. */
function grupo(i: Item, hoy: string, ahora: number) {
  if (i.hecha) return 'Hecho hoy'
  if (!i.para) return 'Sin hora'
  if (new Date(i.para).getTime() <= ahora) return 'Se pasó'
  const dia = isoLocal(new Date(i.para))
  return dia === hoy ? 'Hoy' : momento(i.para).replace(/ \d{1,2}:\d\d$/, '')
}

/** La hora en la agenda: rojo si se pasó, verde si está hecha, azul si viene; "—" si no tiene. */
function horaDelItem(i: Item, g: string) {
  if (i.hecha) return { texto: horaDe(new Date(i.hecha)), tono: 'tono-verde', punto: 'lleno' as const }
  if (!i.para) return { texto: '—', tono: 'tono-tinta', punto: 'vacio' as const }
  if (g === 'Se pasó') return { texto: horaDe(new Date(i.para)), tono: 'tono-rojo', punto: 'lleno' as const }
  return { texto: horaDe(new Date(i.para)), tono: 'tono-azul', punto: 'hueco' as const }
}

/** Un renglón de la agenda: la hora, el punto sobre la línea de tiempo y la tarjeta. */
function EnLaAgenda({ i, g, conCumplimiento }: { i: Item; g: string; conCumplimiento: boolean }) {
  const h = horaDelItem(i, g)
  return (
    <li className={cn('grid grid-cols-[46px_14px_minmax(0,1fr)] items-start gap-x-2', h.tono)}>
      <time dateTime={i.hecha ?? i.para ?? undefined} className={cn('display pt-3.5 text-right text-[16px] leading-none font-bold tabular-nums', h.texto === '—' ? 'text-ink3' : 'text-[var(--tT)]')}>
        {h.texto}
      </time>
      <span
        aria-hidden
        className={cn(
          'relative z-[1] mt-3.5 grid size-3.5 place-items-center rounded-full',
          h.punto === 'lleno' && 'bg-[var(--t)] shadow-[0_0_0_3px_var(--sf)]',
          h.punto === 'hueco' && 'border-2 border-[var(--t)] bg-sf shadow-[0_0_0_3px_var(--sf)]',
          h.punto === 'vacio' && 'border-2 border-dashed border-ctl bg-sf',
        )}
      >
        {i.hecha && <Check className="size-2.5 text-white" strokeWidth={3.5} />}
      </span>
      <TarjetaCaja
        como="div"
        compacta
        caso={i.caso}
        codigo={i.codigo}
        familia={i.familia}
        color={i.color_familia}
        item={i.item}
        pieza={i.pieza}
        etapa={i.etapa}
        urgente={i.urgente}
        estado={estadoDePlan(i, { conCumplimiento, pasado: g === 'Se pasó' })}
        apagada={!!i.hecha}
      />
    </li>
  )
}

function Cifra({ n, texto, tono }: { n: number; texto: string; tono: 'ok' | 'wa' | 'ba' }) {
  const color = { ok: 'text-ok', wa: 'text-wa', ba: 'text-ba' }[tono]
  return (
    <span className="grid min-w-[68px] gap-0.5 rounded-[12px] border border-ln/80 bg-sf/70 px-2.5 py-1.5">
      <span className={cn('display text-[20px] leading-none font-bold', n ? color : 'text-ink3')}>{n}</span>
      <span className="rotulo text-[9.5px]!">{texto}</span>
    </span>
  )
}

function PlanDe({ p, conCumplimiento, hoy, ahora }: { p: Persona; conCumplimiento: boolean; hoy: string; ahora: number }) {
  const grupos = new Map<string, Item[]>()
  for (const i of p.items) {
    const g = grupo(i, hoy, ahora)
    grupos.set(g, [...(grupos.get(g) ?? []), i])
  }
  const orden = ['Se pasó', 'Hoy', ...[...grupos.keys()].filter((g) => !['Se pasó', 'Hoy', 'Sin hora', 'Hecho hoy'].includes(g)), 'Sin hora', 'Hecho hoy']
  const pendientes = p.items.filter((i) => !i.hecha).length
  const c = p.cumplimiento
  return (
    <Card className={cn('grid content-start gap-3 p-4', p.es_quien_mira && 'ring-2 ring-ac/40')} aria-label={`Plan de ${p.nombre}`}>
      <div className="flex items-center gap-3">
        <Avatar nombre={p.nombre} className="size-10 text-[14px]" />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h2 className="m-0 flex items-baseline gap-2 truncate">
            <span className="display text-[20px] leading-none font-bold tracking-tight">{p.es_quien_mira ? 'Tu plan' : p.nombre}</span>
            <span className="rotulo">
              {pendientes} {pendientes === 1 ? 'etapa' : 'etapas'}
            </span>
          </h2>
          {/* Un rol y "+N": la lista completa al pasar el mouse. Seis etiquetas grises no dicen nada. */}
          <span className="flex items-center gap-1 text-[13px] text-ink2" title={p.roles.map((r) => NOMBRE_ROL[r] ?? r).join(' · ')}>
            {p.roles.length > 0 && <span className="truncate">{NOMBRE_ROL[p.roles[0]!] ?? p.roles[0]}</span>}
            {p.roles.length > 1 && (
              <span className="rotulo shrink-0 rounded-full bg-bg2 px-1.5">
                +{p.roles.length - 1}
                <span className="sr-only"> roles más: {p.roles.slice(1).map((r) => NOMBRE_ROL[r] ?? r).join(', ')}</span>
              </span>
            )}
          </span>
        </div>
      </div>
      {conCumplimiento && c && c.a_tiempo + c.tarde + c.no_llego > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Cómo viene cumpliendo">
          <Cifra n={c.a_tiempo} texto="A tiempo" tono="ok" />
          <Cifra n={c.tarde} texto="Tarde" tono="wa" />
          <Cifra n={c.no_llego} texto="No llegó" tono="ba" />
        </div>
      )}
      {p.items.length === 0 ? (
        <p className="m-0 rounded-[14px] border border-dashed border-ln px-3 py-4 text-center text-[14px] text-ink3">
          {p.es_quien_mira ? 'Todavía no tomaste etapas. Tomalas desde Mis cajas o desde el caso.' : 'Todavía no planificó.'}
        </p>
      ) : (
        orden
          .filter((g) => grupos.has(g))
          .map((g) => (
            <section key={g} aria-label={g} className="grid gap-1.5">
              <h3 className={cn('rotulo m-0 flex items-center gap-2', g === 'Se pasó' && 'text-ba!')}>
                {g}
                <span className="rounded-full bg-bg2 px-1.5">{grupos.get(g)!.length}</span>
                <span aria-hidden className="h-px flex-1 bg-ln" />
              </h3>
              {/* La línea de tiempo pasa por el centro de los puntos: 46 px de hora + 8 de espacio + 7 (medio punto). */}
              <ol className="relative m-0 grid list-none gap-2 p-0">
                <span aria-hidden className="absolute top-4 bottom-4 left-[60.5px] w-px bg-ln" />
                {grupos.get(g)!.map((i) => (
                  <EnLaAgenda key={`${i.trabajo}-${i.orden}`} i={i} g={g} conCumplimiento={conCumplimiento} />
                ))}
              </ol>
            </section>
          ))
      )}
    </Card>
  )
}

export function Planes() {
  const q = usePlanes()
  const d = q.data
  const [ahora] = useState(() => Date.now())
  const hoy = isoLocal(new Date(ahora))
  const todas = d?.personas.flatMap((p) => p.items) ?? []
  const pendientes = todas.filter((i) => !i.hecha)
  const pasadas = pendientes.filter((i) => i.para && new Date(i.para).getTime() <= ahora).length
  const hechas = todas.length - pendientes.length

  return (
    <div className="grid gap-4.5">
      <Card tono="tinte" className="relative grid gap-5 p-5 max-sm:gap-3 max-sm:p-4 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <CampoLuz />
        <div className="grid gap-3">
          <Rotulo>Plan del día · {d ? `hasta ${momento(d.hasta)}` : 'el equipo'}</Rotulo>
          <h1 className="m-0 my-1 flex leading-none">
            <CodigoVivo numero="Planes" className="text-[clamp(38px,7vw,88px)]" />
          </h1>
          <p className="m-0 max-w-[560px] text-[17px] text-ink2 max-sm:hidden">
            Qué etapa tomó cada uno y para cuándo la tiene lista. Organizá tu día con lo que viene.
            {d?.con_cumplimiento && ' Si se cumplió lo ves solo vos (Supervisión).'}
          </p>
        </div>
        {d && (
          <div className="flex flex-wrap gap-2.5 max-sm:grid max-sm:grid-cols-4 max-sm:gap-1.5">
            {[
              { n: d.personas.length, t: 'Personas' },
              { n: pendientes.length, t: 'Etapas en plan' },
              { n: pasadas, t: 'Se pasó la hora', tono: pasadas ? 'text-ba' : undefined },
              { n: hechas, t: 'Hechas hoy', tono: hechas ? 'text-ok' : undefined },
            ].map((x) => (
              <div key={x.t} className="grid min-w-[96px] content-start gap-0.5 rounded-[18px] border border-ln/80 bg-[linear-gradient(160deg,color-mix(in_srgb,var(--sf)_80%,transparent),color-mix(in_srgb,var(--sf)_40%,transparent))] px-4 max-sm:min-w-0 max-sm:rounded-[14px] max-sm:px-2.5 max-sm:py-2 py-3 shadow-[0_1px_0_rgb(255_255_255/.8)_inset] backdrop-blur">
                <span className={cn('display text-[32px] leading-none font-bold tracking-tight', x.tono ?? 'text-ink')}>{x.n}</span>
                <span className="rotulo text-[10.5px]! max-sm:tracking-normal!">{x.t}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!d && !q.error && <p className="m-0 text-ink3">Cargando los planes…</p>}
      {d && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] items-start gap-4">
          {d.personas.map((p) => (
            <PlanDe key={p.membresia} p={p} conCumplimiento={d.con_cumplimiento} hoy={hoy} ahora={ahora} />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Planes del equipo (S14f): qué etapa tomó cada uno para hoy y el próximo día hábil, y para cuándo
 * la tiene lista. Lo ve todo el equipo, así cada uno se organiza con lo que viene (el de Maquillaje
 * ve a qué hora sale el Fresado). Si se cumplió (a tiempo, tarde, sin terminar) lo ve solo Supervisión.
 * Cada etapa usa la misma tarjeta que Mis cajas (TarjetaCaja), con la hora del plan a la izquierda.
 */
import { Check } from 'lucide-react'
import { useState } from 'react'
import { type Esquemas } from '../api/cliente'
import { Avatar } from '../components/Avatar'
import { TarjetaCaja } from '../components/TarjetaCaja'
import { Card } from '../components/ui/card'
import { Kpi } from '../components/ui/kpi'
import { Portada } from '../components/Portada'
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

/**
 * Dónde está hoy el caso, solo si no es en la etapa de la tarjeta: cuando coincide, la píldora llena ya
 * lo dice y repetirlo en cada caja es ruido. Si todavía no llegó, la píldora va punteada y esto lo explica.
 */
function dondeVa(i: Item) {
  if (i.hecha || i.estado === 'en_curso' || !i.esta_en) return null
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px]">
      <span className="text-ink2">Hoy en</span>
      <span className="font-semibold text-ink">{i.esta_en}</span>
      {i.esta_con ? (
        <span className="inline-flex items-center gap-1 text-ink2">
          <Avatar nombre={i.esta_con} titulo={`La tiene ${i.esta_con}`} className="size-5" />
          {i.esta_con.split(' ')[0]}
        </span>
      ) : (
        <span className="text-ink2">· sin tomar</span>
      )}
    </span>
  )
}

/** Un renglón de la agenda: la hora, el punto sobre la línea de tiempo y la tarjeta. */
function EnLaAgenda({ i, g, conCumplimiento }: { i: Item; g: string; conCumplimiento: boolean }) {
  const h = horaDelItem(i, g)
  const donde = dondeVa(i)
  const estado = estadoDePlan(i, { conCumplimiento, pasado: g === 'Se pasó' })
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
        porLlegar={!i.hecha && i.estado === 'pendiente'}
        donde={donde}
        // "Todavía no llegó" sobra cuando ya se ve en qué etapa está el caso.
        estado={donde && estado?.tono === 'neutro' ? null : estado}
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
          <Cifra n={c.no_llego} texto="Sin terminar" tono="ba" />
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
      <Portada
        titulo="Planes del equipo"
        bajada="Qué etapa tomó cada uno y para cuándo la tiene lista."
        pie={d && `Hasta ${momento(d.hasta)}${d.con_cumplimiento ? ' · Si se cumplió lo ves solo vos (Supervisión).' : ''}`}
      />
      {d && (
        <section aria-label="Indicadores" className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
          <Kpi label="Personas" valor={d.personas.length} hint="con etapas en el plan" />
          <Kpi label="Etapas en plan" valor={pendientes.length} hint="sin hacer todavía" />
          <Kpi label="Se pasó la hora" valor={pasadas} tono={pasadas ? 'ba' : undefined} hint={pasadas ? 'siguen sin terminar' : 'ninguna'} />
          <Kpi label="Hechas hoy" valor={hechas} tono={hechas ? 'ok' : undefined} hint={hechas ? 'terminadas' : 'todavía ninguna'} />
        </section>
      )}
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

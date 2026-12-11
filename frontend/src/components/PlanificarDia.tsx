/**
 * Planificar el día en Mis cajas (S14f, segunda parte). A la izquierda, lo que se puede sumar al día:
 * lo que ya está en mi rol y no tomó nadie, lo que me llega antes de que termine el plan (con la hora
 * que dijo quien tiene la etapa anterior) y, solo para verlo venir, lo que está más lejos. A la
 * derecha, "Mi día": hoy y el próximo día hábil, por hora. Se arrastra una caja a una hora, o se toca
 * "Sumar" (en el celular arrastrar es incómodo, y así se usa también con el teclado). Arrastrar algo
 * de "Mi día" a otra hora cambia la hora. Todo pasa por tomar y soltar: no hay reglas nuevas acá.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUpRight, CalendarCheck, GripVertical, Inbox } from 'lucide-react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { fechaCorta, isoLocal, momento, otroDiaHabil } from '../lib/casos'
import { PRIMERA_HORA, usePlanes, useRefrescar } from '../lib/planes'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { MarcaFamilia } from './Avatar'
import { TomarEtapa } from './PlanEtapas'
import { Card } from './ui/card'
import { CintaUrgente } from './Urgente'
import { ConVistazo } from './VistazoCaso'

type Caja = Esquemas['Caja']
type Proxima = Esquemas['Proxima']
type ItemDePlan = Esquemas['ItemDePlan']
/** Lo que viaja al arrastrar: alcanza para tomar la etapa. */
type Arrastre = {
  caso: string
  trabajo: string
  orden: number
  etapa: string
  desde: string | null
}

const HORA = 3_600_000
const dosCifras = (n: number) => String(n).padStart(2, '0')

function leerArrastre(e: DragEvent): Arrastre | null {
  try {
    return JSON.parse(e.dataTransfer.getData('application/json')) as Arrastre
  } catch {
    return null
  }
}

export function PlanificarDia() {
  const paraTomar = useQuery({
    queryKey: ['para-tomar'],
    queryFn: () => pedir(api.GET('/api/vistas/para-tomar')),
    refetchInterval: 60_000,
  })
  const planes = usePlanes()
  const lab = useQuery({
    queryKey: ['horarios-despacho'],
    queryFn: () => pedir(api.GET('/api/laboratorio/despacho')),
  })
  const refrescar = useRefrescar()
  const [ahora] = useState(() => Date.now())
  const [sumando, setSumando] = useState<string | null>(null)
  const [encima, setEncima] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const tomar = useMutation({
    mutationFn: ({ a, para }: { a: Arrastre; para: string }) =>
      pedir(
        api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/tomar', {
          params: { path: { id: a.caso, trabajo: a.trabajo, orden: a.orden } },
          body: { para, membresia: null },
        }),
      ),
    onSuccess: () => refrescar(),
  })
  const soltar = useMutation({
    mutationFn: (i: ItemDePlan) =>
      pedir(
        api.POST('/api/casos/{id}/trabajos/{trabajo}/etapas/{orden}/soltar', {
          params: { path: { id: i.caso, trabajo: i.trabajo, orden: i.orden } },
        }),
      ),
    onSuccess: () => refrescar(),
  })

  const feriados = lab.data?.feriados ?? []
  const ultima = Number((lab.data?.fin_de_jornada ?? '18:00').slice(0, 2))
  const hoy = isoLocal(new Date(ahora))
  const manana = otroDiaHabil(hoy, 1, feriados)
  const mio = planes.data?.personas.find((p) => p.es_quien_mira)
  const items = mio?.items ?? []
  const datos = paraTomar.data

  /** Soltar una caja sobre una hora: tomarla para esa hora (o cambiarle la hora, si ya es mía). */
  const ponerEn = (a: Arrastre, dia: string, hora: number) => {
    const para = new Date(`${dia}T${dosCifras(hora)}:00:00`)
    if (para.getTime() <= Date.now()) return setAviso('Esa hora ya pasó: elegí una que venga.')
    if (a.desde && para.getTime() <= new Date(a.desde).getTime()) return setAviso(`${a.etapa} te llega ${momento(a.desde)}: soltala en una hora posterior.`)
    setAviso(null)
    tomar.mutate({ a, para: para.toISOString() })
  }

  const horasDe = (dia: string) => {
    const horas = Array.from({ length: Math.max(ultima - PRIMERA_HORA, 0) }, (_, i) => PRIMERA_HORA + i + 1)
    return dia === hoy ? horas.filter((h) => new Date(`${dia}T${dosCifras(h)}:00:00`).getTime() > ahora) : horas
  }
  const enLaHora = (dia: string, hora: number) =>
    items.filter((i) => !i.hecha && i.para && isoLocal(new Date(i.para)) === dia && Math.ceil((new Date(i.para).getTime() - new Date(`${dia}T00:00:00`).getTime()) / HORA) === hora)
  const pasadas = items.filter((i) => !i.hecha && i.para && new Date(i.para).getTime() <= ahora)
  const sinHora = items.filter((i) => !i.hecha && !i.para)
  const hechas = items.filter((i) => i.hecha)
  const error = aviso ?? tomar.error?.message ?? soltar.error?.message

  const arrastrable = (a: Arrastre) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData('application/json', JSON.stringify(a))
      e.dataTransfer.effectAllowed = 'move'
    },
  })

  const hora = (dia: string, hora: number) => {
    const clave = `${dia}-${hora}`
    const aca = enLaHora(dia, hora)
    return (
      <li
        key={clave}
        onDragOver={(e) => {
          e.preventDefault()
          setEncima(clave)
        }}
        onDragLeave={() => setEncima((x) => (x === clave ? null : x))}
        onDrop={(e) => {
          e.preventDefault()
          setEncima(null)
          const a = leerArrastre(e)
          if (a) ponerEn(a, dia, hora)
        }}
        className={cn(
          'grid min-h-11 grid-cols-[76px_1fr] items-start gap-2 rounded-[12px] border border-dashed px-2.5 py-1.5 transition-colors',
          encima === clave ? 'border-ac bg-acS' : aca.length ? 'border-ln bg-sf' : 'border-ln/70',
        )}
      >
        <span className="pt-1.5 text-[13px] whitespace-nowrap text-ink3 tabular-nums">hasta {dosCifras(hora)}:00</span>
        <span className="grid gap-1">
          {aca.map((i) => (
            <ItemMio key={`${i.trabajo}-${i.orden}`} i={i} onSoltar={() => soltar.mutate(i)} arrastre={arrastrable({ ...i, desde: null })} />
          ))}
        </span>
      </li>
    )
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card className="grid gap-3 p-4" aria-labelledby="para-tomar-titulo">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="para-tomar-titulo" className="m-0 flex items-center gap-2 text-[19px] font-semibold">
            <Inbox aria-hidden className="size-5" /> Para tomar
          </h2>
          <span className="text-[13px] text-ink3">Arrastrá a una hora o tocá Sumar</span>
        </div>
        {paraTomar.error && <Aviso>{paraTomar.error.message}</Aviso>}
        <Grupo titulo="Ya la podés hacer" vacio="Nada libre en tu etapa ahora.">
          {datos?.ya.map((c) => (
            <Fila
              key={`${c.trabajo}-${c.orden}`}
              f={c}
              detalle={c.vence ? `vence ${momento(c.vence)}` : fechaCorta(c.fecha_prometida)}
              alerta={c.demorada ? 'Demorada' : c.bloqueo === 'cambio' ? 'Cambio sin leer' : null}
              arrastre={arrastrable({ ...c, desde: null })}
              abierta={sumando === `${c.trabajo}-${c.orden}`}
              onSumar={() => setSumando(`${c.trabajo}-${c.orden}`)}
              onCerrar={() => setSumando(null)}
            />
          ))}
        </Grupo>
        <Grupo titulo="Te llega antes de que termine el plan" vacio="Nadie dijo todavía a qué hora te pasa algo.">
          {datos?.llega.map((f) => (
            <Fila
              key={`${f.trabajo}-${f.orden}`}
              f={f}
              detalle={`te llega ${momento(f.desde)}${f.de ? ` de ${f.de}` : ''} (${f.anterior})`}
              arrastre={arrastrable({ ...f, desde: f.desde })}
              abierta={sumando === `${f.trabajo}-${f.orden}`}
              onSumar={() => setSumando(`${f.trabajo}-${f.orden}`)}
              onCerrar={() => setSumando(null)}
              desde={f.desde}
            />
          ))}
        </Grupo>
        {datos && datos.lejos.length > 0 && (
          <Grupo titulo="Más adelante (todavía no se toma)">
            {datos.lejos.map((f) => (
              <li key={`${f.trabajo}-${f.orden}`}>
                <ConVistazo caso={f.caso} className="flex min-h-11 items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-ink3 hover:bg-sf2">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: f.color_familia }} />
                  <span className="grid min-w-0 flex-1 leading-snug">
                    <span className="text-[14px]">
                      {f.codigo} · {f.etapa}
                    </span>
                    <span className="truncate text-[13px]">
                      {f.esta_en ? `Está en ${f.esta_en}` : 'Sin empezar'}
                      {f.vence && ` · vence ${momento(f.vence)}`}
                    </span>
                  </span>
                  <Link to={`/casos/${f.caso}`} className="text-ink3 hover:text-acT" aria-label={`Ver ${f.codigo}`}>
                    <ArrowUpRight aria-hidden className="size-4" />
                  </Link>
                </ConVistazo>
              </li>
            ))}
          </Grupo>
        )}
      </Card>

      <Card className="grid gap-3 p-4" aria-labelledby="mi-dia-titulo">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="mi-dia-titulo" className="m-0 flex items-center gap-2 text-[19px] font-semibold">
            <CalendarCheck aria-hidden className="size-5" /> Mi día
          </h2>
          <Link to="/planes" className="text-[14px] font-medium text-acT">
            Planes del equipo
          </Link>
        </div>
        {error && <Aviso>{error}</Aviso>}
        {pasadas.length > 0 && (
          <Grupo titulo="Se pasó la hora">
            {pasadas.map((i) => (
              <ItemMio key={`${i.trabajo}-${i.orden}`} i={i} onSoltar={() => soltar.mutate(i)} arrastre={arrastrable({ ...i, desde: null })} tarde />
            ))}
          </Grupo>
        )}
        {sinHora.length > 0 && (
          <Grupo titulo="En mano, sin hora">
            {sinHora.map((i) => (
              <ItemMio key={`${i.trabajo}-${i.orden}`} i={i} onSoltar={() => soltar.mutate(i)} arrastre={arrastrable({ ...i, desde: null })} />
            ))}
          </Grupo>
        )}
        {horasDe(hoy).length > 0 && <Grupo titulo="Hoy">{horasDe(hoy).map((h) => hora(hoy, h))}</Grupo>}
        <Grupo titulo={manana === isoLocal(new Date(ahora + 24 * HORA)) ? 'Mañana' : fechaCorta(manana)}>{horasDe(manana).map((h) => hora(manana, h))}</Grupo>
        {hechas.length > 0 && (
          <Grupo titulo="Hecho hoy">
            {hechas.map((i) => (
              <li key={`${i.trabajo}-${i.orden}`} className="flex min-h-9 items-center gap-2 px-2.5 text-[14px] text-ink3">
                {i.codigo} · {i.etapa}
                <span className="ml-auto tabular-nums">{i.hecha && momento(i.hecha)}</span>
              </li>
            ))}
          </Grupo>
        )}
      </Card>
    </div>
  )
}

function Grupo({ titulo, vacio, children }: { titulo: string; vacio?: string; children?: ReactNode }) {
  const nada = Array.isArray(children) ? children.length === 0 : !children
  return (
    <section className="grid gap-1.5">
      <h3 className="m-0 font-mono text-[12px] tracking-wider text-ink3 uppercase">{titulo}</h3>
      {nada && vacio ? <p className="m-0 text-[14px] text-ink3">{vacio}</p> : <ul className="m-0 grid list-none gap-1.5 p-0">{children}</ul>}
    </section>
  )
}

type PropsFila = {
  f: Caja | Proxima
  detalle: string
  alerta?: string | null
  arrastre: object
  abierta: boolean
  onSumar: () => void
  onCerrar: () => void
  desde?: string | null
}

/** Una caja para tomar: se arrastra o se suma con el botón (que abre el mismo "¿para cuándo?" del caso). */
function Fila({ f, detalle, alerta, arrastre, abierta, onSumar, onCerrar, desde }: PropsFila) {
  return (
    <li
      className={cn('grid overflow-hidden rounded-[14px] border border-l-[5px]', f.urgente ? 'border-2 border-l-[5px] border-ba bg-baS' : 'border-ln bg-sf')}
      style={{ borderLeftColor: f.color_familia }}
    >
      {f.urgente && (
        <div className="border-b border-ba px-2.5 py-1">
          <CintaUrgente />
        </div>
      )}
      <ConVistazo caso={f.caso}>
        <div {...arrastre} className="flex min-h-14 cursor-grab items-center gap-2 px-2 py-1.5 active:cursor-grabbing">
          <GripVertical aria-hidden className="size-4 shrink-0 text-ink3" />
          <MarcaFamilia codigo={f.codigo} color={f.color_familia} familia={f.familia} />
          <span className="grid min-w-0 flex-1 leading-snug">
            <strong className="text-[15px] font-semibold">
              {f.codigo} · {f.etapa}
            </strong>
            <span className="truncate text-[13px] text-ink2">
              {f.item}
              {f.pieza && ` · ${f.pieza}`} · {detalle}
            </span>
            {alerta && <span className="text-[13px] font-semibold text-ba">{alerta}</span>}
          </span>
          <Link to={`/casos/${f.caso}`} className="grid size-11 place-items-center rounded-[10px] text-ink3 hover:bg-sf2 hover:text-acT" aria-label={`Ver ${f.codigo}`}>
            <ArrowUpRight aria-hidden className="size-4" />
          </Link>
          {!abierta && (
            <button type="button" onClick={onSumar} className="min-h-11 rounded-[12px] border border-ctl bg-sf px-3 text-[14px] font-semibold text-acT hover:bg-acS">
              Sumar
            </button>
          )}
        </div>
      </ConVistazo>
      {abierta && (
        <div className="border-t border-ln p-2">
          <TomarEtapa
            caso={f.caso}
            trabajo={f.trabajo}
            etapa={{
              orden: f.orden,
              nombre: f.etapa,
              vence: f.vence,
              compromiso: null,
            }}
            desde={desde}
            onCerrar={onCerrar}
          />
        </div>
      )}
    </li>
  )
}

/** Algo de mi día: se arrastra a otra hora para cambiarla, o se suelta. */
function ItemMio({ i, onSoltar, arrastre, tarde }: { i: ItemDePlan; onSoltar: () => void; arrastre: object; tarde?: boolean }) {
  return (
    <ConVistazo caso={i.caso}>
      <div
        {...arrastre}
        className={cn(
          'flex min-h-11 cursor-grab items-center gap-2 rounded-[10px] border border-l-[5px] px-2 py-1 text-[14px]',
          i.urgente ? 'border-ba bg-baS' : 'border-ln bg-sf2',
        )}
        style={{ borderLeftColor: i.color_familia }}
      >
        <GripVertical aria-hidden className="size-4 shrink-0 text-ink3" />
        <span className="grid min-w-0 flex-1 leading-snug">
          <Link to={`/casos/${i.caso}`} className="font-semibold text-ink no-underline hover:text-acT">
            {i.codigo} · {i.etapa}
          </Link>
          <span className={cn('truncate text-[13px]', tarde || i.no_llega ? 'font-medium text-wa' : 'text-ink3')}>
            {i.para ? `lista para ${momento(i.para)}` : 'sin hora'}
            {i.iniciada ? ' · en marcha' : i.estado === 'pendiente' ? ' · todavía no te llegó' : ''}
            {i.no_llega && ' · no llega al vencimiento'}
          </span>
        </span>
        <button type="button" onClick={onSoltar} className="min-h-9 rounded-[10px] px-2 text-[13px] font-medium text-acT hover:bg-acS">
          Soltar
        </button>
      </div>
    </ConVistazo>
  )
}

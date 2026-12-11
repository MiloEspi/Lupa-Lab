/**
 * Planificar el día en Mis cajas (S14f, segunda parte). A la izquierda, lo que se puede sumar al día:
 * lo que ya está en mi rol y no tomó nadie, lo que me llega antes de que termine el plan (con la hora
 * que dijo quien tiene la etapa anterior) y, solo para verlo venir, lo que está más lejos. A la
 * derecha, "Mi día": hoy y el próximo día hábil, por hora. Se arrastra una caja a una hora, o se toca
 * "Sumar" (en el celular arrastrar es incómodo, y así se usa también con el teclado). Arrastrar algo
 * de "Mi día" a otra hora cambia la hora. Todo pasa por tomar y soltar: no hay reglas nuevas acá.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarCheck, Inbox } from 'lucide-react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { fechaCorta, horaDe, isoLocal, momento, otroDiaHabil } from '../lib/casos'
import { agrupar, agruparVisible, apuroDe, estadoDePlan, useFiltroParaTomar } from '../lib/para-tomar'
import { PRIMERA_HORA, usePlanes, useRefrescar } from '../lib/planes'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { FiltrosParaTomar } from './FiltrosParaTomar'
import { TomarEtapa } from './PlanEtapas'
import { Card } from './ui/card'
import { TarjetaCaja } from './TarjetaCaja'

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
  const [filtro, setFiltro] = useFiltroParaTomar()
  const pasa = (f: { etapa: string; familia: string }) => (!filtro.etapa || f.etapa === filtro.etapa) && (!filtro.tipo || f.familia === filtro.tipo)
  const ya = (datos?.ya ?? []).filter(pasa)
  const llega = (datos?.llega ?? []).filter(pasa)
  const lejos = (datos?.lejos ?? []).filter(pasa)
  const hayFiltro = !!filtro.etapa || !!filtro.tipo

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
      <Card className="grid content-start gap-3 p-4" aria-labelledby="para-tomar-titulo">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="para-tomar-titulo" className="m-0 flex items-center gap-2 text-[19px] font-semibold">
            <Inbox aria-hidden className="size-5 text-acT" /> Para tomar
          </h2>
          <span className="text-[13px] text-ink3">Arrastrá a una hora o tocá Sumar</span>
        </div>
        {paraTomar.error && <Aviso>{paraTomar.error.message}</Aviso>}
        {datos && (
          <FiltrosParaTomar
            todas={[...datos.ya, ...datos.llega, ...datos.lejos]}
            filtro={filtro}
            onFiltro={setFiltro}
          />
        )}
        <Grupo titulo={`Ya la podés hacer${ya.length ? ` · ${ya.length}` : ''}`} vacio={hayFiltro ? 'Nada con este filtro.' : 'Nada libre en tu etapa ahora.'}>
          {agrupar(ya, filtro.agrupar, ahora).map((g) => (
            <SubGrupo key={g.clave} titulo={g.titulo} color={g.color} cuantas={g.cajas.length} mostrar={agruparVisible(ya, filtro.agrupar)}>
              {g.cajas.map((c) => {
                const clave = `${c.trabajo}-${c.orden}`
                return (
                  <TarjetaCaja
                    key={clave}
                    caso={c.caso}
                    codigo={c.codigo}
                    familia={c.familia}
                    color={c.color_familia}
                    item={c.item}
                    material={c.material}
                    pieza={c.pieza}
                    etapa={c.etapa}
                    sinEtapa={filtro.agrupar === 'etapa' || !!filtro.etapa}
                    urgente={c.urgente}
                    cuando={c.vence ? `vence ${momento(c.vence)}` : `sale ${fechaCorta(c.fecha_prometida)}`}
                    apuro={c.demorada ? 'vencida' : apuroDe(c.vence ?? c.fecha_prometida, ahora)}
                    marcas={[c.demorada && ({ texto: 'Demorada', tono: 'ba' } as const), c.bloqueo === 'cambio' && ({ texto: 'Cambio sin leer', tono: 'wa' } as const)].filter((x) => !!x)}
                    arrastre={arrastrable({ ...c, desde: null })}
                    accion={sumando !== clave && <BotonSumar onClick={() => setSumando(clave)} />}
                    debajo={sumando === clave && <TomarEtapa caso={c.caso} trabajo={c.trabajo} etapa={{ orden: c.orden, nombre: c.etapa, vence: c.vence, compromiso: null }} onCerrar={() => setSumando(null)} />}
                  />
                )
              })}
            </SubGrupo>
          ))}
        </Grupo>
        <Grupo titulo={`Te llega de la etapa anterior${llega.length ? ` · ${llega.length}` : ''}`} vacio={hayFiltro ? 'Nada con este filtro.' : 'Nadie dijo todavía a qué hora te pasa algo.'}>
          {llega.map((f) => {
            const clave = `${f.trabajo}-${f.orden}`
            return (
              <TarjetaCaja
                key={clave}
                caso={f.caso}
                codigo={f.codigo}
                familia={f.familia}
                color={f.color_familia}
                item={f.item}
                pieza={f.pieza}
                etapa={f.etapa}
                sinEtapa={!!filtro.etapa}
                urgente={f.urgente}
                viene={f.anterior ? `viene de ${f.anterior}` : null}
                cuando={`te llega ${momento(f.desde)}${f.de ? ` de ${f.de}` : ''}`}
                apuro={apuroDe(f.vence, ahora) === 'vencida' ? 'vencida' : 'normal'}
                arrastre={arrastrable({ ...f, desde: f.desde })}
                accion={sumando !== clave && <BotonSumar onClick={() => setSumando(clave)} />}
                debajo={sumando === clave && <TomarEtapa caso={f.caso} trabajo={f.trabajo} etapa={{ orden: f.orden, nombre: f.etapa, vence: f.vence, compromiso: null }} desde={f.desde} onCerrar={() => setSumando(null)} />}
              />
            )
          })}
        </Grupo>
        {lejos.length > 0 && (
          <Grupo titulo={`Más adelante · todavía no se toma · ${lejos.length}`}>
            {lejos.map((f) => (
              <TarjetaCaja
                key={`${f.trabajo}-${f.orden}`}
                caso={f.caso}
                codigo={f.codigo}
                familia={f.familia}
                color={f.color_familia}
                item={f.item}
                pieza={f.pieza}
                etapa={f.etapa}
                sinEtapa={!!filtro.etapa}
                urgente={f.urgente}
                viene={f.esta_en ? `está en ${f.esta_en}` : null}
                cuando={f.vence ? `vence ${momento(f.vence)}` : 'sin empezar'}
                apuro={apuroDe(f.vence, ahora)}
                apagada
              />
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

function BotonSumar({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="boton-tono tono-azul min-h-11 rounded-[12px] border px-3.5 text-[14px] font-semibold transition hover:-translate-y-0.5">
      Sumar
    </button>
  )
}

/** Título chico dentro de un grupo ("Fresado · 4"), con el color del tipo cuando se agrupa por tipo. */
function SubGrupo({ titulo, color, cuantas, mostrar, children }: { titulo: string; color?: string; cuantas: number; mostrar: boolean; children: ReactNode }) {
  if (!mostrar) return <>{children}</>
  return (
    <li className="grid gap-1.5">
      <span className="mt-1 flex items-center gap-2 text-[15px] font-bold text-ink [font-family:var(--font-display)]">
        {color && <span aria-hidden className="size-2.5 rounded-full" style={{ background: color }} />}
        {titulo}
        <span className="rotulo rounded-full bg-bg2 px-2">{cuantas}</span>
        <span aria-hidden className="h-px flex-1 bg-ln" />
      </span>
      <ul className="m-0 grid list-none gap-1.5 p-0">{children}</ul>
    </li>
  )
}

/** Algo de mi día: la misma tarjeta que en Para tomar, compacta. Se arrastra a otra hora para cambiarla, o se suelta. */
function ItemMio({ i, onSoltar, arrastre, tarde }: { i: ItemDePlan; onSoltar: () => void; arrastre: object; tarde?: boolean }) {
  return (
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
      cuando={tarde && i.para ? `era para ${horaDe(new Date(i.para))}` : !i.para ? 'sin hora' : undefined}
      apuro={tarde ? 'vencida' : undefined}
      estado={estadoDePlan(i, { pasado: !!tarde })}
      arrastre={arrastre}
      accion={
        <button type="button" onClick={onSoltar} className="min-h-11 rounded-[12px] px-2.5 text-[13px] font-medium text-ink2 hover:bg-sf hover:text-acT">
          Soltar
        </button>
      }
    />
  )
}

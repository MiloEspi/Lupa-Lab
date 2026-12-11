/**
 * "Mis cajas de hoy" (S14): las cajas cuya etapa en curso le toca a quien está mirando, lo urgente
 * primero. Sale de `/api/vistas/mis-cajas`; el orden y qué frena a cada caja lo decide el backend.
 * Es una lista corta para el celular: tocar una caja abre la pantalla de producción de esa caja.
 * Cada caja dice a qué hora la termina quien la tiene, o deja elegirla ("¿Para cuándo?", S14c).
 * Abajo, "Viene en camino": lo que está en la etapa anterior a la mía, cuándo llega (la hora que
 * dijo quien la tiene o, si no dijo, el vencimiento), así el de Fresado sabe qué le llega del
 * Diseño y a qué hora.
 */
import { useQuery } from '@tanstack/react-query'
import { CheckCheck, Clock3, Pencil, Truck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { fechaCorta, momento } from '../lib/casos'
import { apuroDe } from '../lib/para-tomar'
import { useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { ElegirHora } from './ElegirHora'
import { ListaDeNotas } from './Pizarron'
import { TarjetaCaja, type Marca } from './TarjetaCaja'
import { Card } from './ui/card'
import { CintaUrgente } from './Urgente'

type Caja = Esquemas['Caja']
type EnCamino = Esquemas['EnCamino']
type Terminada = Esquemas['Terminada']

const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Los avisos de la caja, con el tono de la identidad: lo que frena va antes que lo atrasado, y eso
 * antes que el resto. Cortos: el celular no da para más y la tarjeta ya cuenta el resto.
 */
function marcas(c: Caja): Marca[] {
  const m: Marca[] = []
  if (c.bloqueo === 'cambio') m.push({ texto: 'Cambio', tono: 'wa' })
  if (c.bloqueo === 'pausa') m.push({ texto: 'Pausa', tono: 'neutro' })
  if (c.bloqueo === 'espera') m.push({ texto: 'Espera', tono: 'neutro' })
  if (c.demorada) m.push({ texto: 'Demorada', tono: 'ba' })
  else if (c.atrasado) m.push({ texto: 'Atrasado', tono: 'ba' })
  if (c.iniciada) m.push({ texto: 'En mano', tono: 'in' })
  // Plan del día (S14f): la tomó otro; si hay que hacerla, la reasigna Supervisión.
  if (c.asignada_a && !c.es_mia) m.push({ texto: `La tomó ${c.asignada_a}`, tono: 'wa' })
  if (c.prioridad_odontologo === 'alta') m.push({ texto: 'Prioridad alta', tono: 'az' })
  return m
}

/**
 * "Lista para" de la caja, como ficha (identidad.css): con hora, azul (ámbar si se pasó o no llega);
 * sin hora, punteada, invitando a decirla. Es el botón que abre el selector.
 */
function HoraDeLaCaja({ c, miNombre, abierta, onClick }: { c: Caja; miNombre?: string; abierta: boolean; onClick: () => void }) {
  const atencion = c.compromiso_vencido || c.no_llega
  const quien = c.compromiso_por && c.compromiso_por !== miNombre ? c.compromiso_por : null
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={abierta}
      data-vacia={!c.compromiso || undefined}
      className={cn('ficha min-h-12 w-full gap-2.5 rounded-[14px] py-1.5 pl-1.5', !c.compromiso ? 'tono-azul' : atencion ? 'tono-ambar' : 'tono-azul')}
    >
      {c.compromiso ? (
        <span className="disco size-8!">
          <Clock3 aria-hidden className="size-4" />
        </span>
      ) : (
        <span className="disco-vacio size-8!">
          <Clock3 aria-hidden className="size-4" />
        </span>
      )}
      {c.compromiso ? (
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="rotulo">{c.compromiso_vencido ? (quien ? `${quien} dijo` : 'Dijiste') : 'Lista para'}</span>
          <span className="ficha-valor text-[16px]!">{mayuscula(momento(c.compromiso))}</span>
          <span className="ficha-pie">{c.compromiso_vencido ? 'y se pasó' : c.no_llega ? 'no llega al límite' : quien ? `lo dijo ${quien}` : ''}</span>
        </span>
      ) : (
        <span className="text-[14.5px] font-semibold text-[var(--tT)]">¿Para cuándo la terminás?</span>
      )}
      <span className="ficha-lapiz inline-flex items-center gap-1 self-center text-[12.5px] font-semibold">
        <Pencil aria-hidden className="size-3.5" /> {c.compromiso ? 'Cambiar' : 'Poner hora'}
      </span>
    </button>
  )
}

export function MisCajas() {
  const cajas = useQuery({
    queryKey: ['mis-cajas'],
    queryFn: () => pedir(api.GET('/api/vistas/mis-cajas')),
    // El celular vive abierto en el taller: se refresca solo para no mostrar cajas que ya pasaron.
    refetchInterval: 60_000,
  })
  const [eligiendo, setEligiendo] = useState<string | null>(null)
  const [ahora] = useState(() => Date.now())
  // Si la hora la dijo otra persona del mismo rol, se nombra; si la dije yo, no hace falta.
  const miNombre = useYo().data?.usuario.nombre_visible
  const lista = cajas.data?.cajas ?? []
  const enCamino = cajas.data?.en_camino ?? []
  const notas = cajas.data?.notas ?? []
  const terminadas = cajas.data?.terminadas_hoy ?? []

  return (
    <Card className="grid gap-4 p-4 sm:p-5" aria-labelledby="mis-cajas-titulo">
      <div className="flex items-end justify-between gap-3">
        <div className="grid gap-1">
          <span className="rotulo">En mi etapa ahora</span>
          <h2 id="mis-cajas-titulo" className="display m-0 flex items-baseline gap-2 text-[24px] leading-none font-bold">
            Mis cajas de hoy
            {cajas.data && <span className="text-[24px] text-ink3 tabular-nums">{lista.length}</span>}
          </h2>
        </div>
        <Link to="/planes" className="boton-tono tono-violeta inline-flex min-h-11 items-center rounded-[12px] border px-3.5 text-[14px] font-semibold no-underline">
          Planes del equipo
        </Link>
      </div>
      {cajas.error && <Aviso>{cajas.error.message}</Aviso>}
      {notas.length > 0 && (
        <section aria-labelledby="notas-titulo" className="grid gap-2">
          <h3 id="notas-titulo" className="rotulo m-0">
            Me dejaron anotado · {notas.length}
          </h3>
          <ListaDeNotas notas={notas} vacio="" />
        </section>
      )}
      {cajas.data && lista.length === 0 && (
        <p className="m-0 rounded-[16px] border border-dashed border-ctl px-4 py-5 text-center text-ink2">No tenés cajas en tu etapa ahora.</p>
      )}
      <ul className="m-0 grid list-none gap-2.5 p-0">
        {lista.map((c) => {
          const frenada = c.bloqueo !== null
          const puedeHora = !frenada && (!c.asignada_a || c.es_mia)
          return (
            <TarjetaCaja
              key={c.trabajo}
              caso={c.caso}
              codigo={c.codigo}
              familia={c.familia}
              color={c.color_familia}
              item={c.item}
              material={c.material}
              pieza={c.pieza}
              etapa={c.etapa}
              urgente={c.urgente}
              cuando={c.vence ? `vence ${momento(c.vence)}` : c.fecha_prometida ? `entrega ${fechaCorta(c.fecha_prometida)}` : undefined}
              apuro={c.demorada ? 'vencida' : apuroDe(c.vence, ahora)}
              marcas={marcas(c)}
              apagada={frenada}
              debajo={
                eligiendo === c.trabajo ? (
                  <ElegirHora caso={c.caso} trabajo={c.trabajo} etapa={c.etapa} actual={c.compromiso} vence={c.vence} onCerrar={() => setEligiendo(null)} />
                ) : (
                  puedeHora && <HoraDeLaCaja c={c} miNombre={miNombre} abierta={false} onClick={() => setEligiendo(c.trabajo)} />
                )
              }
            />
          )
        })}
      </ul>
      {enCamino.length > 0 && <VieneEnCamino filas={enCamino} />}
      {terminadas.length > 0 && <HoyTermine filas={terminadas} />}
    </Card>
  )
}

/** Cuándo llega: la hora que dijo quien la tiene o, si no dijo, para cuándo tiene que estar. */
function llegada(f: EnCamino): { texto: string; tono: string } {
  if (f.compromiso) return { texto: `llega ${momento(f.compromiso)}`, tono: f.no_llega ? 'tono-ambar' : 'tono-azul' }
  if (!f.vence) return { texto: 'sin fecha', tono: 'tono-tinta border-dashed bg-transparent!' }
  if (f.demorada) return { texto: `venció ${momento(f.vence)}`, tono: 'tono-rojo' }
  return { texto: `para ${momento(f.vence)}`, tono: 'tono-tinta' }
}

/** Píldora con tono, la misma de TarjetaCaja. */
const PILDORA = 'inline-flex items-center gap-1 rounded-full border border-[var(--tB)] bg-[var(--tS)] px-2.5 py-0.5 text-[12.5px] font-semibold whitespace-nowrap text-[var(--tT)]'


/** Lo que me va a llegar: en qué etapa está, quién la tiene y cuándo llega. */
function VieneEnCamino({ filas }: { filas: EnCamino[] }) {
  return (
    <section aria-labelledby="en-camino-titulo" className="grid gap-2 border-t border-ln/80 pt-4">
      <h3 id="en-camino-titulo" className="rotulo m-0 flex items-center gap-1.5">
        <Truck aria-hidden className="size-3.5" /> Viene en camino · {filas.length}
      </h3>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {filas.map((f) => {
          const l = llegada(f)
          const quien = f.asignada_a ?? f.compromiso_por ?? f.quien
          return (
            <li key={f.trabajo}>
              <Link
                to={`/casos/${f.caso}`}
                className="grid min-h-12 grid-cols-[1fr_auto] items-center gap-3 rounded-[14px] px-2.5 py-1.5 text-ink no-underline transition hover:bg-sf2"
              >
                <span className="grid min-w-0 leading-snug">
                  <span className="truncate">
                    {f.urgente && <CintaUrgente className="mr-1.5 align-middle" />}
                    <strong className="display font-bold">{f.codigo}</strong>{' '}
                    <span className="text-ink2">
                      en {f.etapa}, después {f.sigue}
                    </span>
                  </span>
                  <span className="truncate text-[13px] text-ink3">
                    {f.compromiso && quien ? `Lo dijo ${quien}` : quien ? `La tiene ${quien}, sin hora` : 'Nadie la tomó todavía'}
                    {f.no_llega && f.vence && ` · vence ${momento(f.vence)}`}
                    {f.bloqueo && ' · frenada'}
                  </span>
                </span>
                <span className={cn(PILDORA, l.tono)}>
                  <Clock3 aria-hidden className="size-3.5" /> {l.texto}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Lo que cerré hoy, lo último primero: para terminar el día sabiendo qué se hizo. No es un ranking. */
function HoyTermine({ filas }: { filas: Terminada[] }) {
  return (
    <section aria-labelledby="termine-titulo" className="grid gap-2 border-t border-ln/80 pt-4">
      <h3 id="termine-titulo" className="rotulo m-0 flex items-center gap-1.5">
        <CheckCheck aria-hidden className="size-3.5 text-ok" /> Hoy terminé · {filas.length}
      </h3>
      <ul className="m-0 grid list-none gap-1 p-0">
        {filas.map((f) => (
          <li key={`${f.trabajo}-${f.etapa}-${f.fin}`}>
            <Link to={`/casos/${f.caso}`} className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] px-2 py-1 text-ink no-underline hover:bg-sf2">
              <span className="truncate">
                <strong className="display font-bold">{f.codigo}</strong> <span className="text-ink2">{f.etapa}</span>
              </span>
              <span className={cn(PILDORA, 'tono-verde tabular-nums')}>{momento(f.fin).replace(/^hoy /, '')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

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
import { CheckCheck, Clock } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { momento, fechaCorta } from '../lib/casos'
import { useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { ElegirHora } from './ElegirHora'
import { ListaDeNotas } from './Pizarron'
import { Card } from './ui/card'
import { MarcaPrioridad } from './Odontologo'
import { CintaUrgente } from './Urgente'

type Caja = Esquemas['Caja']
type EnCamino = Esquemas['EnCamino']
type Terminada = Esquemas['Terminada']

/** Una marca por caja: lo que frena va antes que lo atrasado, y eso antes que la fecha. */
function marca(c: Caja): { texto: string; clase: string } | null {
  // Cortas, como en el prototipo: el celular no da para más y la caja ya cuenta el resto.
  if (c.bloqueo === 'cambio') return { texto: 'Cambio', clase: 'bg-waS text-wa' }
  if (c.bloqueo === 'pausa') return { texto: 'Pausa', clase: 'bg-bg2 text-ink2' }
  if (c.bloqueo === 'espera') return { texto: 'Espera', clase: 'bg-bg2 text-ink2' }
  if (c.demorada) return { texto: 'Demorada', clase: 'bg-baS text-ba' }
  if (c.atrasado) return { texto: 'Atrasado', clase: 'bg-baS text-ba' }
  if (c.compromiso_vencido) return { texto: 'Se pasó la hora', clase: 'bg-waS text-wa' }
  if (c.no_llega) return { texto: 'No llega', clase: 'bg-waS text-wa' }
  return null
}

export function MisCajas() {
  const cajas = useQuery({
    queryKey: ['mis-cajas'],
    queryFn: () => pedir(api.GET('/api/vistas/mis-cajas')),
    // El celular vive abierto en el taller: se refresca solo para no mostrar cajas que ya pasaron.
    refetchInterval: 60_000,
  })
  const [eligiendo, setEligiendo] = useState<string | null>(null)
  // Si la hora la dijo otra persona del mismo rol, se nombra; si la dije yo, no hace falta.
  const miNombre = useYo().data?.usuario.nombre_visible
  const lista = cajas.data?.cajas ?? []
  const enCamino = cajas.data?.en_camino ?? []
  const notas = cajas.data?.notas ?? []
  const terminadas = cajas.data?.terminadas_hoy ?? []

  return (
    <Card className="grid gap-3 p-4" aria-labelledby="mis-cajas-titulo">
      <div className="flex items-baseline justify-between">
        <h2 id="mis-cajas-titulo" className="m-0 text-[19px] font-semibold">
          Mis cajas de hoy
        </h2>
        <span className="flex items-baseline gap-3">
          <Link to="/planes" className="text-[14px] font-medium text-acT">
            Planes del equipo
          </Link>
          {cajas.data && <span className="text-[14px] text-ink3">{lista.length}</span>}
        </span>
      </div>
      {cajas.error && <Aviso>{cajas.error.message}</Aviso>}
      {notas.length > 0 && (
        <section aria-labelledby="notas-titulo" className="grid gap-2">
          <h3 id="notas-titulo" className="m-0 text-[15px] font-semibold">
            Me dejaron anotado <span className="font-normal text-ink3">· {notas.length}</span>
          </h3>
          <ListaDeNotas notas={notas} vacio="" />
        </section>
      )}
      {cajas.data && lista.length === 0 && <p className="m-0 text-ink3">No tenés cajas en tu etapa ahora.</p>}
      <ul className="m-0 grid list-none gap-2 p-0">
        {lista.map((c) => {
          const m = marca(c)
          const frenada = c.bloqueo !== null
          return (
            <li
              key={c.trabajo}
              className={cn('grid overflow-hidden rounded-[16px] border', c.urgente ? 'border-2 border-ba bg-baS' : c.bloqueo === 'cambio' ? 'border-wa bg-waS' : 'border-ln bg-sf')}
            >
              {c.urgente && (
                <div className="flex items-center justify-between gap-2 border-b border-ba px-3 py-1.5">
                  <CintaUrgente />
                  <span className="text-[13px] font-semibold text-ba">Primero</span>
                </div>
              )}
              <Link to={`/p/${c.caso}`} className="grid min-h-[64px] grid-cols-[auto_1fr_auto] items-center gap-3 p-3 text-ink no-underline hover:bg-sf2">
                <span aria-hidden className="grid size-[46px] place-items-center rounded-[12px] bg-sf text-[17px] font-bold">
                  {c.pieza.split(',')[0] || '—'}
                </span>
                <span className="grid min-w-0 leading-snug">
                  <strong className="font-semibold">
                    {c.codigo} <MarcaPrioridad nivel={c.prioridad_odontologo} className="ml-1" />
                  </strong>
                  <span className="truncate text-[14px] text-ink2">
                    {c.etapa}
                    {c.iniciada && ' · en mano'}
                    {c.material && `, ${c.material.toLowerCase()}`}
                  </span>
                  {/* Plan del día (S14f): la tomó otro; si hay que hacerla, la reasigna Supervisión. */}
                  {c.asignada_a && !c.es_mia && <span className="truncate text-[13px] font-medium text-wa">La tomó {c.asignada_a}</span>}
                </span>
                <span className="grid justify-items-end gap-1">
                  {m && <span className={cn('rounded-full px-2.5 py-1 text-[13px] font-semibold', m.clase)}>{m.texto}</span>}
                  <span className={cn('text-[13px]', c.demorada ? 'font-semibold text-ba' : 'text-ink3')}>
                    {c.vence ? `antes de ${momento(c.vence)}` : fechaCorta(c.fecha_prometida)}
                  </span>
                </span>
              </Link>
              {eligiendo === c.trabajo ? (
                <div className="border-t border-ln p-2.5">
                  <ElegirHora caso={c.caso} trabajo={c.trabajo} etapa={c.etapa} actual={c.compromiso} vence={c.vence} onCerrar={() => setEligiendo(null)} />
                </div>
              ) : (
                !frenada &&
                (!c.asignada_a || c.es_mia) && (
                  <button
                    type="button"
                    onClick={() => setEligiendo(c.trabajo)}
                    className={cn(
                      'flex min-h-11 items-center gap-2 border-t border-ln px-3.5 text-left text-[14px] hover:bg-sf2',
                      c.compromiso_vencido || c.no_llega ? 'text-wa' : c.compromiso ? 'text-ink2' : 'font-semibold text-acT',
                    )}
                  >
                    <Clock aria-hidden className="size-4" />
                    {c.compromiso ? (
                      <span>
                        {c.compromiso_por && c.compromiso_por !== miNombre
                          ? `${c.compromiso_por} ${c.compromiso_vencido ? 'dijo' : 'la termina'}`
                          : c.compromiso_vencido
                            ? 'Dijiste'
                            : 'La terminás'}{' '}
                        <strong className="text-ink">{momento(c.compromiso)}</strong>
                        {c.compromiso_vencido && <span> y se pasó</span>}
                        <span className="text-acT"> · cambiar</span>
                      </span>
                    ) : (
                      '¿Para cuándo la terminás?'
                    )}
                  </button>
                )
              )}
            </li>
          )
        })}
      </ul>
      {enCamino.length > 0 && <VieneEnCamino filas={enCamino} />}
      {terminadas.length > 0 && <HoyTermine filas={terminadas} />}
    </Card>
  )
}

/** Cuándo llega: la hora que dijo quien la tiene o, si no dijo, para cuándo tiene que estar. */
function llegada(f: EnCamino): { texto: string; clase: string } {
  if (f.compromiso) return { texto: `llega ${momento(f.compromiso)}`, clase: f.no_llega ? 'font-semibold text-wa' : 'font-semibold text-ink' }
  if (!f.vence) return { texto: 'sin fecha', clase: 'text-ink3' }
  if (f.demorada) return { texto: `venció ${momento(f.vence)}`, clase: 'font-semibold text-ba' }
  return { texto: `para ${momento(f.vence)}`, clase: 'text-ink2' }
}

/** Lo que me va a llegar: en qué etapa está, quién la tiene y cuándo llega. */
function VieneEnCamino({ filas }: { filas: EnCamino[] }) {
  return (
    <section aria-labelledby="en-camino-titulo" className="grid gap-2 border-t border-ln pt-3">
      <h3 id="en-camino-titulo" className="m-0 text-[15px] font-semibold">
        Viene en camino <span className="font-normal text-ink3">· {filas.length}</span>
      </h3>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {filas.map((f) => {
          const l = llegada(f)
          const quien = f.asignada_a ?? f.compromiso_por ?? f.quien
          return (
            <li key={f.trabajo}>
              <Link
                to={`/casos/${f.caso}`}
                className="grid min-h-[48px] grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] px-2 py-1.5 text-ink no-underline hover:bg-sf2"
              >
                <span className="grid min-w-0 leading-snug">
                  <span className="truncate">
                    {f.urgente && <CintaUrgente className="mr-1.5 align-middle" />}
                    <strong className="font-semibold">{f.codigo}</strong>{' '}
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
                <span className={cn('text-right text-[13px]', l.clase)}>{l.texto}</span>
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
    <section aria-labelledby="termine-titulo" className="grid gap-2 border-t border-ln pt-3">
      <h3 id="termine-titulo" className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        <CheckCheck aria-hidden className="size-4 text-ok" /> Hoy terminé <span className="font-normal text-ink3">· {filas.length}</span>
      </h3>
      <ul className="m-0 grid list-none gap-1 p-0">
        {filas.map((f) => (
          <li key={`${f.trabajo}-${f.etapa}-${f.fin}`}>
            <Link to={`/casos/${f.caso}`} className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] px-2 py-1 text-ink no-underline hover:bg-sf2">
              <span className="truncate">
                <strong className="font-semibold">{f.codigo}</strong> <span className="text-ink2">{f.etapa}</span>
              </span>
              <span className="text-[13px] text-ink3 tabular-nums">{momento(f.fin).replace(/^hoy /, '')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

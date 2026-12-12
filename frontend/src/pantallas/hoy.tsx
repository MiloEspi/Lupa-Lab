/**
 * "Hoy" (S14d, charla con Ocludent del 06/12/2026): una pantalla para todo el equipo con lo del día.
 * Los despachos por horario (qué falta y qué está listo), el pizarrón (lo que hoy se anotaba en el
 * pizarrón del taller) y las piezas demoradas. Todo sale de `/api/vistas/hoy`; solo lee, salvo el
 * pizarrón, que carga todo el equipo. La misma información en letra grande está en `/hoy/tele`.
 */
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Tv } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { AnotarEnElPizarron, ListaDeNotas } from '../components/Pizarron'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { CintaUrgente, ListaDeUrgentes } from '../components/Urgente'
import { fechaCorta, isoLocal, momento, NOMBRE_ROL, otroDiaHabil } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Horario = Esquemas['HorarioDeDespacho']
type Demorada = Esquemas['Demorada']

/** Los despachos del día, uno por horario: cuántos están listos y qué falta (dónde y con quién). */
function DespachoDelHorario({ h }: { h: Horario }) {
  const total = h.casos.length
  const faltan = h.casos.filter((c) => c.estado === 'falta')
  return (
    <section aria-label={h.hora ? `Despacho de las ${h.hora}` : 'Sin horario'} className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="m-0 text-[17px] font-semibold">{h.hora ? `Las ${h.hora}` : 'Sin horario'}</h3>
        <span className="text-[14px] text-ink2">
          {total === 0 ? 'Nada prometido' : faltan.length === 0 ? (h.despachados === total ? 'Ya salió todo' : 'Todo listo') : `Faltan ${faltan.length} de ${total}`}
        </span>
      </div>
      {faltan.length > 0 && (
        <ul className="m-0 grid list-none gap-1 p-0">
          {faltan.map((f) => (
            <li key={f.caso}>
              <Link
                to={`/casos/${f.caso}`}
                className={cn('grid min-h-11 grid-cols-[1fr_auto] items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-ink no-underline hover:bg-sf', f.urgente || f.demorada || f.bloqueo ? 'bg-baS/50' : 'bg-sf2')}
              >
                <span className="truncate">
                  {f.urgente && <CintaUrgente className="mr-1.5 align-middle" />}
                  <strong className="font-semibold">{f.codigo}</strong> <span className="text-ink2">{f.profesional}</span>
                </span>
                <span className={cn('text-right text-[13px]', f.demorada ? 'font-semibold text-ba' : 'text-ink3')}>
                  {f.etapa}
                  {f.compromiso ? ` · ${momento(f.compromiso)}` : f.quien ? ` · ${f.quien}` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Demoradas({ filas, total }: { filas: Demorada[]; total: number }) {
  if (total === 0) return <p className="m-0 text-ink3">No hay piezas demoradas.</p>
  return (
    <ul className="m-0 grid list-none gap-1 p-0">
      {filas.map((d) => (
        <li key={`${d.caso}-${d.etapa}`}>
          <Link to={`/casos/${d.caso}`} className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-2 rounded-[10px] bg-baS/50 px-2.5 py-1.5 text-ink no-underline hover:bg-baS">
            <span className="truncate">
              {d.urgente && <CintaUrgente className="mr-1.5 align-middle" />}
              <strong className="font-semibold">{d.codigo}</strong> <span className="text-ink2">en {d.etapa}</span>
            </span>
            <span className="text-right text-[13px] font-semibold text-ba">
              venció {momento(d.vence)}
              <span className="block font-normal text-ink3">{d.quien ?? `fila de ${NOMBRE_ROL[d.rol] ?? d.rol}`}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function HoyPantalla() {
  // Se fija al abrir la pantalla: así "hoy" no cambia entre un render y otro.
  const [hoy] = useState(() => isoLocal(new Date()))
  const [fecha, setFecha] = useState(hoy)
  const q = useQuery({
    queryKey: ['hoy', fecha],
    queryFn: () => pedir(api.GET('/api/vistas/hoy', { params: { query: { fecha } } })),
    // Queda abierta toda la mañana: se refresca sola.
    refetchInterval: 60_000,
  })
  const lab = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const feriados = lab.data?.feriados ?? []
  const datos = q.data
  const conCasos = (datos?.despachos ?? []).filter((h) => h.casos.length > 0)

  return (
    <div className="grid gap-4.5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[30px] leading-tight font-semibold tracking-tight">{fecha === hoy ? 'Hoy' : fechaCorta(fecha)}</h1>
          <p className="m-0 text-ink3">{feriados.includes(fecha) ? 'Es feriado en el laboratorio.' : 'Los despachos, el pizarrón y lo demorado, en una sola pantalla.'}</p>
        </div>
        <nav aria-label="Elegir día" className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="icon" aria-label="Día hábil anterior" onClick={() => setFecha(otroDiaHabil(fecha, -1, feriados))}>
            <ChevronLeft aria-hidden />
          </Button>
          <input
            type="date"
            aria-label="Día"
            value={fecha}
            onChange={(e) => e.target.value && setFecha(e.target.value)}
            className="min-h-11 rounded-[12px] border border-ctl bg-sf px-3 text-[15px]"
          />
          <Button variant="ghost" size="icon" aria-label="Día hábil siguiente" onClick={() => setFecha(otroDiaHabil(fecha, 1, feriados))}>
            <ChevronRight aria-hidden />
          </Button>
          {fecha !== hoy && (
            <Button variant="secondary" onClick={() => setFecha(hoy)}>
              Hoy
            </Button>
          )}
          <Button variant="secondary" asChild>
            <Link to="/hoy/tele">
              <Tv aria-hidden className="size-4" /> Modo tele
            </Link>
          </Button>
        </nav>
      </header>
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!datos && !q.error && <p className="m-0 text-ink3">Cargando el día…</p>}
      {datos && datos.urgentes.length > 0 && (
        <Card className="grid gap-3 border-2 border-ba p-5" aria-labelledby="hoy-urgentes">
          <h2 id="hoy-urgentes" className="m-0 flex items-baseline justify-between text-[20px] font-semibold text-ba">
            Urgentes <span className="text-[14px] font-normal text-ink2">{datos.urgentes.length} · se hacen antes que todo lo demás</span>
          </h2>
          <ListaDeUrgentes filas={datos.urgentes} />
        </Card>
      )}
      {datos && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-start gap-4.5">
          <Card className="grid content-start gap-3 p-5" aria-labelledby="hoy-despachos">
            <h2 id="hoy-despachos" className="m-0 text-[20px] font-semibold">
              Despachos
            </h2>
            {conCasos.length === 0 && <p className="m-0 text-ink3">No hay casos prometidos para este día.</p>}
            {conCasos.map((h) => (
              <DespachoDelHorario key={h.hora ?? 'sin'} h={h} />
            ))}
          </Card>
          <Card className="grid content-start gap-3 p-5" aria-labelledby="hoy-pizarron">
            <h2 id="hoy-pizarron" className="m-0 text-[20px] font-semibold">
              Pizarrón
            </h2>
            <ListaDeNotas notas={datos.notas} vacio="No hay nada anotado para este día." />
            <AnotarEnElPizarron fecha={fecha} />
          </Card>
          <Card className="grid content-start gap-3 p-5" aria-labelledby="hoy-demoradas">
            <div className="flex items-baseline justify-between">
              <h2 id="hoy-demoradas" className="m-0 text-[20px] font-semibold">
                Piezas demoradas
              </h2>
              <span className="text-[14px] text-ink2">{datos.demoradas.total}</span>
            </div>
            <Demoradas filas={datos.demoradas.casos} total={datos.demoradas.total} />
          </Card>
        </div>
      )}
    </div>
  )
}

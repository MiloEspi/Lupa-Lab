/**
 * Despacho del día (charla con Ocludent, 06/12/2026): el laboratorio despacha todos los días en
 * horarios fijos (9, 10, 11...). Por horario: lo que falta (en qué etapa, quién lo tiene, si está
 * demorado), lo que está listo para salir y lo que ya salió. "Despachar" entrega el caso.
 * Todo sale de `/api/vistas/despacho`; la pantalla solo dibuja.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Truck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { MarcaPrioridad } from '../components/Odontologo'
import { CintaUrgente } from '../components/Urgente'
import { momento, fechaCorta, isoLocal, NOMBRE_ROL, otroDiaHabil } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Horario = Esquemas['HorarioDeDespacho']
type Fila = Esquemas['FilaDeDespacho']

const FRENO: Record<NonNullable<Fila['bloqueo']>, string> = {
  cambio: 'cambio sin leer',
  pausa: 'en pausa',
  espera: 'esperando al odontólogo',
}

function FilaFalta({ f }: { f: Fila }) {
  return (
    <li>
      <Link
        to={`/casos/${f.caso}`}
        className={cn(
          'grid min-h-[56px] grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] border px-3.5 py-2.5 text-ink no-underline hover:bg-sf',
          f.urgente ? 'border-2 border-ba bg-baS/60' : f.demorada || f.bloqueo ? 'border-ba/40 bg-baS/40' : 'border-ln bg-sf2',
        )}
      >
        <span className="grid min-w-0 leading-snug">
          <strong className="font-semibold">
            {f.urgente && <CintaUrgente className="mr-2 align-middle" />}
            {f.codigo} <span className="font-normal text-ink2">· {f.profesional}</span> <MarcaPrioridad nivel={f.prioridad_odontologo} />
          </strong>
          <span className="truncate text-[14px] text-ink2">
            {f.item} {f.pieza}
            {f.trabajos > 1 && ` y ${f.trabajos - 1} más`}
          </span>
        </span>
        <span className="grid justify-items-end text-[13px] leading-snug">
          <strong className={cn('font-semibold', f.demorada ? 'text-ba' : 'text-ink')}>
            En {f.etapa}
            {f.demorada && ' · demorada'}
          </strong>
          <span className="text-ink3">
            {f.bloqueo ? FRENO[f.bloqueo] : f.compromiso ? `${f.compromiso_por ?? 'quien la tiene'} la termina ` : f.quien ? `la tiene ${f.quien}` : `en la fila de ${NOMBRE_ROL[f.rol ?? ''] ?? f.rol}`}
            {!f.bloqueo && f.compromiso && <strong className={cn('font-semibold', f.no_llega ? 'text-wa' : 'text-ink')}>{momento(f.compromiso)}</strong>}
            {f.vence && !f.bloqueo && !f.compromiso && `, para ${momento(f.vence)}`}
            {f.no_llega && !f.demorada && !f.bloqueo && <span className="block font-medium text-wa">no llega: vence {momento(f.vence)}</span>}
          </span>
        </span>
      </Link>
    </li>
  )
}

function FilaLista({ f, onDespachar, ocupado }: { f: Fila; onDespachar?: () => void; ocupado: boolean }) {
  const salio = f.estado === 'despachado'
  return (
    <li className={cn('grid min-h-[56px] grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] border border-ln px-3.5 py-2', salio ? 'bg-bg2/60' : 'bg-sf2')}>
      <Link to={`/casos/${f.caso}`} className="grid min-w-0 leading-snug text-ink no-underline">
        <strong className={cn('font-semibold', salio && 'text-ink2')}>
          {f.urgente && !salio && <CintaUrgente className="mr-2 align-middle" />}
          {f.codigo} <span className="font-normal text-ink2">· {f.profesional}</span> {!salio && <MarcaPrioridad nivel={f.prioridad_odontologo} />}
        </strong>
        <span className="truncate text-[14px] text-ink3">
          {f.item} {f.pieza} · {f.cliente}
        </span>
      </Link>
      {salio ? (
        <Badge tone="ok">Salió</Badge>
      ) : (
        onDespachar && (
          <Button variant="secondary" onClick={onDespachar} disabled={ocupado}>
            <Truck aria-hidden className="size-4" /> Despachar
          </Button>
        )
      )}
    </li>
  )
}

function TarjetaHorario({ h, puedeDespachar }: { h: Horario; puedeDespachar: boolean }) {
  const qc = useQueryClient()
  const despachar = useMutation({
    mutationFn: (caso: string) => pedir(api.POST('/api/casos/{id}/despachar', { params: { path: { id: caso } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['despacho'] }),
  })
  const faltan = h.casos.filter((c) => c.estado === 'falta')
  const listos = h.casos.filter((c) => c.estado === 'listo')
  const salieron = h.casos.filter((c) => c.estado === 'despachado')
  const total = h.casos.length
  const titulo = h.hora ? `Despacho de las ${h.hora}` : 'Sin horario'

  return (
    <Card className="grid content-start gap-3 p-5" aria-label={titulo}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[20px] font-semibold">{titulo}</h2>
        <span className="text-[14px] text-ink2">
          {total === 0 ? 'Nada prometido' : `${h.listos + h.despachados} de ${total} listos`}
          {h.despachados > 0 && ` · ${h.despachados} ya salieron`}
        </span>
      </div>
      {total > 0 && (
        <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-bg2">
          <span className="h-full bg-ok/70" style={{ width: `${(h.despachados / total) * 100}%` }} />
          <span className="h-full bg-ok" style={{ width: `${(h.listos / total) * 100}%` }} />
        </div>
      )}
      {despachar.error && <Aviso>{despachar.error.message}</Aviso>}
      {faltan.length > 0 && (
        <section aria-label="Faltan" className="grid gap-1.5">
          <h3 className="m-0 text-[14px] font-semibold text-ba">Faltan {faltan.length}</h3>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {faltan.map((f) => (
              <FilaFalta key={f.caso} f={f} />
            ))}
          </ul>
        </section>
      )}
      {listos.length > 0 && (
        <section aria-label="Listos" className="grid gap-1.5">
          <h3 className="m-0 text-[14px] font-semibold text-ok">Listos {listos.length}</h3>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {listos.map((f) => (
              <FilaLista
                key={f.caso}
                f={f}
                ocupado={despachar.isPending}
                onDespachar={puedeDespachar ? () => despachar.mutate(f.caso) : undefined}
              />
            ))}
          </ul>
        </section>
      )}
      {salieron.length > 0 && (
        <section aria-label="Ya salieron" className="grid gap-1.5">
          <h3 className="m-0 text-[14px] font-semibold text-ink2">Ya salieron {salieron.length}</h3>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {salieron.map((f) => (
              <FilaLista key={f.caso} f={f} ocupado={false} />
            ))}
          </ul>
        </section>
      )}
    </Card>
  )
}

function resumen(total: number, faltan: number, salieron: number) {
  if (total === 0) return 'No hay casos prometidos para este día.'
  if (faltan > 0) return `Faltan ${faltan} de ${total} ${total === 1 ? 'caso' : 'casos'}.`
  if (salieron === total) return 'Ya salió todo lo de este día.'
  return total === 1 ? 'El caso está listo.' : `Los ${total} casos están listos.`
}

export function DespachoPantalla({ puedeDespachar }: { puedeDespachar: boolean }) {
  // Se fija al abrir la pantalla: así "hoy" no cambia entre un render y otro.
  const [hoy] = useState(() => isoLocal(new Date()))
  const [fecha, setFecha] = useState(hoy)
  const q = useQuery({
    queryKey: ['despacho', fecha],
    queryFn: () => pedir(api.GET('/api/vistas/despacho', { params: { query: { fecha } } })),
    // Queda abierta en recepción toda la mañana: se refresca sola.
    refetchInterval: 60_000,
  })
  // El despacho no sale los fines de semana ni los feriados del laboratorio: las flechas los saltean.
  const lab = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const feriados = lab.data?.feriados ?? []
  const moverDia = (iso: string, paso: 1 | -1) => otroDiaHabil(iso, paso, feriados)
  const horarios = q.data?.horarios ?? []
  const faltan = horarios.reduce((n, h) => n + h.faltan, 0)
  const total = horarios.reduce((n, h) => n + h.casos.length, 0)
  const salieron = horarios.reduce((n, h) => n + h.despachados, 0)

  return (
    <div className="grid gap-4.5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[30px] leading-tight font-semibold tracking-tight">Despacho {fecha === hoy ? 'de hoy' : `del ${fechaCorta(fecha)}`}</h1>
          <p className="m-0 text-ink3">
            {feriados.includes(fecha) ? 'Es feriado en el laboratorio. ' : ''}
            {q.data && resumen(total, faltan, salieron)}
          </p>
        </div>
        <nav aria-label="Elegir día" className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon" aria-label="Día hábil anterior" onClick={() => setFecha(moverDia(fecha, -1))}>
            <ChevronLeft aria-hidden />
          </Button>
          <input
            type="date"
            aria-label="Día del despacho"
            value={fecha}
            onChange={(e) => e.target.value && setFecha(e.target.value)}
            className="min-h-11 rounded-[12px] border border-ctl bg-sf px-3 text-[15px]"
          />
          <Button variant="ghost" size="icon" aria-label="Día hábil siguiente" onClick={() => setFecha(moverDia(fecha, 1))}>
            <ChevronRight aria-hidden />
          </Button>
          {fecha !== hoy && (
            <Button variant="secondary" onClick={() => setFecha(hoy)}>
              Hoy
            </Button>
          )}
        </nav>
      </header>
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!q.data && !q.error && <p className="m-0 text-ink3">Cargando el despacho…</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,360px),1fr))] items-start gap-4.5">
        {horarios.map((h) => (
          <TarjetaHorario key={h.hora ?? 'sin'} h={h} puedeDespachar={puedeDespachar} />
        ))}
      </div>
    </div>
  )
}

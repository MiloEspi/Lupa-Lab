/**
 * Prioridades (S14e): el "qué hago primero" del taller, para todo el equipo. Arriba los urgentes
 * (el odontólogo paga el recargo y se deja todo); abajo, en este orden, lo que tiene un cambio sin
 * leer, lo demorado, lo que no llega, lo atrasado y lo que está esperando. Un caso aparece una vez,
 * en su motivo más fuerte. Dentro de cada grupo va primero lo que le toca a tu rol. El orden lo decide
 * el backend (casos/prioridad.py); la pantalla solo lo dibuja y se refresca sola.
 */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { MarcaPrioridad } from '../components/Odontologo'
import { CintaUrgente } from '../components/Urgente'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { momento, NOMBRE_ROL } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Fila = Esquemas['FilaDePrioridad']
type Grupo = Fila['grupo']

const GRUPOS: { id: Grupo; titulo: string; ayuda: string }[] = [
  { id: 'urgente', titulo: 'Urgentes', ayuda: 'Se hacen antes que todo lo demás.' },
  { id: 'sin_leer', titulo: 'Cambio sin leer', ayuda: 'El caso no avanza hasta que lo lea quien lo tiene.' },
  { id: 'demorada', titulo: 'Demoradas', ayuda: 'La etapa pasó su vencimiento.' },
  { id: 'no_llega', titulo: 'No llegan', ayuda: 'Quien la tiene dijo una hora posterior al vencimiento.' },
  { id: 'atrasado', titulo: 'Atrasados', ayuda: 'Pasó la fecha prometida.' },
  { id: 'esperando', titulo: 'Esperando', ayuda: 'Revisión técnica sin tomar, o falta algo del odontólogo.' },
]

const FRENO = { cambio: 'cambio sin leer', pausa: 'en pausa', espera: 'esperando al odontólogo' } as const

/** "En Fresado, la tiene Pablo" o "en la fila de Producción". */
function donde(f: Fila) {
  if (!f.etapa) return 'Terminado'
  if (f.bloqueo) return `En ${f.etapa}, ${FRENO[f.bloqueo]}`
  if (f.compromiso) return `En ${f.etapa}, ${f.compromiso_por ?? 'quien la tiene'} la termina ${momento(f.compromiso)}`
  if (f.quien) return `En ${f.etapa}, la tiene ${f.quien}`
  return `En ${f.etapa}, en la fila de ${NOMBRE_ROL[f.rol ?? ''] ?? f.rol}`
}

function FilaDePrioridad({ f }: { f: Fila }) {
  // Los otros motivos además del que ubica a la fila: "también atrasado".
  const tambien = f.motivos.filter((m) => m !== f.grupo).map((m) => GRUPOS.find((g) => g.id === m)?.titulo.toLowerCase())
  return (
    <li>
      <Link
        to={`/casos/${f.caso}`}
        className={cn(
          'grid min-h-[60px] gap-1 rounded-[12px] border px-3.5 py-2.5 text-ink no-underline hover:bg-sf sm:grid-cols-[1fr_auto] sm:items-center sm:gap-3',
          f.urgente ? 'border-2 border-ba bg-baS/60' : 'border-ln bg-sf2',
        )}
      >
        <span className="grid min-w-0 leading-snug">
          <strong className="font-semibold">
            {f.urgente && <CintaUrgente conRecargo={f.urgente_con_recargo} className="mr-2 align-middle" />}
            {f.codigo} <span className="font-normal text-ink2">· {f.profesional}</span> <MarcaPrioridad nivel={f.prioridad_odontologo} />
          </strong>
          <span className="truncate text-[14px] text-ink2">
            {f.item} {f.pieza}
            {f.urgente_motivo && ` · ${f.urgente_motivo}`}
          </span>
        </span>
        <span className="grid justify-items-start gap-1 text-[13px] leading-snug sm:justify-items-end sm:text-right">
          <span className="text-ink2">{donde(f)}</span>
          <span className="flex flex-wrap items-center gap-1.5 sm:justify-end">
            {f.le_toca && <Badge tone="accion">Te toca</Badge>}
            {f.vence && <span className={cn(f.grupo === 'demorada' ? 'font-semibold text-ba' : 'text-ink3')}>para {momento(f.vence)}</span>}
            {tambien.length > 0 && <span className="text-ink3">· también {tambien.join(', ')}</span>}
          </span>
        </span>
      </Link>
    </li>
  )
}

export function Prioridades() {
  const q = useQuery({
    queryKey: ['prioridades'],
    queryFn: () => pedir(api.GET('/api/vistas/prioridades')),
    // Queda abierta en el taller: un urgente nuevo tiene que aparecer sin recargar.
    refetchInterval: 60_000,
  })
  const datos = q.data
  const hay = datos ? datos.casos.length : 0

  return (
    <div className="grid gap-4.5">
      <header className="grid gap-1">
        <h1 className="m-0 text-[30px] leading-tight font-semibold tracking-tight">Prioridades</h1>
        <p className="m-0 text-ink3">Qué hacer primero. Dentro de cada grupo va primero lo que le toca a tu rol.</p>
      </header>
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!datos && !q.error && <p className="m-0 text-ink3">Cargando…</p>}
      {datos && hay === 0 && <Aviso tono="ok">Nada pide atención: no hay urgentes, cambios sin leer ni demoras.</Aviso>}
      {datos &&
        GRUPOS.map((g) => {
          const filas = datos.casos.filter((f) => f.grupo === g.id)
          if (filas.length === 0) return null
          return (
            <Card key={g.id} className={cn('grid content-start gap-3 p-5', g.id === 'urgente' && 'border-2 border-ba')} aria-labelledby={`prio-${g.id}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`prio-${g.id}`} className={cn('m-0 text-[20px] font-semibold', g.id === 'urgente' && 'text-ba')}>
                  {g.titulo} <span className="font-normal text-ink3">· {datos.totales[g.id]}</span>
                </h2>
                <span className="text-[14px] text-ink2">{g.ayuda}</span>
              </div>
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {filas.map((f) => (
                  <FilaDePrioridad key={f.caso} f={f} />
                ))}
              </ul>
            </Card>
          )
        })}
    </div>
  )
}

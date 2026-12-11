/**
 * Modo tele (S14d): "Hoy" en letra grande para una pantalla del taller que reemplace al pizarrón.
 * Sin botones ni enlaces (nadie la toca), se refresca sola y tiene alto contraste. Entra con la cuenta
 * de rol "pantalla", que solo puede leer esto. Lo que se muestra sale de `/api/vistas/hoy`.
 */
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { momento, NOMBRE_ROL } from '../lib/casos'
import { paraQuien } from '../lib/pizarron'
import { cn } from '../lib/utils'
import { ListaDeUrgentes } from '../components/Urgente'

type Nota = Esquemas['NotaDelDia']

/** El reloj de la tele: la hora y el día, se actualiza solo. */
function useAhora() {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 15_000)
    return () => clearInterval(t)
  }, [])
  return ahora
}

/** "lunes 7 de diciembre": el día como se dice en el taller. */
const fechaDelDia = (f: Date) => f.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Lo que no entra en la columna se desvanece en el borde en vez de cortarse a la mitad. */
const DESVANECE = 'm-0 grid min-h-0 list-none gap-3 overflow-hidden p-0 [mask-image:linear-gradient(to_bottom,black_88%,transparent)]'

const nombreRol = (rol: string) => NOMBRE_ROL[rol] ?? rol

function Columna({ titulo, cuenta, children }: { titulo: string; cuenta?: string; children: React.ReactNode }) {
  return (
    <section className="grid min-h-0 content-start gap-4 overflow-hidden rounded-[28px] border-2 border-ctl bg-sf p-6" aria-label={titulo}>
      <h2 className="m-0 flex items-baseline justify-between text-[34px] leading-none font-bold">
        {titulo}
        {cuenta && <span className="text-[26px] font-medium text-ink2">{cuenta}</span>}
      </h2>
      {children}
    </section>
  )
}

function NotaGrande({ n }: { n: Nota }) {
  const para = paraQuien(n, nombreRol)
  return (
    <li className={cn('grid grid-cols-[auto_1fr] items-baseline gap-x-4 rounded-[18px] bg-sf2 px-4 py-3', n.hecha && 'opacity-50')}>
      <strong className="min-w-[88px] text-[34px] leading-tight font-bold tabular-nums">{n.hora ?? '·'}</strong>
      <span className={cn('grid text-[30px] leading-tight', n.hecha && 'line-through')}>
        <span>{n.texto}</span>
        <span className="text-[22px] text-ink2">
          {[n.tipo, n.profesional_nombre, para].filter(Boolean).join(' · ')}
        </span>
      </span>
    </li>
  )
}

export function HoyTele() {
  const ahora = useAhora()
  const q = useQuery({
    queryKey: ['hoy', 'tele'],
    queryFn: () => pedir(api.GET('/api/vistas/hoy')),
    refetchInterval: 30_000,
    // Si se corta la red un rato, sigue mostrando lo último en vez de quedar en blanco.
    retry: true,
  })
  const datos = q.data
  const despachos = (datos?.despachos ?? []).filter((h) => h.casos.some((c) => c.estado !== 'despachado'))
  const demoradas = datos?.demoradas.casos ?? []
  const urgentes = datos?.urgentes ?? []
  // En la tele solo lo que falta hacer: lo hecho ya no hace falta mirarlo.
  const porHacer = (datos?.notas ?? []).filter((n) => !n.hecha)

  return (
    <main className={cn('grid h-dvh gap-5 bg-bg p-6 text-ink', urgentes.length > 0 ? 'grid-rows-[auto_auto_minmax(0,1fr)]' : 'grid-rows-[auto_minmax(0,1fr)]')}>
      <header className="flex items-end justify-between">
        <h1 className="m-0 text-[48px] leading-none font-bold">{fechaDelDia(ahora)}</h1>
        <p className="m-0 text-[64px] leading-none font-bold tabular-nums" aria-live="off">
          {ahora.getHours().toString().padStart(2, '0')}:{ahora.getMinutes().toString().padStart(2, '0')}
        </p>
      </header>
      {urgentes.length > 0 && (
        // Un urgente nuevo ocupa este lugar fijo arriba: "dejan todo". No se desplaza ni se desvanece.
        <section aria-label="Urgentes" className="grid gap-3">
          <ListaDeUrgentes filas={urgentes.slice(0, 3)} tele />
          {urgentes.length > 3 && <p className="m-0 text-[26px] font-semibold text-ba">y {urgentes.length - 3} urgentes más</p>}
        </section>
      )}
      {!datos ? (
        <p className="m-0 text-[32px] text-ink2">{q.error ? 'No hay conexión. Vuelvo a intentar…' : 'Cargando el día…'}</p>
      ) : (
        <div className="grid min-h-0 grid-cols-3 gap-5">
          <Columna titulo="Despachos">
            {despachos.length === 0 && <p className="m-0 text-[28px] text-ink2">No queda nada por despachar hoy.</p>}
            {despachos.map((h) => {
              const faltan = h.casos.filter((c) => c.estado === 'falta')
              return (
                <div key={h.hora ?? 'sin'} className="grid gap-1.5">
                  <p className="m-0 flex items-baseline justify-between text-[32px] leading-tight font-bold">
                    {h.hora ?? 'Sin horario'}
                    <span className={cn('text-[26px] font-semibold', faltan.length > 0 ? 'text-wa' : 'text-ok')}>{faltan.length > 0 ? `faltan ${faltan.length}` : 'listo'}</span>
                  </p>
                  {faltan.slice(0, 4).map((f) => (
                    <p key={f.caso} className="m-0 truncate text-[24px] text-ink2">
                      {f.urgente && <strong className="mr-2 text-ba">URGENTE</strong>}
                      <strong className="text-ink">{f.codigo}</strong> en {f.etapa}
                      {f.compromiso ? `, ${momento(f.compromiso)}` : ''}
                    </p>
                  ))}
                </div>
              )
            })}
          </Columna>
          <Columna titulo="Pizarrón" cuenta={porHacer.length > 0 ? `${porHacer.length} por hacer` : undefined}>
            {porHacer.length === 0 && <p className="m-0 text-[28px] text-ink2">No hay nada por hacer.</p>}
            <ul className={DESVANECE}>
              {porHacer.map((n) => (
                <NotaGrande key={n.id} n={n} />
              ))}
            </ul>
          </Columna>
          <Columna titulo="Piezas demoradas" cuenta={datos.demoradas.total > 0 ? String(datos.demoradas.total) : undefined}>
            {demoradas.length === 0 && <p className="m-0 text-[28px] text-ok">Todo a tiempo.</p>}
            <ul className={DESVANECE}>
              {demoradas.map((d) => (
                <li key={`${d.caso}-${d.etapa}`} className="rounded-[18px] bg-baS px-4 py-3 text-[28px] leading-tight">
                  {d.urgente && <strong className="mr-2 text-ba">URGENTE</strong>}
                  <strong className="font-bold">{d.codigo}</strong> en {d.etapa}
                  <span className="block text-[22px] font-semibold text-ba">
                    venció {momento(d.vence)}
                    {d.quien ? ` · ${d.quien}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </Columna>
        </div>
      )}
    </main>
  )
}

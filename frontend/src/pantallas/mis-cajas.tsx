/**
 * Lo mío de hoy para quien no está parado frente al QR (CAD, Control, Revisión, Recepción). Arriba se
 * planifica el día (qué tomo y para qué hora); abajo, todas las cajas que están en mi etapa.
 * La cabecera es la del tablero: `Portada` y, abajo, los cuatro números del día.
 */
import { useQuery } from '@tanstack/react-query'
import { api, pedir } from '../api/cliente'
import { MisCajas } from '../components/MisCajas'
import { PlanificarDia } from '../components/PlanificarDia'
import { Kpi } from '../components/ui/kpi'
import { Portada } from '../components/Portada'
import { usePlanes } from '../lib/planes'
import { puede, useYo } from '../lib/sesion'

export function MisCajasPantalla() {
  const { data: yo } = useYo()
  const planifica = puede(yo, 'planificar_dia')
  // Las mismas consultas que usa "Para tomar" y "Mi día": se comparte el caché, no se pide dos veces.
  const paraTomar = useQuery({ queryKey: ['para-tomar'], queryFn: () => pedir(api.GET('/api/vistas/para-tomar')), enabled: planifica, refetchInterval: 60_000 })
  const planes = usePlanes(planifica)
  const ya = paraTomar.data?.ya ?? []
  const mio = planes.data?.personas.find((p) => p.es_quien_mira)?.items.filter((i) => !i.hecha) ?? []
  const demoradas = ya.filter((c) => c.demorada).length
  const roles = yo?.membresia_activa?.roles?.map((r) => yo.roles_disponibles.find((x) => x.valor === r)?.nombre ?? r) ?? []

  return (
    <div className="mx-auto grid w-full max-w-[1180px] gap-4">
      <Portada titulo="Mis cajas" bajada="Armá tu día: tomá lo que vas a hacer y decí para qué hora lo tenés listo." pie={roles.length ? roles.slice(0, 3).join(' · ') : undefined} />
      {planifica && paraTomar.data && (
        <section aria-label="Indicadores" className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
          <Kpi label="Para tomar" valor={ya.length} />
          <Kpi label="Te llegan" valor={paraTomar.data.llega.length} />
          <Kpi label="En mi día" valor={mio.length} />
          <Kpi label="Demoradas" valor={demoradas} tono={demoradas ? 'ba' : undefined} />
        </section>
      )}
      {planifica && <PlanificarDia />}
      <div className="w-full max-w-[640px]">
        <MisCajas />
      </div>
    </div>
  )
}

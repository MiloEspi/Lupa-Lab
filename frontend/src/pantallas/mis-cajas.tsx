/**
 * Lo mío de hoy para quien no está parado frente al QR (CAD, Control, Revisión, Recepción). Arriba se
 * planifica el día (qué tomo y para qué hora); abajo, todas las cajas que están en mi etapa.
 * El encabezado sigue la estética de Casos: rótulo, título vivo y cuatro números del día.
 */
import { useQuery } from '@tanstack/react-query'
import { api, pedir } from '../api/cliente'
import { MisCajas } from '../components/MisCajas'
import { PlanificarDia } from '../components/PlanificarDia'
import { Card } from '../components/ui/card'
import { Rotulo } from '../components/ui/flotante'
import { CampoLuz, CodigoVivo } from '../components/ui/luz'
import { usePlanes } from '../lib/planes'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'

function Numero({ valor, etiqueta, tono }: { valor: number | string; etiqueta: string; tono?: 'wa' | 'ba' }) {
  return (
    <div className="grid min-w-[96px] content-start gap-0.5 rounded-[18px] border border-ln/80 bg-[linear-gradient(160deg,color-mix(in_srgb,var(--sf)_80%,transparent),color-mix(in_srgb,var(--sf)_40%,transparent))] px-4 max-sm:min-w-0 max-sm:rounded-[14px] max-sm:px-2.5 max-sm:py-2 py-3 shadow-[0_1px_0_rgb(255_255_255/.8)_inset] backdrop-blur">
      <span className={cn('display text-[32px] leading-none font-bold tracking-tight', tono === 'wa' ? 'text-wa' : tono === 'ba' ? 'text-ba' : 'text-ink')}>{valor}</span>
      <span className="rotulo text-[10.5px]! max-sm:tracking-normal!">{etiqueta}</span>
    </div>
  )
}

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
      <Card tono="tinte" className="relative grid gap-5 p-5 max-sm:gap-3 max-sm:p-4 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <CampoLuz />
        <div className="grid gap-3">
          <Rotulo>Mis cajas · {roles.length ? roles.slice(0, 3).join(' · ') : 'lo que me toca'}</Rotulo>
          <h1 className="m-0 my-1 flex leading-none">
            <CodigoVivo numero="Mis cajas" className="text-[clamp(38px,7vw,88px)]" />
          </h1>
          <p className="m-0 max-w-[520px] text-[17px] text-ink2 max-sm:hidden">Armá tu día: tomá lo que vas a hacer y decí para qué hora lo tenés listo.</p>
        </div>
        {planifica && paraTomar.data && (
          <div className="flex flex-wrap gap-2.5 max-sm:grid max-sm:grid-cols-4 max-sm:gap-1.5">
            <Numero valor={ya.length} etiqueta="Para tomar" />
            <Numero valor={paraTomar.data.llega.length} etiqueta="Te llegan" />
            <Numero valor={mio.length} etiqueta="En mi día" />
            <Numero valor={demoradas} etiqueta="Demoradas" tono={demoradas ? 'ba' : undefined} />
          </div>
        )}
      </Card>
      {planifica && <PlanificarDia />}
      <div className="w-full max-w-[640px]">
        <MisCajas />
      </div>
    </div>
  )
}

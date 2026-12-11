/**
 * Lo mío de hoy para quien no está parado frente al QR (CAD, Control, Revisión, Recepción). Arriba se
 * planifica el día (qué tomo y para qué hora); abajo, todas las cajas que están en mi etapa.
 */
import { MisCajas } from '../components/MisCajas'
import { PlanificarDia } from '../components/PlanificarDia'
import { puede, useYo } from '../lib/sesion'

export function MisCajasPantalla() {
  const { data: yo } = useYo()
  return (
    <div className="mx-auto grid w-full max-w-[1120px] gap-4">
      <header>
        <h1 className="m-0 text-[28px] leading-tight">Mis cajas</h1>
        <p className="m-0 text-ink3">Armá tu día: tomá lo que vas a hacer y decí para qué hora lo tenés listo.</p>
      </header>
      {puede(yo, 'planificar_dia') && <PlanificarDia />}
      <div className="w-full max-w-[640px]">
        <MisCajas />
      </div>
    </div>
  )
}

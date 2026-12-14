/**
 * Lo común de cargar un pedido, para el formulario del odontólogo. Nuevo caso tiene su propia copia:
 * cuando se termine de rediseñar, que importe de acá.
 */
import type { TipoArchivo } from './subir'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export type DiaHabil = { clave: string; semana: string; dia: number; mes: number; habiles: number }
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** Los próximos días en que el laboratorio despacha: sin fines de semana ni sus feriados. */
export function proximosHabiles(cantidad: number, feriados: readonly string[] = []): DiaHabil[] {
  const out: DiaHabil[] = []
  const d = new Date()
  while (out.length < cantidad) {
    d.setDate(d.getDate() + 1)
    if (d.getDay() === 0 || d.getDay() === 6 || feriados.includes(iso(d))) continue
    out.push({ clave: iso(d), semana: SEMANA[d.getDay()], dia: d.getDate(), mes: d.getMonth() + 1, habiles: out.length + 1 })
  }
  return out
}

export const tipoDeArchivo = (nombre: string): TipoArchivo => {
  const e = nombre.split('.').pop()?.toLowerCase() ?? ''
  if (['stl', 'ply', 'obj'].includes(e)) return 'escaneo'
  if (['jpg', 'jpeg', 'png', 'heic', 'webp'].includes(e)) return 'foto'
  return 'otro'
}

const RESTAURACION: Record<string, string> = { Coronas: 'crown', Implantes: 'crown', Incrustaciones: 'inlay', Carillas: 'veneer' }
const materialLupa = (m: string) => (/zirconi/i.test(m) ? 'zircon' : /disilicato|e\.?max/i.test(m) ? 'emax' : /metalocer|metal-cer/i.test(m) ? 'metal-ceramic' : /^metal/i.test(m) ? 'metal' : undefined)

/** Las piezas con el formato del odontograma de Lupa (JSON v2.10). */
export function piezasLupa(piezas: string[], familia: string, soporte: 'munon' | 'implante', material: string | null) {
  const tipo = RESTAURACION[familia]
  const mat = material ? materialLupa(material) : undefined
  return Object.fromEntries(
    piezas.map((p) => [
      p,
      {
        toothSelection: soporte === 'implante' ? 'implant' : 'tooth-base',
        ...(soporte === 'munon' ? { toothSubstrate: 'crownprep' } : {}),
        ...(tipo ? { restorationType: tipo } : {}),
        ...(mat ? { restorationMaterial: mat } : {}),
      },
    ]),
  )
}

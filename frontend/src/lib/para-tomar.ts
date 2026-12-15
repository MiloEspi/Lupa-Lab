/**
 * Cómo se mira "Para tomar": agrupado por etapa (lo que más le sirve a quien tiene varias etapas),
 * por fecha (qué vence primero) o por tipo de trabajo, y filtrado por etapa o tipo. El agrupado se
 * recuerda en este navegador; los filtros no, para no esconder cajas sin querer al día siguiente.
 */
import { useState } from 'react'
import type { Esquemas } from '../api/cliente'

export type Apuro = 'vencida' | 'hoy' | 'normal'

/** Qué tan apurada está una fecha: vencida, vence hoy o tranquila. */
export function apuroDe(iso: string | null | undefined, ahora: number): Apuro {
  if (!iso) return 'normal'
  const f = new Date(iso)
  if (f.getTime() <= ahora) return 'vencida'
  return f.toDateString() === new Date(ahora).toDateString() ? 'hoy' : 'normal'
}

type Caja = Esquemas['Caja']
export type Filtrable = { etapa: string; familia: string; color_familia: string; orden: number }

export type Agrupar = 'etapa' | 'fecha' | 'tipo'
export type Filtro = { agrupar: Agrupar; etapa: string | null; tipo: string | null }

const CLAVE = 'lupa:para-tomar:agrupar'

export function useFiltroParaTomar() {
  const [filtro, setFiltro] = useState<Filtro>(() => {
    const v = localStorage.getItem(CLAVE)
    return { agrupar: v === 'fecha' || v === 'tipo' ? v : 'etapa', etapa: null, tipo: null }
  })
  const poner = (f: Filtro) => {
    localStorage.setItem(CLAVE, f.agrupar)
    setFiltro(f)
  }
  return [filtro, poner] as const
}

/** Los valores distintos con cuántas cajas tiene cada uno, en el orden del proceso (etapas) o alfabético (tipos). */
export function contar<T extends Filtrable>(todas: T[], campo: 'etapa' | 'familia') {
  const m = new Map<string, { n: number; orden: number; color: string }>()
  for (const f of todas) {
    const v = m.get(f[campo]) ?? { n: 0, orden: f.orden, color: f.color_familia }
    m.set(f[campo], { n: v.n + 1, orden: Math.min(v.orden, f.orden), color: v.color })
  }
  return [...m.entries()].sort((a, b) => (campo === 'etapa' ? a[1].orden - b[1].orden : a[0].localeCompare(b[0]))).map(([valor, d]) => ({ valor, ...d }))
}

const DIA = 86_400_000
const inicioDelDia = (t: number) => new Date(new Date(t).toDateString()).getTime()

/** El tramo de fecha de una caja: lo vencido arriba, después hoy, mañana, la semana y el resto. */
function tramo(c: Caja, ahora: number) {
  const iso = c.vence ?? c.fecha_prometida
  if (!iso) return { clave: '6', titulo: 'Sin fecha' }
  const t = new Date(iso).getTime()
  const hoy = inicioDelDia(ahora)
  if (t <= ahora || c.demorada) return { clave: '1', titulo: 'Vencidas' }
  if (t < hoy + DIA) return { clave: '2', titulo: 'Vencen hoy' }
  if (t < hoy + 2 * DIA) return { clave: '3', titulo: 'Mañana' }
  if (t < hoy + 7 * DIA) return { clave: '4', titulo: 'Esta semana' }
  return { clave: '5', titulo: 'Más adelante' }
}

/** Urgentes primero, después lo demorado y lo que vence antes. */
const prioridad = (a: Caja, b: Caja) =>
  Number(b.urgente) - Number(a.urgente) ||
  Number(b.demorada) - Number(a.demorada) ||
  (a.vence ?? a.fecha_prometida ?? '9').localeCompare(b.vence ?? b.fecha_prometida ?? '9') ||
  a.codigo.localeCompare(b.codigo)

export function agrupar(cajas: Caja[], modo: Agrupar, ahora: number) {
  const grupos = new Map<string, { clave: string; titulo: string; color?: string; orden: number; cajas: Caja[] }>()
  for (const c of cajas) {
    const g =
      modo === 'etapa'
        ? { clave: c.etapa, titulo: c.etapa, orden: c.orden }
        : modo === 'tipo'
          ? { clave: c.familia, titulo: c.familia, color: c.color_familia, orden: 0 }
          : { ...tramo(c, ahora), orden: 0 }
    const actual = grupos.get(g.clave) ?? { ...g, cajas: [] }
    actual.orden = Math.min(actual.orden, g.orden)
    actual.cajas.push(c)
    grupos.set(g.clave, actual)
  }
  return [...grupos.values()]
    .sort((a, b) => a.orden - b.orden || a.clave.localeCompare(b.clave))
    .map((g) => ({ ...g, cajas: g.cajas.sort(prioridad) }))
}

/** Los títulos de cada grupo se muestran solo si hay más de uno: con uno solo no agregan nada. */
export const agruparVisible = (cajas: Caja[], modo: Agrupar) => new Set(cajas.map((c) => (modo === 'etapa' ? c.etapa : modo === 'tipo' ? c.familia : null))).size > 1 || modo === 'fecha'

type ItemDePlan = Esquemas['ItemDePlan']
type MarcaDePlan = { texto: string; tono: 'ba' | 'wa' | 'ok' | 'in' | 'neutro' }

/**
 * El único estado que se muestra de una etapa del plan, por prioridad: Terminada › Sin terminar/Tarde
 * (solo si su hora ya pasó: si no, habla de una hora anterior y confunde) › Vence antes › En marcha ›
 * Todavía no llegó. El cumplimiento lo ve solo Supervisión.
 */
export function estadoDePlan(i: ItemDePlan, { conCumplimiento = false, pasado = false } = {}): MarcaDePlan | null {
  const cumple = conCumplimiento && (pasado || !!i.hecha) ? i.cumplimiento : null
  if (i.hecha) return cumple === 'tarde' ? { texto: 'Terminada tarde', tono: 'wa' } : { texto: 'Terminada', tono: 'ok' }
  if (pasado) return cumple === 'no_llego' || !cumple ? { texto: 'Sin terminar', tono: 'ba' } : { texto: 'Tarde', tono: 'wa' }
  if (i.no_llega) return { texto: 'Vence antes', tono: 'wa' }
  if (i.iniciada) return { texto: 'En marcha', tono: 'in' }
  if (i.estado === 'pendiente') return { texto: 'Todavía no llegó', tono: 'neutro' }
  return null
}

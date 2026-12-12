/** Qué trae `/api/vistas/indicadores`, cómo se nombra y cómo se escribe cada número del tablero. */
import type { CSSProperties } from 'react'
import type { Esquemas } from '../../api/cliente'

export type Indicadores = Esquemas['Indicadores']
export type Parte = Esquemas['ParteDelTiempo']['parte']

/** Las pantallas del tablero. "Ahora" mira el día; las demás, meses. */
export const DETALLES = ['resumen', 'tiempos', 'equipo', 'trabajos', 'odontologos', 'problemas', 'trazabilidad'] as const
export type Detalle = (typeof DETALLES)[number]
export type Vista = 'ahora' | Detalle

/**
 * Los colores de los datos. El color sigue a lo que el dato es, en todas las vistas. En el taller todo
 * es azul: lleno si alguien trabaja la pieza, rayado si la pieza está quieta en la fila. Lo demás tiene
 * su color, y el gris es a propósito neutro (lo que no depende del taller o no se sabe).
 */
export const COLOR = { trabajo: '#1F5BD8', fila: '#4A7BE0', odontologo: '#0B8F7A', frenado: '#5A48D0', entran: '#C77700', gris: '#80889A' }

/**
 * El color de cada área del laboratorio: una etapa se pinta del color de quien la hace. Los cinco se
 * distinguen entre sí también con daltonismo, y siempre van con el nombre al lado.
 */
const AREAS: Record<string, string> = { recepcion: '#C77700', revision: '#0B8F7A', cad: '#5C31A3', produccion: '#2F6FE8', control: '#A3235A' }
export const colorArea = (rol: string | null | undefined) => AREAS[rol ?? ''] ?? COLOR.gris

/** Los tonos de una ficha (ver identidad.css) sacados del color del área. */
export function tonoArea(rol: string) {
  const c = colorArea(rol)
  const con = (parte: number, otro = 'white') => `color-mix(in srgb, ${c} ${parte}%, ${otro})`
  return { '--t': c, '--tS': con(10), '--tB': con(32), '--tBh': con(55), '--tT': con(80, 'black') } as CSSProperties
}

export const PARTES: Record<Parte, { nombre: string; que: string; color: string; rayado?: boolean }> = {
  trabajo: { nombre: 'Se trabaja', que: 'Alguien tiene la pieza en la mano.', color: COLOR.trabajo },
  fila: { nombre: 'Espera en la fila', que: 'Lista para la etapa, pero nadie la empezó.', color: COLOR.fila, rayado: true },
  odontologo: { nombre: 'Con el odontólogo', que: 'Pruebas en el consultorio y respuestas que se esperan.', color: COLOR.odontologo },
  frenado: { nombre: 'Frenado', que: 'En pausa, o con un cambio que falta leer.', color: COLOR.frenado },
  rehacer: { nombre: 'Se rehace', que: 'Volvió a una etapa anterior.', color: COLOR.frenado, rayado: true },
  despacho: { nombre: 'Espera el despacho', que: 'Terminado, pero todavía en el laboratorio.', color: COLOR.gris },
  sin_detalle: { nombre: 'No se sabe', que: 'Nadie tocó “Iniciar”: no se sabe si esperó o se trabajó.', color: COLOR.gris, rayado: true },
}

export const fondoDe = (p: { color: string; rayado?: boolean }) =>
  p.rayado ? `repeating-linear-gradient(135deg, ${p.color} 0 2.5px, color-mix(in srgb, ${p.color} 20%, white) 2.5px 6.5px)` : p.color

const es = (n: number, decimales = 0) => n.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: decimales })
const NADA = 'sin datos'

export const entero = (n: number) => es(n)
export const pct = (p: number | null | undefined) => (p == null ? NADA : p > 0 && p < 0.005 ? 'menos del 1 %' : `${es(p * 100)} %`)
export const dias = (d: number | null | undefined) => (d == null ? NADA : `${es(d, 1)} ${d === 1 ? 'día' : 'días'}`)
export const plural = (n: number, uno: string, varios: string) => `${entero(n)} ${n === 1 ? uno : varios}`

/** Horas de jornada: "30 min", "4 h", "1,5 días". Un día es lo que el laboratorio está abierto. */
export function horas(h: number | null | undefined, porDia: number) {
  if (h == null) return NADA
  if (h === 0) return '0 min'
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`
  if (h < porDia * 1.5) return `${es(h, 1)} h`
  return dias(Math.round((h / porDia) * 10) / 10)
}

export const semanaCorta = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number)
  return `${d}/${m}`
}

type Campo = 'a_tiempo' | 'dias_mediana' | 'trabajando' | 'entregados' | 'reclamos_parte'
const FORMATO: Record<Campo, (n: number | null) => string> = { a_tiempo: pct, trabajando: pct, reclamos_parte: pct, dias_mediana: dias, entregados: (n) => entero(n ?? 0) }

/** El mismo número en el período anterior y para dónde se movió. No dice si es bueno o malo: eso lo sabe el laboratorio. */
export function antesDe(d: Indicadores, campo: Campo) {
  const hoy = d.titulares[campo]
  const antes = d.previos?.[campo]
  if (hoy == null || antes == null) return null
  const f = FORMATO[campo]
  return { texto: f(antes), sentido: f(hoy) === f(antes) ? 0 : Math.sign(hoy - antes) }
}

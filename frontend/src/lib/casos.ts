/**
 * Cómo se muestra un caso de la API en las listas (tarjetas, filas, navegador) y el estado de la
 * vista de "Casos" (búsqueda, filtro y modo). La vista vive fuera de las pantallas para que al
 * entrar a un caso y volver la lista siga como estaba.
 */
import { useSyncExternalStore } from 'react'
import type { Esquemas } from '../api/cliente'

export type Caso = Esquemas['Caso']
export type Trabajo = Esquemas['Trabajo']

const NOMBRE_DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

/** "2026-11-20" -> Date local (sin corrimiento por zona horaria). */
export const fechaLocal = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}
export const fechaCorta = (iso?: string | null) => {
  if (!iso) return 'sin fecha'
  const f = fechaLocal(iso)
  return `${NOMBRE_DIA[f.getDay()]} ${f.getDate()}/${f.getMonth() + 1}`
}

const dosCifras = (n: number) => String(n).padStart(2, '0')

export const DIAS_LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] as const

/** "miércoles 9 de diciembre" (sin el año: el que mira siempre está en el año en curso). */
export const fechaLarga = (f: Date) => `${DIAS_LARGO[f.getDay()]} ${f.getDate()} de ${MESES[f.getMonth()]}`

/** "martes 8": el día de la semana y el número. El mes solo si no es el de hoy ("martes 5 de enero"). */
export const diaTexto = (f: Date, hoy = new Date()) =>
  `${DIAS_LARGO[f.getDay()]} ${f.getDate()}${f.getMonth() !== hoy.getMonth() ? ` de ${MESES[f.getMonth()]}` : ''}`

/** Cuántos días calendario faltan de `hoy` a `f` (negativo si ya pasó). */
export const diasDesde = (f: Date, hoy = new Date()) =>
  Math.round((new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime() - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime()) / 86_400_000)

/** "hoy", "mañana", "ayer", "en 3 días" o "hace 2 días": el día dicho como se habla. */
export function diaRelativo(f: Date, hoy = new Date()) {
  const n = diasDesde(f, hoy)
  if (n === 0) return 'hoy'
  if (n === 1) return 'mañana'
  if (n === -1) return 'ayer'
  return n > 0 ? `en ${n} días` : `hace ${-n} días`
}

/** Un momento de la API ("2026-12-16T10:00:00-03:00") como se lee en el taller: "hoy 10:00",
 * "mañana 10:00" o "mié 16/12 10:00". */
export function momento(iso?: string | null, hoy = new Date()) {
  if (!iso) return 'sin fecha'
  const f = new Date(iso)
  const hora = `${dosCifras(f.getHours())}:${dosCifras(f.getMinutes())}`
  const dia = new Date(f.getFullYear(), f.getMonth(), f.getDate())
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  const dias = Math.round((dia.getTime() - base.getTime()) / 86_400_000)
  if (dias === 0) return `hoy ${hora}`
  if (dias === 1) return `mañana ${hora}`
  if (dias === -1) return `ayer ${hora}`
  return `${NOMBRE_DIA[f.getDay()]} ${f.getDate()}/${f.getMonth() + 1} ${hora}`
}

/** Cuánto hace que venció, en palabras cortas: "hace 3 h", "hace 2 días". */
export function haceCuanto(horas: number) {
  if (horas < 1) return 'recién'
  if (horas < 24) return `hace ${horas} h`
  const dias = Math.floor(horas / 24)
  return `hace ${dias} ${dias === 1 ? 'día' : 'días'}`
}

/** "2026-12-16" y "10:00" -> "mié 16/12 a las 10:00". */
export const despachoTexto = (fecha?: string | null, hora?: string | null) =>
  fecha ? `${fechaCorta(fecha)}${hora ? ` a las ${hora}` : ''}` : 'sin fecha'

/** Cuándo sale, siempre con el día: "sale hoy 11:00", "sale jue 17/12 11:00" o, si ya pasó, "era para jue 10/12 10:00". */
export function saleTexto(fecha?: string | null, hora?: string | null, ahora = new Date()) {
  if (!fecha) return ''
  if (hora) return `${new Date(`${fecha}T${hora}`) < ahora ? 'era para' : 'sale'} ${momento(`${fecha}T${hora}`, ahora)}`
  const dias = diasDesde(fechaLocal(fecha), ahora)
  return `${dias < 0 ? 'era para' : 'sale'} ${Math.abs(dias) <= 1 ? diaRelativo(fechaLocal(fecha), ahora) : fechaCorta(fecha)}`
}

/** "2026-12-16" de una fecha local (sin corrimiento por zona horaria). */
export const isoLocal = (f: Date) => `${f.getFullYear()}-${dosCifras(f.getMonth() + 1)}-${dosCifras(f.getDate())}`

/** "14:05" de una fecha local. */
export const horaDe = (f: Date) => `${dosCifras(f.getHours())}:${dosCifras(f.getMinutes())}`

/** Lunes a viernes y no feriado del laboratorio (los feriados vienen como "2026-12-08"). */
export const esHabil = (f: Date, feriados: readonly string[] = []) => f.getDay() !== 0 && f.getDay() !== 6 && !feriados.includes(isoLocal(f))

/** El día hábil siguiente (o anterior) a una fecha "2026-12-07", salteando fines de semana y feriados. */
export function otroDiaHabil(iso: string, paso: 1 | -1, feriados: readonly string[] = []) {
  const d = fechaLocal(iso)
  do d.setDate(d.getDate() + paso)
  while (!esHabil(d, feriados))
  return isoLocal(d)
}

/** Días hábiles (lunes a viernes) entre hoy y la fecha. Negativo si ya pasó. */
export function habilesHasta(iso: string, hoy = new Date()) {
  const desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  const hasta = fechaLocal(iso)
  const signo = hasta >= desde ? 1 : -1
  let n = 0
  const d = new Date(desde)
  while (signo > 0 ? d < hasta : d > hasta) {
    d.setDate(d.getDate() + signo)
    if (d.getDay() !== 0 && d.getDay() !== 6) n += signo
  }
  return n
}

/** Piezas del primer trabajo: "36", "24 a 26" o "11, 21". */
/** "Corona · Libres de metal", pero "Placas" a secas si la familia ya dice qué es: no repetir. */
export const rotuloDeTrabajo = (queEs: string, familia: string) => (!queEs || familia.toLowerCase().startsWith(queEs.toLowerCase().slice(0, 5)) ? familia : `${queEs} · ${familia}`)

export function piezasDe(t?: Trabajo) {
  const lista = Object.keys((t?.piezas as Record<string, unknown>) ?? {}).sort()
  // Lo que va en una arcada entera no tiene piezas: se dice cuál.
  if (lista.length === 0) return ({ superior: 'Arcada sup.', inferior: 'Arcada inf.', ambas: 'Las dos arcadas' } as Record<string, string>)[t?.arcada ?? ''] ?? '—'
  const nums = lista.map(Number)
  const seguidas = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1)
  return lista.length > 2 && seguidas ? `${lista[0]} a ${lista[lista.length - 1]}` : lista.join(', ')
}

const SOPORTE: Record<string, string> = { munon: ' sobre muñón', implante: ' sobre implante' }
export const tituloTrabajo = (t?: Trabajo) => (t ? `${t.familia} · ${t.item_nombre}${SOPORTE[t.soporte ?? ''] ?? ''}` : 'Sin trabajo')

/** Índice de la etapa actual en la ruta (igual al largo si ya pasó por todas). */
export const indiceEtapa = (t?: Trabajo) => (t?.etapa_actual ? t.etapa_actual.orden - 1 : (t?.etapas.length ?? 0))
export const nombresEtapas = (t?: Trabajo) => t?.etapas.map((e) => e.nombre) ?? []

export type Tono = 'vencido' | 'frenado' | 'alerta' | 'normal'
/** El color de cada estado, igual en todas las pantallas (IDENTIDAD.md): rojo vencido, ámbar atención. */
export const TONO_ESTADO: Record<Tono, string> = { vencido: 'font-semibold text-ba', frenado: 'font-semibold text-wa', alerta: 'font-semibold text-wa', normal: 'text-ink3' }

/** Pasó el día prometido y sigue abierto (aunque además esté pausado o en espera). */
export const atrasado = (c: Caso) => c.estado === 'abierto' && !!c.fecha_prometida && diasDesde(fechaLocal(c.fecha_prometida)) < 0

/** Qué se dice de un caso en la lista: lo frenado, lo atrasado, si vence pronto, o cuánto falta. */
export function estadoCaso(c: Caso): { texto: string; tono: Tono } {
  if (c.estado === 'entregado') return { texto: 'Entregado', tono: 'normal' }
  if (c.estado === 'cancelado') return { texto: 'Cancelado', tono: 'normal' }
  if (c.cambio_pendiente) return { texto: 'Cambio sin confirmar', tono: 'frenado' }
  if (c.en_espera) return { texto: 'En espera del odontólogo', tono: 'frenado' }
  if (c.pausado) return { texto: 'Pausado', tono: 'frenado' }
  if (!c.fecha_prometida) return { texto: 'Sin fecha prometida', tono: 'normal' }
  if (atrasado(c)) return { texto: 'Atrasado', tono: 'vencido' }
  const dia = fechaLocal(c.fecha_prometida)
  const dias = diasDesde(dia)
  if (dias === 0) return { texto: 'Vence hoy', tono: 'alerta' }
  if (dias === 1) return { texto: 'Vence mañana', tono: 'alerta' }
  // El próximo día hábil no siempre es mañana: un viernes, lo del lunes "vence el lunes".
  const faltan = habilesHasta(c.fecha_prometida)
  if (faltan <= 1) return { texto: `Vence el ${DIAS_LARGO[dia.getDay()]}`, tono: 'alerta' }
  return { texto: `Faltan ${faltan} días hábiles`, tono: 'normal' }
}

const grupoEtapa = (c: Caso) => {
  const rol = c.trabajos[0]?.etapa_actual?.rol
  return rol === 'recepcion' || rol === 'revision' ? 'revision' : rol === 'cad' ? 'diseno' : rol ? 'produccion' : 'listo'
}

export type FiltroCasos = 'todos' | 'urgentes' | 'atrasados' | 'pronto' | 'frenados' | 'revision' | 'diseno' | 'produccion'
export const FILTROS: { id: FiltroCasos; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'urgentes', label: 'Urgentes' },
  { id: 'atrasados', label: 'Atrasados' },
  { id: 'pronto', label: 'Vencen pronto' },
  { id: 'frenados', label: 'Frenados' },
  { id: 'revision', label: 'Revisión' },
  { id: 'diseno', label: 'Diseño' },
  { id: 'produccion', label: 'Producción' },
]
const PASA: Record<FiltroCasos, (c: Caso) => boolean> = {
  todos: () => true,
  urgentes: (c) => c.urgente,
  atrasados: atrasado,
  pronto: (c) => estadoCaso(c).tono === 'alerta',
  frenados: (c) => estadoCaso(c).tono === 'frenado',
  revision: (c) => grupoEtapa(c) === 'revision',
  diseno: (c) => grupoEtapa(c) === 'diseno',
  produccion: (c) => grupoEtapa(c) === 'produccion',
}
export const contarFiltro = (casos: Caso[], f: FiltroCasos) => casos.filter(PASA[f]).length

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Todas las palabras tienen que aparecer: número (con o sin guion), pieza, doctor, clínica, trabajo, etapa. */
function coincide(c: Caso, q: string) {
  const palabras = plano(q).split(/\s+/).filter(Boolean)
  if (!palabras.length) return true
  const t = c.trabajos[0]
  const pajar = plano(
    [c.codigo, c.codigo.replace('-', ''), String(c.numero), piezasDe(t), tituloTrabajo(t), t?.material, t?.color, c.profesional.nombre, c.cliente.nombre, c.paciente, t?.etapa_actual?.nombre].join(' '),
  )
  return palabras.every((p) => pajar.includes(p))
}

/** Orden base: primero lo urgente, después lo atrasado y lo frenado, lo que vence pronto y el resto por número. */
const peso = (c: Caso) => (c.urgente ? 0 : { vencido: 1, frenado: 1, alerta: 2, normal: 3 }[estadoCaso(c).tono])
export const ordenar = (casos: Caso[]) => [...casos].sort((a, b) => peso(a) - peso(b) || a.numero - b.numero)

export type ModoLista = 'tarjetas' | 'lista'
export type VistaCasos = { filtro: FiltroCasos; q: string; modo: ModoLista }

let vista: VistaCasos = { filtro: 'todos', q: '', modo: 'tarjetas' }
const oyentes = new Set<() => void>()

export const useVistaCasos = () =>
  useSyncExternalStore(
    (f) => {
      oyentes.add(f)
      return () => void oyentes.delete(f)
    },
    () => vista,
  )

export const vistaCasos = {
  poner(parcial: Partial<VistaCasos>) {
    vista = { ...vista, ...parcial }
    oyentes.forEach((f) => f())
  },
}

export const filtrar = (casos: Caso[], v: Pick<VistaCasos, 'filtro' | 'q'>) => casos.filter((c) => PASA[v.filtro](c) && coincide(c, v.q))

/** Variables CSS que repintan todo con el color de la familia (acento, su texto y su tinte). */
export const coloresDeFamilia = (hex?: string) =>
  hex
    ? ({ '--ac': hex, '--acT': `color-mix(in srgb, ${hex} 84%, black)`, '--acS': `color-mix(in srgb, ${hex} 11%, white)`, '--acI': '#FFFFFF' } as Record<string, string>)
    : undefined

/** Tono aproximado de cada color de la guía VITA, para la muestra al lado del nombre. */
export const TONOS_VITA: Record<string, string> = { A1: '#F4EBD6', A2: '#EEE0C2', A3: '#E6D2AC', 'A3.5': '#E0C89E', A4: '#D6B988', B1: '#F3ECD9', B2: '#EBDDBE', B3: '#E2CFA6', B4: '#D9C192', C1: '#E5DCC8', C2: '#DCCFB4', C3: '#D2C3A3', C4: '#C6B48F', D2: '#E8DFCF', D3: '#DDD1BC', D4: '#D3C5AC' }

export const NOMBRE_ROL: Record<string, string> = { recepcion: 'Recepción', revision: 'Revisión técnica', cad: 'CAD', produccion: 'Producción', control: 'Control', supervision: 'Supervisión', administracion: 'Administración', pantalla: 'Pantalla del taller' }

const DIENTES = ['incisivo central', 'incisivo lateral', 'canino', 'primer premolar', 'segundo premolar', 'primer molar', 'segundo molar', 'tercer molar']
const CUADRANTES: Record<string, string> = { '1': 'superior derecho', '2': 'superior izquierdo', '3': 'inferior izquierdo', '4': 'inferior derecho' }
/** "36" -> "Primer molar inferior izquierdo (cuadrante 3)." */
export function describirPieza(p: string) {
  const diente = DIENTES[Number(p[1]) - 1]
  const cuadrante = CUADRANTES[p[0] ?? '']
  if (!diente || !cuadrante || p.length !== 2) return ''
  return `${diente[0].toUpperCase()}${diente.slice(1)} ${cuadrante} (cuadrante ${p[0]}).`
}

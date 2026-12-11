/**
 * Las secciones del menú lateral, agrupadas en el orden en que se usan: lo mío, el recorrido del caso
 * por el laboratorio y la gestión. Las usan el menú (marco.tsx) y el buscador Ctrl+K ("Ir a…").
 * Los fijados de cada persona se guardan en este navegador (localStorage), por usuario y laboratorio.
 */
import {
  Activity,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Flag,
  FolderOpen,
  Inbox,
  PackageCheck,
  SquareKanban,
  Stethoscope,
  Tag,
  Truck,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { puede, useYo } from '../lib/sesion'

export type Enlace = {
  a: string
  texto: string
  icono: LucideIcon
  permiso?: string
  algunRol?: string[]
  fin?: boolean
  /** Número al costado: casos por revisar o avisos sin leer. */
  cuenta?: 'revision' | 'avisos'
  /** Otras palabras con que alguien puede buscarlo en Ctrl+K. */
  alias?: string
}

/** El tono tiñe solo el ícono: azul lo mío, ámbar el trabajo en curso, gris lo administrativo. */
export type Grupo = { id: string; titulo: string; tono: 'ac' | 'wa' | 'ink3'; enlaces: Enlace[] }

/** Quienes tienen etapas propias en la ruta: son los que usan "Mis cajas". Supervisión ve todo en el Tablero. */
const ROLES_DE_ETAPA = ['recepcion', 'revision', 'cad', 'produccion', 'control']

export const GRUPOS: Grupo[] = [
  {
    id: 'mio',
    titulo: 'Mi trabajo',
    tono: 'ac',
    enlaces: [
      { a: '/entrada', texto: 'Entrada', icono: Inbox, cuenta: 'avisos', alias: 'menciones avisos etiquetas notificaciones @' },
      { a: '/hoy', texto: 'Hoy', icono: CalendarDays, permiso: 'ver_hoy', alias: 'día agenda' },
      { a: '/revision', texto: 'Revisión técnica', icono: ClipboardCheck, permiso: 'revisar', cuenta: 'revision', alias: 'revisar control' },
      { a: '/prioridades', texto: 'Prioridades', icono: Flag, permiso: 'ver_prioridades', alias: 'urgentes orden' },
      { a: '/mis-cajas', texto: 'Mis cajas', icono: PackageCheck, algunRol: ROLES_DE_ETAPA, alias: 'cajas etapa' },
    ],
  },
  {
    id: 'flujo',
    titulo: 'Flujo del laboratorio',
    tono: 'wa',
    enlaces: [
      { a: '/casos', texto: 'Casos', icono: FolderOpen, alias: 'trabajos pedidos lista' },
      { a: '/p', texto: 'Producción', icono: Wrench, permiso: 'avanzar_produccion', alias: 'escanear qr avanzar' },
      { a: '/planes', texto: 'Planes del equipo', icono: SquareKanban, permiso: 'ver_planes', alias: 'planificación pizarrón' },
      { a: '/despacho', texto: 'Despacho', icono: Truck, permiso: 'ver_despacho', alias: 'entregas envíos cadete' },
    ],
  },
  {
    id: 'gestion',
    titulo: 'Gestión',
    tono: 'ink3',
    enlaces: [
      { a: '/clientes', texto: 'Clientes', icono: Stethoscope, alias: 'odontólogos clínicas dentistas' },
      { a: '/catalogo', texto: 'Catálogo', icono: Tag, alias: 'precios trabajos rutas' },
      { a: '/tablero', texto: 'Tablero', icono: BarChart3, permiso: 'ver_tablero', alias: 'indicadores números' },
      { a: '/equipo', texto: 'Equipo', icono: Users, permiso: 'gestionar_equipo', alias: 'usuarios invitar roles' },
      { a: '/actividad', texto: 'Actividad', icono: Activity, permiso: 'ver_auditoria', alias: 'auditoría historial' },
    ],
  },
]

/** Pantallas que no están en el menú pero se pueden abrir desde Ctrl+K. */
export const EXTRAS: Enlace[] = [
  { a: '/nuevo', texto: 'Nuevo caso', icono: FolderOpen, permiso: 'crear_caso', alias: 'crear alta cargar' },
  { a: '/nuevo/rapida', texto: 'Alta rápida', icono: FolderOpen, permiso: 'crear_caso', alias: 'crear nuevo rápido' },
  { a: '/perfil', texto: 'Mi perfil', icono: Users, alias: 'contraseña cuenta' },
]

/** Los grupos con solo lo que esta persona puede ver; los grupos vacíos no se muestran. */
export function useGruposVisibles() {
  const { data: yo } = useYo()
  const roles = yo?.membresia_activa?.roles ?? []
  const ve = (e: Enlace) => (!e.permiso || puede(yo, e.permiso)) && (!e.algunRol || e.algunRol.some((r) => roles.some((x) => x === r)))
  const grupos = GRUPOS.map((g) => ({ ...g, enlaces: g.enlaces.filter(ve) })).filter((g) => g.enlaces.length > 0)
  return { grupos, extras: EXTRAS.filter(ve), puedeCrear: puede(yo, 'crear_caso') }
}

const EVENTO = 'lupa:fijados'

function suscribir(avisar: () => void) {
  window.addEventListener(EVENTO, avisar)
  window.addEventListener('storage', avisar)
  return () => {
    window.removeEventListener(EVENTO, avisar)
    window.removeEventListener('storage', avisar)
  }
}

/** Los fijados de esta persona en este laboratorio, en el orden en que los fijó. Se sincroniza entre pestañas. */
export function useFijados() {
  const { data: yo } = useYo()
  const clave = yo ? `lupa:fijados:${yo.usuario.id}:${yo.membresia_activa?.id ?? ''}` : null
  // El texto crudo es la "foto" estable; se parsea aparte para no devolver un arreglo nuevo en cada lectura.
  const crudo = useSyncExternalStore(suscribir, () => (clave ? localStorage.getItem(clave) : null))
  const fijados = useMemo(() => {
    try {
      const v = JSON.parse(crudo ?? '[]')
      return Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as string[]) : []
    } catch {
      return []
    }
  }, [crudo])

  const alternar = useCallback(
    (a: string) => {
      if (!clave) return
      const nueva = fijados.includes(a) ? fijados.filter((x) => x !== a) : [...fijados, a]
      localStorage.setItem(clave, JSON.stringify(nueva))
      window.dispatchEvent(new Event(EVENTO))
    },
    [clave, fijados],
  )

  return { fijados, alternar }
}

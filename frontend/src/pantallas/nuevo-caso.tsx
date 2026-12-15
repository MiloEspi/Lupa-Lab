/**
 * Nuevo caso (P12): pensado para recepción. Se pega el WhatsApp o el mail y se completa un
 * borrador que se revisa; todo con un toque, ficha lateral con lo que
 * falta y el tiempo de carga medido. Es la pantalla del prototipo con los datos reales: clientes y
 * profesionales, catálogo, carga de cada día y subida de archivos.
 *
 * Es también el formulario del odontólogo (D30), en `/portal`: con `portal` los datos salen de su sesión,
 * no ve nada del laboratorio (carga de cada día, urgente, despacho), firma la orden y la fecha es la que
 * necesita, no una promesa.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Building2, Check, ChevronDown, Clipboard, FileBox, FileText, Image as ImageIcon, Info, Layers, Link2, ShieldCheck, Sparkles, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { CabeceraNuevoCaso, type PasoCarga } from '../components/CabeceraNuevoCaso'
import { FirmaOrden, type Renglon as RenglonOrden } from '../components/FirmaOrden'
import { Avatar } from '../components/Avatar'
import { SelectorTrabajo } from '../components/SelectorTrabajo'
import { VistaArchivo } from '../components/VistaArchivo'
import { BuscadorOpciones, type OpcionBuscada } from '../components/ui/buscador-opciones'
import { Button } from '../components/ui/button'
import { Card, type TonoCard } from '../components/ui/card'
import { type Dibujo, DibujoTrabajo, DienteColor, momentoDelDia, Reloj } from '../components/ui/dibujos'
import { Field, FieldTexto } from '../components/ui/field'
import { Segmented } from '../components/ui/segmented'
import { SelectorPiezas } from '../components/ui/selector-piezas'
import { coloresDeFamilia, describirPieza, rotuloDeTrabajo } from '../lib/casos'
import { acompanarCierre, acompanarPaso } from '../lib/acompanarPaso'
import { indicacionesDelMensaje, leerPedido, VITA } from '../lib/leerPedido'
import { subirAlPedido, type PortalYo } from '../lib/portal'
import { useYo } from '../lib/sesion'
import { subirArchivo, type TipoArchivo } from '../lib/subir'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Profesional = Esquemas['Profesional']
type Item = Esquemas['Item']

const TONOS: Record<string, string> = { A1: '#F4EBD6', A2: '#EEE0C2', A3: '#E6D2AC', 'A3.5': '#E0C89E', A4: '#D6B988', B1: '#F3ECD9', B2: '#EBDDBE', B3: '#E2CFA6', B4: '#D9C192', C1: '#E5DCC8', C2: '#DCCFB4', C3: '#D2C3A3', C4: '#C6B48F', D2: '#E8DFCF', D3: '#DDD1BC', D4: '#D3C5AC' }

/** La guía VITA se ordena por letra: cada una es una tonalidad y el número es qué tan oscura. */
const TONALIDADES: [string, string][] = [['A', 'Marrón rojizo'], ['B', 'Amarillento'], ['C', 'Grisáceo'], ['D', 'Gris rojizo']]

// --- Días hábiles desde hoy, con la carga de cada día contra la capacidad --------------------
const NOMBRE_DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const DIA_COMPLETO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const DIA_LARGO: Record<string, number> = { lunes: 1, martes: 2, miércoles: 3, jueves: 4, viernes: 5 }
type Dia = { clave: string; texto: string; habiles: number; diaSemana: number }
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function proximosHabiles(cantidad: number, feriados: readonly string[] = []): Dia[] {
  const out: Dia[] = []
  const d = new Date()
  while (out.length < cantidad) {
    d.setDate(d.getDate() + 1)
    if (d.getDay() === 0 || d.getDay() === 6 || feriados.includes(iso(d))) continue
    out.push({ clave: iso(d), texto: `${NOMBRE_DIA[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`, habiles: out.length + 1, diaSemana: d.getDay() })
  }
  return out
}

// --- Archivos: cada uno con su categoría y un comentario -------------------------------------
type ArchivoCargado = { archivo: File; tipo: TipoArchivo; categoria: string; comentario: string; url?: string }
const tipoDe = (n: string): TipoArchivo => {
  const e = n.split('.').pop()?.toLowerCase() ?? ''
  if (['stl', 'ply', 'obj'].includes(e)) return 'escaneo'
  if (['jpg', 'jpeg', 'png', 'heic', 'webp'].includes(e)) return 'foto'
  if (e === 'pdf') return 'orden'
  return 'otro'
}
const PREFIJO: Record<string, string> = { escaneo: 'Escaneo', foto: 'Foto', orden: 'Documento', otro: 'Archivo' }
const CATEGORIAS: Record<string, string[]> = {
  escaneo: ['Arcada inferior', 'Arcada superior', 'Mordida', 'Muñón / preparación', 'Antes de tallar'],
  foto: ['Color', 'Boca', 'Muñón', 'Radiografía', 'Orden en papel'],
  orden: ['Orden firmada', 'Indicaciones', 'Otro'],
  otro: ['Indicaciones', 'Otro'],
}
const COMENTARIOS: Record<string, string> = { escaneo: 'Ej.: con el muñón de la 36 tallado', foto: 'Ej.: guía A3 al lado del diente vecino', orden: 'Ej.: pedido de la clínica' }
const nombreEnElCaso = (a: ArchivoCargado) => (a.categoria ? `${PREFIJO[a.tipo]} · ${a.categoria.toLowerCase()}` : `${PREFIJO[a.tipo]} sin categoría`) + (a.comentario.trim() ? ` — ${a.comentario.trim()}` : '')
const tam = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1000))} KB`)

// --- Del pedido al odontograma de Lupa (v2.10) ------------------------------------------------
const TIPO_RESTAURACION: Record<string, string> = { Coronas: 'crown', Implantes: 'crown', Incrustaciones: 'inlay', Carillas: 'veneer' }
const MATERIAL_LUPA = (m: string) => (/zirconi/i.test(m) ? 'zircon' : /disilicato|e\.?max/i.test(m) ? 'emax' : /metalocer|metal-cer/i.test(m) ? 'metal-ceramic' : /^metal/i.test(m) ? 'metal' : undefined)
function piezasLupa(piezas: string[], familia: string, soporte: 'munon' | 'implante', material: string | null) {
  const tipo = TIPO_RESTAURACION[familia]
  const mat = material ? MATERIAL_LUPA(material) : undefined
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

/** Lo que leerPedido reconoce como trabajo, llevado a "qué es" en el catálogo. */
const QUE_ES_DE_PALABRA: Record<string, string> = { corona: 'Corona', puente: 'Puente', carilla: 'Carilla', incrustacion: 'Incrustación', placa: 'Placa' }

/** Cómo se nombra cada arcada, y su dibujo: la de arriba o la de abajo resaltada. */
const ARCADAS = [
  ['superior', 'Arriba', 'Arcada superior'],
  ['inferior', 'Abajo', 'Arcada inferior'],
  ['ambas', 'Las dos', 'Superior e inferior'],
] as const
const ARCADA_TEXTO: Record<string, string> = { superior: 'Arcada superior', inferior: 'Arcada inferior', ambas: 'Las dos arcadas' }
function DibujoArcada({ cual, className }: { cual: string; className?: string }) {
  const tono = (lado: string) => (cual === lado || cual === 'ambas' ? 'var(--ac)' : 'color-mix(in srgb, var(--ink) 22%, transparent)')
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={cn('size-12 shrink-0', className)}>
      {/* Las arcadas vistas desde arriba, en herradura, con los dientes marcados. */}
      <path d="M9 21C9 11 15 5 24 5s15 6 15 16" fill="none" stroke={tono('superior')} strokeWidth="6" strokeDasharray="4.200 1.600" />
      <path d="M9 27c0 10 6 16 15 16s15-6 15-16" fill="none" stroke={tono('inferior')} strokeWidth="6" strokeDasharray="4.200 1.600" />
    </svg>
  )
}

type Campo = 'odontologo' | 'paciente' | 'trabajo' | 'material' | 'soporte' | 'implante' | 'piezas' | 'color' | 'fecha' | 'indicaciones'

const VACIO = {
  profesional: null as string | null,
  cliente: null as string | null,
  paciente: '',
  familia: null as string | null,
  item: null as string | null,
  material: null as string | null,
  soporte: 'munon' as 'munon' | 'implante',
  implante: { marca: '', diametro: '', conexion: '' },
  piezas: [] as string[],
  /** Para lo que va en una arcada entera (una completa, una placa): sin piezas. */
  arcada: '' as '' | 'superior' | 'inferior' | 'ambas',
  color: null as string | null,
  sinColor: false,
  fecha: null as string | null,
  /** Horario del despacho de ese día ("09:00"), uno de los del laboratorio. */
  hora: null as string | null,
  archivos: [] as ArchivoCargado[],
  llegaImpresion: false,
  /** Pedido urgente (S14e): pasa al principio de todo; el recargo queda anotado, el cobro es del ERP. */
  urgente: false,
  urgenteRecargo: true,
  urgenteMotivo: '',
  /** Cómo llega la orden firmada. Es opcional: la foto se saca después, en Revisión y con el celular. */
  orden: null as 'papel' | 'caja' | 'digital' | null,
  notas: '',
}
type Pedido = typeof VACIO

/** El odontólogo que entró ya es «quién pide»; la clínica sale sola si trabaja con una. */
const pedidoInicial = (portal?: PortalYo): Pedido => {
  if (!portal) return VACIO
  const clinicas = portal.profesional.clientes_detalle
  return { ...VACIO, profesional: portal.profesional.id, cliente: clinicas.length === 1 ? clinicas[0].id : null }
}

/** Qué se carga en cada paso, dibujado. Cuando el paso está listo lo reemplaza lo que se cargó de verdad. */
const DIBUJO_DE_PASO: Record<string, [Dibujo, string]> = {
  mensaje: ['mensaje', '#0F7B6C'],
  quien: ['persona', '#1F5BD8'],
  trabajo: ['corona', '#5A48D0'],
  pieza: ['muela', '#1F5BD8'],
  color: ['colores', '#B98A2E'],
  archivos: ['escaneo', '#0B6F8C'],
  entrega: ['calendario', '#1F5BD8'],
  orden: ['firma', '#5A48D0'],
  notas: ['nota', '#B98A2E'],
}

/** El dibujo del paso o, si ya está, lo cargado con una tilde verde en la esquina. */
function MarcaPaso({ id, listo, marca, chica }: { id: string; listo?: boolean; marca?: ReactNode; chica?: boolean }) {
  const [dibujo, color] = DIBUJO_DE_PASO[id]
  return (
    <span aria-hidden className={cn('relative grid shrink-0 place-items-center', chica ? 'size-11' : 'size-12')}>
      {listo && marca ? marca : <DibujoTrabajo dibujo={dibujo} color={color} className={cn(chica ? 'size-10' : 'size-12', chica && !listo && 'opacity-55 grayscale')} />}
      {listo && (
        <span className="absolute -right-1 -bottom-0.5 grid size-5 place-items-center rounded-full bg-ok text-white ring-2 ring-sf">
          <Check className="size-3" strokeWidth={3.5} />
        </span>
      )}
    </span>
  )
}

/**
 * Un paso del formulario: una tarjeta que se despliega. Se abre cualquiera en cualquier momento; el orden es una
 * sugerencia. Cerrado muestra lo cargado, o solo su nombre si falta. Los opcionales (mensaje, orden, indicaciones)
 * no frenan el alta.
 */
function Seccion({ id, titulo, ayuda, opcional, listo, abierta, onAbrir, marca, resumen, delMensaje, seguir, tono = 'base', orden = 0, children }: {
  id: string; titulo: string; ayuda?: string; opcional?: boolean; listo?: boolean; abierta: boolean; onAbrir: () => void
  marca?: ReactNode; resumen?: ReactNode; delMensaje?: boolean
  /** El botón de abajo: a dónde sigue y qué falta de este paso. Sin `puede` no hay otro paso al que pasar. */
  seguir?: { texto: string; falta: string; puede: boolean; onSeguir: () => void }
  tono?: TonoCard; orden?: number; children: ReactNode
}) {
  return (
    // z-10: la lista del buscador tiene que pasar por encima de los pasos que siguen.
    <Card tono={abierta ? tono : 'base'} className={cn('proceso-caso entra paso-tarjeta scroll-mt-4 p-3 max-lg:scroll-mt-20 sm:px-4',abierta && 'z-10 sm:px-6 sm:pt-5')} style={{ '--d': orden } as CSSProperties} id={id} role="region" aria-labelledby={`${id}-t`}>
      <h2 className="m-0">
        <button id={`${id}-b`} type="button" aria-expanded={abierta} aria-controls={`${id}-c`} onClick={onAbrir} className="paso-boton">
          <MarcaPaso id={id} listo={listo} marca={marca} />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span id={`${id}-t`} className={cn('display font-bold tracking-tight', abierta ? 'text-[22px] leading-tight' : listo ? 'font-sans text-[13px] font-medium tracking-normal text-ink2' : 'text-[18px] leading-tight')}>
              {titulo}
              {opcional && !listo && <span className="ml-2 font-sans text-[13px] font-normal tracking-normal text-ink2">opcional</span>}
            </span>
            {!abierta && listo && <span className="display line-clamp-2 text-[18px] leading-tight font-bold tracking-tight">{resumen}</span>}
            {abierta && ayuda && <span className="max-w-[68ch] text-[15px] leading-snug font-normal text-ink2">{ayuda}</span>}
            {delMensaje && <span className="w-fit rounded-full bg-waS px-2.5 py-0.5 text-[13px] font-semibold text-wa">Del mensaje: revisalo</span>}
          </span>
          <span aria-hidden className="flecha-paso"><ChevronDown className="size-6" strokeWidth={2.4} /></span>
        </button>
      </h2>
      <div id={`${id}-c`} className="plegable" data-abierto={abierta} inert={!abierta}>
        <div>
          <div className="grid gap-5 pt-5 pb-2 sm:pb-3">
            {children}
            {seguir && (
              <div className="flex flex-wrap items-center justify-end gap-3">
                {!listo && <span className="text-[14px] text-ink2">Falta: {seguir.falta}{seguir.puede && '. Lo podés completar después.'}</span>}
                <Button key={String(listo)} variant={listo ? 'primary' : 'secondary'} disabled={!listo && !seguir.puede} onClick={seguir.onSeguir} className={listo ? 'sigue' : undefined}>
                  {seguir.texto}
                  <ArrowRight aria-hidden className="size-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}

/** Un renglón del resumen: lo cargado con su dibujo. Se toca para ir a cambiarlo o completarlo. */
function Renglon({ id, k, valor, pie, marca, falta, revisar, grande, onIr }: { id: string; k: string; valor: string; pie?: string; marca?: ReactNode; falta?: string; revisar?: boolean; /** El dato que más cuesta si sale mal: se lee de lejos. */ grande?: boolean; onIr: (id: string) => void }) {
  return (
    <li>
      <button type="button" onClick={() => onIr(id)} className="group w-full rounded-[14px] px-2 py-1.5 text-left transition-colors hover:bg-acS">
        <span className="flex min-h-11 items-center gap-3">
          <MarcaPaso id={id} listo={!!valor && !falta} marca={marca} chica />
          {/* La clave cambia con el dato: al cargarlo, el renglón entra de nuevo y se nota qué cambió. */}
          <span key={valor} className="entra grid min-w-0 flex-1 leading-snug">
            <span className={valor ? 'text-[13px] text-ink2' : 'text-[15px] text-ink2'}>{k}</span>
            {valor && <span className={grande ? 'display text-[28px] leading-tight font-bold tracking-tight tabular-nums' : 'text-[15px] font-semibold'}>{valor}</span>}
            {pie && <span className="text-[13px] text-ink2">{pie}</span>}
            {/* Ámbar solo para lo que quedó a medias: lo que todavía no se empezó no es un problema. */}
            {falta && (valor || pie) && <span className="text-[14px] font-medium text-wa">Falta {falta}</span>}
            {revisar && <span className="text-[13px] font-medium text-wa">Del mensaje, revisalo</span>}
          </span>
          <span className="grid justify-items-end text-[13px]">
            {!valor && !pie && <span className="col-start-1 row-start-1 text-ink2 transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">{falta ? 'Falta' : 'Opcional'}</span>}
            <span className="col-start-1 row-start-1 font-semibold text-acT opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{valor && !falta ? 'Cambiar' : 'Completar'}</span>
          </span>
        </span>
      </button>
    </li>
  )
}

/** Rótulo chico en monoespaciada, el de «Pide», «Paga» y «Paciente» de la cabecera: ordena los grupos de un campo. */
function Etiqueta({ children, htmlFor, aparte, className }: { children: ReactNode; htmlFor?: string; aparte?: string; className?: string }) {
  const C = htmlFor ? 'label' : 'span'
  return (
    <C htmlFor={htmlFor} className={cn('rotulo', className)}>
      {children}
      {aparte && <span className="ml-1.5 font-sans text-[13px] font-normal tracking-normal text-ink2 normal-case">{aparte}</span>}
    </C>
  )
}

/** Opción tipo "chip": un toque y listo, sin desplegables. */
function Chip({ on, onClick, children, className, ...p }: { on: boolean; onClick: () => void; children: ReactNode; className?: string; 'aria-label'?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn('chip inline-flex min-h-11 items-center justify-center gap-2 rounded-[14px] px-4 text-[15px]', on && 'font-semibold', className)} {...p}>
      {children}
    </button>
  )
}


/** De más a menos repetido. */
const masRepetidos = (ids: string[]) => {
  const n = new Map<string, number>()
  for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

type Creado = { caso: Pick<Esquemas['Caso'], 'id' | 'codigo' | 'trabajos'>; segundos: number; fallidos: string[] }

export function NuevoCaso({ portal }: { portal?: PortalYo } = {}) {
  const { data: yo } = useYo()
  const capacidad = yo?.membresia_activa?.laboratorio.capacidad_diaria ?? 70
  const cliente = useQueryClient()
  const [p, setP] = useState<Pedido>(() => pedidoInicial(portal))
  /** La imagen de la orden firmada (solo en el portal). */
  const [firma, setFirma] = useState<File | null>(null)
  const [delMensaje, setDelMensaje] = useState<Set<Campo>>(new Set())
  const [mensaje, setMensaje] = useState('')
  const [dudas, setDudas] = useState<string[]>([])
  /** Trabajos que pueden ser el del mensaje, cuando no alcanza para saber cuál. */
  const [pistas, setPistas] = useState<string[]>([])
  const [busca, setBusca] = useState('')
  // El buscador consulta al servidor (no solo la lista ya cargada): así aparece cualquier cliente u odontólogo real del laboratorio.
  const [q, setQ] = useState('')
  const [clienteBusca, setClienteBusca] = useState<Esquemas['Cliente'] | null>(null)
  const [elegido, setElegido] = useState<Profesional | null>(null)
  const [creado, setCreado] = useState<Creado | null>(null)
  const [paso, setPaso] = useState('')
  const [segundos, setSegundos] = useState(0)
  const inicio = useRef(Date.now())
  // Qué paso está abierto. null = "el primero que falte": se resuelve abajo y queda fijo, para que el paso
  // no se cierre solo mientras se lo completa (las iniciales del paciente alcanzan con dos letras).
  const [abierto, setAbierto] = useState<string | null>('quien')
  const movio = useRef(false)
  /** Desde qué paso se siguió: el próximo se busca hacia abajo, sin volver a los que se saltearon. */
  const desde = useRef('')
  /** El paso que estaba abierto: hace falta para saber cuánto se pliega arriba del que se abre. */
  const anterior = useRef<string | null>('quien')

  const profesionales = useQuery({ enabled: !portal, queryKey: ['profesionales', { activos: true }], queryFn: () => pedir(api.GET('/api/profesionales', { params: { query: { activos: true } } })) })
  useEffect(() => {
    const t = setTimeout(() => setQ(busca.trim()), 250)
    return () => clearTimeout(t)
  }, [busca])
  const hayBusqueda = q.length > 0
  const profBuscados = useQuery({
    queryKey: ['profesionales', { q, activos: true }],
    queryFn: () => pedir(api.GET('/api/profesionales', { params: { query: { q, activos: true } } })),
    enabled: hayBusqueda,
  })
  const clientesBuscados = useQuery({
    queryKey: ['clientes', { q, activos: true }],
    queryFn: () => pedir(api.GET('/api/clientes', { params: { query: { q, activos: true } } })),
    enabled: hayBusqueda,
  })
  const profDelCliente = useQuery({
    queryKey: ['profesionales', { cliente: clienteBusca?.id, activos: true }],
    queryFn: () => pedir(api.GET('/api/profesionales', { params: { query: { cliente: clienteBusca!.id, activos: true } } })),
    enabled: !!clienteBusca,
  })
  const catalogo = useQuery({ enabled: !portal, queryKey: ['catalogo'], queryFn: () => pedir(api.GET('/api/catalogo')) })
  const despacho = useQuery({ enabled: !portal, queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const cat = portal ?? catalogo.data
  // El horario de despacho lo pone el laboratorio al confirmar.
  const horarios = despacho.data?.horarios ?? []
  // Los feriados del laboratorio no se ofrecen: ese día no hay despacho (el backend lo rechaza).
  const feriados = (portal?.feriados ?? despacho.data?.feriados ?? []).join(',')
  const habiles = useMemo(() => proximosHabiles(portal ? 30 : 10, feriados ? feriados.split(',') : []), [feriados, portal])
  const carga = useQuery({
    enabled: !portal,
    queryKey: ['carga', habiles[0].clave],
    queryFn: () => pedir(api.GET('/api/casos/carga', { params: { query: { desde: habiles[0].clave, hasta: habiles[habiles.length - 1].clave } } })),
  })
  const ultimo = useQuery({
    queryKey: ['ultimo-caso', p.profesional],
    queryFn: () => pedir(api.GET('/api/casos', { params: { query: { profesional: p.profesional!, limit: 30 } } })),
    enabled: !portal && !!p.profesional,
  })

  // Los últimos pedidos del laboratorio dicen qué ofrecer primero: quién pide seguido y qué se hace más.
  const recientes = useQuery({ enabled: !portal, queryKey: ['casos-recientes'], queryFn: () => pedir(api.GET('/api/casos', { params: { query: { limit: 100 } } })), staleTime: 300_000 })

  // Mide cuánto tarda cargar un pedido: es una métrica del piloto y sirve para mejorar el formulario.
  useEffect(() => {
    if (creado) return
    const t = setInterval(() => setSegundos(Math.round((Date.now() - inicio.current) / 1000)), 1000)
    return () => clearInterval(t)
  }, [creado])

  const set = <K extends keyof Pedido>(k: K, v: Pedido[K], campo?: Campo) => {
    setP((x) => ({ ...x, [k]: v }))
    if (campo) setDelMensaje((s) => (s.has(campo) ? new Set([...s].filter((c) => c !== campo)) : s))
  }

  const familias = (cat?.familias ?? []).filter((f) => f.activa !== false && cat?.items.some((i) => i.familia === f.id && i.activo !== false))
  const familia = familias.find((f) => f.id === p.familia)
  const itemsFamilia = (cat?.items ?? []).filter((i) => i.familia === p.familia && i.activo !== false)
  const item = itemsFamilia.find((i) => i.id === p.item)
  const datosPedidos = item?.datos_pedidos ?? itemsFamilia[0]?.datos_pedidos ?? []
  // Dónde va: una pieza, varias, una arcada o nada. Sin trabajo todavía, se marcan piezas, que es lo más común.
  const donde = item?.donde || (datosPedidos.includes('Piezas') ? 'piezas' : 'pieza')
  const multiple = donde === 'piezas'
  const enArcada = donde === 'arcada'
  const llevaPieza = donde !== 'ninguno'
  // Una placa o un modelo no llevan color: el paso solo aparece si el trabajo lo pide.
  const llevaColor = !item || datosPedidos.some((d) => /color/i.test(d))
  const pideSoporte = datosPedidos.includes('Muñón o implante')
  const soloImplante = datosPedidos.includes('Marca')
  const soporte = soloImplante ? 'implante' : p.soporte
  const materiales = item?.materiales ?? []
  const minimo = item?.dias_minimos ?? 3
  const cargas = new Map((carga.data ?? []).map((c) => [c.fecha, c.casos]))
  const cargaDe = (d: Dia) => cargas.get(d.clave) ?? 0
  const fechaSel = habiles.find((d) => d.clave === p.fecha)

  // El color de la familia tiñe la cabecera, como en el caso ya creado. Los controles siguen azules: azul es lo que se toca.
  const colores = coloresDeFamilia(familia?.color || undefined)
  const od: Pick<Profesional, 'id' | 'nombre_completo' | 'clientes_detalle'> | undefined = portal?.profesional ?? profesionales.data?.find((o) => o.id === p.profesional) ?? (elegido?.id === p.profesional ? elegido : undefined)
  const paga = od?.clientes_detalle.find((c) => c.id === p.cliente)
  const escaneos = p.archivos.filter((a) => a.tipo === 'escaneo')
  const sinCategoria = p.archivos.filter((a) => !a.categoria).length

  // --- Qué falta para crear el caso (lo mínimo para que Revisión y CAD puedan trabajar).
  const implanteOk = soporte === 'munon' || (!pideSoporte && !soloImplante) || (p.implante.marca && p.implante.diametro && p.implante.conexion)
  const materialOk = !!item && (materiales.length <= 1 || !!p.material)
  const requisitos = [
    { id: 'quien', texto: 'Odontólogo', ok: !!p.profesional && !!p.cliente },
    { id: 'quien', texto: 'Paciente (iniciales)', ok: p.paciente.trim().length >= 2 },
    { id: 'trabajo', texto: 'Trabajo y material', ok: materialOk && !!implanteOk },
    ...(llevaPieza ? [{ id: 'pieza', texto: enArcada ? 'Arcada' : multiple ? 'Piezas' : 'Pieza', ok: enArcada ? !!p.arcada : p.piezas.length > 0 }] : []),
    ...(llevaColor ? [{ id: 'color', texto: 'Color', ok: !!p.color || p.sinColor }] : []),
    { id: 'archivos', texto: sinCategoria ? `Categoría de ${sinCategoria} ${sinCategoria === 1 ? 'archivo' : 'archivos'}` : 'Escaneo o impresión', ok: (escaneos.length > 0 || p.llegaImpresion) && sinCategoria === 0 },
    // Al odontólogo no se le exige un día: sin elegir, es «cuando esté listo».
    { id: 'entrega', texto: horarios.length ? 'Día y horario de despacho' : 'Fecha de entrega', ok: !!portal || (!!p.fecha && (horarios.length === 0 || !!p.hora)) },
  ]
  const listos = requisitos.filter((r) => r.ok).length
  const completo = listos === requisitos.length

  const elegirProfesional = (o: Profesional) => {
    setP((x) => ({ ...x, profesional: o.id, cliente: o.clientes_detalle.length === 1 ? o.clientes_detalle[0].id : null }))
    setDelMensaje((s) => new Set([...s].filter((c) => c !== 'odontologo')))
    // Se guarda el objeto: si vino de la búsqueda puede no estar en la lista cargada.
    setElegido(o)
    setBusca('')
    setQ('')
    setClienteBusca(null)
    // Lo que sigue son las iniciales: el cursor ya queda ahí.
    requestAnimationFrame(() => document.getElementById('iniciales')?.focus())
  }

  const elegirFamilia = (id: string) => {
    const items = (cat?.items ?? []).filter((i) => i.familia === id && i.activo !== false)
    const unico = items.length === 1 ? items[0] : null
    const varias = items[0]?.datos_pedidos?.includes('Piezas')
    setP((x) => ({ ...x, familia: id, item: unico?.id ?? null, material: unico?.materiales?.length === 1 ? unico.materiales[0] : null, piezas: varias ? x.piezas : x.piezas.slice(0, 1) }))
    setDelMensaje((s) => new Set([...s].filter((c) => c !== 'trabajo')))
    if (unico && !quedaPorElegir(unico)) avanzarSolo('trabajo')
  }
  /** Un trabajo de una sola pieza se queda con la primera, y lo dice: una pieza pedida no se pierde en silencio. */
  const avisoDePiezas = (i: Item, piezas: string[]) =>
    piezas.length > 1 && i.donde === 'pieza'
      ? [`${i.que_es || i.nombre} lleva una sola pieza: quedó la ${piezas[0]}. Si van unidas, es un puente; si no, cargá otro caso para la ${piezas.slice(1).join(', ')}.`]
      : []
  /** Las piezas que le quedan a un trabajo: todas, la primera o ninguna (si va en la arcada o no lleva). */
  const piezasPara = (i: Item, piezas: string[]) => (i.donde === 'piezas' ? piezas : i.donde === 'pieza' ? piezas.slice(0, 1) : [])

  const elegirItem = (i: Item) => {
    const aviso = avisoDePiezas(i, p.piezas)
    if (aviso.length) setDudas((d) => [...d.filter((x) => !/^Hay \d+ piezas/.test(x)), ...aviso])
    // Desde el buscador se llega al tipo sin pasar por la familia. Si el trabajo lleva una sola pieza, queda la primera.
    setP((x) => ({ ...x, familia: i.familia, item: i.id, material: i.materiales?.length === 1 ? i.materiales[0] : null, piezas: piezasPara(i, x.piezas), arcada: i.donde === 'arcada' ? x.arcada : '' }))
    setDelMensaje((s) => new Set([...s].filter((c) => c !== 'trabajo' && c !== 'material')))
    if (!quedaPorElegir(i)) avanzarSolo('trabajo')
  }
  /** Después de elegir el tipo, el paso todavía puede preguntar el material o sobre qué va. */
  const quedaPorElegir = (i: Item) => (i.materiales?.length ?? 0) > 1 || !!i.datos_pedidos?.some((d) => d === 'Muñón o implante' || d === 'Marca')

  const completarConMensaje = (texto = mensaje) => {
    const lista = (profesionales.data ?? []).map((o) => ({ id: o.id, claves: [o.apellido, `${o.nombre} ${o.apellido}`].filter(Boolean).flatMap((c) => [c.toLowerCase(), sinTildes(c)]) }))
    const l = leerPedido(texto, lista)
    const marcados = new Set<Campo>()
    // Un mensaje nuevo es un pedido nuevo: se parte de cero y solo se conservan archivos, orden y lo que quien carga escribió en las
    // indicaciones. Si las indicaciones eran las de un mensaje anterior (las puso el sistema), se reemplazan por las de este.
    const escritasAMano = p.notas.trim() !== '' && !delMensaje.has('indicaciones')
    const indicaciones = escritasAMano ? '' : indicacionesDelMensaje(texto)
    const nuevo: Pedido = { ...VACIO, archivos: p.archivos, orden: p.orden, notas: escritasAMano ? p.notas : indicaciones }
    if (indicaciones) marcados.add('indicaciones')
    const o = profesionales.data?.find((x) => x.id === l.odontologo)
    if (o) {
      nuevo.profesional = o.id
      nuevo.cliente = o.clientes_detalle.length === 1 ? o.clientes_detalle[0].id : null
      marcados.add('odontologo')
    }
    if (l.paciente) {
      nuevo.paciente = l.paciente
      marcados.add('paciente')
    }
    // Se busca por "qué es" (Corona, Puente) y no por la familia, que la nombra cada laboratorio a su manera.
    const queEs = QUE_ES_DE_PALABRA[l.trabajo ?? '']
    const posibles = queEs
      ? (cat?.items ?? []).filter(
          (i) => i.activo !== false && familias.some((f) => f.id === i.familia) && i.que_es === queEs && (!l.material || [i.nombre, ...(i.materiales ?? [])].some((m) => sinTildes(m).includes(sinTildes(l.material!).slice(0, 5)))),
        )
      : []
    const deUnaFamilia = new Set(posibles.map((i) => i.familia)).size === 1
    if (posibles.length === 1) {
      nuevo.familia = posibles[0].familia
      nuevo.item = posibles[0].id
      nuevo.material = posibles[0].materiales?.length === 1 ? posibles[0].materiales[0] : null
      marcados.add('trabajo')
      if (l.material) marcados.add('material')
    } else if (posibles.length && deUnaFamilia) {
      nuevo.familia = posibles[0].familia
    }
    // Si puede ser más de uno no se adivina: se ofrecen esos primero y elige quien carga.
    setPistas(posibles.length > 1 && posibles.length <= 4 ? posibles.map((i) => i.id) : [])
    if (l.soporte) {
      nuevo.soporte = l.soporte
      marcados.add('soporte')
    }
    if (l.implante) {
      nuevo.implante = { marca: l.implante.marca ?? '', diametro: l.implante.diametro ?? '', conexion: l.implante.conexion ?? '' }
      marcados.add('implante')
    }
    if (l.piezas) {
      nuevo.piezas = l.piezas
      marcados.add('piezas')
    }
    if (l.color) {
      nuevo.color = l.color
      nuevo.sinColor = false
      marcados.add('color')
    }
    const dudasExtra = [...l.dudas]
    if (l.dia) {
      const d = habiles.find((x) => x.diaSemana === DIA_LARGO[l.dia!])
      if (d) {
        nuevo.fecha = d.clave
        marcados.add('fecha')
        const it = cat?.items.find((i) => i.id === nuevo.item)
        const min = it?.dias_minimos ?? 3
        if (d.habiles < min) dudasExtra.push(`Pidió el ${l.dia} (${d.texto}): es antes del plazo habitual de ${min} días hábiles`)
        if (cargaDe(d) >= capacidad) dudasExtra.push(`El ${d.texto} ya está lleno (${cargaDe(d)} de ~${capacidad})`)
      }
    }
    if (l.odontologo && !o) dudasExtra.push('No encontré al odontólogo: buscalo a mano')
    const elegidoItem = posibles.length === 1 ? posibles[0] : undefined
    if (elegidoItem) {
      dudasExtra.push(...avisoDePiezas(elegidoItem, nuevo.piezas))
      nuevo.piezas = piezasPara(elegidoItem, nuevo.piezas)
    }
    setP(nuevo)
    setDelMensaje(marcados)
    setDudas(dudasExtra)
    desde.current = ''
    setAbierto(null)
    if (texto !== mensaje) setMensaje(texto)
  }

  const agregarArchivos = (lista: FileList | null) => {
    if (!lista) return
    set('archivos', [
      ...p.archivos,
      ...[...lista].map((f): ArchivoCargado => {
        const tipo = tipoDe(f.name)
        // Una sola categoría posible = se completa sola; el resto lo elige quien carga (un toque).
        return { archivo: f, tipo, categoria: tipo === 'orden' ? 'Orden firmada' : '', comentario: '', url: tipo === 'foto' ? URL.createObjectURL(f) : undefined }
      }),
    ])
  }
  const editarArchivo = (i: number, cambios: Partial<ArchivoCargado>) => set('archivos', p.archivos.map((a, j) => (j === i ? { ...a, ...cambios } : a)))

  const alternarPieza = (n: string) => {
    const ya = p.piezas.includes(n)
    // Con una sola pieza no hay nada más que elegir: sigue solo.
    if (!multiple && !ya) avanzarSolo('pieza')
    set('piezas', ya ? p.piezas.filter((x) => x !== n) : multiple ? [...p.piezas, n] : [n], 'piezas')
  }

  // Sin texto: los que más piden. Con texto: lo que encuentra el servidor (nombre, matrícula, mail) y, aparte, los
  // clientes que coinciden; elegir un cliente muestra sus odontólogos.
  const masPiden = masRepetidos((recientes.data?.results ?? []).map((c) => c.profesional.id))
  const habituales = [...(profesionales.data ?? [])].sort((a, b) => (masPiden.indexOf(a.id) + 1 || 999) - (masPiden.indexOf(b.id) + 1 || 999)).slice(0, 6)
  const buscando = clienteBusca ? profDelCliente.isFetching : busca.trim().length > 0 && (profBuscados.isFetching || clientesBuscados.isFetching || busca.trim() !== q)
  const opcionOd = (o: Profesional): OpcionBuscada => ({ id: o.id, titulo: o.nombre_completo, detalle: o.clientes_detalle.map((c) => c.razon_social).join(', ') || 'Sin cliente cargado', marca: <Avatar nombre={o.nombre_completo} className="size-10 text-[14px]" />, onElegir: () => elegirProfesional(o) })
  const opcionCliente = (c: Esquemas['Cliente']): OpcionBuscada => ({ id: c.id, titulo: c.razon_social, detalle: 'Ver sus odontólogos', sigue: true, marca: <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-infoS text-info"><Building2 className="size-5" /></span>, onElegir: () => { setClienteBusca(c); setBusca('') } })
  const gruposQuien = clienteBusca
    ? [{ titulo: `Odontólogos de ${clienteBusca.razon_social}`, opciones: (profDelCliente.data ?? []).map(opcionOd) }]
    : hayBusqueda
      ? [{ titulo: 'Odontólogos', opciones: (profBuscados.data ?? []).map(opcionOd) }, { titulo: 'Clínicas y clientes', opciones: (clientesBuscados.data ?? []).map(opcionCliente) }]
      : [{ titulo: masPiden.length ? 'Los que más piden' : 'Odontólogos', opciones: habituales.map(opcionOd) }]

  // Lo que más pide este odontólogo; si todavía tiene pocos casos, lo que más se hace en el laboratorio.
  const suyos = ultimo.data?.results ?? []
  const propios = suyos.length >= 3
  const frecuentes = portal?.frecuentes ?? masRepetidos((propios ? suyos : (recientes.data?.results ?? [])).flatMap((c) => c.trabajos.map((t) => t.item)))

  const reloj = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
  const ir = (id: string) => {
    movio.current = true
    setAbierto(id)
  }
  /** Tocar la cabecera de un paso lo abre; si ya estaba abierto, lo pliega. */
  const alternar = (id: string) => (abierto === id ? setAbierto('ninguno') : ir(id))
  const avanzar = () => {
    desde.current = abierto ?? ''
    setAbierto(null)
  }
  /**
   * La regla de todo el formulario: tocar la respuesta de la última pregunta de un paso pasa solo al siguiente. Si hay
   * que escribir, se pueden cargar varias cosas o quedó un aviso para leer, se sigue con el botón. La pausa deja ver
   * qué quedó elegido antes de que se pliegue.
   */
  const avanzarSolo = (id: string) => {
    setTimeout(() => {
      desde.current = id
      setAbierto((actual) => (actual === id ? null : actual))
    }, 260)
  }
  const orden = requisitos.map((r) => r.id)
  const pendientes = requisitos.filter((r) => !r.ok).map((r) => r.id)
  /** El próximo paso sin completar: primero los de abajo, y recién después los que se saltearon arriba. */
  const siguienteA = (id: string) => pendientes.find((x) => x !== id && orden.indexOf(x) > orden.indexOf(id)) ?? pendientes.find((x) => x !== id)
  const pendiente = siguienteA(desde.current) ?? pendientes[0]
  useEffect(() => {
    if (abierto === null && !pendiente && portal && !firma) {
      movio.current = true
      setAbierto('orden')
      return
    }
    if (abierto === null && pendiente) {
      movio.current = true
      setAbierto(pendiente)
      return
    }
    const cierra = anterior.current ? document.getElementById(anterior.current) : null
    const abre = abierto ? document.getElementById(abierto) : null
    anterior.current = abre ? abierto : null
    if (abierto === null) {
      // No falta nada: lo único que queda es crearlo.
      const crearCaso = document.getElementById('crear-caso')
      if (!crearCaso) return
      crearCaso.focus({ preventScroll: true })
      acompanarCierre(cierra, crearCaso)
    } else if (abre && movio.current) {
      movio.current = false
      // El foco va a la cabecera del paso: con teclado o lector se sigue desde ahí.
      document.getElementById(`${abierto}-b`)?.focus({ preventScroll: true })
      acompanarPaso(abre, cierra === abre ? null : cierra)
    }
  }, [abierto, pendiente])
  // Si vuelve a faltar algo, la firma ya no corresponde.
  useEffect(() => {
    if (!completo) setFirma(null)
  }, [completo])

  const armarTrabajos = () => [
      {
        item: p.item!,
        piezas: llevaPieza && !enArcada ? piezasLupa(p.piezas, familia?.nombre ?? '', soporte, p.material) : {},
        arcada: enArcada ? p.arcada : ('' as const),
        material: p.material ?? item?.materiales?.[0] ?? '',
        color: p.sinColor ? '' : (p.color ?? ''),
        soporte: pideSoporte || soloImplante ? soporte : ('' as const),
        implante_marca: soporte === 'implante' ? p.implante.marca : '',
        implante_diametro: soporte === 'implante' ? p.implante.diametro : '',
        implante_conexion: soporte === 'implante' ? p.implante.conexion : '',
        observaciones: '',
      },
    ]

  /** El pedido del odontólogo: entra «por confirmar» y lo toma Recepción. */
  const enviarDesdePortal = async (): Promise<Creado> => {
    setPaso('Enviando el pedido…')
    const pedido = await pedir(
      api.POST('/api/portal/pedidos', {
        body: { cliente: p.cliente!, paciente: p.paciente.trim(), fecha_pedida: p.fecha, observaciones: p.notas.trim(), llega_impresion: p.llegaImpresion, trabajos: armarTrabajos() },
      }),
    )
    // El pedido ya existe: lo que no suba se avisa y no se pierde el resto.
    const fallidos: string[] = []
    for (const [i, a] of p.archivos.entries()) {
      setPaso(`Subiendo ${i + 1} de ${p.archivos.length}: ${a.archivo.name}`)
      try {
        await subirAlPedido(pedido.id, a.archivo, { tipo: a.tipo, categoria: a.categoria, comentario: a.comentario })
      } catch {
        fallidos.push(a.archivo.name)
      }
    }
    setPaso('Guardando…')
    try {
      const imagen = firma ? await subirAlPedido(pedido.id, firma, { tipo: 'orden', categoria: 'Orden firmada' }) : null
      await pedir(api.POST('/api/portal/pedidos/{id}/cerrar', { params: { path: { id: pedido.id } }, body: { firma: imagen?.id ?? null } }))
    } catch {
      fallidos.push(firma ? 'la firma de la orden' : 'la vista del escaneo')
    }
    return { caso: { ...pedido, trabajos: [] }, segundos: 0, fallidos }
  }

  const crear = useMutation({
    mutationFn: async (): Promise<Creado> => {
      if (portal) return enviarDesdePortal()
      setPaso('Creando el caso…')
      const segundosCarga = Math.round((Date.now() - inicio.current) / 1000)
      const caso = await pedir(
        api.POST('/api/casos', {
          body: {
            cliente: p.cliente!,
            profesional: p.profesional!,
            paciente: p.paciente.trim(),
            fecha_prometida: p.fecha,
            hora_despacho: p.fecha ? p.hora : null,
            observaciones: p.notas.trim(),
            orden_origen: p.orden ?? '',
            orden_numero: '',
            orden_firmada: false,
            llega_impresion: p.llegaImpresion,
            // Lo carga el laboratorio: no pasa por la confirmación de los pedidos que manda el odontólogo.
            por_confirmar: false,
            urgente: p.urgente,
            urgente_con_recargo: p.urgente && p.urgenteRecargo,
            urgente_motivo: p.urgente ? p.urgenteMotivo.trim() : '',
            segundos_carga: segundosCarga,
            pasar_a_revision: true,
            trabajos: armarTrabajos(),
          },
        }),
      )
      // Los archivos se suben después de crear el caso: si uno falla, el caso ya existe y se reintenta desde ahí.
      const fallidos: string[] = []
      // El mensaje pegado se guarda tal cual llegó, como primer mensaje del caso (en Recepción): es lo que dijo el odontólogo,
      // con lo que no entra en la ficha (la encía, los dientes vecinos, cómo lo quiere). WhatsApp no es la fuente de verdad: esto
      // queda como registro de lo que llegó, la ficha son los datos de arriba.
      if (mensaje.trim()) {
        setPaso('Guardando el mensaje del odontólogo…')
        try {
          await pedir(
            api.POST('/api/casos/{id}/mensajes', {
              params: { path: { id: caso.id } },
              body: { texto: mensaje.trim(), tipo: 'odontologo', nota: `Pedido pegado por ${yo?.usuario.nombre_visible ?? 'recepción'}`.slice(0, 120), respuesta_a: null, etapa_orden: 0, adjuntos: [] },
            }),
          )
        } catch {
          fallidos.push('el mensaje del odontólogo')
        }
      }
      const escaneosSubidos: string[] = []
      const todos = p.archivos
      for (const [i, a] of todos.entries()) {
        setPaso(`Subiendo ${i + 1} de ${todos.length}: ${a.archivo.name}`)
        try {
          const subido = await subirArchivo(caso.id, a.archivo, { tipo: a.tipo, categoria: a.categoria, comentario: a.comentario })
          if (a.tipo === 'escaneo') escaneosSubidos.push(subido.id)
        } catch {
          fallidos.push(a.archivo.name)
        }
      }
      // El escaneo del odontólogo es la versión 1 del caso: solo lectura, nunca se reemplaza (P6).
      if (escaneosSubidos.length) {
        setPaso('Guardando el escaneo inicial…')
        await pedir(api.POST('/api/casos/{id}/versiones', { params: { path: { id: caso.id } }, body: { origen: 'inicial', archivos: escaneosSubidos, descripcion: 'Escaneo del odontólogo', incluye_base: true } }))
      }
      const final = await pedir(api.GET('/api/casos/{id}', { params: { path: { id: caso.id } } }))
      return { caso: final, segundos: segundosCarga, fallidos }
    },
    onSuccess: (r) => {
      setCreado(r)
      setPaso('')
      cliente.invalidateQueries({ queryKey: ['casos'] })
      cliente.invalidateQueries({ queryKey: ['carga'] })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    onError: () => setPaso(''),
  })

  const otro = () => {
    setP(pedidoInicial(portal))
    setFirma(null)
    setDelMensaje(new Set())
    setMensaje('')
    setDudas([])
    setCreado(null)
    setPistas([])
    setAbierto('quien')
    crear.reset()
    inicio.current = Date.now()
    setSegundos(0)
  }

  const dondeTexto = !llevaPieza ? 'No lleva' : enArcada ? (ARCADA_TEXTO[p.arcada] ?? '') : p.piezas.join(', ')
  const nombreTrabajo = familia ? `${familia.nombre}${item ? ` · ${item.nombre}` : ''}${(pideSoporte || soloImplante) ? (soporte === 'implante' ? ' sobre implante' : ' sobre muñón') : ''}` : ''
  const resumen = [
    ['Odontólogo', od ? `${od.nombre_completo}${paga ? ` · paga ${paga.razon_social}` : ''}` : ''],
    ['Paciente', p.paciente],
    ['Trabajo', nombreTrabajo],
    [enArcada ? 'Arcada' : 'Pieza', dondeTexto],
    ['Color', p.sinColor ? 'Lo define el laboratorio' : (p.color ?? '')],
    ['Archivos', p.archivos.length ? `${escaneos.length} escaneo${escaneos.length === 1 ? '' : 's'}${p.archivos.length > escaneos.length ? ` + ${p.archivos.length - escaneos.length} más` : ''}` : p.llegaImpresion ? 'Impresión física' : ''],
    [portal ? 'Lo necesitás' : 'Entrega', fechaSel ? `${fechaSel.texto}${p.hora ? ` a las ${p.hora}` : ''}` : portal ? 'Cuando esté listo' : ''],
    ['Orden', portal ? (firma ? 'Firmada' : 'Sin firmar') : p.orden === 'papel' ? 'En papel' : p.orden === 'caja' ? 'Llega con la caja' : p.orden === 'digital' ? 'La cargó el odontólogo' : ''],
  ] as const

  if (creado) {
    const [letra, numero] = creado.caso.codigo.split('-')
    const etapa = creado.caso.trabajos[0]?.etapa_actual?.nombre ?? 'Recepción'
    return (
      <section aria-label={portal ? 'Pedido enviado' : 'Caso creado'} style={{ ...colores, '--estado': '#6FD3A0', '--verde': '40%' } as CSSProperties} className="vidrio-caso entra mx-auto mt-6 grid w-full max-w-[720px] gap-5 p-6 sm:p-7">
        <div aria-hidden className="fondo-caso">
          <i className="fc-tipo" />
          <i className="fc-medio" />
          <i className="fc-avance" />
          <i className="fc-grano" />
        </div>
        <span className="flex w-fit items-center gap-1.5 rounded-full bg-okS px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.12em] text-ok uppercase">
          <Check aria-hidden className="size-3.5" strokeWidth={3} />
          {portal ? 'Pedido enviado' : 'Caso creado'}
        </span>
        <div className="grid gap-2">
          <span className="cod cod-holo cod-volumen text-[clamp(52px,10vw,92px)]">{letra}-{numero}</span>
          <h1 className="m-0 text-[28px] leading-tight font-bold tracking-tight">{portal ? 'Lo tiene el laboratorio' : `Está en ${etapa}`}</h1>
          {portal ? (
            <p className="m-0 text-ink2">Lo revisan y te confirman la fecha. Si falta algo, te escriben.</p>
          ) : (
            <p className="m-0 text-ink2">
            Lo cargaste en <span className="font-mono text-ink">{Math.floor(creado.segundos / 60)}:{String(creado.segundos % 60).padStart(2, '0')}</span>. {etapa} lo ve ahora con los archivos y las indicaciones.
          </p>
          )}
        </div>
        {creado.fallidos.length > 0 && <Aviso>No se pudo guardar: {creado.fallidos.join(', ')}. {portal ? 'Mandáselo al laboratorio.' : 'Cargalo de nuevo desde el caso.'}</Aviso>}
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 rounded-[18px] border border-ln/70 bg-sf/60 p-4">
          {resumen.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-[11px] tracking-[0.1em] text-ink2 uppercase">{k}</dt>
              <dd className="m-0 text-[15px] font-medium">{v || '—'}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={otro}>
            Cargar otro pedido <ArrowRight aria-hidden className="size-4" />
          </Button>
          {!portal && (
            <Button variant="secondary" asChild>
              <Link to={`/casos/${creado.caso.id}`}>Ver el caso</Link>
            </Button>
          )}
        </div>
      </section>
    )
  }

  const faltan = requisitos.filter((r) => !r.ok)
  const diaNum = (d: Dia) => Number(d.clave.slice(8, 10))
  const mesNum = (d: Dia) => Number(d.clave.slice(5, 7))
  const letra = familia?.letra ?? 'C'
  const sugerida = habiles.find((d) => d.habiles >= minimo && cargaDe(d) < capacidad)

  // Los pasos de la cabecera son los de las secciones: el odontólogo y el paciente comparten «Quién pide».
  // Pieza y color aparecen solo si el trabajo los lleva: una placa va en una arcada y no tiene color.
  const PASOS: [string, string][] = [
    ['quien', portal ? 'Paciente' : 'Quién pide'],
    ['trabajo', 'Trabajo'],
    ...(llevaPieza ? [['pieza', enArcada ? 'Arcada' : 'Pieza'] as [string, string]] : []),
    ...(llevaColor ? [['color', 'Color'] as [string, string]] : []),
    ['archivos', 'Archivos'],
    ['entrega', 'Entrega'],
  ]
  const pasos: PasoCarga[] = PASOS.map(([id, texto]) => ({ id, texto, ok: requisitos.filter((r) => r.id === id).every((r) => r.ok) }))
  const hecho = (id: string) => pasos.find((x) => x.id === id)?.ok ?? false
  const faltaDe = (id: string) => requisitos.filter((r) => r.id === id && !r.ok).map((r) => r.texto.toLowerCase()).join(' y ') || undefined
  /** Lo que comparten los pasos: cuál está abierto y el botón para seguir con el próximo que falta. */
  const propsPaso = (id: string) => {
    const proximo = pasos.find((x) => x.id === siguienteA(id))
    return {
      id,
      listo: hecho(id),
      abierta: abierto === id,
      onAbrir: () => alternar(id),
      seguir: { texto: proximo ? `Seguir con ${proximo.texto.toLowerCase()}` : 'Listo, revisar el pedido', falta: faltaDe(id) ?? '', puede: !!proximo, onSeguir: avanzar },
    }
  }
  const ocupacion = (d: Dia) => cargaDe(d) / capacidad
  // El odontólogo solo ve días posibles para su trabajo.
  const dias = portal ? habiles.filter((d) => d.habiles >= minimo).slice(0, 10) : habiles
  const renglonesOrden: RenglonOrden[] = [
    ['Odontólogo', od?.nombre_completo ?? ''],
    ['Clínica', paga?.razon_social ?? ''],
    ['Paciente', p.paciente],
    ['Trabajo', `${nombreTrabajo}${p.material && materiales.length > 1 ? `, ${p.material}` : ''}`],
    ...(llevaPieza ? [[enArcada ? 'Arcada' : 'Pieza', dondeTexto] as RenglonOrden] : []),
    ...(llevaColor ? [['Color', p.sinColor ? 'Lo define el laboratorio' : (p.color ?? '')] as RenglonOrden] : []),
    ['Lo necesita', fechaSel ? fechaSel.texto : 'Cuando esté listo'],
    ...(p.notas.trim() ? [['Indicaciones', p.notas.trim().slice(0, 160)] as RenglonOrden] : []),
  ]
  const entregaAviso = !!fechaSel && (fechaSel.habiles < minimo || cargaDe(fechaSel) >= capacidad)

  return (
    <div className="contents">
      <CabeceraNuevoCaso
        odontologo={!!portal}
        completo={completo}
        onIr={ir}
        c={{
          letra,
          colores,
          tipo: familia?.nombre ?? null,
          pieza: enArcada ? (ARCADA_TEXTO[p.arcada] ?? '') : p.piezas.join(' · '),
          material: item ? `${item.nombre}${p.material && materiales.length > 1 ? ` · ${p.material}` : ''}` : '',
          soporte: familia && (pideSoporte || soloImplante) ? (soporte === 'implante' ? 'Implante' : 'Muñón') : null,
          color: p.sinColor ? { nombre: 'Lo define el lab', hex: '#EAD9B8' } : p.color ? { nombre: p.color, hex: TONOS[p.color] ?? '#EAD9B8' } : null,
          pide: od?.nombre_completo ?? '',
          paga: paga?.razon_social ?? '',
          paciente: p.paciente,
          pasos,
          faltan: faltan.length,
          reloj,
          entrega: fechaSel?.texto ?? null,
          entregaNota: fechaSel ? (fechaSel.habiles < minimo ? `antes del plazo de ${minimo} días hábiles` : cargaDe(fechaSel) >= capacidad ? 'día lleno' : fechaSel.habiles === 1 ? 'en 1 día hábil' : `en ${fechaSel.habiles} días hábiles`) : '',
          entregaAviso,
        }}
      />

      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="grid min-w-0 flex-[999_1_560px] gap-4">
          {/* Pegar el pedido (opcional) */}
          {!portal && (
          <Seccion id="mensaje" titulo="¿Te escribieron el pedido? Pegalo" ayuda="Con el WhatsApp o el mail se completan solos los datos que aparecen." opcional listo={delMensaje.size > 0} resumen={`Completé ${delMensaje.size} datos${dudas.length ? ` y hay ${dudas.length} para revisar` : ''}`} abierta={abierto === 'mensaje'} onAbrir={() => alternar('mensaje')} tono="tinte" orden={0}>
            <FieldTexto label="Mensaje del odontólogo" value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Hola! Te mando corona de zirconio para la 36 de J. G., color A2" />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={!mensaje.trim()} onClick={() => completarConMensaje()}>
                <Sparkles aria-hidden className="size-4" />
                Completar con el mensaje
              </Button>
            </div>
            {delMensaje.size > 0 && (
              <div className="grid gap-1.5 rounded-[14px] border border-ac/30 bg-acS p-3" role="status">
                <span className="text-[14px]">
                  Completé <strong className="font-semibold">{delMensaje.size} datos</strong> del mensaje. Están marcados con «Del mensaje»: revisalos antes de crear el caso.
                </span>
                {dudas.map((d) => (
                  <span key={d} className="flex items-start gap-1.5 text-[14px] text-wa">
                    <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {d}
                  </span>
                ))}
              </div>
            )}
          </Seccion>
          )}

          {/* 02 · Odontólogo y paciente */}
          <Seccion {...propsPaso('quien')} titulo={portal ? 'Paciente' : 'Quién pide'} ayuda={portal ? 'Las iniciales de tu paciente.' : 'El odontólogo y las iniciales del paciente.'} marca={od && <Avatar nombre={od.nombre_completo} className="size-10 text-[14px]" />} resumen={`${od?.nombre_completo ?? ''} · paciente ${p.paciente}`} delMensaje={delMensaje.has('odontologo') || delMensaje.has('paciente')} orden={1}>
            {od ? (
              <div className="grid gap-3">
                <div className="ficha tono-azul flex-wrap">
                  <Avatar nombre={od.nombre_completo} className="size-14 text-[18px]" />
                  <span className="grid min-w-[150px] flex-1 gap-0.5">
                    <span className="rotulo">Odontólogo</span>
                    <span className="ficha-valor">{od.nombre_completo}</span>
                    <span className="ficha-pie">{paga ? `Paga ${paga.razon_social}` : od.clientes_detalle.length ? 'Elegí quién paga' : 'No tiene cliente cargado'}</span>
                  </span>
                  {!portal && <Button variant="ghost" onClick={() => setP((x) => ({ ...x, profesional: null, cliente: null }))}>Cambiar odontólogo</Button>}
                </div>
                {od.clientes_detalle.length > 1 && (
                  <div className="flex flex-wrap gap-2.5" role="group" aria-label="Quién paga">
                    {od.clientes_detalle.map((c) => (
                      <Chip key={c.id} on={p.cliente === c.id} onClick={() => set('cliente', c.id)}>
                        <Building2 aria-hidden className="size-5 text-info" />
                        {portal ? '' : 'Paga '}
                        {c.razon_social}
                      </Chip>
                    ))}
                  </div>
                )}
                {od.clientes_detalle.length === 0 && (
                  <span className="text-[14px] text-wa">
                    Sumale un cliente en <Link to="/clientes" className="font-semibold text-acT">Clientes</Link> para poder cargarle casos.
                  </span>
                )}
              </div>
            ) : (
              <BuscadorOpciones
                etiqueta="Buscar odontólogo"
                placeholder="Escribí el odontólogo, la clínica o la matrícula"
                valor={busca}
                onValor={(v) => { setBusca(v); setClienteBusca(null) }}
                grupos={gruposQuien}
                buscando={buscando}
                vacio={clienteBusca ? 'Este cliente todavía no tiene odontólogos.' : 'Ningún odontólogo ni clínica coincide.'}
                pie={<>¿No aparece? Dalo de alta en <Link to="/clientes" className="font-semibold text-acT">Clientes</Link>.</>}
              />
            )}
            <form className="max-w-[280px]" onSubmit={(e) => { e.preventDefault(); if (hecho('quien')) avanzar() }}>
              <Field id="iniciales" label="Iniciales del paciente" value={p.paciente} onChange={(e) => set('paciente', e.target.value.toUpperCase().slice(0, 8), 'paciente')} placeholder="J. G." autoComplete="off" hint="Solo iniciales: el nombre no hace falta." />
            </form>
          </Seccion>

          {/* 03 · Trabajo */}
          <Seccion {...propsPaso('trabajo')} titulo="Qué hay que hacer" ayuda="El trabajo, el material y sobre qué va." marca={<DibujoTrabajo queEs={item?.que_es} nombre={familia?.nombre} color={familia?.color} className="size-11" />} resumen={`${nombreTrabajo}${p.material && materiales.length > 1 ? `, ${p.material}` : ''}`} delMensaje={delMensaje.has('trabajo') || delMensaje.has('material') || delMensaje.has('implante')} orden={2}>
            <SelectorTrabajo
              familias={familias}
              items={cat?.items ?? []}
              familiaId={p.familia}
              itemId={p.item}
              frecuentes={pistas.length ? pistas : frecuentes}
              destacar={pistas.length > 0}
              tituloFrecuentes={portal ? 'Lo que más pedís' : pistas.length ? 'Según el mensaje, puede ser' : propios ? `${od?.nombre_completo} suele pedir` : 'Lo que más se hace'}
              onFamilia={elegirFamilia}
              onItem={elegirItem}
              onCambiar={() => setP((x) => ({ ...x, familia: null, item: null, material: null }))}
            />
            {item && materiales.length > 1 && (
              <div className="grid gap-2">
                <Etiqueta>Material</Etiqueta>
                <div className="flex flex-wrap gap-2.5" role="group" aria-label="Material">
                  {materiales.map((m) => (
                    <Chip key={m} on={p.material === m} onClick={() => { set('material', m, 'material'); if (!pideSoporte && !soloImplante) avanzarSolo('trabajo') }}>
                      {m}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            {item && (pideSoporte || soloImplante) && (
              <div className="grid gap-2">
                <Etiqueta>¿Sobre qué va?</Etiqueta>
                {pideSoporte && !soloImplante && (
                  <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Sobre qué va">
                    {([['munon', 'Muñón', 'El diente del paciente, tallado'], ['implante', 'Implante', 'Un tornillo en el hueso']] as const).map(([id, titulo, explica]) => (
                      <button key={id} type="button" aria-pressed={p.soporte === id} onClick={() => { set('soporte', id, 'soporte'); if (id === 'munon' && materialOk) avanzarSolo('trabajo') }} className="chip flex items-center gap-3 rounded-[18px] p-2 pr-3.5 text-left">
                        <DibujoTrabajo dibujo={id} color={id === 'implante' ? 'var(--in)' : undefined} />
                        <span className="grid leading-snug">
                          <span className="text-[15px] font-semibold">{titulo}</span>
                          <span className="text-[13px] text-ink2">{explica}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {soporte === 'implante' && (
                  <div className="grid gap-3 sm:grid-cols-3" onKeyDown={(e) => { if (e.key === 'Enter' && hecho('trabajo')) avanzar() }}>
                    {([['marca', 'Marca', 'Neodent'], ['diametro', 'Diámetro (mm)', '4.3'], ['conexion', 'Conexión', 'Cono morse']] as const).map(([k, l, ph]) => (
                      <Field key={k} label={l} falta={!p.implante[k]} value={p.implante[k]} onChange={(e) => set('implante', { ...p.implante, [k]: e.target.value }, 'implante')} placeholder={ph} />
                    ))}
                    <span className="text-[13px] text-ink2 sm:col-span-3">Sin los tres datos, CAD no puede elegir el componente.</span>
                  </div>
                )}
              </div>
            )}
          </Seccion>

          {/* 04 · Pieza, o la arcada si el trabajo va entero arriba o abajo. Lo que no lleva pieza no pregunta. */}
          {llevaPieza && !enArcada && (
            <Seccion {...propsPaso('pieza')} titulo={multiple ? 'Piezas' : 'Pieza'} ayuda={multiple ? 'Tocá todas las piezas que lleva el trabajo.' : portal ? 'Tocá el diente (numeración FDI).' : 'Tocá el diente, con la numeración que usa el odontólogo (FDI).'} marca={<DibujoTrabajo dibujo="muela" className="size-11" />} resumen={p.piezas.join(', ')} delMensaje={delMensaje.has('piezas')} orden={3}>
              <SelectorPiezas seleccion={p.piezas} onToggle={alternarPieza} onCambiar={(n) => set('piezas', n, 'piezas')} multiple={multiple} onEnter={() => { if (hecho('pieza')) avanzar() }} />
            </Seccion>
          )}
          {enArcada && (
            <Seccion {...propsPaso('pieza')} titulo="Arcada" ayuda="Va entera: elegí si es la de arriba, la de abajo o las dos." marca={<DibujoArcada cual={p.arcada} className="size-11" />} resumen={ARCADA_TEXTO[p.arcada]} orden={3}>
              <div className="grid gap-2.5 sm:grid-cols-3" role="group" aria-label="Arcada">
                {ARCADAS.map(([id, titulo, explica]) => (
                  <button key={id} type="button" aria-pressed={p.arcada === id} onClick={() => { set('arcada', id); avanzarSolo('pieza') }} className="chip flex items-center gap-3 rounded-[18px] p-2 pr-3.5 text-left">
                    <DibujoArcada cual={id} />
                    <span className="grid leading-snug">
                      <span className="text-[15px] font-semibold">{titulo}</span>
                      <span className="text-[13px] text-ink2">{explica}</span>
                    </span>
                  </button>
                ))}
              </div>
            </Seccion>
          )}

          {/* 05 · Color, si el trabajo lo lleva */}
          {llevaColor && (
            <>
          <Seccion {...propsPaso('color')} titulo="Color" ayuda="Guía VITA clásica: la letra es la tonalidad y el número, qué tan oscuro es." marca={p.color && !p.sinColor && <DienteColor hex={TONOS[p.color]} />} resumen={p.sinColor ? 'Lo define el laboratorio' : p.color} delMensaje={delMensaje.has('color')} orden={4}>
            <div className="grid gap-3" role="group" aria-label="Color">
              {TONALIDADES.map(([l, nombre]) => (
                <div key={l} className="flex flex-wrap items-center gap-2.5">
                  <span className="grid w-[116px] leading-snug max-sm:w-full">
                    <span className="display text-[18px] font-bold">{l}</span>
                    <span className="text-[13px] text-ink2">{nombre}</span>
                  </span>
                  {VITA.filter((c) => c[0] === l).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={p.color === c && !p.sinColor}
                      aria-label={`Color ${c}`}
                      onClick={() => {
                        setP((x) => ({ ...x, color: c, sinColor: false }))
                        setDelMensaje((s) => new Set([...s].filter((k) => k !== 'color')))
                        avanzarSolo('color')
                      }}
                      className="chip grid min-w-[60px] justify-items-center gap-0.5 rounded-[18px] px-2 py-2"
                    >
                      <DienteColor hex={TONOS[c]} />
                      <span className="text-[14px] font-semibold">{c}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-[15px]">
              <input type="checkbox" className="size-5 accent-ac" checked={p.sinColor} onChange={(e) => { set('sinColor', e.target.checked); if (e.target.checked) avanzarSolo('color') }} />
              {portal ? 'Que lo defina el laboratorio' : 'No lo indicó: lo define el laboratorio'}
            </label>
          </Seccion>
            </>
          )}

          {/* 06 · Archivos */}
          <Seccion {...propsPaso('archivos')} titulo="Archivos" ayuda="El escaneo y las fotos. Decí qué es cada uno, así después se encuentra." marca={<span aria-hidden className="disco tono-agua"><FileBox className="size-[18px]" /></span>} resumen={p.archivos.length ? resumen[5][1] : 'Llega una impresión con el cadete'} orden={5}>
            <label
              className="grid cursor-pointer justify-items-center gap-1.5 rounded-[18px] border-2 border-dashed border-ctl bg-[radial-gradient(80%_120%_at_50%_0%,color-mix(in_srgb,var(--acS)_70%,transparent),transparent)] px-4 py-7 text-center transition duration-200 hover:-translate-y-0.5 hover:border-ac hover:bg-acS/60 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-fo"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                agregarArchivos(e.dataTransfer.files)
              }}
            >
              <span className="grid size-12 place-items-center rounded-[18px] bg-gradient-to-b from-[color-mix(in_srgb,var(--ac)_80%,white)] to-ac text-acI shadow-boton">
                <Upload aria-hidden className="size-6" />
              </span>
              <span className="text-[15px] font-semibold">Arrastrá los archivos o tocá para elegirlos</span>
              <span className="text-[13px] text-ink3">STL, PLY, OBJ · JPG, PNG · PDF · hasta 300 MB cada uno</span>
              <input
                type="file"
                multiple
                accept={portal ? '.stl,.ply,.obj,.jpg,.jpeg,.png,.webp,.pdf' : undefined}
                className="sr-only"
                onChange={(e) => {
                  agregarArchivos(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
            {p.archivos.length > 0 && (
              <ul className="m-0 grid list-none gap-3 p-0">
                {p.archivos.map((a, i) => (
                  <li key={`${a.archivo.name}-${i}`} className="lamina grid gap-3 rounded-[18px] p-4 shadow-none" data-tono={a.categoria ? 'base' : 'calido'}>
                    <div className="flex items-center gap-3">
                      <VistaArchivo
                        archivo={a.archivo}
                        icono={
                          <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-acS to-[color-mix(in_srgb,var(--acS)_40%,var(--sf))] text-acT shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ac)_22%,transparent)]">
                            {a.tipo === 'escaneo' ? <FileBox aria-hidden className="size-5" /> : a.tipo === 'foto' ? <ImageIcon aria-hidden className="size-5" /> : <Clipboard aria-hidden className="size-5" />}
                          </span>
                        }
                      />
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate font-mono text-[14px] font-medium">{a.archivo.name}</span>
                        <span className="font-mono text-[13px] text-ink3 uppercase">
                          {a.tipo} · {tam(a.archivo.size)}
                        </span>
                      </span>
                      <button type="button" aria-label={`Quitar ${a.archivo.name}`} onClick={() => set('archivos', p.archivos.filter((_, j) => j !== i))} className="grid size-10 place-items-center rounded-[12px] text-ink3 transition hover:bg-baS hover:text-ba">
                        <X aria-hidden className="size-4" />
                      </button>
                    </div>
                    <div className="grid gap-1.5">
                      <Etiqueta className="flex items-center gap-2">
                        ¿Qué es este archivo?
                        {!a.categoria && <span className="rounded-full bg-waS px-2 py-px font-sans text-[13px] font-semibold tracking-normal text-wa normal-case">elegí uno</span>}
                      </Etiqueta>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Categoría de ${a.archivo.name}`}>
                        {CATEGORIAS[a.tipo].filter((c) => !portal || c !== 'Orden en papel').map((c) => (
                          <Chip key={c} on={a.categoria === c} onClick={() => editarArchivo(i, { categoria: c })} className="min-h-10 rounded-full px-3.5 text-[14px]">
                            {c}
                          </Chip>
                        ))}
                      </div>
                    </div>
                    <Field label="Comentario (opcional)" value={a.comentario} onChange={(e) => editarArchivo(i, { comentario: e.target.value })} placeholder={COMENTARIOS[a.tipo] ?? 'Lo que tenga que saber el laboratorio'} />
                    <p className="m-0 flex flex-wrap items-center gap-x-2 text-[13px] text-ink3">
                      En el caso se va a ver como:
                      <strong className={cn('font-semibold', a.categoria ? 'text-ink' : 'text-wa')}>{nombreEnElCaso(a)}</strong>
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-[15px]">
              <input type="checkbox" className="size-5 accent-ac" checked={p.llegaImpresion} onChange={(e) => set('llegaImpresion', e.target.checked)} />
              No hay escaneo: llega una impresión física con el cadete
            </label>
          </Seccion>

          {/* 07 · Fecha de entrega */}
          <Seccion {...propsPaso('entrega')} titulo={portal ? 'Para cuándo lo necesitás' : horarios.length ? 'Cuándo sale' : 'Fecha de entrega'} ayuda={portal ? 'Es lo que pedís: la fecha la confirma el laboratorio.' : item ? `${item.nombre} lleva ${minimo} días hábiles como mínimo.` : 'Se sugiere según el trabajo y cuánto hay para cada día.'} marca={p.hora ? <Reloj hora={p.hora} /> : undefined} resumen={`${fechaSel ? `${DIA_COMPLETO[fechaSel.diaSemana]} ${diaNum(fechaSel)}/${mesNum(fechaSel)}` : portal ? 'Cuando esté listo' : ''}${p.hora ? ` a las ${p.hora}` : ''}${p.urgente ? ' · urgente' : ''}`} delMensaje={delMensaje.has('fecha')} tono="tinte" orden={6}>
            {/* Antes del día: el horario es la última pregunta y al tocarlo el paso se cierra. */}
            {!portal && (
            <div className={cn('grid gap-2.5 rounded-[14px] border p-3.5', p.urgente ? 'border-2 border-ba bg-baS' : 'border-ln bg-sf2')}>
              <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-[15px] font-semibold">
                <input type="checkbox" className="size-5 accent-ba" checked={p.urgente} onChange={(e) => set('urgente', e.target.checked)} />
                Pedido urgente: el laboratorio lo hace antes que todo
              </label>
              {p.urgente && (
                <>
                  <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-[15px]">
                    <input type="checkbox" className="size-5 accent-ba" checked={p.urgenteRecargo} onChange={(e) => set('urgenteRecargo', e.target.checked)} />
                    Con recargo <span className="text-[13px] text-ink3">(queda anotado; el cobro lo hace el ERP)</span>
                  </label>
                  <Field label="Motivo (opcional)" value={p.urgenteMotivo} maxLength={200} onChange={(e) => set('urgenteMotivo', e.target.value)} placeholder="Para cuándo lo necesita y por qué" />
                </>
              )}
            </div>
            )}
            {portal && (
              <button type="button" aria-pressed={!p.fecha} onClick={() => { set('fecha', null); avanzarSolo('entrega') }} className="chip grid justify-items-start rounded-[18px] p-3.5 text-left">
                <span className="text-[15px] font-semibold">Cuando esté listo</span>
                <span className="text-[13px] text-ink2">Lo normal es una semana.</span>
              </button>
            )}
            <div className="grid gap-2">
              <Etiqueta>{portal ? 'O lo necesito para un día' : '¿Qué día?'}</Etiqueta>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2.5 sm:grid-cols-5" role="group" aria-label="Fecha de entrega">
                {dias.map((d) => {
                  const on = p.fecha === d.clave
                  const lleno = ocupacion(d) >= 1
                  const antes = d.habiles < minimo
                  return (
                    <button key={d.clave} type="button" aria-pressed={on} onClick={() => { set('fecha', d.clave, 'fecha'); if (!horarios.length && !antes && !lleno) avanzarSolo('entrega') }} title={portal ? undefined : `${cargaDe(d)} de ${capacidad} casos`} className="chip hoja-dia">
                      <span className="dia-semana">{DIA_COMPLETO[d.diaSemana]}</span>
                      <span className="display text-[28px] leading-none font-bold">{diaNum(d)}<span className="text-[14px] font-medium text-ink2">/{mesNum(d)}</span></span>
                      {!portal && (
                        <>
                        <span aria-hidden className={cn('my-1 h-1.5 w-full overflow-hidden rounded-full bg-ctl/25', lleno ? 'text-ba' : ocupacion(d) >= 0.6 ? 'text-wa' : 'text-ok')}>
                          <span className="block h-full rounded-full bg-current" style={{ width: `${Math.min(100, ocupacion(d) * 100)}%` }} />
                        </span>
                        <span className={cn('text-[13px] leading-tight font-medium', lleno ? 'text-ba' : 'text-ink2')}>{lleno ? 'Lleno' : ocupacion(d) >= 0.6 ? 'Con bastante' : 'Con lugar'}</span>
                        {sugerida?.clave === d.clave ? <span className="text-[13px] font-semibold text-acT">Sugerido</span> : antes && <span className="text-[13px] font-medium text-wa">Muy pronto</span>}
                        </>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
            {horarios.length > 0 && (
              <div className="grid gap-2">
                <Etiqueta aparte={p.fecha ? undefined : 'Elegí primero el día'}>¿En qué despacho?</Etiqueta>
                <div className="flex flex-wrap gap-2.5" role="group" aria-label="Horario del despacho">
                  {horarios.map((h) => (
                    <button key={h} type="button" aria-pressed={p.hora === h} disabled={!p.fecha} onClick={() => { set('hora', h, 'fecha'); if (!entregaAviso) avanzarSolo('entrega') }} className="chip flex items-center gap-2.5 rounded-[18px] p-2 pr-4 text-left disabled:pointer-events-none disabled:opacity-45">
                      <Reloj hora={h} />
                      <span className="grid leading-snug">
                        <span className="display text-[18px] font-bold">{h}</span>
                        <span className="text-[13px] text-ink2">{momentoDelDia(h)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {fechaSel && fechaSel.habiles < minimo && (
              <p role="status" className="m-0 flex items-start gap-2 rounded-[14px] bg-waS p-3 text-[14px]">
                <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-wa" />
                {fechaSel.texto} es antes del plazo habitual de {minimo} días hábiles: queda sujeta a que el laboratorio la confirme.
              </p>
            )}
            {fechaSel && cargaDe(fechaSel) >= capacidad && (
              <p role="status" className="m-0 flex items-start gap-2 rounded-[14px] bg-baS p-3 text-[14px]">
                <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-ba" />
                El {fechaSel.texto} ya está lleno ({cargaDe(fechaSel)} de ~{capacidad}). Conviene elegir otro día.
              </p>
            )}
          </Seccion>

          {/* Orden firmada: no frena el alta, así que no lleva número de paso */}
          {portal ? (
            <Seccion id="orden" titulo="Firmá la orden" ayuda="Leé lo que pedís y firmalo. Si no firmás, el pedido sale igual." opcional listo={!!firma} abierta={abierto === 'orden'} onAbrir={() => alternar('orden')} resumen="Firmada" tono="calido" orden={7}>
              {completo ? (
                <FirmaOrden renglones={renglonesOrden} firmante={od?.nombre_completo ?? ''} onFirma={setFirma} />
              ) : (
                <span className="text-[15px] text-ink2">Completá el pedido y firmalo acá.</span>
              )}
            </Seccion>
          ) : (
            <Seccion id="orden" titulo="Orden firmada" ayuda="Podés crear el caso sin la orden y sumarla después." opcional listo={!!p.orden} abierta={abierto === 'orden'} onAbrir={() => alternar('orden')} resumen={resumen[7][1]} tono="calido" orden={7}>
              <Segmented
                label="Cómo llegó la orden"
                value={p.orden ?? ('' as 'papel')}
                onChange={(v) => set('orden', p.orden === v ? null : v)}
                options={[
                  { id: 'papel', label: 'Llegó en papel', icon: <FileText aria-hidden className="size-4" /> },
                  { id: 'caja', label: 'Viene con la caja', icon: <Layers aria-hidden className="size-4" /> },
                  { id: 'digital', label: 'La cargó el odontólogo', icon: <ShieldCheck aria-hidden className="size-4" /> },
                ]}
              />
              {p.orden === 'papel' && (
                <p className="m-0 flex items-start gap-2 rounded-[14px] bg-sf/70 p-3.5 text-[15px] shadow-[inset_0_0_0_1px_var(--ln)]">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-acT" />
                  No hace falta cargarla ahora. Con el caso creado, abrilo en Revisión desde el celular y sacale la foto ahí.
                </p>
              )}
              {p.orden === 'caja' && (
                <p className="m-0 flex items-start gap-2 rounded-[14px] bg-sf/70 p-3.5 text-[15px] shadow-[inset_0_0_0_1px_var(--ln)]">
                  <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-acT" />
                  Recepción la controla al abrir la caja. Hasta que llegue, el caso queda con la orden «pendiente».
                </p>
              )}
              {p.orden === 'digital' && (
                <p className="m-0 flex items-start gap-2 rounded-[14px] bg-okS p-3.5 text-[15px]">
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
                  El odontólogo la firmó en la app con firma electrónica y hoja de evidencia. No hay nada que transcribir.
                </p>
              )}
              {/* La meta: que no venga más en papel. El link de carga llega con la app del odontólogo (Etapa 2). */}
              <div className="grid gap-2.5 rounded-[18px] border border-dashed border-ctl p-3.5 sm:grid-cols-[1fr_auto] sm:items-center">
                <span className="text-[15px]">
                  <strong className="font-semibold">¿Que no te llegue más en papel?</strong> Con el link de carga el odontólogo completa y firma él, y el pedido entra solo.
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-bg2 px-3 py-1.5 text-[13px] font-medium text-ink2">
                  <Link2 aria-hidden className="size-4" /> Llega en la Etapa 2
                </span>
              </div>
            </Seccion>
          )}

          <Seccion id="notas" titulo={portal ? 'Indicaciones para el laboratorio' : 'Indicaciones del odontólogo'} ayuda={portal ? 'La boca, la encía, los dientes vecinos o cómo lo querés.' : 'Lo que dijo de la boca, la encía, los dientes vecinos o cómo lo quiere. Lo ve todo el equipo.'} opcional listo={!!p.notas.trim()} abierta={abierto === 'notas'} onAbrir={() => alternar('notas')} resumen={p.notas} delMensaje={delMensaje.has('indicaciones')} orden={8}>
            <FieldTexto
              label="Indicaciones"
              value={p.notas}
              onChange={(e) => {
                set('notas', e.target.value)
                if (delMensaje.has('indicaciones')) setDelMensaje((d) => new Set([...d].filter((c) => c !== 'indicaciones')))
              }}
              placeholder="Encía retraída en la 36; prefiere el contacto bien ajustado"
            />
          </Seccion>
        </div>

        {/* El pedido como va quedando: se llena solo mientras se carga y es lo que se confirma al final. */}
        <aside aria-label="Resumen del pedido" className="min-w-0 flex-[1_1_330px] lg:sticky lg:top-4">
          <Card className="proceso-caso flex flex-col gap-4 p-5 lg:max-h-[calc(100dvh-32px)]">
            <div className="grid gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="display m-0 text-[22px] font-bold tracking-tight">{completo ? 'Revisá y confirmá' : 'El pedido'}</h2>
                <span className="font-mono text-[14px] text-ink2" aria-live="polite">{listos} de {requisitos.length}</span>
              </div>
              <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-ctl/25 shadow-[inset_0_1px_2px_rgb(24_32_44/.18)]">
                <div className={cn('h-full rounded-full transition-[width,background] duration-500', completo ? 'bg-ok' : 'bg-ac')} style={{ width: `${(listos / requisitos.length) * 100}%` }} />
              </div>
            </div>

            {/* Si el pedido es largo se corre solo la lista: lo que hay que revisar y el botón de confirmar quedan a la vista. */}
            <ul tabIndex={-1} className="-mx-2 my-0 grid min-h-0 list-none content-start gap-0.5 overflow-y-auto p-0">
              <Renglon id="quien" k={portal ? 'Paciente' : 'Quién pide'} onIr={ir} valor={od?.nombre_completo ?? ''} pie={[p.paciente && `Paciente ${p.paciente}`, paga && `Paga ${paga.razon_social}`].filter(Boolean).join(' · ')} marca={od && <Avatar nombre={od.nombre_completo} className="size-10 text-[14px]" />} falta={faltaDe('quien')} revisar={delMensaje.has('odontologo') || delMensaje.has('paciente')} />
              <Renglon id="trabajo" k={familia ? rotuloDeTrabajo(item?.que_es ?? '', familia.nombre) : 'Trabajo'} onIr={ir} valor={item ? `${item.nombre}${p.material && materiales.length > 1 ? `, ${p.material}` : ''}` : ''} pie={item && (pideSoporte || soloImplante) ? (soporte === 'implante' ? `Sobre implante ${[p.implante.marca, p.implante.diametro, p.implante.conexion].filter(Boolean).join(' · ')}` : 'Sobre muñón') : undefined} marca={<DibujoTrabajo queEs={item?.que_es} nombre={familia?.nombre} color={familia?.color} className="size-10" />} falta={faltaDe('trabajo')} revisar={delMensaje.has('trabajo') || delMensaje.has('material')} />
              {llevaPieza && !enArcada && <Renglon id="pieza" k={p.piezas.length > 1 ? 'Piezas' : 'Pieza'} onIr={ir} valor={p.piezas.join(', ')} pie={p.piezas.length === 1 ? describirPieza(p.piezas[0]).replace(/ \(.*$/, '') : undefined} falta={faltaDe('pieza')} revisar={delMensaje.has('piezas')} grande />}
              {enArcada && <Renglon id="pieza" k="Arcada" onIr={ir} valor={ARCADA_TEXTO[p.arcada] ?? ''} marca={p.arcada && <DibujoArcada cual={p.arcada} className="size-10" />} falta={faltaDe('pieza')} />}
              {llevaColor && <Renglon id="color" k="Color" onIr={ir} valor={p.sinColor ? 'Lo define el laboratorio' : (p.color ?? '')} marca={p.color && !p.sinColor && <DienteColor hex={TONOS[p.color]} />} falta={faltaDe('color')} revisar={delMensaje.has('color')} />}
              <Renglon id="archivos" k="Archivos" onIr={ir} valor={p.archivos.length ? resumen[5][1] : p.llegaImpresion ? 'Llega una impresión con el cadete' : ''} falta={faltaDe('archivos')} />
              <Renglon id="entrega" k={portal ? 'Lo necesitás' : 'Sale'} onIr={ir} valor={fechaSel ? `${DIA_COMPLETO[fechaSel.diaSemana]} ${diaNum(fechaSel)}/${mesNum(fechaSel)}${p.hora ? ` a las ${p.hora}` : ''}` : portal ? 'Cuando esté listo' : ''} pie={p.urgente ? 'Urgente' : undefined} marca={p.hora && <Reloj hora={p.hora} className="size-10" />} falta={faltaDe('entrega')} revisar={delMensaje.has('fecha')} />
              <Renglon id="orden" k="Orden firmada" onIr={ir} valor={portal ? (firma ? 'Firmada' : '') : resumen[7][1]} />
              {p.notas.trim() && <Renglon id="notas" k="Indicaciones" onIr={ir} valor={p.notas.length > 90 ? `${p.notas.slice(0, 90)}…` : p.notas} revisar={delMensaje.has('indicaciones')} />}
            </ul>

            {dudas.length > 0 && (
              <div className="grid gap-1.5 rounded-[14px] bg-waS p-3 text-[14px]" role="status">
                {dudas.map((d) => (
                  <span key={d} className="flex items-start gap-1.5">
                    <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-wa" />
                    {d}
                  </span>
                ))}
              </div>
            )}

            {crear.error && <Aviso>{crear.error.message}</Aviso>}
            {paso && <p role="status" className="m-0 text-[14px] font-medium text-acT">{paso}</p>}
            <Button id="crear-caso" variant="primary" size="lg" className="min-h-[54px] w-full justify-between px-5" disabled={!completo || crear.isPending} onClick={() => crear.mutate()}>
              {portal ? (crear.isPending ? 'Enviando…' : firma ? 'Enviar pedido' : 'Enviar sin firmar') : crear.isPending ? 'Creando…' : 'Confirmar y crear el caso'}
              <ArrowRight aria-hidden className="size-5" />
            </Button>
            <p className="m-0 text-center text-[13px] text-ink2">{portal ? 'El laboratorio lo revisa y te confirma la fecha.' : 'Al confirmarlo entra a Revisión técnica y el equipo ya lo ve.'}</p>
          </Card>
        </aside>
      </div>
    </div>
  )
}

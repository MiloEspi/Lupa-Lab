/**
 * Pantalla del caso (S10). Es la del prototipo: cabecera con la franja de etapas (opción C),
 * recorrido en franja o en lista, escaneo con versiones y notas, y la conversación al lado.
 * Los datos salen de la API; lo que el prototipo mostraba ya resuelto (registrar un cambio,
 * terminar una etapa) se hace acá con dos acciones chicas.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Pause, PenLine, Play, Printer, Siren, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { CabeceraCaso, type DatosCabecera } from '../components/CabeceraCaso'
import { ConversacionCaso } from '../components/ConversacionCaso'
import { EsperasCaso, SemaforoCaso } from '../components/DondeEsta'
import { FichaPorCompletar } from '../components/FichaPorCompletar'
import { NotaDelEquipo, ReclamosCaso } from '../components/Odontologo'
import { BotonPedido, FichaPedido } from '../components/FichaPedido'
import { NavegadorCasos } from '../components/NavegadorCasos'
import { PanelEscaneo } from '../components/PanelEscaneo'
import { CambiarDespacho } from '../components/PlazosCaso'
import { PanelEtapaActual, type EnvioEtapa } from '../components/PanelEtapaActual'
import { ProcesoCaso, type EtapaProceso } from '../components/ProcesoCaso'
import { QuienYCuando } from '../components/QuienYCuando'
import { RegistrarCambio } from '../components/RegistrarCambio'
import { BannerUrgente, MarcarUrgente } from '../components/Urgente'
import { DetalleEtapa, RecorridoCaso, type ComentarioEtapa, type EtapaRecorrido } from '../components/RecorridoCaso'
import { type FotoData } from '../components/ui/avatar-foto'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Herramienta } from '../components/ui/herramienta'
import { Lightbox } from '../components/ui/lightbox'
import { describirCambios } from '../lib/cambios'
import { atrasado, coloresDeFamilia, despachoTexto, estadoCaso, habilesHasta, indiceEtapa, momento, NOMBRE_ROL, piezasDe, TONOS_VITA, type Caso as CasoApi } from '../lib/casos'
import { cuando, urlContenido, useEscaneo } from '../lib/escaneo'
import { useYo } from '../lib/sesion'
import { subirArchivo } from '../lib/subir'
import { useCelular } from '../lib/pantalla'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Vis = 'equipo' | 'odontologo'
const fotosDe = <A extends { tipo?: string }>(m: { adjuntos: readonly A[] }) => m.adjuntos.filter((a) => a.tipo === 'foto')
type VistaRecorrido = 'franja' | 'lista'
const CLAVE_VISTA = 'ocludent.caso.vista-recorrido'

const iniciales = (nombre: string) =>
  nombre
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

/** La fecha de la tarjeta de una etapa que falta: para cuándo está lista; si nadie lo dijo, la fecha límite. */
function fechaDeTarjeta(e: Esquemas['Etapa']): EtapaProceso['fecha'] {
  if (e.estado === 'hecha' || e.en_consultorio) return undefined
  if (e.compromiso) return { texto: `lista ${momento(e.compromiso)}`, tono: e.no_llega ? 'atencion' : undefined }
  if (!e.vence) return undefined
  const vencida = e.estado === 'en_curso' && new Date(e.vence).getTime() < Date.now()
  return { texto: `${vencida ? 'venció' : 'límite'} ${momento(e.vence)}`, tono: vencida ? 'problema' : undefined }
}

/** Cuánto llevó una etapa hecha, o desde cuándo está la que está en curso. */
function tiempoDe(e?: Esquemas['Etapa']) {
  if (!e) return ''
  if (e.estado === 'hecha') return [e.fin ? cuando(e.fin) : '', duracion(e.inicio, e.fin)].filter(Boolean).join(' · ')
  return e.estado === 'en_curso' && e.inicio ? `desde ${cuando(e.inicio)}` : ''
}

function duracion(desde?: string | null, hasta?: string | null) {
  if (!desde || !hasta) return ''
  const min = Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60000)
  if (min < 60) return `${Math.max(min, 1)} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${Math.round(h / 24)} días`
}

/** La cabecera del prototipo con los datos del caso. */
function datosCabecera(c: CasoApi): DatosCabecera {
  const t = c.trabajos[0]
  const etapa = indiceEtapa(t)
  const est = estadoCaso(c)
  const vencido = atrasado(c)
  const [, numero] = c.codigo.split('-')
  const faltan = c.fecha_prometida ? habilesHasta(c.fecha_prometida) : null
  const enCurso = t?.etapas.find((e) => e.estado === 'en_curso')
  const demorada = !!enCurso?.vence && new Date(enCurso.vence) < new Date()
  return {
    codigo: `${c.codigo.split('-')[0]}-${numero}`,
    tipo: { nombre: t?.familia ?? 'Caso', colores: coloresDeFamilia(t?.color_familia) },
    pieza: piezasDe(t),
    material: t?.item_nombre ?? '',
    soporte: t?.soporte === 'implante' ? 'Implante' : t?.soporte === 'munon' ? 'Muñón' : null,
    color: t?.color ? { nombre: t.color, hex: TONOS_VITA[t.color] ?? '#EAD9B8' } : null,
    pide: c.profesional.nombre,
    paga: c.cliente.nombre,
    paciente: c.paciente,
    etapas: t?.etapas.map((e) => e.nombre) ?? [],
    etapa,
    responsable: t?.etapa_actual ? NOMBRE_ROL[t.etapa_actual.rol] ?? t.etapa_actual.rol : 'Recepción',
    entrega: despachoTexto(c.fecha_prometida, c.hora_despacho),
    alerta: vencido ? 'Atrasado' : est.tono === 'alerta' ? est.texto : demorada ? `${enCurso!.nombre} demorada` : undefined,
    vencido: vencido || (demorada && est.tono !== 'alerta'),
    falta: faltan === null ? 'Sin fecha' : faltan === 1 ? 'Falta 1 día hábil' : `Faltan ${faltan} días hábiles`,
    frenado: c.pausado ? `Pausado: ${c.pausa_motivo}` : c.cambio_pendiente ? 'Cambio sin confirmar' : c.en_espera ? 'En espera del odontólogo' : undefined,
  }
}

function SelectorVista({ vista, onCambiar }: { vista: VistaRecorrido; onCambiar: (v: VistaRecorrido) => void }) {
  return (
    <span role="radiogroup" aria-label="Vista del recorrido" className="inline-flex items-center gap-1 rounded-[14px] border border-ln/70 bg-sf/60 p-1 backdrop-blur">
      <span className="px-1.5 font-mono text-[10.5px] tracking-[0.1em] text-ink2 uppercase">Vista</span>
      {(['franja', 'lista'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={vista === v}
          onClick={() => onCambiar(v)}
          className={cn('min-h-11 rounded-[10px] px-3 text-[13.5px] font-medium transition', vista === v ? 'bg-ink text-bg shadow-[0_4px_10px_-4px_rgb(24_32_44/.5)]' : 'text-ink2 hover:bg-sf')}
        >
          {v === 'franja' ? 'Horizontal' : 'Lista'}
        </button>
      ))}
    </span>
  )
}

export function CasoDetalle() {
  const { id = '' } = useParams()
  const { data: yo } = useYo()
  const cliente = useQueryClient()
  const caso = useQuery({ queryKey: ['caso', id], queryFn: () => pedir(api.GET('/api/casos/{id}', { params: { path: { id } } })) })
  const mensajes = useQuery({ queryKey: ['mensajes', id], queryFn: () => pedir(api.GET('/api/casos/{id}/mensajes', { params: { path: { id } } })) })
  const archivos = useQuery({ queryKey: ['archivos', id], queryFn: () => pedir(api.GET('/api/casos/{id}/archivos', { params: { path: { id } } })) })
  // El WhatsApp del odontólogo viene con el estado de la revisión (el mismo que usa la pantalla de Revisión).
  const contacto = useQuery({ queryKey: ['revision', id], queryFn: () => pedir(api.GET('/api/casos/{id}/revision', { params: { path: { id } } })) })
  const { notas } = useEscaneo(id)

  const [grande, setGrande] = useState<FotoData | null>(null)
  const [confirmado, setConfirmado] = useState<string | null>(null)
  const [cambiando, setCambiando] = useState(false)
  const [pausando, setPausando] = useState(false)
  const [marcandoUrgente, setMarcandoUrgente] = useState(false)
  const [cambiandoDespacho, setCambiandoDespacho] = useState(false)
  const cerrarFoto = useCallback(() => setGrande(null), [])
  const [pedidoAbierto, setPedidoAbierto] = useState(false)
  const cerrarPedido = useCallback(() => setPedidoAbierto(false), [])
  const celular = useCelular()
  const [vistaElegida, setVista] = useState<VistaRecorrido>(() => {
    try {
      return localStorage.getItem(CLAVE_VISTA) === 'lista' ? 'lista' : 'franja'
    } catch {
      return 'franja'
    }
  })
  // En el celular hay una sola forma de ver el recorrido: las etapas en una grilla corta.
  const vista = celular ? 'franja' : vistaElegida
  const [sel, setSel] = useState<number | null>(null)
  const cambiarVista = (v: VistaRecorrido) => {
    setVista(v)
    setSel(null)
    try {
      localStorage.setItem(CLAVE_VISTA, v)
    } catch {
      // sin almacenamiento: queda solo para esta pantalla
    }
  }
  // En un monitor ancho el panel de notas cabe al lado del escaneo; en uno más chico arranca cerrado.
  const [anchoParaPanel] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1700px)').matches)

  const refrescar = () => {
    cliente.invalidateQueries({ queryKey: ['caso', id] })
    cliente.invalidateQueries({ queryKey: ['mensajes', id] })
    cliente.invalidateQueries({ queryKey: ['archivos', id] })
    cliente.invalidateQueries({ queryKey: ['casos'] })
  }

  /** Publica en la conversación; las fotos se suben primero y van como adjuntos. */
  const publicarMensaje = useMutation({
    mutationFn: async (m: { texto: string; tipo?: Vis; nota?: string; respuesta_a?: string; etapa_orden?: number; fotos?: File[]; archivos?: File[]; menciones?: string[] }) => {
      const subidas = []
      for (const f of m.fotos ?? []) subidas.push((await subirArchivo(id, f, { tipo: 'foto', categoria: 'Avance' })).id)
      // PDF y otros archivos sueltos: viajan con el mensaje como cualquier adjunto.
      for (const f of m.archivos ?? []) subidas.push((await subirArchivo(id, f, { tipo: 'otro', categoria: 'Avance' })).id)
      return pedir(
        api.POST('/api/casos/{id}/mensajes', {
          params: { path: { id } },
          body: { texto: m.texto, tipo: m.tipo ?? 'equipo', nota: m.nota ?? '', respuesta_a: m.respuesta_a ?? null, etapa_orden: m.etapa_orden ?? null, adjuntos: subidas, menciones: m.menciones ?? [] },
        }),
      )
    },
    onSuccess: refrescar,
  })
  const confirmar = useMutation({
    mutationFn: (datos: { rehacer: boolean; volver_a?: number }) =>
      pedir(api.POST('/api/casos/{id}/cambios/confirmar', { params: { path: { id } }, body: { rehacer: datos.rehacer, trabajo: null, volver_a: datos.volver_a ?? null, comentario: '' } })),
    onSuccess: (c, datos) => {
      setConfirmado(`${yo?.usuario.nombre_visible} confirmó el cambio${datos.rehacer ? ' y lo volvió a una etapa anterior' : ''}. El caso sigue en ${c.trabajos[0]?.etapa_actual?.nombre ?? 'su etapa'}.`)
      refrescar()
    },
  })
  const llego = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/revision/llego', { params: { path: { id } } })),
    onSuccess: () => (refrescar(), cliente.invalidateQueries({ queryKey: ['revision', id] })),
  })
  const reanudar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/reanudar', { params: { path: { id } } })),
    onSuccess: refrescar,
  })
  const avanzar = useMutation({
    mutationFn: (trabajo: string) => pedir(api.POST('/api/casos/{id}/trabajos/{trabajo}/avanzar', { params: { path: { id, trabajo } } })),
    onSuccess: refrescar,
  })

  if (caso.isPending) return <p className="text-ink3">Cargando…</p>
  if (caso.error) return <Aviso>{caso.error.message}</Aviso>
  const c = caso.data
  const t = c.trabajos[0]
  const actual = indiceEtapa(t)
  const frenado = !!c.cambio_pendiente || c.en_espera || c.pausado
  const misRoles = yo?.membresia_activa?.roles ?? []
  const lista = mensajes.data ?? []
  // El mensaje que pegó recepción al crear el caso: el más viejo del tipo "odontólogo" con esa nota (la lista viene del más nuevo al más viejo).
  const original = [...lista].reverse().find((m) => m.tipo === 'odontologo' && m.nota.startsWith('Pedido pegado'))
  const pedidoOriginal = original && { texto: original.texto, autor: original.autor, creado: original.creado }

  // --- Recorrido: cada etapa con quién, cuándo, cuánto llevó, comentarios, notas y fotos.
  const fotoDe = (a: { id: string; nombre: string }): FotoData => ({ nombre: a.nombre, bg: '#E9E7E1', src: urlContenido(id, a.id) })
  const adjuntosEnMensajes = new Set(lista.flatMap((m) => [...m.adjuntos, ...m.respuestas.flatMap((r) => r.adjuntos)]).map((a) => a.id))
  const E: EtapaRecorrido[] = (t?.etapas ?? []).map((e, i) => {
    const hecha = e.estado === 'hecha'
    const enCurso = e.estado === 'en_curso'
    const deMensajes = lista.filter((m) => m.etapa_orden === i).flatMap((m) => [...fotosDe(m), ...m.respuestas.flatMap(fotosDe)])
    const sueltas = (archivos.data ?? []).filter((a) => a.tipo === 'foto' && a.etapa === e.nombre && !adjuntosEnMensajes.has(a.id))
    return {
      nombre: e.nombre,
      quien: e.hecha_por ?? e.asignada_a?.nombre ?? (e.en_consultorio ? 'En el consultorio' : (NOMBRE_ROL[e.rol] ?? e.rol)),
      cuando: hecha && e.fin ? cuando(e.fin) : enCurso ? (frenado ? 'frenado' : 'en curso') : 'pendiente',
      texto: hecha ? 'Hecha.' : enCurso ? (frenado ? (c.pausado ? `Pausado: ${c.pausa_motivo}.` : c.en_espera ? 'En espera: Revisión técnica le pidió algo al odontólogo.' : 'Frenado: hay un cambio de ficha sin confirmar.') : 'En curso.') : 'Pendiente.',
      meta: [
        hecha ? duracion(e.inicio, e.fin) : enCurso && e.inicio ? `desde ${cuando(e.inicio)}` : '',
        // Para cuándo tiene que estar (casos/plazos.py). Pasado, en curso, es una pieza demorada.
        !hecha && e.vence ? `${enCurso && new Date(e.vence) < new Date() ? 'venció' : 'antes de'} ${momento(e.vence)}` : '',
        // La hora que dijo quien la tiene (S14c); hecha, queda como historia.
        enCurso && e.compromiso ? `${e.compromiso_por ?? 'quien la tiene'} la termina ${momento(e.compromiso)}${e.no_llega ? ' (no llega)' : ''}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      fotos: [...deMensajes, ...sueltas].map(fotoDe),
    }
  })
  const comentarios: ComentarioEtapa[][] = E.map((_, i) =>
    lista
      .filter((m) => m.etapa_orden === i && m.tipo !== 'sistema')
      .map((m) => ({ id: m.id, ini: iniciales(m.autor), autor: m.autor, rol: m.rol, hora: cuando(m.creado), texto: m.texto, odontologo: m.tipo === 'odontologo', respuestas: m.respuestas.length })),
  )
  const notasEtapa = E.map((e) => notas.filter((n) => n.etapa === e.nombre).length)
  // Lo que se cuenta en cada etapa del tablero: comentarios del equipo, fotos, notas del escaneo y cambios de ficha.
  const proceso: EtapaProceso[] = E.map((e, i) => {
    const et = t.etapas[i]
    // Las caras: quien la hizo o la tiene, y quienes colaboran. El nombre va con "+1" si son varios.
    const personas = [et.estado === 'hecha' ? et.hecha_por : et.asignada_a?.nombre, ...et.colaboradores.map((x) => x.nombre)].filter((n): n is string => !!n)
    return {
      nombre: e.nombre,
      quien: personas.length > 1 ? `${e.quien} +${personas.length - 1}` : e.quien,
      personas,
      fecha: fechaDeTarjeta(et),
      cuando: e.cuando,
      meta: e.meta,
      comentarios: comentarios[i]?.length ?? 0,
      fotos: e.fotos.length,
      notas: notasEtapa[i] ?? 0,
      cambios: lista.filter((m) => m.etapa_orden === i && m.version_ficha).length,
    }
  })
  const comentarEtapa = (etapa: number, txt: string) => publicarMensaje.mutate({ texto: txt, etapa_orden: etapa })
  const subirFotoEtapa = (etapa: number, f: File) => publicarMensaje.mutate({ texto: 'Foto del avance', etapa_orden: etapa, fotos: [f] })
  /** Los archivos que no son fotos (PDF, escaneos) que se adjuntaron en cada etapa. */
  const archivosDe = (etapa: number) =>
    lista
      .filter((m) => m.etapa_orden === etapa)
      .flatMap((m) => [...m.adjuntos, ...m.respuestas.flatMap((r) => r.adjuntos)])
      .filter((a) => a.tipo !== 'foto')
      .map((a) => ({ id: a.id, nombre: a.nombre, href: urlContenido(id, a.id) }))
  /** El panel de la etapa en curso: lo escrito queda como mensaje de esa etapa y, si se pidió, se avanza. */
  const enviarEtapa = async (m: EnvioEtapa, terminar: boolean) => {
    const texto = m.texto.trim() || (m.fotos.length ? 'Foto del avance' : m.archivos.length ? 'Archivo del avance' : '')
    if (texto) await publicarMensaje.mutateAsync({ texto, etapa_orden: actual, fotos: m.fotos, archivos: m.archivos })
    if (terminar && t) await avanzar.mutateAsync(t.id)
  }

  // --- Cambio sin confirmar
  const pendiente = c.cambio_pendiente
  const puedeConfirmar = !!pendiente && pendiente.confirma.some((r) => misRoles.includes(r as never))
  const anterior = actual > 0 ? t?.etapas[actual - 1] : undefined
  const etapaActual = t?.etapa_actual
  const puedeAvanzar = !!etapaActual && !frenado && c.estado === 'abierto' && (misRoles.includes(etapaActual.rol as never) || misRoles.includes('supervision'))
  const enRevision = etapaActual?.rol === 'revision'
  const puedeMarcarLlegada = c.en_espera && c.estado === 'abierto' && !!yo && (yo.permisos.includes('revisar') || yo.permisos.includes('registrar_cambio'))
  const puedeCambiar = !!yo?.permisos.includes('registrar_cambio') && c.estado === 'abierto'
  const puedePausar = !!yo?.permisos.includes('pausar_caso') && c.estado === 'abierto'
  // El despacho lo mueve Supervisión (cambiar_fecha); las fechas de cada etapa, en el detalle de la etapa.
  const puedeMoverDespacho = !!yo?.permisos.includes('cambiar_fecha') && c.estado === 'abierto'
  const puedeMarcarUrgente = !!yo?.permisos.includes('marcar_urgente') && c.estado === 'abierto' && !c.urgente
  const puedeQuitarUrgente = !!yo?.permisos.includes('quitar_urgente') && c.estado === 'abierto'

  const conversacion = (
    <div id="conversacion-caso" className="scroll-mt-4">
      <ConversacionCaso
        casoId={id}
        codigo={c.codigo}
        resumen={`${(t?.familia ?? 'trabajo').toLowerCase()}, pieza ${piezasDe(t)}`}
        odontologo={{ id: c.profesional.id, nombre: c.profesional.nombre, whatsapp: contacto.data?.whatsapp ?? '' }}
        esperando={c.en_espera}
      />
    </div>
  )

  const escaneo = (
    <section id="escaneo-caso" aria-label="Escaneo y diseño" className="min-w-0 scroll-mt-4">
      <Card className="p-4 sm:p-5">
        <PanelEscaneo casoId={id} autor={yo?.usuario.nombre_visible ?? ''} compacto alto="clamp(440px, calc(100vh - 250px), 780px)" panelPorDefecto={anchoParaPanel} puedeSubirVersion={!!yo?.permisos.includes('disenar')} puedeSubirInicial={!!yo?.permisos.includes('crear_caso')} />
      </Card>
    </section>
  )

  // Herramientas del caso, cada una con su color e ícono para reconocerlas de un vistazo.
  // Terminar la etapa no está acá: vive en el panel de la etapa en curso, con su comentario y fotos.
  const acciones = (
    <>
      {puedeCambiar && (
        <Herramienta tono="violeta" aria-expanded={cambiando} onClick={() => setCambiando(!cambiando)}>
          <PenLine aria-hidden className="size-4" /> <span className="max-sm:hidden">Registrar cambio</span>
          <span className="sm:hidden">Cambio</span>
        </Herramienta>
      )}
      {puedePausar && !c.pausado && (
        <Herramienta tono="ambar" aria-expanded={pausando} onClick={() => setPausando(!pausando)}>
          <Pause aria-hidden className="size-4" /> Pausar
        </Herramienta>
      )}
      {puedeMarcarUrgente && (
        <Herramienta tono="rojo" aria-expanded={marcandoUrgente} onClick={() => setMarcandoUrgente(!marcandoUrgente)}>
          <Siren aria-hidden className="size-4" /> Urgente
        </Herramienta>
      )}
      {puedeMoverDespacho && (
        <Herramienta tono="azul" aria-expanded={cambiandoDespacho} onClick={() => setCambiandoDespacho(!cambiandoDespacho)}>
          <CalendarClock aria-hidden className="size-4" /> Despacho
        </Herramienta>
      )}
      <Herramienta tono="agua" asChild>
        <Link to={`/casos/${c.id}/etiqueta`}>
          <Printer aria-hidden className="size-4" /> Etiqueta
        </Link>
      </Herramienta>
      {!celular && <SelectorVista vista={vista} onCambiar={cambiarVista} />}
    </>
  )

  // La etapa en curso, con su comentario, fotos y "Terminar". En la revisión técnica se cierra con el checklist.
  const panelActual =
    etapaActual && c.estado === 'abierto' && E[actual] ? (
      <PanelEtapaActual
        key={`${t?.id}-${actual}`}
        etapa={etapaActual.nombre}
        posicion={`Etapa ${actual + 1} de ${E.length}`}
        modo={enRevision ? 'revision' : puedeAvanzar ? 'terminar' : 'comentar'}
        hrefRevision={`/revision/${c.id}`}
        desplegado={sel === actual}
        otraEtapa={sel !== null && sel !== actual}
        onCerrar={() => setSel(null)}
        comentarios={comentarios[actual] ?? []}
        fotos={E[actual].fotos}
        archivos={archivosDe(actual)}
        notas={notasEtapa[actual] ?? 0}
        onAbrirFoto={setGrande}
        onEnviar={enviarEtapa}
      />
    ) : null

  return (
    <>
      <NavegadorCasos actual={c.id} />

      {/* El pedido se despliega desde la cabecera, por encima del resto: así el escaneo no baja. */}
      <div className="relative">
        <CabeceraCaso c={datosCabecera(c)} frenado={frenado} acciones={<BotonPedido caso={c} abierto={pedidoAbierto} onClick={() => setPedidoAbierto(!pedidoAbierto)} />} />
        {pedidoAbierto && (
          <div className="absolute inset-x-0 top-full z-40 mt-2">
            <FichaPedido caso={c} archivos={archivos.data ?? []} original={pedidoOriginal} onAbrirFoto={setGrande} onCerrar={cerrarPedido} />
          </div>
        )}
      </div>
      {/* Qué le pasa al caso, en una frase (S14e): lo primero que se lee. */}
      <SemaforoCaso semaforo={c.semaforo} />
      <NotaDelEquipo profesional={c.profesional.id} nombre={c.profesional.nombre} />
      <ReclamosCaso caso={c} />
      <FichaPorCompletar key={`${c.id}-${c.ficha_por_completar}`} caso={c} />
      {cambiando && t && <RegistrarCambio caso={c} trabajo={t} onListo={() => (setCambiando(false), setConfirmado(null), refrescar())} onCerrar={() => setCambiando(false)} />}
      {avanzar.error && <Aviso>{avanzar.error.message}</Aviso>}
      {pausando && !c.pausado && <PausarCaso casoId={c.id} onListo={() => (setPausando(false), refrescar())} onCerrar={() => setPausando(false)} />}
      {c.urgente && <BannerUrgente caso={c} puedeQuitar={puedeQuitarUrgente} onListo={refrescar} />}
      {marcandoUrgente && !c.urgente && <MarcarUrgente casoId={c.id} onListo={() => (setMarcandoUrgente(false), refrescar())} onCerrar={() => setMarcandoUrgente(false)} />}
      {cambiandoDespacho && puedeMoverDespacho && <CambiarDespacho caso={c} onListo={refrescar} onCerrar={() => setCambiandoDespacho(false)} />}

      {vista === 'franja' ? (
        <ProcesoCaso etapas={proceso} actual={actual} frenado={frenado} responsable={etapaActual ? NOMBRE_ROL[etapaActual.rol] ?? etapaActual.rol : 'Recepción'} seleccionada={sel} onElegir={(i) => setSel(sel === i ? null : i)} acciones={acciones} panelActual={panelActual}>
          {sel !== null && E[sel] && (
            <div role="region" aria-label={`Etapa ${E[sel].nombre}`} className="grid gap-3">
              {/* En la etapa en curso el encabezado (y la X) los pone su panel, que va justo debajo. */}
              {!(sel === actual && panelActual) && (
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-[10.5px] tracking-[0.12em] text-ink2 uppercase">
                      Etapa {sel + 1}/{E.length} · {sel < actual ? 'hecha' : sel === actual ? (frenado ? 'frenada' : 'en curso') : 'pendiente'}
                    </span>
                    <h3 className="m-0 text-[19px] font-semibold">{E[sel].nombre}</h3>
                    {/* Quién y las fechas van en los bloques de abajo: acá, solo cuánto llevó o desde cuándo está. */}
                    <span className="text-[13.5px] text-ink2">{tiempoDe(t.etapas[sel])}</span>
                  </div>
                  <button type="button" aria-label="Cerrar la etapa" onClick={() => setSel(null)} className="grid size-11 place-items-center rounded-[12px] text-ink2 transition hover:bg-sf2 hover:text-ink">
                    <X aria-hidden className="size-5" />
                  </button>
                </div>
              )}
              {t?.etapas[sel] && <QuienYCuando caso={c} t={t} e={t.etapas[sel]} />}
              {/* La etapa en curso se comenta y se termina en su panel, que va justo debajo. */}
              {!(sel === actual && panelActual) && (
                <DetalleEtapa
                  e={E[sel]}
                  pendiente={sel > actual}
                  comentarios={comentarios[sel] ?? []}
                  notas={notasEtapa[sel] ?? 0}
                  onFoto={(f) => subirFotoEtapa(sel, f)}
                  onComentar={(txt) => comentarEtapa(sel, txt)}
                  onAbrirFoto={setGrande}
                  ancho
                />
              )}
            </div>
          )}
        </ProcesoCaso>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2">{acciones}</div>
          {panelActual}
        </>
      )}

      <EsperasCaso casoId={c.id} />

      {c.pausado && (
        <section aria-label="Caso pausado" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-ficha border border-wa bg-waS px-4 py-3">
          <div className="grid min-w-0 flex-[999_1_340px] gap-0.5">
            <strong className="flex items-center gap-2 text-[16px] font-semibold text-wa">
              <Pause aria-hidden className="size-4" strokeWidth={3} /> Caso pausado
            </strong>
            <span className="text-[14px]">
              {c.pausa_motivo}. {c.pausa_desde ? `Desde ${cuando(c.pausa_desde)}. ` : ''}Nadie avanza ni inicia etapas hasta que se reanude.
            </span>
          </div>
          {puedePausar ? (
            <Button disabled={reanudar.isPending} onClick={() => reanudar.mutate()}>
              <Play aria-hidden className="size-4" /> Reanudar el caso
            </Button>
          ) : (
            <span className="text-[13.5px] font-medium text-wa">Lo reanuda Recepción o Supervisión.</span>
          )}
          {reanudar.error && <Aviso>{reanudar.error.message}</Aviso>}
        </section>
      )}

      {c.en_espera && (
        <section aria-label="En espera del odontólogo" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-ficha border border-ba bg-baS px-4 py-3">
          <div className="grid min-w-0 flex-[999_1_340px] gap-0.5">
            <strong className="text-[16px] font-semibold text-ba">En espera del odontólogo</strong>
            <span className="text-[14px]">
              Revisión técnica pidió lo que falta{c.espera_desde ? ` ${cuando(c.espera_desde)}` : ''}. El caso no avanza hasta que llegue: el pedido está en la conversación.
            </span>
          </div>
          {puedeMarcarLlegada && (
            <Button disabled={llego.isPending} onClick={() => llego.mutate()}>
              Llegó lo que faltaba
            </Button>
          )}
          {llego.error && <Aviso>{llego.error.message}</Aviso>}
        </section>
      )}

      {pendiente ? (
        <section aria-label="Cambio sin confirmar" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-ficha border border-wa bg-waS px-4 py-3">
          <div className="grid min-w-0 flex-[999_1_340px] gap-0.5">
            <strong className="text-[16px] font-semibold text-wa">
              Cambio sin confirmar: {describirCambios(pendiente.cambios)}, versión {pendiente.version} de la ficha
            </strong>
            <span className="text-[14px]">
              {pendiente.motivo} Lo registró {pendiente.registrado_por} {cuando(pendiente.creado)}. El caso no avanza hasta que {pendiente.confirma.map((r) => NOMBRE_ROL[r] ?? r).join(' o ')} confirme que lo leyó.
            </span>
          </div>
          {puedeConfirmar ? (
            <div className="flex flex-wrap gap-2">
              <Button disabled={confirmar.isPending} onClick={() => confirmar.mutate({ rehacer: false })}>
                Confirmé que lo leí
              </Button>
              {anterior && (
                <Button variant="secondary" disabled={confirmar.isPending} onClick={() => confirmar.mutate({ rehacer: true, volver_a: anterior.orden })}>
                  Hay que rehacer: volver a {anterior.nombre}
                </Button>
              )}
            </div>
          ) : (
            <span className="text-[13.5px] font-medium text-wa">Lo confirma {pendiente.confirma.map((r) => NOMBRE_ROL[r] ?? r).join(' o ')}.</span>
          )}
          {confirmar.error && <Aviso>{confirmar.error.message}</Aviso>}
        </section>
      ) : (
        confirmado && (
          <p role="status" className="m-0 rounded-ficha border border-ok bg-okS px-4 py-2.5 font-semibold text-ok">
            {confirmado}
          </p>
        )
      )}

      {vista === 'franja' ? (
        // Franja: el recorrido vive en la cabecera; al lado del escaneo queda la conversación.
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(380px,440px)]">
          {escaneo}
          <div className="min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto xl:rounded-ficha">{conversacion}</div>
        </div>
      ) : (
        <>
          {/* Lista: el escaneo a la izquierda y el recorrido vertical a la derecha; la conversación abajo. */}
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(380px,430px)]">
            {escaneo}
            <div className="min-w-0 xl:sticky xl:top-4">
              <Card aria-label="Recorrido" role="region" className="grid gap-3 p-4 sm:p-5 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
                <div className="grid gap-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="m-0 text-[18px] font-semibold">Recorrido</h2>
                    <span className="font-mono text-[11.5px] text-ink3">
                      Etapa {Math.min(actual + 1, E.length)} de {E.length}
                    </span>
                  </div>
                  <span className="text-[13.5px] text-ink3">Abrí una etapa para ver sus comentarios, las notas del escaneo y las fotos.</span>
                </div>
                <RecorridoCaso
                  etapas={E}
                  actual={actual}
                  frenada={frenado}
                  comentarios={comentarios}
                  notas={notasEtapa}
                  onFoto={subirFotoEtapa}
                  onComentar={comentarEtapa}
                  onAbrirFoto={setGrande}
                  ruta={(i) => t?.etapas[i] && <QuienYCuando caso={c} t={t} e={t.etapas[i]} />}
                />
              </Card>
            </div>
          </div>
          {conversacion}
        </>
      )}

      <Lightbox foto={grande} onClose={cerrarFoto} />
    </>
  )
}

const MOTIVOS_PAUSA = ['Falta definir algo con el odontólogo', 'El paciente reprogramó', 'Falta material', 'Esperando la orden firmada']

/** Pausar a mano: el caso sigue abierto pero nadie lo avanza hasta reanudarlo. El motivo queda en la conversación. */
function PausarCaso({ casoId, onListo, onCerrar }: { casoId: string; onListo: () => void; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const guardar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/pausar', { params: { path: { id: casoId } }, body: { motivo: motivo.trim() } })),
    onSuccess: onListo,
  })
  return (
    <Card tono="calido" className="entra grid gap-3 p-5" role="region" aria-label="Pausar el caso">
      <div className="flex items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 className="m-0 text-[18px] font-semibold">Pausar el caso</h2>
          <span className="text-[14px] text-ink2">Queda abierto pero no avanza: nadie termina ni inicia etapas hasta reanudarlo. Se avisa en la conversación, con el motivo.</span>
        </div>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="grid size-11 shrink-0 place-items-center rounded-[12px] text-ink2 hover:bg-sf">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MOTIVOS_PAUSA.map((m) => (
          <button key={m} type="button" onClick={() => setMotivo(m)} className="chip min-h-9 rounded-full px-3 text-[13px]">
            {m}
          </button>
        ))}
      </div>
      <label className="grid gap-1.5 text-[14px] font-semibold">
        Motivo
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Por qué se pausa" className="campo min-h-11 px-3.5 text-[15px] font-normal" />
      </label>
      {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
      <Button className="justify-self-start" disabled={!motivo.trim() || guardar.isPending} onClick={() => guardar.mutate()}>
        <Pause aria-hidden className="size-4" /> Pausar el caso
      </Button>
    </Card>
  )
}

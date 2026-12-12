/**
 * Conversación del caso (D21, revisada el 11 dic): dos chats en vez de filtros.
 *
 * - **Equipo**: la charla interna. Acá están también los comentarios de cada etapa (es el mismo
 *   `Mensaje`, con su etapa): el recorrido muestra los de una etapa, esta pestaña los muestra todos.
 *   Lo que registra el sistema (cambios, pausas) va como una línea chica en el medio.
 * - **El odontólogo**: el chat con él, con forma de WhatsApp. Hoy lo que se manda abre wa.me con el
 *   texto listo y lo que él contesta se pega con "Pegar su respuesta". Cuando esté la API de WhatsApp en
 *   coexistencia (D42) los mensajes van a llegar solos a esta misma pestaña: la pantalla no cambia.
 *
 * La pestaña elige a quién va lo que se escribe: no hay un segundo selector. Lo último queda abajo,
 * como en cualquier chat, y la caja para escribir también.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AtSign, Camera, ClipboardPaste, FileText, Images, MessageCircle, Phone, Send, Users, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { useLeerAvisos } from '../lib/avisos'
import { cuando, urlContenido } from '../lib/escaneo'
import { esImagen } from '../lib/fotos'
import { idsMencionados, useMencionables, type Mencionable } from '../lib/menciones'
import { useYo } from '../lib/sesion'
import { subirArchivo } from '../lib/subir'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { CajaMensaje, TextoConMenciones } from './CajaMensaje'
import { Avatar, Foto, type FotoData } from './ui/avatar-foto'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Lightbox } from './ui/lightbox'
import { Segmented } from './ui/segmented'
import { ArchivoConVista } from './VisorArchivo'

type Mensaje = Esquemas['Mensaje']
type Respuesta = Mensaje['respuestas'][number]
type Pestana = 'equipo' | 'odontologo'

/** Respuestas rápidas al odontólogo: lo que más se le pide desde Revisión técnica. */
const RAPIDAS = ['Nos falta el color de la guía', '¿Puede volver a escanear el margen?', 'Falta la orden firmada', 'Confirmame la pieza, por favor']

const iniciales = (nombre: string) =>
  nombre
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')

const fotosDe = (m: { adjuntos: readonly { id: string; nombre: string; tipo?: string }[] }) => m.adjuntos.filter((a) => a.tipo === 'foto')

/** Lo que contestó el odontólogo: hoy lo pega el equipo y lleva la nota "Copiado del WhatsApp por…". */
const esDelOdontologo = (m: { tipo?: string; nota: string }) => m.tipo === 'odontologo' && /copiad/i.test(m.nota)

export type ConversacionCasoProps = {
  casoId: string
  codigo: string
  /** Para el texto del WhatsApp: "corona, pieza 16". */
  resumen: string
  odontologo: { id?: string; nombre: string; whatsapp: string }
  /** Revisión técnica arranca en la del odontólogo; el caso, en la del equipo. */
  pestanaInicial?: Pestana
  /** El caso espera algo del odontólogo (lo pidió Revisión técnica). */
  esperando?: boolean
  className?: string
}

export function ConversacionCaso({ casoId, codigo, resumen, odontologo, pestanaInicial = 'equipo', esperando = false, className }: ConversacionCasoProps) {
  const cliente = useQueryClient()
  const { data: yo } = useYo()
  const mensajes = useQuery({ queryKey: ['mensajes', casoId], queryFn: () => pedir(api.GET('/api/casos/{id}/mensajes', { params: { path: { id: casoId } } })) })
  const equipo = useMencionables(casoId)

  const [pestana, setPestana] = useState<Pestana>(pestanaInicial)
  const [texto, setTexto] = useState('')
  const [adjuntas, setAdjuntas] = useState<File[]>([])
  /** En la pestaña del odontólogo: lo que se escribe es lo que él contestó por WhatsApp. */
  const [pegando, setPegando] = useState(false)
  const [soloMenciones, setSoloMenciones] = useState(false)
  const [verFotos, setVerFotos] = useState(false)
  const [respondiendo, setRespondiendo] = useState<string | null>(null)
  const [respuesta, setRespuesta] = useState('')
  const [grande, setGrande] = useState<FotoData | null>(null)
  const hilo = useRef<HTMLOListElement>(null)
  // Desde la Entrada se llega con ?mensaje=<id>: se va hasta ese mensaje y queda resaltado.
  const [params] = useSearchParams()
  const destacado = params.get('mensaje')
  const yaFueAlDestacado = useRef<string | null>(null)
  const leer = useLeerAvisos()

  const miId = yo?.membresia_activa?.id
  const miNombre = yo?.usuario.nombre_visible ?? 'el equipo'
  const telefono = odontologo.whatsapp.replace(/\D/g, '')
  // La API manda lo más nuevo primero; un chat se lee de arriba (viejo) hacia abajo (nuevo).
  const todos = [...(mensajes.data ?? [])].reverse()
  const delEquipo = todos.filter((m) => m.tipo !== 'odontologo')
  const conElOdontologo = todos.filter((m) => m.tipo === 'odontologo')
  const meEtiquetaron = (x: { menciones?: readonly { id: string }[] }) => !!miId && (x.menciones ?? []).some((e) => e.id === miId)
  const mencionesMias = delEquipo.filter((m) => [m, ...m.respuestas].some(meEtiquetaron)).length
  const visibles = pestana === 'odontologo' ? conElOdontologo : soloMenciones ? delEquipo.filter((m) => [m, ...m.respuestas].some(meEtiquetaron)) : delEquipo
  const fotos = visibles.flatMap((m) => [...fotosDe(m), ...m.respuestas.flatMap(fotosDe)])
  // En el chat del equipo se etiqueta al equipo; al odontólogo se le escribe en su pestaña.
  const opciones: Mencionable[] = pestana === 'equipo' ? (equipo.data ?? []).filter((p) => p.id !== miId) : []

  // Siempre se ve lo último, como en WhatsApp.
  useEffect(() => {
    const el = hilo.current
    if (el) el.scrollTo({ top: el.scrollHeight })
  }, [visibles.length, pestana])

  // Ver el caso es haber visto sus menciones: quedan leídas en la Entrada. Si llega otra mientras está
  // abierto, el número cambia y se vuelve a marcar.
  const marcar = leer.mutate
  useEffect(() => {
    if (mencionesMias > 0) marcar({ caso: casoId })
  }, [casoId, mencionesMias, marcar])

  // Después de bajar al final del chat (el efecto de arriba), se sube hasta el mensaje del aviso, una sola vez.
  useEffect(() => {
    if (!destacado || !mensajes.data || yaFueAlDestacado.current === destacado) return
    const el = document.getElementById(`mensaje-${destacado}`)
    if (!el) return
    yaFueAlDestacado.current = destacado
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [destacado, mensajes.data, pestana])

  const fotoDe = (a: { id: string; nombre: string }): FotoData => ({ nombre: a.nombre, bg: '#E9E7E1', src: urlContenido(casoId, a.id) })

  const publicar = useMutation({
    mutationFn: async (m: { texto: string; tipo: Pestana; nota?: string; respuesta_a?: string; fotos?: File[]; menciones?: string[] }) => {
      const subidas = []
      for (const f of m.fotos ?? []) subidas.push((await subirArchivo(casoId, f, { tipo: 'foto', categoria: 'Avance' })).id)
      return pedir(
        api.POST('/api/casos/{id}/mensajes', {
          params: { path: { id: casoId } },
          body: { texto: m.texto, tipo: m.tipo, nota: m.nota ?? '', respuesta_a: m.respuesta_a ?? null, etapa_orden: null, adjuntos: subidas, menciones: m.menciones ?? [] },
        }),
      )
    },
    onSuccess: () => {
      for (const k of ['mensajes', 'caso', 'archivos']) cliente.invalidateQueries({ queryKey: [k, casoId] })
      cliente.invalidateQueries({ queryKey: ['casos'] })
    },
  })

  const enviar = () => {
    const cuerpo = texto.trim() || (adjuntas.length ? 'Foto' : '')
    if (!cuerpo || publicar.isPending) return
    const alOdontologo = pestana === 'odontologo'
    const avisa = alOdontologo && !pegando && !!telefono
    // WhatsApp se abre en el clic: si se abre después de guardar, el navegador lo bloquea. Lo manda una persona
    // hasta que esté la API (D42).
    if (avisa) window.open(`https://wa.me/${telefono}?text=${encodeURIComponent(`Hola ${odontologo.nombre}, sobre ${codigo} (${resumen}): ${cuerpo}`)}`, '_blank', 'noopener')
    publicar.mutate(
      {
        texto: cuerpo,
        tipo: pestana,
        nota: pegando && alOdontologo ? `Copiado del WhatsApp por ${miNombre}` : avisa ? 'Avisado por WhatsApp' : '',
        fotos: adjuntas,
        menciones: idsMencionados(cuerpo, opciones),
      },
      { onSuccess: () => (setTexto(''), setAdjuntas([]), setPegando(false)) },
    )
  }

  const enviarRespuesta = (pid: string) => {
    if (!respuesta.trim()) return
    publicar.mutate({ texto: respuesta.trim(), tipo: 'equipo', respuesta_a: pid, menciones: idsMencionados(respuesta, opciones) }, { onSuccess: () => (setRespuesta(''), setRespondiendo(null)) })
  }

  const cambiarPestana = (p: Pestana) => {
    setPestana(p)
    setPegando(false)
    setSoloMenciones(false)
    setVerFotos(false)
  }

  const conMenciones = (x: Mensaje | Respuesta) => <TextoConMenciones texto={x.texto} nombres={(x.menciones ?? []).map((e) => e.nombre)} yo={yo ? [yo.usuario.nombre_visible] : []} />
  const nombreOd = odontologo.nombre.split(/\s+/)[0] ?? odontologo.nombre

  return (
    <Card className={cn('@container grid gap-3 p-4 sm:p-5', className)} role="region" aria-label="Conversación del caso">
      {/* Cabecera: el título y los dos chats. */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="m-0 text-[18px] font-semibold">Conversación</h2>
        <Segmented<Pestana>
          label="Con quién"
          value={pestana}
          onChange={cambiarPestana}
          className="min-w-0 flex-auto sm:flex-none"
          options={[
            { id: 'equipo', label: `Equipo · ${delEquipo.length}`, icon: <Users aria-hidden className="size-4" /> },
            { id: 'odontologo', label: `${odontologo.nombre} · ${conElOdontologo.length}`, icon: <MessageCircle aria-hidden className="size-4" /> },
          ]}
        />
      </div>

      {/* Una sola línea de herramientas, según el chat. */}
      <div className="flex min-h-10 flex-wrap items-center gap-2 text-[13.5px]">
        {pestana === 'odontologo' ? (
          <>
            <span className="text-ink2">{telefono ? `WhatsApp ${odontologo.whatsapp}` : 'Sin WhatsApp cargado'}</span>
            {esperando && <Badge tone="atencion" className="text-[12px]">Esperando su respuesta</Badge>}
            <span className="flex-auto" />
            {telefono ? (
              <>
                <BotonChico href={`https://wa.me/${telefono}`} externo etiqueta="Abrir el chat de WhatsApp">
                  <MessageCircle aria-hidden className="size-4" /> <span className="hidden @lg:inline">WhatsApp</span>
                </BotonChico>
                <BotonChico href={`tel:${telefono}`} etiqueta={`Llamar a ${odontologo.nombre}`}>
                  <Phone aria-hidden className="size-4" /> <span className="hidden @lg:inline">Llamar</span>
                </BotonChico>
              </>
            ) : (
              odontologo.id && (
                <Link to={`/profesionales/${odontologo.id}`} className="font-medium text-acT">
                  Cargar su WhatsApp
                </Link>
              )
            )}
          </>
        ) : (
          <>
            <span className="text-ink2">Lo ve solo el laboratorio. Incluye lo que se comentó en cada etapa.</span>
            <span className="flex-auto" />
            {mencionesMias > 0 && (
              <button type="button" aria-pressed={soloMenciones} onClick={() => setSoloMenciones(!soloMenciones)} className={cn('inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 font-semibold', soloMenciones ? 'bg-ink text-bg' : 'bg-waS text-ink')}>
                <AtSign aria-hidden className="size-4" />
                {soloMenciones ? 'Ver todo' : `Te mencionaron · ${mencionesMias}`}
              </button>
            )}
          </>
        )}
        {fotos.length > 0 && (
          <button type="button" aria-pressed={verFotos} onClick={() => setVerFotos(!verFotos)} className={cn('inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 font-medium', verFotos ? 'bg-ink text-bg' : 'text-ink2 hover:bg-sf2')}>
            <Images aria-hidden className="size-4" /> Fotos · {fotos.length}
          </button>
        )}
      </div>

      {verFotos && (
        <ul aria-label="Fotos de la conversación" className="m-0 flex list-none gap-2 overflow-x-auto p-0 pb-1 max-sm:flex-wrap">
          {fotos.map((a) => {
            const f = fotoDe(a)
            return (
              <li key={a.id} className="shrink-0">
                <Foto {...f} onAbrir={() => setGrande(f)} className="h-[72px] w-[100px]" />
              </li>
            )
          })}
        </ul>
      )}

      {/* El hilo: lo último abajo. */}
      <ol
        ref={hilo}
        role="log"
        aria-label={pestana === 'odontologo' ? `Chat con ${odontologo.nombre}` : 'Chat del equipo'}
        className={cn(
          'm-0 flex max-h-[min(60vh,600px)] min-h-[160px] list-none flex-col gap-2.5 overflow-y-auto rounded-[16px] p-3',
          pestana === 'odontologo' ? 'bg-[color-mix(in_srgb,#25D366_6%,var(--bg2))]' : 'bg-sf2/70',
        )}
      >
        {mensajes.isPending && <li className="m-auto text-[14px] text-ink3">Cargando…</li>}
        {!mensajes.isPending && visibles.length === 0 && (
          <li className="m-auto max-w-[40ch] text-center text-[14px] text-ink3">
            {pestana === 'odontologo' ? `Todavía no le escribieron a ${odontologo.nombre} por este caso.` : 'Todavía no hay mensajes del equipo. Lo que se comenta en cada etapa también aparece acá.'}
          </li>
        )}
        {visibles.map((m) =>
          m.tipo === 'sistema' ? (
            <li key={m.id} className="self-center rounded-full bg-sf px-3 py-1 text-center text-[12.5px] text-ink2 shadow-[inset_0_0_0_1px_var(--ln)]">
              {m.texto} · {cuando(m.creado)}
              {m.version_ficha ? ` · versión ${m.version_ficha} de la ficha` : ''}
            </li>
          ) : pestana === 'odontologo' ? (
            [m, ...m.respuestas].map((x) => <Burbuja key={x.id} m={x} odontologo={odontologo.nombre} texto={conMenciones(x)} adjuntos={<Adjuntos casoId={casoId} m={x} onFoto={setGrande} fotoDe={fotoDe} />} />)
          ) : (
            <li key={m.id} id={`mensaje-${m.id}`} className={cn('grid scroll-m-4 gap-2 rounded-[14px] bg-sf p-3 shadow-[inset_0_0_0_1px_var(--ln)]', m.id === destacado && 'ring-2 ring-[#5A48D0]')}>
              <MensajeEquipo m={m} texto={conMenciones(m)} meEtiquetaron={meEtiquetaron(m)} adjuntos={<Adjuntos casoId={casoId} m={m} onFoto={setGrande} fotoDe={fotoDe} />} />
              {(m.respuestas.length > 0 || respondiendo === m.id) && (
                <ol className="m-0 ml-4 grid list-none gap-2.5 border-l-2 border-ln p-0 pl-3">
                  {m.respuestas.map((r) => (
                    <li key={r.id} id={`mensaje-${r.id}`} className={cn('scroll-m-4 rounded-[10px]', r.id === destacado && 'ring-2 ring-[#5A48D0] ring-offset-4 ring-offset-sf')}>
                      <MensajeEquipo m={r} chico texto={conMenciones(r)} meEtiquetaron={meEtiquetaron(r)} adjuntos={<Adjuntos casoId={casoId} m={r} onFoto={setGrande} fotoDe={fotoDe} />} />
                    </li>
                  ))}
                  {respondiendo === m.id && (
                    <li className="flex items-end gap-2">
                      <CajaMensaje autoFocus rows={1} className="min-w-0 flex-1" value={respuesta} onChange={setRespuesta} onEnviar={() => enviarRespuesta(m.id)} opciones={opciones} etiqueta="Respuesta" placeholder="Tu respuesta. @ etiqueta a alguien." />
                      <Button className="min-h-11" onClick={() => enviarRespuesta(m.id)} disabled={!respuesta.trim() || publicar.isPending}>
                        Responder
                      </Button>
                    </li>
                  )}
                </ol>
              )}
              <button type="button" aria-expanded={respondiendo === m.id} onClick={() => setRespondiendo(respondiendo === m.id ? null : m.id)} className="min-h-9 justify-self-start rounded-[8px] px-1 text-[13.5px] font-medium text-ink2 hover:text-acT">
                {respondiendo === m.id ? 'Cancelar' : 'Responder'}
              </button>
            </li>
          ),
        )}
      </ol>

      {/* Escribir: la pestaña ya dice a quién va. */}
      <div className="grid gap-2">
        {pestana === 'odontologo' && !pegando && !texto && (
          <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] max-sm:flex-wrap" role="group" aria-label="Mensajes rápidos">
            {RAPIDAS.map((r) => (
              <button key={r} type="button" onClick={() => setTexto(r)} className="chip min-h-9 shrink-0 rounded-full px-3 text-[13px]">
                {r}
              </button>
            ))}
          </div>
        )}
        {pegando && (
          <p className="m-0 flex items-center gap-2 rounded-[12px] bg-[#DDF5E7] px-3 py-2 text-[13.5px] text-[#0B5E33]">
            <ClipboardPaste aria-hidden className="size-4 shrink-0" />
            <span className="flex-auto">Pegá lo que contestó {nombreOd} por WhatsApp: queda como mensaje suyo.</span>
            <button type="button" aria-label="Dejar de pegar su respuesta" onClick={() => setPegando(false)} className="grid size-9 place-items-center rounded-full hover:bg-white/60">
              <X aria-hidden className="size-4" />
            </button>
          </p>
        )}
        {adjuntas.length > 0 && (
          <ul aria-label="Fotos para adjuntar" className="m-0 flex list-none flex-wrap gap-2 p-0">
            {adjuntas.map((f) => (
              <li key={f.name + f.size} className="relative">
                <Foto nombre={f.name} bg="#E9E7E1" src={URL.createObjectURL(f)} className="h-[64px] w-[90px]" />
                <button type="button" aria-label={`Sacar la foto ${f.name}`} onClick={() => setAdjuntas(adjuntas.filter((x) => x !== f))} className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-ink text-bg">
                  <X aria-hidden className="size-3.5" strokeWidth={3} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <BotonFoto onFoto={(f) => setAdjuntas([...adjuntas, f])} />
          <CajaMensaje
            rows={1}
            className="min-w-0 flex-1"
            value={texto}
            onChange={setTexto}
            onEnviar={enviar}
            opciones={opciones}
            etiqueta={pestana === 'odontologo' ? `Mensaje para ${odontologo.nombre}` : 'Mensaje para el equipo'}
            placeholder={pestana === 'odontologo' ? (pegando ? `Lo que contestó ${nombreOd}` : `Escribile a ${nombreOd}`) : 'Escribí al equipo…'}
          />
          <Button className={cn('min-h-11 shrink-0 px-3.5', pestana === 'odontologo' && !pegando && telefono && 'bg-[#0B7A43] hover:bg-[#096536]')} onClick={enviar} disabled={(!texto.trim() && !adjuntas.length) || publicar.isPending}>
            {pestana === 'odontologo' && !pegando && telefono ? <MessageCircle aria-hidden className="size-4" /> : <Send aria-hidden className="size-4" />}
            {publicar.isPending ? (
              'Enviando…'
            ) : pestana === 'odontologo' && !pegando && telefono ? (
              <>
                Enviar<span className="hidden @xl:inline"> por WhatsApp</span>
              </>
            ) : pestana === 'odontologo' ? (
              pegando ? 'Guardar' : 'Dejar en el caso'
            ) : (
              'Enviar'
            )}
          </Button>
        </div>
        {pestana === 'odontologo' && !pegando && (
          <p className="m-0 flex flex-wrap items-center gap-x-2 px-1 text-[12.5px] text-ink3">
            {telefono ? 'Se abre WhatsApp con el mensaje listo y queda guardado acá.' : 'No tiene WhatsApp cargado: el mensaje queda solo en el caso.'}
            <button type="button" onClick={() => setPegando(true)} className="inline-flex min-h-9 items-center gap-1 rounded-[8px] px-1 font-semibold text-acT hover:underline">
              <ClipboardPaste aria-hidden className="size-3.5" /> Pegar su respuesta
            </button>
          </p>
        )}
        {publicar.error && <Aviso>{publicar.error.message}</Aviso>}
      </div>
      <Lightbox foto={grande} onClose={() => setGrande(null)} />
    </Card>
  )
}

/** Un mensaje del chat del equipo: quién, en qué etapa, el texto y lo adjunto. */
function MensajeEquipo({ m, texto, adjuntos, meEtiquetaron, chico = false }: { m: Mensaje | Respuesta; texto: ReactNode; adjuntos: ReactNode; meEtiquetaron: boolean; chico?: boolean }) {
  return (
    <article className="flex gap-2.5">
      <Avatar ini={iniciales(m.autor)} className={chico ? 'size-7 text-[11px]' : 'size-9 text-[12.5px]'} />
      <div className="grid min-w-0 flex-auto gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-tight">
          <strong className={cn('font-semibold', chico ? 'text-[14px]' : 'text-[15px]')}>{m.autor}</strong>
          {/* Quien tiene muchos roles los ve todos en su perfil: acá alcanza con el primero. */}
          <span className="text-[12.5px] text-ink3" title={m.rol}>
            {m.rol.split(' · ')[0]} · {cuando(m.creado)}
          </span>
          {m.etapa && <span className="rounded-full bg-acS px-2 py-px text-[11.5px] font-semibold text-acT">{m.etapa}</span>}
          {meEtiquetaron && <Badge tone="atencion" className="text-[11.5px]">Te etiquetaron</Badge>}
          {m.version_ficha ? <Badge tone="atencion" className="text-[11.5px]">Cambio · versión {m.version_ficha}</Badge> : null}
        </div>
        <p className={cn('m-0 max-w-[68ch] leading-normal', chico ? 'text-[14.5px]' : 'text-[15px]')}>{texto}</p>
        {adjuntos}
      </div>
    </article>
  )
}

/** Un globo del chat con el odontólogo: lo suyo a la izquierda, lo del laboratorio a la derecha. */
function Burbuja({ m, odontologo, texto, adjuntos }: { m: Mensaje | Respuesta; odontologo: string; texto: ReactNode; adjuntos: ReactNode }) {
  const suyo = esDelOdontologo(m)
  const porWa = /whatsapp/i.test(m.nota)
  return (
    <li
      className={cn(
        'grid max-w-[85%] gap-1 rounded-[16px] px-3 py-2 shadow-[0_1px_1px_rgb(24_32_44/.08)]',
        suyo ? 'self-start rounded-bl-[4px] bg-sf' : 'self-end rounded-br-[4px] bg-[#D9F7E3] text-[#0B2E1B]',
      )}
    >
      <span className={cn('text-[12.5px] font-semibold', suyo ? 'text-[#0B5E33]' : 'text-[#0B5E33]/80')}>{suyo ? odontologo : m.autor}</span>
      <span className="text-[15px] leading-snug">{texto}</span>
      {adjuntos}
      <span className="flex items-center justify-end gap-1 text-[11.5px] text-ink3">
        {porWa && <MessageCircle aria-label="Por WhatsApp" className="size-3" />}
        {cuando(m.creado)}
        {suyo ? '' : porWa ? ' · por WhatsApp' : ' · solo en el caso'}
      </span>
    </li>
  )
}

/** Fotos (se agrandan) y archivos (el PDF se ve ahí mismo; el resto se descarga). */
function Adjuntos({ casoId, m, onFoto, fotoDe }: { casoId: string; m: { adjuntos: readonly { id: string; nombre: string; tipo?: string }[] }; onFoto: (f: FotoData) => void; fotoDe: (a: { id: string; nombre: string }) => FotoData }) {
  const fotos = fotosDe(m)
  const otros = m.adjuntos.filter((a) => a.tipo !== 'foto')
  if (!fotos.length && !otros.length) return null
  return (
    <div className="flex flex-wrap gap-2">
      {fotos.map((a) => {
        const f = fotoDe(a)
        return <Foto key={a.id} {...f} onAbrir={() => onFoto(f)} className="h-[96px] w-[136px]" />
      })}
      {otros.map((a) => (
        <ArchivoConVista key={a.id} nombre={a.nombre} url={urlContenido(casoId, a.id)} className="inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-ln bg-sf2 px-3 text-[14px] font-medium hover:bg-acS">
          <FileText aria-hidden className="size-4 text-acT" />
          <span className="max-w-[220px] truncate">{a.nombre}</span>
        </ArchivoConVista>
      ))}
    </div>
  )
}

function BotonChico({ href, externo = false, etiqueta, children }: { href: string; externo?: boolean; etiqueta: string; children: ReactNode }) {
  return (
    <a href={href} aria-label={etiqueta} {...(externo ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-ctl bg-sf px-3 font-medium text-ink hover:bg-sf2">
      {children}
    </a>
  )
}

/** Elegir una foto (en el celular abre la cámara). */
function BotonFoto({ onFoto }: { onFoto: (f: File) => void }) {
  return (
    <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-[12px] border border-ctl bg-sf text-ink2 hover:bg-sf2 hover:text-ink focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-fo">
      <Camera aria-hidden className="size-5" />
      <span className="sr-only">Agregar foto</span>
      <input
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f && esImagen(f)) onFoto(f)
          e.target.value = ''
        }}
      />
    </label>
  )
}

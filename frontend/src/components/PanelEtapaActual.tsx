/**
 * Panel de la etapa en curso, debajo de la franja de etapas. Es donde se cierra el trabajo: un
 * comentario, fotos (sacadas ahí mismo con la cámara) o un archivo (PDF, escaneo) y "Terminar etapa".
 * Cerrado es una sola línea, para no alargar la pantalla; se abre solo al escribir, adjuntar o
 * tocar la etapa, y entonces muestra lo que ya se contó en ella (comentarios, fotos, archivos).
 * Lo que se escribe queda como mensaje de la etapa en la conversación del caso.
 */
import { ArrowRight, Camera, Check, FileText, MapPin, Paperclip, Send, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { esImagen } from '../lib/fotos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { CamaraFoto, hayCamaraWeb } from './CamaraFoto'
import type { ComentarioEtapa } from './RecorridoCaso'
import { Avatar, Foto, type FotoData } from './ui/avatar-foto'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { ArchivoConVista } from './VisorArchivo'

/** Lo que el backend acepta como archivo suelto (además de las imágenes). */
const EXTENSIONES = ['pdf', 'zip', 'stl', 'ply', 'obj']
const ACEPTAR = `image/*,${EXTENSIONES.map((e) => `.${e}`).join(',')}`
const extension = (f: File) => f.name.split('.').pop()?.toLowerCase() ?? ''
const tamano = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`)

export type EnvioEtapa = { texto: string; fotos: File[]; archivos: File[] }

type Props = {
  etapa: string
  /** "Etapa 3 de 8". */
  posicion: string
  /** `terminar`: quien la tiene; `revision`: se cierra con el checklist; `comentar`: puede escribir pero no terminarla. */
  modo: 'terminar' | 'revision' | 'comentar'
  hrefRevision?: string
  /** El que mira tocó la etapa en la franja: se muestra abierta. */
  desplegado: boolean
  /** Hay otra etapa abierta en la franja, con su propio comentario: este panel se esconde (salvo que haya un borrador) para que no haya dos. */
  otraEtapa?: boolean
  onCerrar: () => void
  comentarios: ComentarioEtapa[]
  fotos: FotoData[]
  archivos: { id: string; nombre: string; href: string }[]
  notas: number
  onAbrirFoto: (f: FotoData) => void
  /** Publica lo escrito y, con `terminar`, avanza la etapa. Si falla, lanza el error. */
  onEnviar: (m: EnvioEtapa, terminar: boolean) => Promise<void>
}

export function PanelEtapaActual({ etapa, posicion, modo, hrefRevision, desplegado, otraEtapa = false, onCerrar, comentarios, fotos: yaSubidas, archivos: yaArchivos, notas, onAbrirFoto, onEnviar }: Props) {
  const [texto, setTexto] = useState('')
  const [fotos, setFotos] = useState<File[]>([])
  const [archivos, setArchivos] = useState<File[]>([])
  const [tocado, setTocado] = useState(false)
  // Al abrir otra etapa este panel se cierra: cuando vuelve, vuelve en una línea.
  const [otraAntes, setOtraAntes] = useState(otraEtapa)
  if (otraEtapa !== otraAntes) {
    setOtraAntes(otraEtapa)
    if (otraEtapa) setTocado(false)
  }
  const [camara, setCamara] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const entradaCaptura = useRef<HTMLInputElement>(null)
  const entradaArchivo = useRef<HTMLInputElement>(null)

  const hayBorrador = !!texto.trim() || fotos.length > 0 || archivos.length > 0
  const abierto = desplegado || tocado || hayBorrador
  const vistas = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos])
  useEffect(() => () => vistas.forEach((u) => URL.revokeObjectURL(u)), [vistas])

  const sumar = (lista: FileList | File[] | null | undefined) => {
    const nuevas: File[] = []
    const sueltas: File[] = []
    const rechazadas: string[] = []
    for (const f of Array.from(lista ?? [])) {
      if (esImagen(f)) nuevas.push(f)
      else if (EXTENSIONES.includes(extension(f))) sueltas.push(f)
      else rechazadas.push(f.name)
    }
    if (nuevas.length) setFotos((x) => [...x, ...nuevas])
    if (sueltas.length) setArchivos((x) => [...x, ...sueltas])
    setError(rechazadas.length ? `No se puede adjuntar ${rechazadas.map((n) => `"${n}"`).join(', ')}. Se aceptan imágenes, PDF, ZIP y escaneos (STL, PLY, OBJ).` : '')
  }

  const enviar = async (terminar: boolean) => {
    setOcupado(true)
    setError('')
    try {
      await onEnviar({ texto, fotos, archivos }, terminar)
      setTexto('')
      setFotos([])
      setArchivos([])
      setTocado(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar. Probá de nuevo.')
    } finally {
      setOcupado(false)
    }
  }
  const alTeclear = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && hayBorrador && !ocupado) {
      e.preventDefault()
      void enviar(false)
    }
  }
  const sacarFoto = () => (hayCamaraWeb() ? setCamara(true) : entradaCaptura.current?.click())

  return (
    <section aria-label={`Etapa en curso: ${etapa}`} hidden={otraEtapa && !hayBorrador} className={cn('entra grid gap-3 rounded-[18px] border bg-sf/90 p-3.5 transition-[border-color,box-shadow] duration-200 sm:p-4', abierto ? 'border-ac shadow-[0_14px_30px_-20px_color-mix(in_srgb,var(--ac)_55%,transparent)]' : 'border-ln')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="font-mono text-[11px] font-semibold tracking-[0.1em] text-acT uppercase">{posicion} · en curso</span>
          <h3 className="m-0 text-[18px] font-bold">{etapa}</h3>
        </div>
        {(desplegado || tocado) && !hayBorrador && (
          <button
            type="button"
            aria-label="Cerrar el detalle de la etapa"
            onClick={() => {
              setTocado(false)
              onCerrar()
            }}
            className="grid size-10 place-items-center rounded-[12px] text-ink2 transition hover:bg-sf2 hover:text-ink"
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-stretch gap-2">
        <label className="flex min-w-[240px] flex-[1_1_300px]">
          <span className="sr-only">Comentario para {etapa}</span>
          <textarea
            value={texto}
            rows={abierto ? 3 : 1}
            onChange={(e) => setTexto(e.target.value)}
            onFocus={() => setTocado(true)}
            onKeyDown={alTeclear}
            placeholder={modo === 'comentar' ? 'Escribí un comentario' : 'Comentario (opcional)'}
            className="campo min-h-14 w-full resize-none px-3.5 py-3.5 text-[15px] leading-snug"
          />
        </label>
        <Button variant="secondary" className="min-h-14 px-4 text-[15px]" onClick={sacarFoto}>
          <Camera aria-hidden className="size-5 text-info" /> Foto
        </Button>
        <Button variant="secondary" className="min-h-14 px-4 text-[15px]" onClick={() => entradaArchivo.current?.click()}>
          <Paperclip aria-hidden className="size-5 text-acT" /> Adjuntar
        </Button>
        {modo === 'terminar' && (
          <Button variant="ok" size="lg" disabled={ocupado} onClick={() => void enviar(true)} className="w-full text-[17px] sm:w-auto">
            <Check aria-hidden className="size-6" strokeWidth={3} /> {hayBorrador ? 'Comentar y terminar' : 'Terminar etapa'}
          </Button>
        )}
        {modo === 'revision' && hrefRevision && (
          <Button variant="primary" size="lg" asChild>
            <Link to={hrefRevision}>
              Ir a la revisión técnica <ArrowRight aria-hidden className="size-5" />
            </Link>
          </Button>
        )}
        {modo === 'comentar' && (
          <Button size="lg" disabled={!hayBorrador || ocupado} onClick={() => void enviar(false)}>
            <Send aria-hidden className="size-5" /> Comentar
          </Button>
        )}
      </div>

      {/* Dos entradas ocultas: la cámara del sistema (celular) y el selector de archivos. */}
      <input ref={entradaCaptura} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (sumar(e.target.files), (e.target.value = ''))} />
      <input ref={entradaArchivo} type="file" multiple accept={ACEPTAR} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (sumar(e.target.files), (e.target.value = ''))} />

      {(fotos.length > 0 || archivos.length > 0) && (
        <ul aria-label="Lo que se va a enviar" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {fotos.map((f, i) => (
            <li key={f.name + i} className="relative">
              <img src={vistas[i]} alt={`Foto ${i + 1} para enviar`} className="h-[72px] w-[100px] rounded-[12px] border border-ln object-cover" />
              <button type="button" aria-label={`Quitar la foto ${i + 1}`} onClick={() => setFotos((x) => x.filter((_, j) => j !== i))} className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border border-ln bg-sf text-ink shadow-sm hover:bg-baS hover:text-ba">
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
          {archivos.map((f, i) => (
            <li key={f.name + i} className="flex min-h-[72px] items-center gap-2 rounded-[12px] border border-ln bg-sf2 py-2 pr-2 pl-3">
              <ArchivoConVista nombre={f.name} archivo={f} className="flex min-h-11 items-center gap-2 rounded-[10px] hover:text-acT">
                <FileText aria-hidden className="size-6 text-acT" />
                <span className="grid max-w-[200px] leading-tight">
                  <strong className="truncate text-[14px] font-semibold">{f.name}</strong>
                  <span className="text-[12.5px] text-ink2">{tamano(f.size)}</span>
                </span>
              </ArchivoConVista>
              <button type="button" aria-label={`Quitar ${f.name}`} onClick={() => setArchivos((x) => x.filter((_, j) => j !== i))} className="grid size-8 place-items-center rounded-full text-ink2 hover:bg-baS hover:text-ba">
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {hayBorrador && modo === 'terminar' && (
        <div>
          <Button variant="ghost" disabled={ocupado} onClick={() => void enviar(false)} className="min-h-10 px-2 text-[14.5px]">
            <Send aria-hidden className="size-4" /> Solo comentar, sin terminar la etapa
          </Button>
        </div>
      )}
      {error && <Aviso>{error}</Aviso>}

      {abierto && (
        <div className="grid gap-3 border-t border-ln pt-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
          <div className="grid gap-2">
            <span className="font-mono text-[11px] tracking-[0.1em] text-ink3 uppercase">Lo que se contó en esta etapa</span>
            {comentarios.length === 0 ? (
              <p className="m-0 text-[14px] text-ink2">Todavía no hay comentarios.</p>
            ) : (
              <ul className="m-0 grid list-none gap-2.5 p-0">
                {comentarios.map((c) => (
                  <li key={c.id} className="flex gap-2.5">
                    <Avatar ini={c.ini} className="size-8 text-[12px]" />
                    <div className="grid min-w-0 gap-0.5">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <strong className="text-[14.5px] font-semibold">{c.autor}</strong>
                        <span className="text-[12.5px] text-ink2">
                          {c.rol}, {c.hora}
                        </span>
                        {c.odontologo && <Badge tone="ok" className="text-[11px]">Lo ve el odontólogo</Badge>}
                      </div>
                      <p className="m-0 text-[14.5px] leading-snug">{c.texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {notas > 0 && (
              <a href="#escaneo-caso" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-acT">
                <MapPin aria-hidden className="size-4" />
                {notas} {notas === 1 ? 'nota' : 'notas'} sobre el escaneo · Ver en el escaneo
              </a>
            )}
          </div>
          {(yaSubidas.length > 0 || yaArchivos.length > 0) && (
            <div className="grid gap-2">
              <span className="font-mono text-[11px] tracking-[0.1em] text-ink3 uppercase">Fotos y archivos</span>
              <div className="flex flex-wrap gap-2">
                {yaSubidas.map((f) => (
                  <Foto key={f.nombre + (f.src ?? '')} {...f} onAbrir={() => onAbrirFoto(f)} className="h-[84px] w-[116px]" />
                ))}
                {yaArchivos.map((a) => (
                  <ArchivoConVista key={a.id} nombre={a.nombre} url={a.href} className="flex min-h-[84px] items-center gap-2 rounded-[14px] border border-ln bg-sf2 px-3 text-[14px] font-medium hover:bg-acS">
                    <FileText aria-hidden className="size-5 text-acT" />
                    <span className="max-w-[160px] truncate">{a.nombre}</span>
                  </ArchivoConVista>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {camara && (
        <CamaraFoto
          onFoto={(f) => (setFotos((x) => [...x, f]), setTocado(true))}
          onCerrar={() => setCamara(false)}
          alNoHaber={() => (setCamara(false), entradaArchivo.current?.click())}
        />
      )}
    </section>
  )
}

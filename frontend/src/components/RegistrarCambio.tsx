import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, PenLine, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, ErrorApi, pedir } from '../api/cliente'
import { TONOS_VITA, type Caso } from '../lib/casos'
import { VITA } from '../lib/leerPedido'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'
import { Segmented } from './ui/segmented'

type Trabajo = Caso['trabajos'][number]
type Campo = 'color' | 'material' | 'soporte' | 'observaciones'

const ROTULO: Record<Campo, string> = { color: 'Color', material: 'Material', soporte: 'Soporte e implante', observaciones: 'Indicaciones' }

const QUIEN = [
  { id: 'profesional', frase: '' },
  { id: 'paciente', label: 'El paciente', frase: 'el paciente' },
  { id: 'lab', label: 'Alguien del laboratorio', frase: 'alguien del laboratorio' },
] as const

const CANAL = [
  { id: 'whatsapp', label: 'WhatsApp', frase: 'por WhatsApp' },
  { id: 'llamado', label: 'Llamado', frase: 'por llamado' },
  { id: 'mail', label: 'Mail', frase: 'por mail' },
  { id: 'persona', label: 'En persona', frase: 'en persona' },
] as const

const SOPORTE_TEXTO: Record<string, string> = { munon: 'Muñón', implante: 'Implante' }

/** Una fila de edición: el campo, lo que tiene hoy y, si ya cambió, a qué pasa. Va fuera del componente para no perder el foco al tipear. */
function Fila({ campo, antes, despues, children }: { campo: Campo; antes: string; despues?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2.5 rounded-[14px] border border-wa/35 bg-sf/75 p-3.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[14px]">
        <strong className="text-[15px] font-semibold">{ROTULO[campo]}</strong>
        <span className="text-ink2">
          hoy <strong className="font-semibold">{antes || '—'}</strong>
        </span>
        {despues !== undefined && (
          <>
            <ArrowRight aria-hidden className="size-4 text-wa" />
            <strong className="font-semibold text-wa">{despues || '—'}</strong>
          </>
        )}
      </div>
      {children}
    </div>
  )
}

/**
 * Registrar un cambio de ficha (S7). Queda como versión nueva y frena el caso hasta que lo lean.
 * Es la misma tira amarilla de "Cambio sin confirmar", todavía sin enviar: así el cambio se lee como un solo
 * objeto que pasa de en preparación a sin confirmar y a confirmado. Una sola versión puede cambiar varios
 * campos, porque el odontólogo suele pedir más de uno en el mismo mensaje.
 */
export function RegistrarCambio({ caso, trabajo, onListo, onCerrar }: { caso: Caso; trabajo: Trabajo; onListo: () => void; onCerrar: () => void }) {
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: () => pedir(api.GET('/api/catalogo')) })
  const item = catalogo.data?.items.find((i) => i.id === trabajo.item)
  const materiales = item?.materiales ?? []
  const pedidos = item?.datos_pedidos ?? []
  const tieneSoporte = !!trabajo.soporte || pedidos.includes('Muñón o implante') || pedidos.includes('Marca')

  const campos: Campo[] = ['color', ...(materiales.length > 1 ? (['material'] as const) : []), ...(tieneSoporte ? (['soporte'] as const) : []), 'observaciones']

  // Se abre pegado a los datos que edita; si quedó fuera de pantalla, se acerca.
  const raiz = useRef<HTMLElement>(null)
  useEffect(() => {
    raiz.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])

  const [activos, setActivos] = useState<Set<Campo>>(new Set())
  const [color, setColor] = useState(trabajo.color)
  const [material, setMaterial] = useState(trabajo.material)
  const [soporte, setSoporte] = useState<string>(trabajo.soporte ?? '')
  const [implante, setImplante] = useState({ implante_marca: trabajo.implante_marca, implante_diametro: trabajo.implante_diametro, implante_conexion: trabajo.implante_conexion })
  const [obs, setObs] = useState(trabajo.observaciones)
  const [quien, setQuien] = useState<(typeof QUIEN)[number]['id']>('profesional')
  const [canal, setCanal] = useState<(typeof CANAL)[number]['id'] | null>(null)
  const [detalle, setDetalle] = useState('')

  const alternar = (c: Campo) => {
    const nuevo = new Set(activos)
    if (nuevo.has(c)) {
      nuevo.delete(c)
      // Al sacar un campo vuelve a lo que tiene hoy el trabajo: no queda un valor a medias escondido.
      if (c === 'color') setColor(trabajo.color)
      if (c === 'material') setMaterial(trabajo.material)
      if (c === 'observaciones') setObs(trabajo.observaciones)
      if (c === 'soporte') {
        setSoporte(trabajo.soporte ?? '')
        setImplante({ implante_marca: trabajo.implante_marca, implante_diametro: trabajo.implante_diametro, implante_conexion: trabajo.implante_conexion })
      }
    } else nuevo.add(c)
    setActivos(nuevo)
  }

  // Solo viaja lo que de verdad cambia.
  const cambios: Record<string, string> = {}
  if (activos.has('color') && color && color !== trabajo.color) cambios.color = color
  if (activos.has('material') && material && material !== trabajo.material) cambios.material = material
  if (activos.has('observaciones') && obs.trim() !== trabajo.observaciones.trim()) cambios.observaciones = obs.trim()
  if (activos.has('soporte')) {
    if (soporte && soporte !== (trabajo.soporte ?? '')) cambios.soporte = soporte
    for (const k of Object.keys(implante) as (keyof typeof implante)[]) {
      const nuevoValor = soporte === 'implante' ? implante[k].trim() : ''
      if (nuevoValor !== trabajo[k]) cambios[k] = nuevoValor
    }
  }
  // Para quien lo registra, soporte e implante son un solo cambio aunque viajen en cuatro campos.
  const cuantos = new Set(Object.keys(cambios).map((k) => (k === 'soporte' || k.startsWith('implante_') ? 'soporte' : k))).size

  const quienFrase = quien === 'profesional' ? caso.profesional.nombre : QUIEN.find((q) => q.id === quien)!.frase
  const canalFrase = CANAL.find((c) => c.id === canal)?.frase
  // El motivo se muestra en la franja de "Cambio sin confirmar", seguido de "Lo registró…": tiene que cerrar con punto.
  const extra = detalle.trim().replace(/[.\s]+$/, '')
  const motivo = canalFrase ? `Lo pidió ${quienFrase} ${canalFrase}.${extra ? ` ${extra[0].toUpperCase()}${extra.slice(1)}.` : ''}` : ''

  const guardar = useMutation({
    mutationFn: () => pedir(api.POST('/api/casos/{id}/cambios', { params: { path: { id: caso.id } }, body: { trabajo: trabajo.id, cambios, motivo } })),
    onSuccess: onListo,
  })
  const errorCampo = guardar.error instanceof ErrorApi ? Object.values(guardar.error.campos)[0]?.[0] : undefined

  return (
    <section ref={raiz} role="region" aria-label="Registrar un cambio" className="entra grid gap-3.5 rounded-ficha border border-wa bg-waS px-4 py-3.5 sm:px-5">
      <div className="flex items-start justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <strong className="flex flex-wrap items-center gap-2 text-[17px] font-semibold text-wa">
            <PenLine aria-hidden className="size-4" strokeWidth={2.5} />
            Cambio en preparación: pasa a la versión {caso.version_ficha + 1} de la ficha
          </strong>
          <span className="text-[14px] text-ink2">El caso no avanza hasta que lo confirme quien lo tiene. Un mensaje de WhatsApp no cambia la ficha: esto sí.</span>
        </div>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="grid size-11 shrink-0 place-items-center rounded-[12px] text-ink2 hover:bg-sf">
          <X aria-hidden className="size-5" />
        </button>
      </div>

      <div className="grid gap-1.5">
        <span className="text-[14px] font-semibold">Qué cambia <span className="font-normal text-ink3">(podés elegir más de uno)</span></span>
        <div role="group" aria-label="Qué cambia" className="flex flex-wrap gap-2">
          {campos.map((c) => (
            <button key={c} type="button" aria-pressed={activos.has(c)} onClick={() => alternar(c)} className={cn('chip inline-flex min-h-11 items-center rounded-[14px] px-4 text-[15px]', activos.has(c) && 'font-semibold')}>
              {ROTULO[c]}
            </button>
          ))}
        </div>
      </div>

      {activos.has('color') && (
        <Fila campo="color" antes={trabajo.color} despues={color !== trabajo.color ? color : undefined}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(82px,1fr))] gap-2" role="group" aria-label="Color nuevo">
            {VITA.map((c) => (
              <button key={c} type="button" aria-pressed={color === c} aria-label={`Color ${c}${c === trabajo.color ? ' (el de hoy)' : ''}`} onClick={() => setColor(c)} className={cn('chip inline-flex min-h-11 items-center justify-start gap-2 rounded-[14px] px-2.5', color === c && 'font-semibold')}>
                <span aria-hidden className="size-6 shrink-0 rounded-full border border-black/15 shadow-[inset_0_2px_3px_rgb(255_255_255/.6),0_2px_4px_rgb(0_0_0/.15)]" style={{ background: `radial-gradient(circle at 30% 25%, rgb(255 255 255 / .7), transparent 55%), ${TONOS_VITA[c]}` }} />
                <span className="font-mono text-[14px]">{c}</span>
              </button>
            ))}
          </div>
        </Fila>
      )}

      {activos.has('material') && (
        <Fila campo="material" antes={trabajo.material} despues={material !== trabajo.material ? material : undefined}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Material nuevo">
            {materiales.map((m) => (
              <button key={m} type="button" aria-pressed={material === m} onClick={() => setMaterial(m)} className={cn('chip inline-flex min-h-11 items-center rounded-[14px] px-4 text-[15px]', material === m && 'font-semibold')}>
                {m}
              </button>
            ))}
          </div>
        </Fila>
      )}

      {activos.has('soporte') && (
        <Fila campo="soporte" antes={[SOPORTE_TEXTO[trabajo.soporte ?? ''], trabajo.soporte === 'implante' && [trabajo.implante_marca, trabajo.implante_diametro && `Ø ${trabajo.implante_diametro}`, trabajo.implante_conexion].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')} despues={soporte !== (trabajo.soporte ?? '') ? SOPORTE_TEXTO[soporte] : undefined}>
          <Segmented label="Va sobre" value={soporte} onChange={setSoporte} className="max-w-[320px]" options={[{ id: 'munon', label: 'Muñón' }, { id: 'implante', label: 'Implante' }]} />
          {soporte === 'implante' && (
            <div className="grid gap-3 sm:grid-cols-3">
              {([['implante_marca', 'Marca', 'Nobel'], ['implante_diametro', 'Diámetro (mm)', '4.3'], ['implante_conexion', 'Conexión', 'Hexágono interno']] as const).map(([k, rotulo, ejemplo]) => (
                <label key={k} className="grid gap-1.5 text-[14px] font-semibold">
                  {rotulo}
                  <input value={implante[k]} onChange={(e) => setImplante({ ...implante, [k]: e.target.value })} placeholder={ejemplo} className="campo min-h-11 px-3.5 text-[15px] font-normal" />
                </label>
              ))}
            </div>
          )}
        </Fila>
      )}

      {activos.has('observaciones') && (
        <Fila campo="observaciones" antes={trabajo.observaciones}>
          <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} aria-label="Indicaciones nuevas" className="campo w-full resize-y p-3.5 text-[15px] leading-normal" />
        </Fila>
      )}

      <div className="grid gap-2.5 border-t border-wa/30 pt-3">
        <div className="grid gap-1.5">
          <span className="text-[14px] font-semibold">Quién lo pidió</span>
          <div role="group" aria-label="Quién lo pidió" className="flex flex-wrap gap-2">
            {QUIEN.map((q) => (
              <button key={q.id} type="button" aria-pressed={quien === q.id} onClick={() => setQuien(q.id)} className={cn('chip inline-flex min-h-11 items-center rounded-[14px] px-4 text-[15px]', quien === q.id && 'font-semibold')}>
                {q.id === 'profesional' ? caso.profesional.nombre : q.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-1.5">
          <span className="text-[14px] font-semibold">Por dónde</span>
          <div role="group" aria-label="Por dónde lo pidió" className="flex flex-wrap gap-2">
            {CANAL.map((c) => (
              <button key={c.id} type="button" aria-pressed={canal === c.id} onClick={() => setCanal(c.id)} className={cn('chip inline-flex min-h-11 items-center rounded-[14px] px-4 text-[15px]', canal === c.id && 'font-semibold')}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <label className="grid gap-1.5 text-[14px] font-semibold">
          <span>
            Detalle <span className="font-normal text-ink3">(opcional)</span>
          </span>
          <input value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={180} placeholder="Ej.: dijo que el paciente quiere el diente más claro" className="campo min-h-11 px-3.5 text-[15px] font-normal" />
        </label>
      </div>

      {guardar.error && <Aviso>{errorCampo ?? guardar.error.message}</Aviso>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button disabled={cuantos === 0 || !canal || guardar.isPending} onClick={() => guardar.mutate()}>
          {cuantos > 1 ? `Registrar ${cuantos} cambios` : 'Registrar cambio'}
        </Button>
        <span className="text-[13.5px] text-ink2">
          {activos.size === 0 ? 'Elegí qué cambia.' : cuantos === 0 ? 'Todavía no cambiaste nada respecto de la ficha.' : !canal ? 'Falta decir por dónde lo pidió.' : ''}
        </span>
      </div>
    </section>
  )
}

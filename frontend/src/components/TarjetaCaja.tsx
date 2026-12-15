/**
 * La tarjeta de una caja (una etapa de un trabajo), igual en Mis cajas, Mi día y Planes del equipo,
 * con la estética de la cabecera del caso: el color del tipo de trabajo tiñe el código, el borde, la
 * etapa y un velo suave. Muestra solo lo indispensable; el resto va al vistazo (hover), que es para eso:
 *  1. Qué caso, en qué etapa y su estado: el código bien grande y la etapa en una píldora del tipo.
 *  2. Qué es: el tipo, la pieza y el odontólogo.
 *  3. Una sola señal, si hace falta: lo que más apura (vencida, vence hoy, sin hora o un aviso grave).
 * Quién la tiene, la hora tranquila y los avisos menores van al vistazo, que ya muestra trabajo y material.
 * Con `estado` lleva un solo estado arriba a la derecha; `compacta` achica todo para columnas angostas.
 * Sigue IDENTIDAD.md: el color del tipo va en variables propias (--fam*), así las píldoras de tiempo
 * usan `tono-azul` de verdad; relieve y velo en vez de borde de costado; lo que falta, punteado.
 */
import { ArrowUpRight, Check, Clock, GripVertical, Siren, TriangleAlert, Undo2 } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import type { Apuro } from '../lib/para-tomar'
import { cn } from '../lib/utils'
import { ConVistazo } from './VistazoCaso'

/** El tiempo es azul; si vence hoy, ámbar (atención); si ya venció, rojo. */
const TONO_APURO: Record<Apuro, string> = { vencida: 'tono-rojo', hoy: 'tono-ambar', normal: 'tono-azul' }

export type Marca = { texto: string; tono: 'az' | 'ba' | 'wa' | 'ok' | 'in' | 'neutro' }
/** "neutro" es lo que todavía no pasó (sin dato): va punteado, en tinta. */
const TONO_MARCA: Record<Marca['tono'], string> = { az: 'tono-azul', ba: 'tono-rojo', wa: 'tono-ambar', ok: 'tono-verde', in: 'tono-agua', neutro: 'tono-tinta border-dashed' }

/** Píldora con su tono (variables de identidad.css). */
const PILDORA = 'inline-flex items-center gap-1 rounded-full border border-[var(--tB)] bg-[var(--tS)] px-2 py-0.5 text-[12px] font-semibold text-[var(--tT)]'

/** Los colores del tipo de trabajo, sin pisar --ac (que usa tono-azul). */
const coloresTipo = (hex: string) =>
  ({ '--fam': hex, '--famT': `color-mix(in srgb, ${hex} 84%, black)`, '--famS': `color-mix(in srgb, ${hex} 11%, white)` }) as CSSProperties

type Props = {
  caso: string
  codigo: string
  familia: string
  color: string
  item: string
  material?: string
  pieza: string
  etapa: string
  urgente: boolean
  /** "vence ayer 09:00", "te llega hoy 14:00 de Carla"… Sin texto no se muestra. */
  cuando?: string
  apuro?: Apuro
  /** Estado y avisos: "Demorada", "En marcha", "No llegó"… */
  marcas?: Marca[]
  /** Quién lo pide (odontólogo), al final del renglón de qué es. */
  de?: string
  /** Un solo estado, arriba a la derecha, como texto con punto (Planes y Mi día): no compite con el código. */
  estado?: Marca | null
  /** De qué etapa viene (en lo que te llega) o dónde está ahora (en lo lejano). */
  viene?: string | null
  /** El caso todavía no llegó a esa etapa: la píldora va punteada. */
  porLlegar?: boolean
  /** Dónde está hoy el caso, solo cuando no es en la etapa de la píldora: va en su propio renglón. */
  donde?: ReactNode
  /** Ocultar la etapa cuando ya se agrupó por etapa. */
  sinEtapa?: boolean
  compacta?: boolean
  arrastre?: object
  accion?: ReactNode
  debajo?: ReactNode
  apagada?: boolean
  /** Para cuando no va dentro de una lista (Mi día). */
  como?: 'li' | 'div'
}

export function TarjetaCaja(p: Props) {
  const [prefijo, numero] = p.codigo.split('-')
  const pildoraCuando = p.cuando && (
    <span key="cuando" className={cn(PILDORA, TONO_APURO[p.apuro ?? 'normal'], p.cuando === 'sin hora' && 'tono-tinta border-dashed bg-transparent font-medium')}>
      <Clock aria-hidden className="size-3.5" />
      {p.cuando}
    </span>
  )
  const pildoraMarca = (m: Marca) => (
    <span key={m.texto} className={cn(PILDORA, TONO_MARCA[m.tono], m.tono === 'neutro' && 'bg-transparent font-medium')}>
      {m.tono === 'ok' && <Check aria-hidden className="size-3.5" />}
      {m.texto}
    </span>
  )
  const marcas = p.marcas ?? []
  const grave = marcas.find((m) => m.tono === 'ba')
  const atencion = marcas.find((m) => m.tono === 'wa')
  const apura = p.cuando && (p.apuro === 'vencida' || p.apuro === 'hoy' || p.cuando === 'sin hora')
  const senal = grave ? pildoraMarca(grave) : apura ? pildoraCuando : atencion ? pildoraMarca(atencion) : null
  // Todo lo demás, para el vistazo.
  const detalle = [
    p.viene && (
      <span key="viene" className={cn(PILDORA, 'tono-tinta font-medium')}>
        <Undo2 aria-hidden className="size-3.5" /> {p.viene}
      </span>
    ),
    ...(apura ? [] : [pildoraCuando]),
    ...marcas.filter((m) => m !== grave && !(m === atencion && !grave && !apura)).map(pildoraMarca),
  ].filter(Boolean)
  const Elemento = p.como ?? 'li'
  const chico = p.compacta
  const etapa = !p.sinEtapa && (
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 items-center rounded-full px-2.5 py-0.5 text-[13px] leading-[1.35] font-semibold',
        p.porLlegar
          ? 'border-[1.5px] border-dashed border-[var(--fam)] text-[var(--famT)]'
          : 'bg-[linear-gradient(180deg,color-mix(in_srgb,var(--fam)_92%,white),var(--fam)_55%,color-mix(in_srgb,var(--fam)_88%,black))] text-white shadow-[0_1px_0_rgb(255_255_255/.3)_inset,0_-1px_0_rgb(0_0_0/.14)_inset,0_6px_12px_-8px_var(--fam)]',
      )}
    >
      <span className="truncate">{p.etapa}</span>
    </span>
  )
  return (
    <Elemento
      style={coloresTipo(p.color)}
      className={cn(
        'tarjeta-caja group/caja relative grid overflow-hidden border transition duration-200 ease-[cubic-bezier(.34,1.56,.64,1)]',
        chico ? 'rounded-[18px]' : 'rounded-[20px]',
        'bg-[radial-gradient(420px_120px_at_0%_0%,color-mix(in_srgb,var(--fam)_16%,transparent),transparent_70%),linear-gradient(120deg,color-mix(in_srgb,var(--famS)_80%,white),color-mix(in_srgb,var(--sf)_94%,transparent)_60%)]',
        'shadow-[0_1px_0_rgb(255_255_255/.85)_inset,0_10px_22px_-18px_color-mix(in_srgb,var(--fam)_70%,transparent)] hover:-translate-y-0.5 hover:shadow-[0_1px_0_rgb(255_255_255/.85)_inset,0_16px_28px_-14px_color-mix(in_srgb,var(--fam)_60%,transparent)]',
        p.urgente ? 'border-[color-mix(in_srgb,var(--ba)_55%,white)] ring-2 ring-ba/20' : 'border-[color-mix(in_srgb,var(--fam)_22%,var(--ln))] hover:border-[color-mix(in_srgb,var(--fam)_45%,var(--ln))]',
        p.apagada && 'opacity-75',
      )}
    >
      <ConVistazo caso={p.caso} detalle={detalle.length ? detalle : undefined}>
        <div
          {...p.arrastre}
          className={cn(
            'grid items-center gap-x-2',
            'grid-cols-[auto_minmax(0,1fr)_auto]',
            chico ? 'py-2 pr-1.5 pl-3' : 'py-2.5 pr-2.5 pl-3.5',
            p.arrastre && 'cursor-grab active:cursor-grabbing',
          )}
        >
          {p.arrastre ? <GripVertical aria-hidden className="size-4 shrink-0 text-ink3 opacity-50 transition group-hover/caja:opacity-100" /> : <span />}
          <span className={cn('grid min-w-0', chico ? 'gap-1' : 'gap-1.5')}>
            {/* 1. Qué caso y en qué etapa */}
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <strong className={cn('display leading-none font-bold tracking-tight text-[var(--famT)]', chico ? 'text-[19px]' : 'text-[22px]')}>
                {prefijo}
                <span className="opacity-60">-</span>
                {numero}
              </strong>
              {etapa}
              {p.urgente && (
                <span className="inline-flex items-center gap-1 rounded-full bg-ba px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] text-white uppercase">
                  <Siren aria-hidden className="size-3" /> Urgente
                </span>
              )}
              {p.estado && <Estado m={p.estado} />}
            </span>
            {/* 2. Qué es */}
            <span className="flex min-w-0 items-center gap-2">
              <span className="rotulo shrink-0 text-[10px]! text-[var(--famT)]!">{p.familia}</span>
              {p.pieza && (
                <span className="inline-flex shrink-0 items-baseline gap-1 rounded-[8px] border border-[color-mix(in_srgb,var(--fam)_40%,white)] bg-[var(--famS)] px-1.5 py-px text-[var(--famT)] shadow-[0_1px_0_rgb(255_255_255/.8)_inset]">
                  <span className="rotulo text-[9px]! text-[var(--famT)]!">Pieza</span>
                  <strong className="display text-[14px] leading-none font-bold">{p.pieza}</strong>
                </span>
              )}
              {p.de && <span className={cn('truncate text-ink2', chico ? 'text-[13px]' : 'text-[14px]')}>{p.de}</span>}
            </span>
            {p.donde}
            {/* 3. Una sola señal, la que más apura */}
            {senal && <span className="flex">{senal}</span>}
          </span>
          <span className="flex items-center gap-1 self-center">
            <Link to={`/casos/${p.caso}`} className="grid size-11 place-items-center rounded-[12px] text-ink3 transition hover:bg-sf hover:text-[var(--famT)]" aria-label={`Abrir ${p.codigo}`}>
              <ArrowUpRight aria-hidden className="size-4.5" />
            </Link>
            {p.accion}
          </span>
        </div>
      </ConVistazo>
      {p.debajo && <div className="border-t border-ln/80 bg-sf/80 p-2">{p.debajo}</div>}
    </Elemento>
  )
}

/** El estado de la tarjeta: color del tono, siempre con texto y con punto o ícono (nunca solo color). */
function Estado({ m }: { m: Marca }) {
  return (
    <span className={cn('inline-flex shrink-0 sm:ml-auto items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tT)]', TONO_MARCA[m.tono].replace(' border-dashed', ''))}>
      {m.tono === 'ok' ? (
        <Check aria-hidden className="size-3.5" strokeWidth={2.6} />
      ) : m.tono === 'wa' ? (
        <TriangleAlert aria-hidden className="size-3.5" />
      ) : (
        <span aria-hidden className={cn('size-2 rounded-full bg-[var(--t)]', m.tono === 'neutro' && 'border border-dashed border-ctl bg-transparent')} />
      )}
      {m.texto}
    </span>
  )
}

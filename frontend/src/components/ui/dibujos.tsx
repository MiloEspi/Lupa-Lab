/**
 * Dibujos que dicen QUÉ es cada cosa antes de leerla: el trabajo con su forma, el horario con su reloj y el
 * color con un diente teñido. Son apoyo: el nombre va siempre al lado, por eso todos llevan aria-hidden.
 */
import { useId, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../lib/utils'

const DIENTE = { fill: 'var(--diente)', stroke: 'var(--diente-borde)', strokeWidth: 1.4, strokeLinejoin: 'round' as const }
const METAL = { fill: '#B8C2CD', stroke: '#6B7787', strokeWidth: 1.3, strokeLinejoin: 'round' as const }
const TINTA = { fill: 'color-mix(in srgb, var(--c) 62%, white)', stroke: 'color-mix(in srgb, var(--c) 88%, black)', strokeWidth: 1.5, strokeLinejoin: 'round' as const }

const MUELA = 'M15 7c-4.600 0-8 3.500-8 8.600 0 4 1.900 6.800 2.700 10.800.800 4 1 9.500 2.700 14 .700 1.800 2.700 1.800 3.300 0 1.100-3.300 1.700-8 4.700-8h7.200c3 0 3.600 4.700 4.700 8 .600 1.800 2.600 1.800 3.300 0 1.700-4.500 1.900-10 2.700-14 .800-4 2.700-6.800 2.700-10.800C41 10.500 37.600 7 33 7c-3.400 0-5 1.600-9 1.600S18.400 7 15 7z'
const CORONA = 'M15 6c-4.600 0-8 3.400-8 8.200 0 3.600 1.600 6 2.400 9.300 4.400 2.200 24.800 2.200 29.200 0 .800-3.300 2.400-5.700 2.400-9.300C41 9.400 37.600 6 33 6c-3.400 0-5 1.600-9 1.600S18.400 6 15 6z'

/** Tornillo de implante: cuello, cuerpo y espiras. */
const Implante = ({ x, y = 22, e = 1 }: { x: number; y?: number; e?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${e})`}>
    <path d="M-5 0h10l-1.500 16c-.300 3-1.500 5-3.500 5s-3.200-2-3.500-5z" {...METAL} />
    <path d="M-5.500 4.500 5.500 3M-5 9l10-1.500M-4.500 13.500l9-1.500" stroke="#6B7787" strokeWidth="1.3" fill="none" strokeLinecap="round" />
  </g>
)
/** Dentadura de frente: la base (encía, metal o nylon) y los dientes que lleva. */
const Dentadura = ({ base, dientes = [0, 1, 2, 3, 4, 5], children }: { base: CSSProperties; dientes?: number[]; children?: ReactNode }) => (
  <>
    <path d="M5 14c0-4 8-6 19-6s19 2 19 6v9c0 3-3 4-6 4H11c-3 0-6-1-6-4z" strokeWidth="1.400" strokeLinejoin="round" style={base} />
    {dientes.map((i) => <rect key={i} x={7 + i * 5.8} y={i === 0 || i === 5 ? 19 : 20} width="5.200" height={i === 2 || i === 3 ? 16 : i === 0 || i === 5 ? 12 : 14} rx="2.200" {...DIENTE} />)}
    {children}
  </>
)
const ENCIA: CSSProperties = { fill: 'color-mix(in srgb, var(--encia) 72%, white)', stroke: 'color-mix(in srgb, var(--encia) 80%, black)' }

const DIBUJOS = {
  perno: <><path d={MUELA} {...DIENTE} /><path d="M19 12h10v8h-3l-1 15h-2l-1-15h-3z" {...METAL} /></>,
  // Tres coronas unidas: solo las de las puntas tienen diente debajo.
  puente: <><path d="M9 26l1.500 13c.400 2.400 4.600 2.400 5 0L17 26zM31 26l1.500 13c.400 2.400 4.600 2.400 5 0L39 26z" {...DIENTE} /><path d="M4 16c0-4 2.500-6 5.500-6 2.500 0 3.500 1.500 4.500 1.500S16 10 19 10h10c3 0 4 1.500 5 1.500s2-1.500 4.500-1.500c3 0 5.500 2 5.500 6v4c0 3-1 5.500-2.500 7H6.500C5 25.500 4 23 4 20z" {...TINTA} /><path d="M17.500 14v9M30.500 14v9" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></>,
  incrustacion: <><path d={MUELA} {...DIENTE} /><path d="M15 6.800c3 0 5 1.800 9 1.800s6-1.800 9-1.800l-2 8.200c-3 2.500-11 2.500-14 0z" {...TINTA} /></>,
  implante: <><path d="M15 5h18l-2 10H17z" {...TINTA} /><Implante x={24} y={17} e={1.25} /></>,
  coronaMetal: <><path d="M15 26c0-5 3-9 9-9s9 4 9 9v15H15z" {...DIENTE} /><path d={CORONA} {...TINTA} /><path d="M9.500 23.500c4.500 2.200 24.500 2.200 29 0l-.800 4c-5 2-22.400 2-27.400 0z" {...METAL} /></>,
  corona: <><path d="M16 30c0-3 3-5 8-5s8 2 8 5v12H16z" {...DIENTE} /><path d={CORONA} {...TINTA} /><path d="M13.500 11c-1.500 1-2 2.500-1.800 4.500" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" /></>,
  carilla: <><g transform="translate(5 0)"><path d={MUELA} {...DIENTE} /></g><path d="M11 8c-5 1-7.500 5-7.500 9.500 0 4 1.500 7.500 3.500 10.500 3 .500 5 0 6-1-1.500-6-2-13-2-19z" {...TINTA} /></>,
  hibrida: <><Dentadura base={ENCIA} /><Implante x={15} y={-9} e={0.78} /><Implante x={33} y={-9} e={0.78} /></>,
  titanio: <><path d="M4 17c7-5 33-5 40 0v6c-7-5-33-5-40 0z" {...METAL} fill="color-mix(in srgb, var(--c) 35%, #C7D0DA)" /><Implante x={11} y={23} e={0.8} /><Implante x={24} y={21} e={0.8} /><Implante x={37} y={23} e={0.8} /></>,
  rodete: <><path d="M6 40C4 20 12 7 24 7s20 13 18 33h-9c1.500-14-2-23-9-23s-10.500 9-9 23z" {...TINTA} /><path d="M10.500 37C9.500 21 15 12 24 12s14.500 9 13.500 25" fill="none" stroke="#fff" strokeWidth="1.800" strokeLinecap="round" opacity=".8" /></>,
  acrilico: <Dentadura base={ENCIA} />,
  nylon: <Dentadura base={{ ...ENCIA, fillOpacity: 0.55 }} dientes={[1, 2, 3, 4]}><path d="M7 20c-2 5-1 10 2 12M41 20c2 5 1 10-2 12" fill="none" stroke="color-mix(in srgb, var(--encia) 85%, black)" strokeWidth="2.600" strokeLinecap="round" /></Dentadura>,
  cromo: <Dentadura base={{ fill: '#C3CCD6', stroke: '#6B7787' }} dientes={[1, 2, 4]}><path d="M8 20c-3 5-2 10 1 12M40 20c3 5 2 10-1 12M27 24v9" fill="none" stroke="#6B7787" strokeWidth="2.200" strokeLinecap="round" /></Dentadura>,
  fresada: <Dentadura base={{ fill: 'color-mix(in srgb, var(--c) 45%, white)', stroke: 'color-mix(in srgb, var(--c) 88%, black)' }} dientes={[0, 1, 2, 5]} />,
  placa: <><Dentadura base={{ fill: 'transparent', stroke: 'transparent' }} /><path d="M4 17c3-3 37-3 40 0v12c0 7-5 10-9 10H13c-4 0-9-3-9-10z" fill="color-mix(in srgb, var(--c) 26%, transparent)" stroke="color-mix(in srgb, var(--c) 88%, black)" strokeWidth="1.600" /><path d="M8.500 22v7c0 3 1.500 5 3.500 6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></>,
  reparacion: <Dentadura base={ENCIA}><path d="m25 6-4 7 5 4-5 7 4 5-3 9" fill="none" stroke="var(--ink)" strokeWidth="2.200" strokeLinejoin="round" strokeLinecap="round" /></Dentadura>,
  impresion: <><path d={MUELA} {...TINTA} /><path d="M8 13h32M8 18h32M9.500 23h29M11 28h26M11.500 33h6M30.500 33h6" stroke="#fff" strokeWidth="1.300" opacity=".75" /><path d="M5 44h38" stroke="var(--ink2)" strokeWidth="2.200" strokeLinecap="round" /></>,
  muela: <path d={MUELA} {...TINTA} />,
  // Los de los pasos del alta: qué se carga en cada uno.
  persona: <><path d="M7 42c0-9 7-14 17-14s17 5 17 14z" {...TINTA} /><circle cx="24" cy="16" r="9.5" fill="#F6D9C0" stroke="#A9744C" strokeWidth="1.4" /><path d="M14.500 14c0-6 4-9 9.500-9s9.500 3 9.500 9c-3-1-5-2.500-6-4.500-2.500 3-7 4.500-13 4.500z" fill="#6B4A35" /><path d="m19 28 5 6 5-6" fill="#fff" stroke="color-mix(in srgb, var(--c) 88%, black)" strokeWidth="1.300" strokeLinejoin="round" /></>,
  colores: <>{[['#F4EBD6', -20], ['#E6D2AC', 0], ['#C6A877', 20]].map(([hex, giro]) => <path key={hex} d="M18.500 9c3-1.500 8-1.500 11 0 2 4 1 12-1 19-1 3-8 3-9 0-2-7-3-15-1-19z" transform={`rotate(${giro} 24 46)`} fill={hex as string} stroke="#8C7750" strokeWidth="1.400" />)}</>,
  escaneo: <><path d="M24 5 41 14.500v19L24 43 7 33.500v-19z" {...TINTA} /><path d="M7 14.500 24 24l17-9.500M24 24v19" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" /></>,
  calendario: <><rect x="6" y="9" width="36" height="33" rx="7" fill="#fff" stroke="color-mix(in srgb, var(--c) 88%, black)" strokeWidth="1.500" /><path d="M6 19v-3a7 7 0 0 1 7-7h22a7 7 0 0 1 7 7v3z" {...TINTA} /><path d="M15 5v8M33 5v8" stroke="color-mix(in srgb, var(--c) 88%, black)" strokeWidth="3" strokeLinecap="round" /><path d="m16 30 6 6 11-11" fill="none" stroke="var(--c)" strokeWidth="3.400" strokeLinecap="round" strokeLinejoin="round" /></>,
  mensaje: <><path d="M12 8h24a7 7 0 0 1 7 7v13a7 7 0 0 1-7 7H23l-9 8v-8h-2a7 7 0 0 1-7-7V15a7 7 0 0 1 7-7z" {...TINTA} /><path d="M14 18h20M14 25h13" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" /></>,
  firma: <><path d="M11 5h18l9 9v29H11z" fill="#fff" stroke="color-mix(in srgb, var(--c) 88%, black)" strokeWidth="1.500" strokeLinejoin="round" /><path d="M29 5v9h9z" {...TINTA} /><path d="M17 20h14M17 26h9" stroke="color-mix(in srgb, var(--c) 45%, white)" strokeWidth="2" strokeLinecap="round" /><path d="M16 36c3-6 5-5 5-1s3 1 5-1 3 2 7 0" fill="none" stroke="var(--c)" strokeWidth="2.400" strokeLinecap="round" /></>,
  nota: <><path d="M8 7h32v24l-9 10H8z" {...TINTA} /><path d="M31 41V31h9z" fill="#fff" stroke="color-mix(in srgb, var(--c) 88%, black)" strokeWidth="1.400" strokeLinejoin="round" /><path d="M14 16h20M14 23h20M14 30h10" stroke="#fff" strokeWidth="2.400" strokeLinecap="round" /></>,
  munon: <><path d="M9 25c2 5 1.500 10 3.200 15.400.700 1.800 2.700 1.800 3.300 0 1.100-3.300 1.700-6 4.700-6h7.600c3 0 3.600 2.700 4.700 6 .600 1.800 2.600 1.800 3.300 0C37.500 35 37 30 39 25z" {...DIENTE} /><path d="M15 25l2-13c.500-3 13.500-3 14 0l2 13z" {...TINTA} /></>,
}
export type Dibujo = keyof typeof DIBUJOS

/**
 * Las familias son datos del laboratorio: el dibujo se busca por palabras del nombre y, si ninguna
 * coincide (una familia nueva), queda la muela. El orden importa: lo más específico va primero.
 */
const POR_NOMBRE: [RegExp, Dibujo][] = [
  [/puente/i, 'puente'], [/barra/i, 'titanio'], [/pilar|ucla/i, 'implante'], [/sobredent/i, 'hibrida'], [/completa/i, 'acrilico'], [/parcial/i, 'cromo'],
  [/repara/i, 'reparacion'], [/impresi|3d/i, 'impresion'], [/titanio/i, 'titanio'], [/h[ií]brida/i, 'hibrida'], [/implante/i, 'implante'],
  [/placa|protector|f[eé]rula/i, 'placa'], [/rodete/i, 'rodete'], [/nylon|deflex/i, 'nylon'], [/cromo/i, 'cromo'], [/ppr|fresad/i, 'fresada'], [/acr[ií]lico/i, 'acrilico'],
  [/incrusta/i, 'incrustacion'], [/carilla/i, 'carilla'], [/metalocer/i, 'coronaMetal'], [/corona/i, 'corona'], [/fija|perno/i, 'perno'],
]
const dibujoDe = (nombre: string): Dibujo => POR_NOMBRE.find(([r]) => r.test(nombre))?.[1] ?? 'muela'

/**
 * El trabajo dibujado sobre una mancha del color de su familia. `nombre` es el de la familia, o un dibujo puntual con `dibujo`.
 * `queEs` ("Puente", "Placa") manda si tiene dibujo propio; si no ("Corona"), se dibuja por la familia.
 */
export function DibujoTrabajo({ nombre = '', queEs = '', dibujo, color = 'var(--ac)', className }: { nombre?: string; queEs?: string; dibujo?: Dibujo; color?: string; className?: string }) {
  if (!dibujo && queEs && POR_NOMBRE.some(([r]) => r.test(queEs))) nombre = queEs
  return (
    <span aria-hidden style={{ '--c': color } as CSSProperties} className={cn('dibujo inline-grid size-14 shrink-0 place-items-center', className)}>
      <svg viewBox="0 0 48 48" className="size-[74%] overflow-visible">{DIBUJOS[dibujo ?? dibujoDe(nombre)]}</svg>
    </span>
  )
}

export const momentoDelDia = (hora: string) => (Number(hora.slice(0, 2)) < 12 ? 'a la mañana' : Number(hora.slice(0, 2)) < 19 ? 'a la tarde' : 'a la noche')

/** Un horario ("14:30") como reloj de agujas, con el cielo de ese momento del día. */
export function Reloj({ hora, className }: { hora: string; className?: string }) {
  const id = useId()
  const [h, m] = hora.split(':').map(Number)
  const [arriba, abajo] = h < 12 ? ['#FFE9B8', '#CFE4FB'] : h < 19 ? ['#CFE4FB', '#FBD3A8'] : ['#8FA3D6', '#4B5B93']
  const tinta = h >= 19 ? '#fff' : 'var(--ink)'
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={cn('size-11 shrink-0', className)}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor={arriba} /><stop offset="1" stopColor={abajo} /></linearGradient></defs>
      <circle cx="24" cy="24" r="21" fill={`url(#${id})`} stroke="color-mix(in srgb, var(--ink) 55%, white)" strokeWidth="2" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d={i % 3 ? 'M24 6.500v1.500' : 'M24 6.500v3.500'} transform={`rotate(${i * 30} 24 24)`} stroke={tinta} strokeWidth={i % 3 ? 1.2 : 2} strokeLinecap="round" />)}
      <path d="M24 24v-9" transform={`rotate(${(h % 12) * 30 + m / 2} 24 24)`} stroke={tinta} strokeWidth="3.400" strokeLinecap="round" />
      <path d="M24 24V10.500" transform={`rotate(${m * 6} 24 24)`} stroke={tinta} strokeWidth="2.200" strokeLinecap="round" />
      <circle cx="24" cy="24" r="2.400" fill={tinta} />
    </svg>
  )
}

/** Un color de la guía sobre un diente, que es como lo compara el odontólogo. */
export function DienteColor({ hex, className }: { hex: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 40" className={cn('h-10 w-8 shrink-0', className)}>
      <path d="M8 3c4-1.500 12-1.500 16 0 3.500 1.500 4.500 6 4 12-.500 7-2 14-4 19-1 3-15 3-16 0-2-5-3.500-12-4-19C3.500 9 4.500 4.500 8 3z" fill={hex} stroke="color-mix(in srgb, var(--ink) 38%, transparent)" strokeWidth="1.300" />
      <path d="M9.500 7c-1.500 4-1.200 11 .200 17" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
  )
}

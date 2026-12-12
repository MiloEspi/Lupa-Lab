/** Las piezas con las que se arma cada vista del tablero: sección, titular, barras, líneas y tabla. */
import { ArrowUpRight } from 'lucide-react'
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Card } from '../../components/ui/card'
import { Segmented } from '../../components/ui/segmented'
import { cn } from '../../lib/utils'
import { COLOR, PARTES, colorArea, fondoDe, horas, pct, semanaCorta, type Parte } from './datos'

export function Seccion({ titulo, nota, accion, children, className }: { titulo: ReactNode; nota?: ReactNode; accion?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId()
  return (
    <Card role="region" aria-labelledby={id} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 p-5', className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-1 basis-[240px] gap-1">
          <h2 id={id} className="m-0 text-[22px] leading-tight font-semibold tracking-tight text-balance">{titulo}</h2>
          {nota && <p className="m-0 max-w-[78ch] text-[15px] leading-snug text-ink2">{nota}</p>}
        </div>
        {accion}
      </div>
      {children}
    </Card>
  )
}

export const Vacio = ({ children }: { children: ReactNode }) => (
  <p className="m-0 rounded-[14px] border border-dashed border-ctl px-4 py-3 text-[14px] text-ink2">{children}</p>
)

/** Gráfico o tabla: los mismos datos, para quien lee mejor los números. */
export function ConTabla({ titulo, nota, grafico, tabla }: { titulo: ReactNode; nota?: ReactNode; grafico: ReactNode; tabla: ReactNode }) {
  const [modo, setModo] = useState<'grafico' | 'tabla'>('grafico')
  return (
    <Seccion
      titulo={titulo}
      nota={nota}
      accion={
        <Segmented<'grafico' | 'tabla'>
          label="Ver como"
          value={modo}
          onChange={setModo}
          options={[
            { id: 'grafico', label: 'Gráfico' },
            { id: 'tabla', label: 'Tabla' },
          ]}
        />
      }
    >
      {modo === 'grafico' ? grafico : tabla}
    </Seccion>
  )
}

/** Tarjeta del resumen: un tema, un gráfico y la puerta a su detalle. Toda la tarjeta lleva ahí. */
export function Tarjeta({ titulo, nota, a, gradiente, className, children }: { titulo: string; nota: string; a: string; gradiente?: boolean; className?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('tarjeta', gradiente ? 'vidrio-caso' : 'lamina', className)}>
      {gradiente && <Luces />}
      <header className="flex items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id={id} className="m-0 text-[20px] leading-tight font-semibold tracking-tight text-balance">
            <Link to={a} className="tarjeta-enlace">{titulo}<span className="sr-only">: ver el detalle</span></Link>
          </h2>
          <p className="m-0 text-[14.5px] leading-snug text-ink2">{nota}</p>
        </div>
        <span aria-hidden className="tarjeta-flecha"><ArrowUpRight size={18} /></span>
      </header>
      {children}
    </section>
  )
}

/** Las luces de la cabecera del caso. Acá no significan nada: son la firma de la app. */
export const Luces = () => (
  <div aria-hidden className="fondo-caso">
    <i className="fc-tipo" />
    <i className="fc-medio" />
    <i className="fc-avance" />
    <i className="fc-estado" />
    <i className="fc-grano" />
  </div>
)

/** El número de una tarjeta, con su unidad más chica: se lee primero el dato. */
export function Numero({ children, pie, className }: { children: string; pie?: ReactNode; className?: string }) {
  const [, cifra, unidad] = /^([\d.,]+)\s*(.*)$/.exec(children) ?? [null, children, '']
  return (
    <p className={cn('m-0 grid gap-1', className)}>
      <span className="numero">{cifra}{unidad && <span className="numero-unidad">{unidad}</span>}</span>
      {pie && <span className="text-[14px] leading-snug text-ink2">{pie}</span>}
    </p>
  )
}

/** Una proporción en rayitas: se cuenta de un vistazo. `marca` deja una seña punteada (lo que es hoy). */
export function Rayitas({ parte, marca, color = COLOR.trabajo, cuantas = 28 }: { parte: number; marca?: number; color?: string; cuantas?: number }) {
  const llenas = Math.round(Math.min(parte, 1) * cuantas)
  const hasta = marca == null ? llenas : Math.round(Math.min(marca, 1) * cuantas)
  return (
    <span aria-hidden className="rayitas" style={{ '--c': color } as CSSProperties}>
      {Array.from({ length: cuantas }, (_, i) => <i key={i} data-llena={i < llenas} data-antes={i >= llenas && i < hasta} />)}
    </span>
  )
}

export function Leyenda({ partes }: { partes: { nombre: string; color: string; rayado?: boolean; linea?: boolean }[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[14px] text-ink2">
      {partes.map((p) => (
        <li key={p.nombre} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={p.linea ? 'h-[3px] w-4 rounded-full' : 'size-3 rounded-[3px]'} style={{ background: fondoDe(p) }} />
          {p.nombre}
        </li>
      ))}
    </ul>
  )
}

/** Qué color es cada área, con las que aparecen en el gráfico y en el orden del trabajo. */
export function LeyendaDeAreas({ etapas }: { etapas: { rol: string; rol_nombre: string }[] }) {
  const areas = [...new Map(etapas.map((e) => [e.rol, e.rol_nombre]))]
  return <Leyenda partes={areas.map(([rol, nombre]) => ({ nombre, color: colorArea(rol) }))} />
}

/** Una marca del gráfico con su globo: aparece al pasar el mouse y también con el teclado. */
export function Marca({ etiqueta, children, className, style, ...resto }: { etiqueta: ReactNode; children?: ReactNode; className?: string; style?: CSSProperties; 'data-rayado'?: boolean }) {
  return (
    <span className={cn('marca-dato', className)} style={style} tabIndex={0} {...resto}>
      {children}
      <span role="tooltip" className="globo-dato">{etiqueta}</span>
    </span>
  )
}

type Tramo = { valor: number; color: string; rayado?: boolean; etiqueta: string }
export type FilaDeBarras = { clave: string; nombre: ReactNode; pie?: ReactNode; tramos: Tramo[]; texto: ReactNode }

/** Barras horizontales con su nombre y su valor al final. */
export function Barras({ filas }: { filas: FilaDeBarras[] }) {
  const tope = Math.max(...filas.map((f) => f.tramos.reduce((a, t) => a + t.valor, 0)), 0.0001)
  return (
    <div className="grid gap-1">
      <ul className="m-0 grid list-none gap-1 p-0">
        {filas.map((f) => (
          <li key={f.clave} className="barra-fila">
            <span className="grid leading-snug">
              <span className="text-[15px] font-medium">{f.nombre}</span>
              {f.pie && <span className="text-[13.5px] text-ink2">{f.pie}</span>}
            </span>
            <span className="barra-pista">
              {f.tramos
                .filter((t) => t.valor > 0)
                .map((t) => (
                  <Marca key={t.etiqueta} etiqueta={t.etiqueta} className="barra-tramo" style={{ width: `${(t.valor / tope) * 100}%`, background: fondoDe(t), '--c': t.color } as CSSProperties}
                    data-rayado={!!t.rayado} />
                ))}
            </span>
            <span className="text-right text-[15px] font-semibold whitespace-nowrap">{f.texto}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Barras simples de una sola cosa contada (motivos, faltantes). */
export function Conteo({ filas, color = COLOR.trabajo, unidad, total }: { filas: { nombre: string; cantidad: number; color?: string }[]; color?: string; unidad: [string, string]; total?: number }) {
  return (
    <Barras
      filas={filas.map((f) => ({
        clave: f.nombre,
        nombre: f.nombre,
        tramos: [{ valor: f.cantidad, color: f.color ?? color, etiqueta: `${f.nombre}: ${f.cantidad} ${f.cantidad === 1 ? unidad[0] : unidad[1]}` }],
        texto: total ? `${f.cantidad} (${pct(f.cantidad / total)})` : f.cantidad,
      }))}
    />
  )
}

/** En qué se va el tiempo de un trabajo: una sola barra de punta a punta, con la leyenda al pie. */
export function BarraDelTiempo({ partes, porDia }: { partes: { parte: Parte; horas: number; proporcion: number }[]; porDia: number }) {
  const con = partes.filter((p) => p.proporcion > 0)
  return (
    <div className="grid gap-4">
      <div className="flex h-11 gap-0.5">
        {con.map((p) => (
          <Marca
            key={p.parte}
            etiqueta={`${PARTES[p.parte].nombre}: ${horas(p.horas, porDia)} (${pct(p.proporcion)})`}
            className="tiempo-tramo"
            style={{ flexGrow: p.proporcion, background: fondoDe(PARTES[p.parte]) }}
          />
        ))}
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-x-5 gap-y-3.5 p-0">
        {con.map((p) => (
          <li key={p.parte} className="grid grid-cols-[12px_1fr] gap-x-2.5">
            <span aria-hidden className="mt-1 size-3 rounded-[3px]" style={{ background: fondoDe(PARTES[p.parte]) }} />
            <span className="grid leading-snug">
              <span className="text-[15px] font-semibold">{PARTES[p.parte].nombre}</span>
              <span className="display text-[20px] font-bold">
                {pct(p.proporcion)} <span className="font-sans text-[14px] font-normal tracking-normal text-ink2">{horas(p.horas, porDia)}</span>
              </span>
              <span className="text-[14px] text-ink2">{PARTES[p.parte].que}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const ANCHO = 640

/** Líneas por semana, con un velo debajo si hay una sola. Un eje; el globo muestra todas las series de la semana señalada. */
export function Lineas({ semanas, series, formato, eje, alto: ALTO = 220 }: { eje: string; alto?: number; semanas: string[]; series: { nombre: string; color: string; valores: (number | null)[] }[]; formato: (n: number) => string }) {
  const [en, setEn] = useState<number | null>(null)
  const velo = useId()
  const todos = series.flatMap((s) => s.valores).filter((v): v is number => v != null)
  const maximo = Math.max(...todos, 0.0001)
  const paso = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((p) => maximo / p <= 4) ?? Math.ceil(maximo / 4)
  const tope = Math.ceil(maximo / paso) * paso
  const marcas = Array.from({ length: Math.round(tope / paso) + 1 }, (_, i) => i * paso)
  const x = (i: number) => (semanas.length === 1 ? 50 : (i / (semanas.length - 1)) * 100)
  const y = (v: number) => 100 - (v / tope) * 100
  const cada = Math.ceil(semanas.length / 7)
  const derecha = en != null && en > semanas.length / 2
  return (
    <div className="grid gap-3">
      {series.length > 1 && <Leyenda partes={series.map((s) => ({ ...s, linea: true }))} />}
      <span aria-hidden className="text-[13.5px] font-medium text-ink2">{eje}</span>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 pr-2">
        <div className="relative w-8" aria-hidden>
          {marcas.map((m) => (
            <span key={m} className="absolute right-0 -translate-y-1/2 text-[13px] text-ink2" style={{ top: `${y(m)}%` }}>{m.toLocaleString('es-AR')}</span>
          ))}
        </div>
        <div className="relative" style={{ height: ALTO }} onMouseLeave={() => setEn(null)}>
          <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            {marcas.map((m) => (
              <line key={m} x1={0} x2={ANCHO} y1={y(m) * (ALTO / 100)} y2={y(m) * (ALTO / 100)} stroke="var(--ln)" vectorEffect="non-scaling-stroke" />
            ))}
            {en != null && <line x1={x(en) * (ANCHO / 100)} x2={x(en) * (ANCHO / 100)} y1={0} y2={ALTO} stroke="var(--ctl)" vectorEffect="non-scaling-stroke" />}
            {series.length === 1 && !series[0].valores.includes(null) && (
              <>
                <defs>
                  <linearGradient id={velo} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor={series[0].color} stopOpacity=".28" />
                    <stop offset="1" stopColor={series[0].color} stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={`M0,${ALTO}${series[0].valores.map((v, i) => `L${x(i) * (ANCHO / 100)},${y(v ?? 0) * (ALTO / 100)}`).join('')}L${ANCHO},${ALTO}Z`} fill={`url(#${velo})`} />
              </>
            )}
            {series.map((s) => (
              <path
                key={s.nombre}
                fill="none"
                stroke={s.color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                // Una semana sin dato corta la línea: unir los extremos inventaría un valor.
                d={s.valores.map((v, i) => (v == null ? '' : `${i === 0 || s.valores[i - 1] == null ? 'M' : 'L'}${x(i) * (ANCHO / 100)},${y(v) * (ALTO / 100)}`)).join(' ')}
              />
            ))}
          </svg>
          {en != null &&
            series.map((s) => {
              const v = s.valores[en]
              return v == null ? null : <span key={s.nombre} aria-hidden className="punto-dato" style={{ left: `${x(en)}%`, top: `${y(v)}%`, background: s.color }} />
            })}
          <div className="absolute inset-y-0 -inset-x-2 flex">
            {semanas.map((s, i) => (
              <button
                key={s}
                type="button"
                className="h-full min-w-0 flex-1 cursor-default rounded focus-visible:outline-3 focus-visible:outline-fo"
                onMouseEnter={() => setEn(i)}
                onFocus={() => setEn(i)}
                onBlur={() => setEn(null)}
                onClick={() => setEn(i)}
                aria-label={`Semana del ${semanaCorta(s)}: ${series.map((r) => `${r.nombre} ${r.valores[i] == null ? 'sin datos' : formato(r.valores[i])}`).join(', ')}`}
              />
            ))}
          </div>
          {en != null && (
            <div aria-hidden className="globo-linea" style={derecha ? { right: `calc(${100 - x(en)}% + 12px)` } : { left: `calc(${x(en)}% + 12px)` }}>
              <span className="text-[12px] opacity-80">Semana del {semanaCorta(semanas[en])}</span>
              {series.map((s) => {
                const v = s.valores[en]
                return (
                  <span key={s.nombre} className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="h-[3px] w-3 rounded-full" style={{ background: `color-mix(in srgb, ${s.color} 60%, white)` }} />
                    <strong>{v == null ? 'sin datos' : formato(v)}</strong> {series.length > 1 && s.nombre.toLowerCase()}
                  </span>
                )
              })}
            </div>
          )}
        </div>
        <span />
        <div className="relative mt-1.5 h-5" aria-hidden>
          {semanas.map((s, i) => (i % cada === 0 ? <span key={s} className="absolute -translate-x-1/2 text-[13px] text-ink2" style={{ left: `${x(i)}%` }}>{semanaCorta(s)}</span> : null))}
        </div>
      </div>
      <span aria-hidden className="text-center text-[13px] text-ink2">Semana que empieza el día…</span>
    </div>
  )
}

export type Columna<T> = { id: string; titulo: string; celda: (f: T) => ReactNode; orden?: (f: T) => number | string | null; numero?: boolean }

/** Tabla con scroll propio y, si la columna lo permite, ordenable desde el encabezado. */
export function Tabla<T>({ filas, columnas, clave, inicial, rotulo }: { filas: T[]; columnas: Columna<T>[]; clave: (f: T) => string; inicial?: { id: string; desc: boolean }; rotulo: string }) {
  const [orden, setOrden] = useState(inicial)
  const por = columnas.find((c) => c.id === orden?.id)?.orden
  const puestas = !por
    ? filas
    : [...filas].sort((a, b) => {
        const x = por(a)
        const y = por(b)
        // Lo que no tiene dato va siempre al final, se ordene para donde se ordene.
        if (x == null || y == null) return x === y ? 0 : x == null ? 1 : -1
        const r = typeof x === 'string' ? x.localeCompare(String(y), 'es') : x - Number(y)
        return orden?.desc ? -r : r
      })
  return (
    <div className="overflow-x-auto" role="region" aria-label={rotulo} tabIndex={0}>
      <table className="w-full border-collapse text-[14px]">
        <thead>
          <tr>
            {columnas.map((c) => {
              const activa = orden?.id === c.id
              return (
                <th key={c.id} scope="col" aria-sort={activa ? (orden?.desc ? 'descending' : 'ascending') : undefined} className={cn('border-b border-ctl px-2.5 align-bottom text-[13px] font-semibold text-ink2', c.numero ? 'text-right' : 'text-left')}>
                  {c.orden ? (
                    <button type="button" onClick={() => setOrden({ id: c.id, desc: activa ? !orden?.desc : !!c.numero })} className={cn('inline-flex min-h-11 items-center gap-1 rounded whitespace-nowrap hover:text-ink focus-visible:outline-3 focus-visible:outline-fo', activa && 'text-ink')}>
                      {c.titulo}
                      {activa && <span aria-hidden>{orden?.desc ? '↓' : '↑'}</span>}
                    </button>
                  ) : (
                    <span className="block py-2.5 whitespace-nowrap">{c.titulo}</span>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {puestas.map((f) => (
            <tr key={clave(f)} className="hover:bg-sf2">
              {columnas.map((c) => (
                <td key={c.id} className={cn('border-b border-ln px-2.5 py-2', c.numero ? 'text-right whitespace-nowrap' : 'text-left')}>{c.celda(f)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

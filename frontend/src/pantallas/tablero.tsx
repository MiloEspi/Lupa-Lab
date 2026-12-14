/**
 * Tablero de Supervisión (S14): cómo viene el laboratorio. Todo sale de `/api/vistas/tablero`; la
 * pantalla solo dibuja. Lo que ya está pasado de la capacidad se marca con ▲ y con color: nunca
 * solo con color. El gráfico tiene su tabla equivalente para quien no lo lee bien.
 */
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useState, type ReactNode } from 'react'
import { api, pedir, type Esquemas } from '../api/cliente'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { Kpi } from '../components/ui/kpi'
import { Segmented } from '../components/ui/segmented'
import { momento, despachoTexto, fechaCorta, fechaLocal, haceCuanto, NOMBRE_ROL } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { colorArea, colorTipo } from './indicadores/datos'

type Tablero = Esquemas['Tablero']
type Periodo = Tablero['periodo']
type Dia = Esquemas['Dia']

const PERIODOS: { id: Periodo; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'semana', label: 'Semana' },
  { id: 'mes', label: 'Mes' },
]
const ENTREGAS: Record<Periodo, string> = { hoy: 'Entregas de hoy', semana: 'Entregas de la semana', mes: 'Entregas del mes' }

/** Horas a algo que se lee rápido: "40 min", "6 h", "1,8 días". */
function demora(horas: number | null | undefined) {
  if (horas == null) return '—'
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`
  if (horas < 48) return `${Math.round(horas)} h`
  return `${(horas / 24).toFixed(1).replace('.', ',')} días`
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

const TIPO: Record<Esquemas['ParaAtender']['tipo'], { texto: string; tono: 'problema' | 'atencion' }> = {
  urgente: { texto: 'Urgente', tono: 'problema' },
  atrasado: { texto: 'Atrasado', tono: 'problema' },
  demorada: { texto: 'Demorada', tono: 'problema' },
  no_llega: { texto: 'No llega', tono: 'atencion' },
  sin_leer: { texto: 'Sin leer', tono: 'atencion' },
  espera: { texto: 'Esperando', tono: 'problema' },
  problema: { texto: 'Problema', tono: 'atencion' },
}

function Seccion({ titulo, nota, children, className }: { titulo: string; nota?: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 p-5', className)} aria-label={titulo}>
      <div className="grid gap-1">
        <h2 className="m-0 text-[20px] leading-tight font-semibold tracking-tight">{titulo}</h2>
        {nota && <span className="text-[14.5px] leading-snug text-ink2">{nota}</span>}
      </div>
      {children}
    </Card>
  )
}

// --- Trabajos por día contra la capacidad ------------------------------------------------

/** Los días hábiles siempre; los fines de semana solo si alguien prometió algo para esos días. */
const visibles = (dias: Dia[]) => dias.filter((d) => d.habil || d.trabajos > 0)

/** El día en dos renglones, "lun" y "14/12"; en el celular, "L" y "14". */
function EtiquetaDia({ d }: { d: Dia }) {
  const fecha = fechaLocal(d.fecha)
  const semana = fecha.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '')
  return (
    <span className={cn('grid min-w-0 flex-1 rounded-[8px] py-1 text-center text-[13px] leading-tight', d.hoy ? 'bg-ink font-bold text-sf' : 'text-ink2')}>
      <span className="font-semibold">{d.hoy ? 'hoy' : <><span className="uppercase sm:hidden">{semana[0]}</span><span className="max-sm:hidden">{semana}</span></>}</span>
      <span>{fecha.getDate()}<span className="max-sm:hidden">/{fecha.getMonth() + 1}</span></span>
    </span>
  )
}

function estadoDia(d: Dia, capacidad: number) {
  if (d.trabajos > capacidad) return 'Por encima de la capacidad'
  return 'Dentro de la capacidad'
}

/** Cada columna es un día y cada color, un tipo de trabajo. Los días que vienen van más claros. */
function Barras({ dias, capacidad }: { dias: Dia[]; capacidad: number }) {
  const tope = Math.max(capacidad * 1.2, ...dias.map((d) => d.trabajos * 1.08))
  const alto = (n: number) => `${(n / tope) * 100}%`
  const tipos = [...new Map(dias.flatMap((d) => d.familias).map((f) => [f.nombre, colorTipo(f.color)]))]
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[14px] text-ink2">
        {tipos.map(([nombre, color]) => (
          <span key={nombre} className="inline-flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[3px]" style={{ background: color }} />{nombre}</span>
        ))}
      </div>
      <div className="relative flex h-[250px] items-end gap-0.5 sm:gap-1 sm:h-[350px] border-b border-ink3" role="list" aria-label="Trabajos prometidos por día">
        {dias.map((d) => {
          const sobre = d.trabajos > capacidad
          const etiqueta = `${fechaCorta(d.fecha)}: ${plural(d.trabajos, 'trabajo', 'trabajos')}, ${estadoDia(d, capacidad).toLowerCase()}. ${d.familias.map((f) => `${f.nombre}: ${f.trabajos}`).join(', ')}`
          return (
            <div key={d.fecha} role="listitem" tabIndex={0} aria-label={etiqueta} title={etiqueta} className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-t focus-visible:outline-3 focus-visible:outline-fo">
              <span className={cn('relative z-10 mb-1 rounded bg-sf text-[12px] font-semibold whitespace-nowrap sm:px-1 sm:text-[14px]', sobre ? 'text-wa' : 'text-ink')}>
                {sobre && '▲'}
                {d.trabajos}
              </span>
              <span aria-hidden className={cn('flex w-[78%] max-w-[38px] flex-col-reverse gap-0.5 overflow-hidden rounded-t-[6px]', d.futuro && 'opacity-55')} style={{ height: alto(d.trabajos) }}>
                {d.familias.map((f) => <i key={f.nombre} className="block min-h-0.5" style={{ flex: `${f.trabajos} 1 0`, background: colorTipo(f.color) }} />)}
              </span>
            </div>
          )
        })}
        <span aria-hidden className="pointer-events-none absolute right-0 left-0 border-t-2 border-dashed border-ink2" style={{ bottom: alto(capacidad) }} />
      </div>
      <div className="flex gap-0.5 sm:gap-1" aria-hidden>
        {dias.map((d) => <EtiquetaDia key={d.fecha} d={d} />)}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-[14px] text-ink2">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-5 border-t-2 border-dashed border-ink2" />Capacidad de un día: unos {capacidad} trabajos</span>
        <span><strong className="text-wa">▲</strong> Día por encima de la capacidad</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[3px] bg-ink3 opacity-55" />Más claro: días que vienen</span>
      </div>
    </div>
  )
}

function TablaDias({ dias, capacidad }: { dias: Dia[]; capacidad: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[14px]">
        <thead>
          <tr className="text-left">
            <th scope="col" className="border-b border-ln p-2">Día</th>
            <th scope="col" className="border-b border-ln p-2 text-right">Trabajos</th>
            <th scope="col" className="border-b border-ln p-2">De qué tipo</th>
            <th scope="col" className="border-b border-ln p-2">Estado</th>
          </tr>
        </thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d.fecha}>
              <td className="border-b border-ln px-2 py-1.5">{d.hoy ? `hoy, ${fechaCorta(d.fecha)}` : fechaCorta(d.fecha)}</td>
              <td className="border-b border-ln px-2 py-1.5 text-right">{d.trabajos}</td>
              <td className="border-b border-ln px-2 py-1.5 text-ink2">{d.familias.map((f) => `${f.nombre}: ${f.trabajos}`).join(', ')}</td>
              <td className="border-b border-ln px-2 py-1.5 text-ink2">{estadoDia(d, capacidad)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TrabajosPorDia({ t }: { t: Tablero }) {
  const [modo, setModo] = useState<'grafico' | 'tabla'>('grafico')
  const dias = visibles(t.dias)
  const pasados = dias.filter((d) => !d.futuro && d.habil)
  const sobre = pasados.filter((d) => d.trabajos > t.capacidad).length
  return (
    <Seccion titulo="Trabajos prometidos para cada día" nota="Cada columna es un día y cada color, un tipo de trabajo." className="flex-[999_1_540px]">
      <Segmented<'grafico' | 'tabla'>
        label="Ver como"
        compacto
        value={modo}
        onChange={setModo}
        options={[
          { id: 'grafico', label: 'Gráfico' },
          { id: 'tabla', label: 'Tabla' },
        ]}
        className="justify-self-start"
      />
      {modo === 'grafico' ? <Barras dias={dias} capacidad={t.capacidad} /> : <TablaDias dias={dias} capacidad={t.capacidad} />}
      <p className="m-0 text-[15px] text-ink2">
        {pasados.length === 0
          ? 'Todavía no hay días para comparar con la capacidad.'
          : `${sobre} de los últimos ${plural(pasados.length, 'día hábil', 'días hábiles')} ${sobre === 1 ? 'pasó' : 'pasaron'} la capacidad.`}
      </p>
    </Seccion>
  )
}

// --- Por etapa ---------------------------------------------------------------------------

function PorEtapa({ etapas }: { etapas: Esquemas['EtapaDelTablero'][] }) {
  const tope = Math.max(1, ...etapas.map((e) => e.casos))
  // Solo vale la pena decirlo cuando la demora ya se nota (una hora o más).
  const mas = etapas.filter((e) => e.horas != null && e.horas >= 1).sort((a, b) => b.horas! - a.horas!)[0]
  return (
    <Seccion titulo="En qué etapa está cada caso" nota="Cuántos casos hay y hace cuánto están ahí, en promedio. El color es el área." className="flex-[1_1_390px]">
      {etapas.length === 0 ? (
        <p className="m-0 text-ink3">No hay casos abiertos.</p>
      ) : (
        <div className="grid gap-2.5">
          <div aria-hidden className="grid grid-cols-[minmax(0,1fr)_44px_64px] gap-2.5 border-b border-ln pb-1.5 text-[13.5px] font-semibold text-ink2">
            <span>Etapa</span><span className="text-right">Casos</span><span className="text-right">Hace</span>
          </div>
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {etapas.map((e) => (
              <li key={e.nombre} className="grid grid-cols-[minmax(0,1fr)_44px_64px] items-center gap-x-2.5 text-[15px]">
                <span className="grid gap-1">
                  <span className="leading-tight font-medium">{e.nombre}</span>
                  <span aria-hidden className="h-2 overflow-hidden rounded-full bg-bg2">
                    <span className="block h-full rounded-full" style={{ width: `${Math.round((e.casos / tope) * 100)}%`, background: colorArea(e.rol) }} />
                  </span>
                </span>
                <span className="text-right text-[17px] font-bold">{e.casos}</span>
                <span className={cn('text-right text-[14px] whitespace-nowrap', e.espera ? 'font-bold text-wa' : 'text-ink2')}>{demora(e.horas)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5 text-[14px] text-ink2">
            {Object.entries(NOMBRE_ROL).filter(([rol]) => etapas.some((e) => e.rol === rol)).map(([rol, nombre]) => (
              <span key={rol} className="inline-flex items-center gap-1.5"><span aria-hidden className="size-3 rounded-[3px]" style={{ background: colorArea(rol) }} />{nombre}</span>
            ))}
          </div>
        </div>
      )}
      {mas && <p className="m-0 text-[14.5px] text-ink2">Donde hace más que están: “{mas.nombre}”, {demora(mas.horas)}.</p>}
    </Seccion>
  )
}

// --- Piezas demoradas -------------------------------------------------------------------

/** Etapas en curso que pasaron su vencimiento: avisan antes que "atrasado" (que mira solo la
 * fecha prometida del caso). Dice dónde está, quién la tiene y para cuándo era. */
function Demoradas({ d }: { d: Tablero['demoradas'] }) {
  return (
    <Seccion
      titulo="Piezas demoradas"
      nota={`Etapas que pasaron su fecha.${d.vencen_hoy ? ` ${plural(d.vencen_hoy, 'más vence', 'más vencen')} hoy.` : ''}`}
      className="flex-[1_1_380px]"
    >
      {d.casos.length === 0 ? (
        <p className="m-0 text-ink3">Ninguna: todas las etapas en curso están dentro de su plazo.</p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {d.casos.map((f) => (
            <li key={`${f.caso}-${f.etapa}`}>
              <Link to={`/casos/${f.caso}`} className="grid min-h-[56px] grid-cols-[1fr_auto] items-center gap-3 rounded-[12px] border border-ln bg-sf2 px-3.5 py-2.5 text-ink no-underline hover:bg-sf">
                <span className="grid min-w-0 leading-snug">
                  <strong className="font-semibold">
                    {f.codigo} · {f.etapa}
                  </strong>
                  <span className="truncate text-[14px] text-ink2">
                    {f.item} {f.pieza},{' '}
                    {f.compromiso ? `${f.compromiso_por ?? 'quien la tiene'} la termina ${momento(f.compromiso)}` : f.quien ? `la tiene ${f.quien}` : `en la fila de ${NOMBRE_ROL[f.rol] ?? f.rol}`}
                    {f.bloqueo && ' · frenada'}
                  </span>
                  <span className="text-[13px] text-ink3">Despacho {despachoTexto(f.fecha_prometida, f.hora_despacho)}</span>
                </span>
                <span className="grid justify-items-end text-[13px] leading-snug">
                  <strong className="font-semibold text-ba">venció {haceCuanto(f.horas)}</strong>
                  <span className="text-ink3">era {momento(f.vence)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  )
}

// --- Para atender, carga y piloto --------------------------------------------------------

function ParaAtender({ filas }: { filas: Esquemas['ParaAtender'][] }) {
  return (
    <Seccion titulo="Para atender ahora" nota="Urgentes, atrasados, cambios sin leer y problemas." className="flex-[1_1_380px]">
      {filas.length === 0 ? (
        <p className="m-0 text-ink3">Nada para atender: no hay urgentes, atrasados, cambios sin leer ni problemas.</p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {filas.map((f) => {
            const { texto, tono } = TIPO[f.tipo]
            // "No llega" todavía no venció: sus horas son lo que falta para el vencimiento.
            const cuanto = f.dias
              ? plural(f.dias, 'día', 'días')
              : f.horas != null && f.horas >= 1
                ? f.tipo === 'no_llega'
                  ? `vence en ${demora(f.horas)}`
                  : f.tipo === 'urgente'
                    ? `marcado hace ${demora(f.horas)}`
                    : `hace ${demora(f.horas)}`
                : ''
            return (
              <li key={f.caso}>
                <Link to={`/casos/${f.caso}`} className="grid min-h-[56px] grid-cols-[auto_1fr] items-center gap-3 rounded-[12px] border border-ln bg-sf2 px-3.5 py-2.5 text-ink no-underline hover:bg-sf">
                  <Badge tone={tono}>{texto}</Badge>
                  <span className="grid min-w-0 leading-snug">
                    <strong className="font-semibold">
                      {f.codigo}
                      {cuanto && `, ${cuanto}`}
                    </strong>
                    <span className="truncate text-[14px] text-ink2">{f.detalle}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Seccion>
  )
}

function CargaPorRol({ roles, gente }: { roles: Esquemas['RolDelTablero'][]; gente: Esquemas['PersonaDelTablero'][] }) {
  const tope = Math.max(1, ...roles.map((r) => r.en_fila + r.en_mano))
  return (
    <Seccion titulo="Cuánto trabajo tiene cada área" nota="Lleno: alguien lo está haciendo. Claro: espera en la fila." className="flex-[1_1_360px]">
      <div className="grid gap-2.5">
        {roles.map((r) => {
          const total = r.en_fila + r.en_mano
          return (
            <div key={r.rol} className="grid grid-cols-[minmax(0,1fr)_40px_110px] items-center gap-2.5 border-t border-ln pt-2 first:border-t-0 first:pt-0">
              <span className="grid leading-snug">
                <strong className="font-semibold">{r.nombre}</strong>
                <span className="text-[13px] text-ink3">{plural(r.personas, 'persona', 'personas')}</span>
              </span>
              <span className="text-right">{total}</span>
              <span aria-hidden className="flex h-2.5 overflow-hidden rounded-r bg-bg2">
                <span className="h-full" style={{ width: `${Math.round((r.en_mano / tope) * 100)}%`, background: colorArea(r.rol) }} />
                <span className="h-full opacity-40" style={{ width: `${Math.round((r.en_fila / tope) * 100)}%`, background: colorArea(r.rol) }} />
              </span>
              <span className="sr-only">
                {r.en_mano} en mano y {r.en_fila} en fila
              </span>
            </div>
          )
        })}
      </div>
      {gente.some((p) => p.en_mano > 0) && (
        <p className="m-0 text-[14px] text-ink3">
          En la mano ahora: {gente.filter((p) => p.en_mano > 0).map((p) => `${p.nombre} (${p.en_mano})`).join(', ')}.
        </p>
      )}
    </Seccion>
  )
}

function Piloto({ p }: { p: Tablero['piloto'] }) {
  const ent = p.entregas_a_tiempo
  const datos: [string, string][] = [
    ['Casos en el sistema', p.casos ? String(p.casos) : 'sin datos'],
    ['Tiempo de carga', p.segundos_carga != null ? `${Math.floor(p.segundos_carga / 60)}:${String(p.segundos_carga % 60).padStart(2, '0')} min` : 'sin datos'],
    ['Cambios perdidos', p.cambios_perdidos != null ? String(p.cambios_perdidos) : 'sin datos'],
    ['Entregas a tiempo', ent.entregados ? `${Math.round((ent.a_tiempo / ent.entregados) * 100)} %` : 'sin datos'],
  ]
  return (
    <Seccion titulo="Cómo va el piloto de coronas" nota="Se mide desde el arranque." className="flex-[1_1_300px]">
      <dl className="m-0 grid grid-cols-2 gap-2.5">
        {datos.map(([rotulo, valor]) => (
          <div key={rotulo} className="grid gap-0.5 rounded-[12px] border border-ln bg-sf2 p-3">
            <dt className="text-[13px] text-ink2">{rotulo}</dt>
            <dd className="m-0 text-[24px] font-light">{valor}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-[14px] text-ink2">Meta: todas las coronas por el sistema dos semanas seguidas.</p>
    </Seccion>
  )
}

// --- Pantalla ----------------------------------------------------------------------------

/** `marco` envuelve la cabecera: el tablero le pone las solapas arriba. */
export function TableroPantalla({ marco = (cabecera) => cabecera }: { marco?: (cabecera: ReactNode) => ReactNode }) {
  const [periodo, setPeriodo] = useState<Periodo>('hoy')
  const q = useQuery({
    queryKey: ['tablero', periodo],
    queryFn: () => pedir(api.GET('/api/vistas/tablero', { params: { query: { periodo } } })),
    refetchInterval: 120_000,
  })
  const t = q.data
  // La carga de "mañana" es el próximo día hábil con lugar en el calendario, no el día siguiente a secas.
  const proximo = t?.dias.find((d) => d.futuro && d.habil)

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4.5">
      {marco(
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <h1 className="m-0">
            <span className="cod cod-holo titulo-tablero">Cómo viene hoy</span>
            <span className="mt-1 block font-sans text-[18px] leading-snug font-medium tracking-normal text-ink">Qué hay en el laboratorio, dónde está y qué hay que atender.</span>
            <span className="mt-1.5 block font-sans text-[15px] font-normal tracking-normal text-ink2">{t ? fechaLocal(t.hoy).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Cargando…'}</span>
          </h1>
          <Segmented<Periodo> label="Período" value={periodo} onChange={setPeriodo} options={PERIODOS} />
        </header>,
      )}

      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!t && !q.error && <p className="m-0 text-ink3">Cargando el tablero…</p>}

      {t && (
        <>
          <section aria-label="Indicadores" className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
            <Kpi label="Casos en curso" valor={t.en_curso} hint="abiertos en el laboratorio" />
            <Kpi label={ENTREGAS[periodo]} valor={t.entregas.entregados} de={t.entregas.prometidos || undefined} hint={t.entregas.prometidos ? undefined : 'no había nada prometido'} />
            <Kpi
              label="Casos atrasados"
              valor={t.atrasados.total}
              hint={
                t.atrasados.total
                  ? [t.atrasados.en_produccion && `${t.atrasados.en_produccion} en producción`, t.atrasados.en_espera && `${t.atrasados.en_espera} esperando odontólogo`, t.atrasados.pausados && `${t.atrasados.pausados} en pausa`].filter(Boolean).join(', ')
                  : 'ninguno'
              }
            />
            <Kpi label="Piezas demoradas" valor={t.demoradas.total} hint={t.demoradas.vencen_hoy ? `${t.demoradas.vencen_hoy} más vencen hoy` : 'ninguna más vence hoy'} />
            <Kpi
              label="Cambios sin leer"
              valor={t.cambios_sin_leer.total}
              hint={t.cambios_sin_leer.casos[0] ? `${t.cambios_sin_leer.casos[0].codigo}, hace ${demora(t.cambios_sin_leer.casos[0].horas)}` : 'ninguno'}
            />
            {proximo && <Kpi label={`Para el ${fechaCorta(proximo.fecha)}`} valor={proximo.trabajos} de={t.capacidad} hint="prometidos, de lo que entra en un día" />}
          </section>

          <div className="flex flex-wrap items-stretch gap-4.5">
            <TrabajosPorDia t={t} />
            <PorEtapa etapas={t.etapas} />
          </div>
          <div className="flex flex-wrap items-stretch gap-4.5">
            <ParaAtender filas={t.para_atender} />
            <Demoradas d={t.demoradas} />
          </div>
          <div className="flex flex-wrap items-stretch gap-4.5">
            <CargaPorRol roles={t.roles} gente={t.gente} />
            <Piloto p={t.piloto} />
          </div>
        </>
      )}
    </div>
  )
}

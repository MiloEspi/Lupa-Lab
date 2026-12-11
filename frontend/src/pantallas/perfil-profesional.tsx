/**
 * Perfil del odontólogo (charla con Ocludent, 06/12/2026): cuánto pide y qué, cómo le fue a sus
 * pedidos, si cancela, si cambia la ficha o hay que pedirle cosas. Sirve para decidir cuánta
 * prioridad darle y para que quien revisa o diseña sepa para quién trabaja.
 * Lo que el sistema todavía no guarda (cuánto pagó, impagos) dice "sin datos": vive en el ERP del
 * laboratorio y se suma cuando se conecte. Los reclamos, la prioridad y la nota interna sí se
 * registran acá (S14e).
 */
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { EditarInterno, MarcaPrioridad } from '../components/Odontologo'
import { Badge } from '../components/ui/badge'
import { Card } from '../components/ui/card'
import { Kpi } from '../components/ui/kpi'
import { fechaCorta } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Perfil = Esquemas['Perfil']

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const ESTADO: Record<string, { texto: string; tono: 'neutral' | 'ok' | 'problema' }> = {
  abierto: { texto: 'En curso', tono: 'neutral' },
  entregado: { texto: 'Entregado', tono: 'ok' },
  cancelado: { texto: 'Cancelado', tono: 'problema' },
}

const porcentaje = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : 'sin datos')

function Seccion({ titulo, nota, children, className }: { titulo: string; nota?: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn('grid content-start gap-3 p-5', className)} aria-label={titulo}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[18px] font-semibold">{titulo}</h2>
        {nota && <span className="text-[13px] text-ink3">{nota}</span>}
      </div>
      {children}
    </Card>
  )
}

/** Barras por mes, con la tabla equivalente para lectores de pantalla. */
function PorMes({ meses }: { meses: Perfil['por_mes'] }) {
  const tope = Math.max(1, ...meses.map((m) => m.casos))
  return (
    <Seccion titulo="Pedidos por mes" nota="últimos 12 meses" className="flex-[2_1_420px]">
      <div aria-hidden className="flex h-[150px] items-end gap-1.5 border-b border-ink3">
        {meses.map((m) => (
          <div key={m.mes} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            {m.casos > 0 && <span className="text-[12px] font-semibold">{m.casos}</span>}
            <span className="w-full rounded-t bg-ac" style={{ height: `${(m.casos / tope) * 100}%` }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="flex gap-1.5">
        {meses.map((m) => (
          <span key={m.mes} className="flex-1 text-center text-[11px] text-ink3">
            {MES[Number(m.mes.slice(5)) - 1]}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Pedidos por mes</caption>
        <tbody>
          {meses.map((m) => (
            <tr key={m.mes}>
              <th scope="row">{m.mes}</th>
              <td>{m.casos}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Seccion>
  )
}

function PorTipo({ tipos }: { tipos: Perfil['por_tipo'] }) {
  const tope = Math.max(1, ...tipos.map((t) => t.trabajos))
  return (
    <Seccion titulo="Qué pide" nota="trabajos" className="flex-[1_1_320px]">
      {tipos.length === 0 ? (
        <p className="m-0 text-ink3">Todavía no pidió nada.</p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {tipos.map((t) => (
            <li key={t.item} className="grid grid-cols-[minmax(0,1fr)_minmax(60px,120px)_32px] items-center gap-2.5 text-[14px]">
              <span className="grid min-w-0 leading-tight">
                <span className="truncate font-medium">{t.item}</span>
                <span className="truncate text-[12px] text-ink3">{t.familia}</span>
              </span>
              <span aria-hidden className="h-2.5 overflow-hidden rounded-r bg-bg2">
                <span className="block h-full rounded-r" style={{ width: `${(t.trabajos / tope) * 100}%`, background: t.color }} />
              </span>
              <span className="text-right font-semibold">{t.trabajos}</span>
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  )
}

function Atencion({ p }: { p: Perfil }) {
  const filas: [string, string, boolean][] = [
    ['Casos con cambios de ficha', `${p.cambios.casos} de ${p.casos.total}${p.cambios.total > p.cambios.casos ? ` (${p.cambios.total} cambios)` : ''}`, p.cambios.casos > 0],
    ['Cambios que obligaron a rehacer', String(p.rehechos), p.rehechos > 0],
    ['Veces que Revisión le pidió algo', String(p.pedidos_de_revision), p.pedidos_de_revision > 0],
    ['Cancelados', String(p.casos.cancelados), p.casos.cancelados > 0],
    ['Pedidos sin pagar o sin retirar', p.impagos == null ? 'sin datos' : String(p.impagos), !!p.impagos],
    ['Reclamos después de entregar', `${p.reclamos.total}${p.reclamos.rehechos ? ` (${p.reclamos.rehechos} rehechos)` : ''}`, p.reclamos.total > 0],
  ]
  return (
    <Seccion titulo="Para tener en cuenta" className="flex-[1_1_320px]">
      <dl className="m-0 grid gap-0">
        {filas.map(([rotulo, valor, marca]) => (
          <div key={rotulo} className="flex items-baseline justify-between gap-3 border-t border-ln py-2 first:border-t-0">
            <dt className="text-[14px] text-ink2">{rotulo}</dt>
            <dd className={cn('m-0 text-[15px] font-semibold', marca ? 'text-wa' : valor === 'sin datos' ? 'font-normal text-ink3' : 'text-ink')}>{valor}</dd>
          </div>
        ))}
      </dl>
      {p.cancelados.length > 0 && (
        <div className="grid gap-1.5">
          <h3 className="m-0 text-[14px] font-semibold">Últimos cancelados</h3>
          <ul className="m-0 grid list-none gap-1 p-0 text-[14px]">
            {p.cancelados.map((c) => (
              <li key={c.caso}>
                <Link to={`/casos/${c.caso}`} className="font-medium">
                  {c.codigo}
                </Link>{' '}
                <span className="text-ink3">· {fechaCorta(c.fecha_ingreso)}</span> <span className="text-ink2">· {c.motivo || 'sin motivo'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {p.reclamos.recientes.length > 0 && (
        <div className="grid gap-1.5">
          <h3 className="m-0 text-[14px] font-semibold">Últimos reclamos</h3>
          {p.reclamos.por_motivo.length > 1 && (
            <p className="m-0 text-[13.5px] text-ink2">{p.reclamos.por_motivo.map((m) => `${m.motivo}: ${m.cantidad}`).join(' · ')}</p>
          )}
          <ul className="m-0 grid list-none gap-1 p-0 text-[14px]">
            {p.reclamos.recientes.map((r) => (
              <li key={`${r.caso}-${r.fecha}`}>
                <Link to={`/casos/${r.caso}`} className="font-medium">
                  {r.codigo}
                </Link>{' '}
                <span className="text-ink2">
                  · {r.motivo}
                  {r.detalle ? `: ${r.detalle}` : ''}
                  {r.rehecho ? ` · se rehizo en ${r.rehecho}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="m-0 text-[13px] text-ink3">Lo que pagó y lo que debe viven en el ERP del laboratorio: aparecen acá cuando se conecte.</p>
    </Seccion>
  )
}

function Recientes({ casos }: { casos: Perfil['recientes'] }) {
  return (
    <Seccion titulo="Últimos pedidos" className="flex-[1_1_420px]">
      {casos.length === 0 ? (
        <p className="m-0 text-ink3">Sin pedidos todavía.</p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {casos.map((c) => {
            const e = ESTADO[c.estado] ?? ESTADO.abierto
            return (
              <li key={c.caso}>
                <Link to={`/casos/${c.caso}`} className="grid min-h-[48px] grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[12px] border border-ln bg-sf2 px-3 py-2 text-ink no-underline hover:bg-sf">
                  <strong className="font-semibold">{c.codigo}</strong>
                  <span className="truncate text-[14px] text-ink2">
                    {c.item}
                    {c.etapa && c.estado === 'abierto' ? ` · en ${c.etapa}` : ''} · {fechaCorta(c.fecha_ingreso)}
                  </span>
                  <Badge tone={e.tono}>{e.texto}</Badge>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Seccion>
  )
}

export function PerfilProfesional() {
  const { id = '' } = useParams()
  const q = useQuery({
    queryKey: ['perfil-profesional', id],
    queryFn: () => pedir(api.GET('/api/profesionales/{id}/perfil', { params: { path: { id } } })),
  })
  const p = q.data

  return (
    <div className="grid gap-4.5">
      <Link to="/clientes" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-[14px] font-medium text-acT">
        <ArrowLeft aria-hidden className="size-4" /> Clientes
      </Link>
      {q.error && <Aviso>{q.error.message}</Aviso>}
      {!p && !q.error && <p className="m-0 text-ink3">Cargando el perfil…</p>}
      {p && (
        <>
          <header>
            <span className="font-mono text-[11px] tracking-[0.12em] text-ink3 uppercase">Perfil del odontólogo</span>
            <h1 className="m-0 flex flex-wrap items-center gap-3 text-[30px] leading-tight font-semibold tracking-tight">
              {p.profesional.nombre}
              <MarcaPrioridad nivel={p.prioridad.nivel} motivo={p.prioridad.motivo} className="text-[14px]" />
            </h1>
            <p className="m-0 text-ink3">
              {p.profesional.matricula && `Matrícula ${p.profesional.matricula} · `}
              {p.primer_pedido ? `Pide desde el ${fechaCorta(p.primer_pedido)}, el último el ${fechaCorta(p.ultimo_pedido)}.` : 'Todavía no hizo pedidos.'}
            </p>
          </header>
          <section aria-label="Indicadores" className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
            <Kpi label="Casos" valor={p.casos.total} hint={`${p.casos.abiertos} en curso`} />
            <Kpi label="Entregados" valor={p.casos.entregados} hint={`${porcentaje(p.entregas_a_tiempo.a_tiempo, p.entregas_a_tiempo.entregados)} a tiempo`} />
            <Kpi label="Cancelados" valor={p.casos.cancelados} hint={p.casos.total ? porcentaje(p.casos.cancelados, p.casos.total) : undefined} />
            <Kpi label="Facturado" valor={p.facturado == null ? 'sin datos' : `$ ${p.facturado.toLocaleString('es-AR')}`} hint="viene del ERP" />
          </section>
          <div className="flex flex-wrap items-stretch gap-4.5">
            <PorMes meses={p.por_mes} />
            <PorTipo tipos={p.por_tipo} />
          </div>
          <div className="flex flex-wrap items-stretch gap-4.5">
            <Atencion p={p} />
            <Recientes casos={p.recientes} />
          </div>
          <EditarInterno profesional={p.profesional.id} />
        </>
      )}
    </div>
  )
}

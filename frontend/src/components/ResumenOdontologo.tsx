/**
 * Para quién es el trabajo, en una línea: antes de revisar o diseñar, quien lo hace ve cuánto pide
 * este odontólogo, si cancela o cambia la ficha seguido y si hay que pedirle cosas. El detalle está
 * en su perfil (`/profesionales/:id`). Sale de `/api/profesionales/{id}/perfil`.
 */
import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { api, pedir } from '../api/cliente'
import { cn } from '../lib/utils'
import { MarcaPrioridad } from './Odontologo'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function ResumenOdontologo({ profesional, className }: { profesional: string; className?: string }) {
  const q = useQuery({
    queryKey: ['perfil-profesional', profesional],
    queryFn: () => pedir(api.GET('/api/profesionales/{id}/perfil', { params: { path: { id: profesional } } })),
    staleTime: 5 * 60_000,
  })
  const p = q.data
  if (!p) return null
  const total = p.casos.total
  const atencion = [
    p.casos.cancelados > 0 && plural(p.casos.cancelados, 'cancelado', 'cancelados'),
    p.cambios.casos > 0 && `cambió la ficha en ${p.cambios.casos} de ${total}`,
    p.pedidos_de_revision > 0 && `${plural(p.pedidos_de_revision, 'vez', 'veces')} hubo que pedirle algo`,
    p.reclamos.total > 0 && plural(p.reclamos.total, 'reclamo', 'reclamos'),
  ].filter(Boolean) as string[]
  const ent = p.entregas_a_tiempo

  return (
    <section aria-label={`Perfil de ${p.profesional.nombre}`} className={cn('flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[14px] border border-ln bg-sf px-4 py-2.5 text-[14px]', className)}>
      <strong className="font-semibold">Para {p.profesional.nombre}</strong>
      <MarcaPrioridad nivel={p.prioridad.nivel} motivo={p.prioridad.motivo} />
      <span className="text-ink2">{total <= 1 ? 'Primer pedido' : `${total} casos desde ${p.primer_pedido ? new Date(p.primer_pedido).getFullYear() : '—'}`}</span>
      {p.por_tipo[0] && total > 1 && <span className="text-ink2">Pide sobre todo {p.por_tipo[0].item.toLowerCase()}</span>}
      {ent.entregados > 0 && <span className="text-ink2">{Math.round((ent.a_tiempo / ent.entregados) * 100)} % entregado a tiempo</span>}
      {atencion.length > 0 && <span className="font-medium text-wa">{atencion.join(' · ')}</span>}
      {/* La nota interna del equipo (S14e): lo que hay que saber antes de revisar o diseñar. */}
      {p.nota_interna.texto && (
        <span className="basis-full text-ink">
          <strong className="font-semibold">Nota del equipo:</strong> {p.nota_interna.texto}
        </span>
      )}
      <Link to={`/profesionales/${p.profesional.id}`} className="ml-auto inline-flex min-h-11 items-center gap-1 font-medium text-acT">
        Ver perfil <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  )
}

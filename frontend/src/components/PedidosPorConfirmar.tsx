/** En Casos: los pedidos de odontólogos que esperan a Recepción, y la entrada a la demo del formulario. */
import { useQuery } from '@tanstack/react-query'
import { Smartphone } from 'lucide-react'
import { Link } from 'react-router'
import { api, pedir } from '../api/cliente'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Avatar } from './ui/avatar-foto'
import { Card } from './ui/card'

export function PedidosPorConfirmar() {
  const { data: yo } = useYo()
  const casos = useQuery({
    queryKey: ['casos', 'por-confirmar'],
    queryFn: () => pedir(api.GET('/api/casos', { params: { query: { estado: 'abierto', limit: 500 } } })),
    enabled: puede(yo, 'crear_caso'),
  })
  if (!puede(yo, 'crear_caso')) return null
  const lista = (casos.data?.results ?? []).filter((c) => c.por_confirmar)

  return (
    <Card className={cn('mb-4 flex flex-wrap items-center gap-3 p-3.5', !lista.length && 'max-sm:hidden')} role="region" aria-label="Pedidos de odontólogos">
      <span aria-hidden className="disco tono-azul">
        <Smartphone className="size-5" />
      </span>
      <span className="text-[15px] font-semibold">{lista.length ? `Por confirmar: ${lista.length}` : 'Sin pedidos por confirmar'}</span>
      {lista.map((c) => (
        <Link key={c.id} to={`/casos/${c.id}`} className="chip flex min-h-11 items-center gap-2 rounded-[14px] px-2.5 text-[14px] no-underline">
          <Avatar ini={c.profesional.nombre.split(' ').map((x) => x[0]).slice(0, 2).join('')} className="size-8 text-[13px]" />
          {c.codigo} · {c.profesional.nombre}
        </Link>
      ))}
      <Link to="/portal" className="ml-auto flex min-h-11 items-center text-[14px] font-semibold text-acT">
        Formulario del odontólogo (demo)
      </Link>
    </Card>
  )
}

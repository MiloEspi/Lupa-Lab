/**
 * Entrada: lo que alguien del equipo te dejó para que veas. Por ahora son las menciones con "@" en la
 * conversación de un caso. Los no leídos van arriba; al abrir el caso quedan leídos solos.
 */
import { AtSign, CheckCheck, Inbox } from 'lucide-react'
import { Link } from 'react-router'
import { Card } from '../components/ui/card'
import { Rotulo } from '../components/ui/flotante'
import { enlaceDeAviso, useAvisos, useLeerAvisos, type AvisoEntrada } from '../lib/avisos'
import { cuando } from '../lib/escaneo'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

export function Entrada() {
  const avisos = useAvisos()
  const leer = useLeerAvisos()
  const lista = avisos.data ?? []
  const noLeidos = lista.filter((a) => !a.leido).length

  return (
    <div className="mx-auto grid w-full max-w-[820px] gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <Rotulo>Entrada · {noLeidos ? `${noLeidos} sin leer` : 'al día'}</Rotulo>
          <h1 className="m-0 text-[30px] leading-tight">Te mencionaron</h1>
        </div>
        {noLeidos > 0 && (
          <button type="button" onClick={() => leer.mutate({})} disabled={leer.isPending} className="boton-tono tono-verde inline-flex border min-h-11 items-center gap-2 rounded-[14px] px-3.5 text-[14px] font-semibold">
            <CheckCheck aria-hidden className="size-4" /> Marcar todo como leído
          </button>
        )}
      </header>
      {avisos.error && <Aviso>{avisos.error.message}</Aviso>}
      {leer.error && <Aviso>{leer.error.message}</Aviso>}
      <Card className="p-2 sm:p-3">
        {avisos.isPending ? (
          <p className="m-0 p-6 text-center text-ink3">Cargando…</p>
        ) : lista.length === 0 ? (
          <div className="grid justify-items-center gap-2 p-8 text-center">
            <span aria-hidden className="disco-vacio">
              <Inbox className="size-4" />
            </span>
            <p className="m-0 max-w-[42ch] text-ink2">Nadie te etiquetó todavía. Cuando alguien escriba "@" con tu nombre en un caso, aparece acá.</p>
          </div>
        ) : (
          <ul className="m-0 grid list-none gap-1 p-0">
            {lista.map((a) => (
              <li key={a.id}>
                <FilaAviso a={a} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function FilaAviso({ a }: { a: AvisoEntrada }) {
  return (
    <Link
      to={enlaceDeAviso(a)}
      className={cn(
        'flex min-h-[64px] items-start gap-3 rounded-[16px] px-3 py-3 text-ink no-underline transition hover:-translate-y-0.5 hover:bg-sf2',
        !a.leido && 'bg-[color-mix(in_srgb,#5A48D0_7%,transparent)]',
      )}
    >
      <span aria-hidden className={cn('tono-violeta', a.leido ? 'disco-vacio' : 'disco')}>
        <AtSign className="size-4" strokeWidth={2.2} />
      </span>
      <span className="grid min-w-0 flex-auto gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 leading-tight">
          <strong className={cn(a.leido ? 'font-medium' : 'font-semibold')}>{a.de}</strong>
          <span className="text-ink2">te mencionó en</span>
          <span className="display font-bold">{a.caso_codigo}</span>
          {a.paciente && <span className="text-[13px] text-ink3">· {a.paciente}</span>}
          {!a.leido && <span className="sr-only">(sin leer)</span>}
        </span>
        <span className="truncate text-[14.5px] text-ink2">{a.texto}</span>
        <span className="text-[12.5px] text-ink3">
          {a.etapa ? `${a.etapa} · ` : ''}
          {cuando(a.creado)}
        </span>
      </span>
      {!a.leido && <span aria-hidden className="mt-2 size-2.5 shrink-0 rounded-full bg-[#5A48D0]" />}
    </Link>
  )
}

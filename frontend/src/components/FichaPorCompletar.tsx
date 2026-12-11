/**
 * "Ficha por completar" (S14e): un caso que entró por el alta rápida tiene lo mínimo. Cuando llega
 * la impresión, Recepción completa acá material, color, iniciales y observaciones. Completar no es un
 * cambio del odontólogo: no frena el caso ni crea una versión nueva de la ficha.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardPen } from 'lucide-react'
import { useState } from 'react'
import { api, pedir } from '../api/cliente'
import { type Caso } from '../lib/casos'
import { puede, useYo } from '../lib/sesion'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'

type Datos = { material: string; color: string; observaciones: string }

export function FichaPorCompletar({ caso }: { caso: Caso }) {
  const { data: yo } = useYo()
  const cliente = useQueryClient()
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: () => pedir(api.GET('/api/catalogo')), enabled: caso.ficha_por_completar })
  const [abierto, setAbierto] = useState(false)
  const [paciente, setPaciente] = useState(caso.paciente)
  const [observaciones, setObservaciones] = useState(caso.observaciones)
  const [trabajos, setTrabajos] = useState<Record<string, Datos>>(() =>
    Object.fromEntries(caso.trabajos.map((t) => [t.id, { material: t.material, color: t.color, observaciones: t.observaciones }])),
  )
  const guardar = useMutation({
    mutationFn: () =>
      pedir(
        api.POST('/api/casos/{id}/completar', {
          params: { path: { id: caso.id } },
          body: { paciente, observaciones, trabajos: Object.entries(trabajos).map(([trabajo, d]) => ({ trabajo, ...d })) },
        }),
      ),
    onSuccess: (actualizado) => {
      cliente.setQueryData(['caso', caso.id], actualizado)
      cliente.invalidateQueries({ queryKey: ['caso', caso.id] })
      cliente.invalidateQueries({ queryKey: ['casos'] })
    },
  })

  if (!caso.ficha_por_completar || caso.estado !== 'abierto') return null
  const puedeCompletar = puede(yo, 'crear_caso')
  const cambiar = (id: string, campo: keyof Datos, valor: string) => setTrabajos((t) => ({ ...t, [id]: { ...t[id], [campo]: valor } }))

  return (
    <section aria-label="Ficha por completar" className="grid gap-3 rounded-[14px] border border-wa/40 bg-waS px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <ClipboardPen aria-hidden className="size-5 text-wa" />
        <p className="m-0 flex-1 text-[14.5px] text-ink">
          <strong className="font-semibold">Ficha por completar.</strong> Entró por el alta rápida
          {caso.llega_impresion ? ': completala cuando llegue la impresión.' : '.'}
        </p>
        {puedeCompletar && !abierto && (
          <Button variant="secondary" onClick={() => setAbierto(true)}>
            Completar la ficha
          </Button>
        )}
      </div>
      {abierto && (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            guardar.mutate()
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
            <label className="grid gap-1.5 text-[14px] font-semibold">
              Paciente
              <input className="campo min-h-11 px-3 text-[15px] font-normal uppercase" maxLength={12} placeholder="Iniciales" value={paciente} onChange={(e) => setPaciente(e.target.value)} />
            </label>
            <label className="grid gap-1.5 text-[14px] font-semibold">
              Observaciones del caso
              <input className="campo min-h-11 px-3 text-[15px] font-normal" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
            </label>
          </div>
          {caso.trabajos.map((t) => {
            const materiales = catalogo.data?.items.find((i) => i.id === t.item)?.materiales ?? []
            const d = trabajos[t.id]
            return (
              <fieldset key={t.id} className="m-0 grid gap-2.5 rounded-[12px] border border-ln bg-sf p-3">
                <legend className="px-1 text-[14px] font-semibold">{t.item_nombre}</legend>
                {materiales.length > 0 && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`Material de ${t.item_nombre}`}>
                    {materiales.map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={d.material === m}
                        onClick={() => cambiar(t.id, 'material', d.material === m ? '' : m)}
                        className={cn('min-h-11 rounded-full border px-4 text-[14px] font-medium', d.material === m ? 'border-acT bg-acS text-acT' : 'border-ln bg-sf2 text-ink')}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
                  <label className="grid gap-1.5 text-[14px] font-semibold">
                    Color
                    <input className="campo min-h-11 px-3 text-[15px] font-normal uppercase" maxLength={4} placeholder="A2" value={d.color} onChange={(e) => cambiar(t.id, 'color', e.target.value)} />
                  </label>
                  <label className="grid gap-1.5 text-[14px] font-semibold">
                    Observaciones del trabajo
                    <input className="campo min-h-11 px-3 text-[15px] font-normal" value={d.observaciones} onChange={(e) => cambiar(t.id, 'observaciones', e.target.value)} />
                  </label>
                </div>
              </fieldset>
            )
          })}
          {guardar.error && <Aviso>{guardar.error.message}</Aviso>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={guardar.isPending}>
              {guardar.isPending ? 'Guardando…' : 'Guardar la ficha'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}

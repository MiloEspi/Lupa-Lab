/** Ingreso básico del odontólogo (D30): su mail y un código que le llega ahí. */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, pedir } from '../api/cliente'
import { Aviso } from '../ui/marco'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Field } from './ui/field'

export function IngresoOdontologo() {
  const cliente = useQueryClient()
  const [email, setEmail] = useState('')
  const [codigo, setCodigo] = useState('')
  const mandar = useMutation({
    mutationFn: async () => {
      // La cookie contra pedidos falsos tiene que estar antes del primer envío.
      await api.GET('/api/auth/csrf')
      return pedir(api.POST('/api/portal/codigo', { body: { email: email.trim() } }))
    },
  })
  const entrar = useMutation({
    mutationFn: () => pedir(api.POST('/api/portal/entrar', { body: { codigo: codigo.trim() } })),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['portal'] }),
  })
  const enviado = !!mandar.data
  const alEnviar = (e: FormEvent) => {
    e.preventDefault()
    if (enviado) entrar.mutate()
    else mandar.mutate()
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[460px] content-center p-4">
      <Card tono="tinte" className="p-6">
        <form onSubmit={alEnviar} className="grid gap-4">
          <div className="flex items-center gap-3">
            <span aria-hidden className="disco tono-azul">
              <Mail className="size-5" />
            </span>
            <div className="grid">
              <h1 className="m-0 text-[22px] font-semibold">Cargar un pedido</h1>
              <span className="text-[14px] text-ink2">{enviado ? `Si ${email.trim()} está registrado, le mandamos un código.` : 'Entrá con el mail que tiene tu laboratorio.'}</span>
            </div>
          </div>
          {!enviado ? (
            <Field label="Tu mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@consultorio.com" />
          ) : (
            <Field label="Código de 6 números" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          )}
          {mandar.data?.codigo_demo && (
            <p className="m-0 rounded-[14px] bg-waS p-3 text-[14px]">
              Demo sin mails: tu código es <strong className="font-mono text-[18px]">{mandar.data.codigo_demo}</strong>
            </p>
          )}
          {(mandar.error || entrar.error) && <Aviso>{(entrar.error ?? mandar.error)?.message}</Aviso>}
          <Button size="lg" type="submit" disabled={enviado ? codigo.trim().length < 6 || entrar.isPending : !email.includes('@') || mandar.isPending}>
            {enviado ? 'Entrar' : 'Mandarme el código'}
          </Button>
          {enviado && (
            <button type="button" onClick={() => (mandar.reset(), entrar.reset(), setCodigo(''))} className="min-h-11 text-[14px] font-semibold text-acT">
              Usar otro mail o pedir otro código
            </button>
          )}
        </form>
      </Card>
    </main>
  )
}

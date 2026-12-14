import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'
import { useId } from 'react'
import { cn } from '../../lib/utils'

type Comun = { label: string; hint?: ReactNode; error?: string; /** Obligatorio y todavía vacío: se marca punteado. */ falta?: boolean; className?: string }

/** El nombre va adentro del campo, arriba del valor: se lee como una ficha del caso y no queda texto suelto alrededor. */
function Marco({ id, label, hint, error, falta, className, children }: Comun & { id: string; children: ReactNode }) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={id} className="campo campo-nombre" data-error={!!error} data-falta={!!falta}>
        <span className="nombre">{label}</span>
        {children}
      </label>
      {(hint || error) && (
        <p id={`${id}-d`} className={cn('m-0 px-1 text-[13px]', error ? 'font-medium text-ba' : 'text-ink2')}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}

export function Field({ label, hint, error, falta, className, ...p }: InputHTMLAttributes<HTMLInputElement> & Comun) {
  const propio = useId()
  const id = p.id ?? propio
  return (
    <Marco {...{ id, label, hint, error, falta, className }}>
      <input {...p} id={id} aria-invalid={!!error} aria-describedby={hint || error ? `${id}-d` : undefined} />
    </Marco>
  )
}

export function FieldTexto({ label, hint, error, falta, className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & Comun) {
  const propio = useId()
  const id = p.id ?? propio
  return (
    <Marco {...{ id, label, hint, error, falta, className }}>
      <textarea rows={3} {...p} id={id} aria-invalid={!!error} aria-describedby={hint || error ? `${id}-d` : undefined} />
    </Marco>
  )
}

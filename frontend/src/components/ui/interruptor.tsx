import { cn } from '../../lib/utils'

/** Interruptor accesible (role=switch) para sí/no. */
export function Interruptor({ etiqueta, valor, onChange }: { etiqueta: string; valor: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={valor}
      onClick={() => onChange(!valor)}
      className="inline-flex min-h-11 items-center gap-3 text-[14px] font-semibold"
    >
      <span className={cn('relative h-6 w-11 rounded-full border transition-colors', valor ? 'border-ok bg-ok' : 'border-ctl bg-bg2')}>
        <span className={cn('absolute top-0.5 size-[18px] rounded-full bg-sf shadow transition-[left]', valor ? 'left-[22px]' : 'left-0.5')} />
      </span>
      {etiqueta}
    </button>
  )
}

/**
 * Cómo se mira "Para tomar": agrupado por etapa (lo que más le sirve a quien tiene varias etapas),
 * por fecha (qué vence primero) o por tipo de trabajo, y filtrado por etapa o tipo. El agrupado se
 * recuerda en este navegador; los filtros no, para no esconder cajas sin querer al día siguiente.
 */
import { CalendarClock, ChevronDown, Layers, Shapes } from 'lucide-react'
import { contar, type Filtrable, type Filtro } from '../lib/para-tomar'
import { cn } from '../lib/utils'
import { Segmented } from './ui/segmented'

export function FiltrosParaTomar({ todas, filtro, onFiltro }: { todas: Filtrable[]; filtro: Filtro; onFiltro: (f: Filtro) => void }) {
  const etapas = contar(todas, 'etapa')
  const tipos = contar(todas, 'familia')
  return (
    <div className="grid gap-2 rounded-[16px] border border-ln/80 bg-sf2/70 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rotulo">Agrupar por</span>
        <Segmented
          compacto
          label="Agrupar por"
          value={filtro.agrupar}
          onChange={(agrupar) => onFiltro({ ...filtro, agrupar })}
          options={[
            { id: 'etapa', label: 'Etapa', icon: <Layers aria-hidden className="size-4" /> },
            { id: 'fecha', label: 'Fecha', icon: <CalendarClock aria-hidden className="size-4" /> },
            { id: 'tipo', label: 'Tipo', icon: <Shapes aria-hidden className="size-4" /> },
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {etapas.length > 1 && <Fichas titulo="Etapa" opciones={etapas} elegida={filtro.etapa} onElegir={(etapa) => onFiltro({ ...filtro, etapa })} />}
        {tipos.length > 1 && <Fichas titulo="Tipo" opciones={tipos} elegida={filtro.tipo} onElegir={(tipo) => onFiltro({ ...filtro, tipo })} conColor />}
      </div>
    </div>
  )
}

function Fichas({
  titulo,
  opciones,
  elegida,
  onElegir,
  conColor,
}: {
  titulo: string
  opciones: { valor: string; n: number; color: string }[]
  elegida: string | null
  onElegir: (v: string | null) => void
  conColor?: boolean
}) {
  // Con muchas opciones (quien tiene varios roles) los botones ocupan media pantalla: va un desplegable.
  if (opciones.length > 5) {
    return (
      <label className="flex items-center gap-1.5">
        <span className="w-12 shrink-0 rotulo">{titulo}</span>
        <span className={cn('relative inline-flex min-h-11 items-center rounded-full border transition', elegida ? 'border-ac bg-acS text-acT' : 'border-ln bg-sf text-ink2 hover:border-ctl')}>
          <select
            aria-label={`Filtrar por ${titulo.toLowerCase()}`}
            value={elegida ?? ''}
            onChange={(e) => onElegir(e.target.value || null)}
            className="min-h-11 appearance-none rounded-full bg-transparent py-0 pr-9 pl-3.5 text-[13.5px] font-medium outline-none"
          >
            <option value="">Todas ({opciones.reduce((n, o) => n + o.n, 0)})</option>
            {opciones.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.valor} ({o.n})
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-3 size-4" />
        </span>
      </label>
    )
  }
  // `.chip` de index.css: la pieza de identidad para elegir entre opciones (elegido = azul sólido).
  const ficha = 'chip inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium'
  return (
    <div role="group" aria-label={`Filtrar por ${titulo.toLowerCase()}`} className="flex flex-wrap items-center gap-1.5">
      <span className="w-12 shrink-0 rotulo">{titulo}</span>
      <button type="button" aria-pressed={!elegida} onClick={() => onElegir(null)} className={ficha}>
        Todas
      </button>
      {opciones.map((o) => (
        <button key={o.valor} type="button" aria-pressed={elegida === o.valor} onClick={() => onElegir(elegida === o.valor ? null : o.valor)} className={ficha}>
          {conColor && <span aria-hidden className="size-2.5 rounded-full" style={{ background: o.color }} />}
          {o.valor}
          <span className="tabular-nums opacity-70">{o.n}</span>
        </button>
      ))}
    </div>
  )
}


/**
 * Alta rápida para lo artesanal (S14e, plan de diciembre §8): el odontólogo llama o manda la
 * impresión con el cadete y Recepción anota el pedido en menos de 30 segundos. Lo mínimo:
 * odontólogo, trabajo, pieza, día y horario. El resto se completa en el caso cuando llega la
 * impresión ("Ficha por completar"). Mide cuánto tardó (`segundos_carga`), igual que el alta completa.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Zap } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, ErrorApi, pedir, type Esquemas } from '../api/cliente'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { leerPiezas } from '../components/ui/selector-piezas'
import { esHabil, isoLocal } from '../lib/casos'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Profesional = Esquemas['Profesional']
type Item = Esquemas['Item']

/** Cuánto tardó la carga, desde que se tocó el primer campo. */
const segundosDesde = (inicio: number | null) => (inicio == null ? null : Math.round((Date.now() - inicio) / 1000))

const DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

/** Los próximos días hábiles, desde mañana, salteando feriados del laboratorio. */
function proximosHabiles(cantidad: number, feriados: readonly string[]) {
  const dias: { clave: string; texto: string }[] = []
  const d = new Date()
  while (dias.length < cantidad) {
    d.setDate(d.getDate() + 1)
    if (esHabil(d, feriados)) dias.push({ clave: isoLocal(d), texto: `${DIA[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}` })
  }
  return dias
}

function Paso({ n, titulo, listo, children }: { n: number; titulo: string; listo: boolean; children: ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-2.5 border-0 p-0">
      <legend className="mb-2.5 flex items-center gap-2 p-0 text-[15px] font-semibold">
        <span aria-hidden className={cn('grid size-6 place-items-center rounded-full text-[12px]', listo ? 'bg-ok text-white' : 'bg-bg2 text-ink2')}>
          {listo ? <Check className="size-3.5" /> : n}
        </span>
        {titulo}
      </legend>
      {children}
    </fieldset>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn('min-h-11 rounded-full border px-4 text-[14.5px] font-medium', on ? 'border-acT bg-acS text-acT' : 'border-ln bg-sf text-ink hover:border-acT')}
    >
      {children}
    </button>
  )
}

export function AltaRapida() {
  const cliente = useQueryClient()
  const inicio = useRef<number | null>(null)
  const empezar = () => {
    if (inicio.current == null) inicio.current = Date.now()
  }

  const [busca, setBusca] = useState('')
  const [profesional, setProfesional] = useState<Profesional | null>(null)
  const [clinica, setClinica] = useState<string | null>(null)
  const [item, setItem] = useState<string>('')
  const [piezasTexto, setPiezasTexto] = useState('')
  const [fecha, setFecha] = useState<string | null>(null)
  const [hora, setHora] = useState<string | null>(null)
  const [impresion, setImpresion] = useState(true)
  const [creado, setCreado] = useState<{ id: string; codigo: string; segundos: number | null } | null>(null)

  const profesionales = useQuery({
    queryKey: ['profesionales', { q: busca, activos: true }],
    queryFn: () => pedir(api.GET('/api/profesionales', { params: { query: { q: busca, activos: true } } })),
    enabled: !profesional && busca.trim().length >= 2,
  })
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: () => pedir(api.GET('/api/catalogo')) })
  const despacho = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  // Lo que más pide este odontólogo va primero: casi siempre es lo mismo.
  const perfil = useQuery({
    queryKey: ['perfil-profesional', profesional?.id],
    queryFn: () => pedir(api.GET('/api/profesionales/{id}/perfil', { params: { path: { id: profesional!.id } } })),
    enabled: !!profesional,
    staleTime: 5 * 60_000,
  })

  const feriados = (despacho.data?.feriados ?? []).join(',')
  const dias = useMemo(() => proximosHabiles(6, feriados ? feriados.split(',') : []), [feriados])
  const items = useMemo(() => (catalogo.data?.items ?? []).filter((i) => i.activo !== false), [catalogo.data])
  const familias = catalogo.data?.familias ?? []
  const frecuentes = useMemo(() => {
    const nombres = (perfil.data?.por_tipo ?? []).map((t) => t.item)
    const porNombre = nombres.map((n) => items.find((i) => i.nombre === n)).filter(Boolean) as Item[]
    return (porNombre.length ? porNombre : items).slice(0, 6)
  }, [perfil.data, items])
  const elegido = items.find((i) => i.id === item)
  // El día sugerido: los días mínimos del trabajo, en hábiles.
  const sugerido = elegido ? dias[Math.min(Math.max((elegido.dias_minimos ?? 3) - 1, 0), dias.length - 1)]?.clave : undefined
  const piezas = leerPiezas(piezasTexto)
  const clinicas = profesional?.clientes_detalle ?? []

  const crear = useMutation({
    mutationFn: () => {
      const segundos = segundosDesde(inicio.current)
      return pedir(
        api.POST('/api/casos/rapida', {
          body: {
            profesional: profesional!.id,
            cliente: clinicas.length > 1 ? clinica : null,
            item,
            piezas,
            fecha_prometida: fecha,
            hora_despacho: fecha ? hora : null,
            llega_impresion: impresion,
            segundos_carga: segundos,
          },
        }),
      ).then((caso) => ({ caso, segundos }))
    },
    onSuccess: ({ caso, segundos }) => {
      setCreado({ id: caso.id, codigo: caso.codigo, segundos })
      cliente.invalidateQueries({ queryKey: ['casos'] })
      // Listo para el siguiente: queda el odontólogo por si pidió más de una cosa.
      inicio.current = null
      setItem('')
      setPiezasTexto('')
      setFecha(null)
      setHora(null)
      setImpresion(true)
    },
  })
  const error = crear.error instanceof ErrorApi ? crear.error : null
  const falta = !profesional ? 'Elegí el odontólogo.' : clinicas.length > 1 && !clinica ? 'Elegí la clínica.' : !item ? 'Elegí el trabajo.' : null

  return (
    <div className="grid max-w-[760px] gap-4.5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="font-mono text-[11px] tracking-[0.12em] text-ink3 uppercase">Para lo artesanal</span>
          <h1 className="m-0 flex items-center gap-2 text-[30px] leading-tight font-semibold tracking-tight">
            <Zap aria-hidden className="size-6 text-acT" /> Alta rápida
          </h1>
          <p className="m-0 text-ink2">Lo mínimo ahora; el resto de la ficha se completa en el caso cuando llega la impresión.</p>
        </div>
        <Link to="/nuevo" className="inline-flex min-h-11 items-center font-medium text-acT">
          Alta completa
        </Link>
      </header>

      {creado && (
        <Aviso tono="ok">
          Creaste{' '}
          <Link to={`/casos/${creado.id}`} className="font-semibold text-ok underline">
            {creado.codigo}
          </Link>
          {creado.segundos != null && ` en ${creado.segundos} s`}. Queda con la ficha por completar.
        </Aviso>
      )}

      <Card className="grid gap-6 p-5">
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault()
            if (!falta) crear.mutate()
          }}
          onFocusCapture={empezar}
        >
          <Paso n={1} titulo="Odontólogo" listo={!!profesional}>
            {profesional ? (
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[16px]">{profesional.nombre_completo}</strong>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setProfesional(null)
                    setClinica(null)
                    setBusca('')
                  }}
                >
                  Cambiar
                </Button>
              </div>
            ) : (
              <>
                <label htmlFor="rapida-busca" className="sr-only">
                  Buscar odontólogo
                </label>
                <input
                  id="rapida-busca"
                  autoFocus
                  className="campo min-h-11 px-3.5 text-[15px]"
                  placeholder="Apellido o nombre"
                  value={busca}
                  autoComplete="off"
                  onChange={(e) => setBusca(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter elige el primero: no hace falta el mouse.
                    const primero = profesionales.data?.[0]
                    if (e.key === 'Enter' && primero) {
                      e.preventDefault()
                      setProfesional(primero)
                    }
                  }}
                />
                {(profesionales.data ?? []).length > 0 && (
                  <ul className="m-0 grid list-none gap-1.5 p-0" aria-label="Odontólogos encontrados">
                    {profesionales.data!.slice(0, 6).map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setProfesional(p)}
                          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[12px] border border-ln bg-sf2 px-3 text-left hover:border-acT"
                        >
                          <span className="font-medium">{p.nombre_completo}</span>
                          <span className="truncate text-[13px] text-ink3">{p.clientes_detalle.map((c) => c.razon_social).join(' · ')}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {busca.trim().length >= 2 && profesionales.data?.length === 0 && <p className="m-0 text-[14px] text-ink3">No hay nadie con ese nombre.</p>}
              </>
            )}
            {profesional && clinicas.length === 0 && <Aviso>No tiene clínica cargada: usá el alta completa.</Aviso>}
            {clinicas.length > 1 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Clínica">
                {clinicas.map((c) => (
                  <Chip key={c.id} on={clinica === c.id} onClick={() => setClinica(c.id)}>
                    {c.razon_social}
                  </Chip>
                ))}
              </div>
            )}
          </Paso>

          <Paso n={2} titulo="Trabajo y pieza" listo={!!item}>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Lo que más pide">
              {frecuentes.map((i) => (
                <Chip key={i.id} on={item === i.id} onClick={() => setItem(i.id)}>
                  {i.nombre}
                </Chip>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
              <label className="grid gap-1.5 text-[14px] font-semibold">
                Otro trabajo
                <select className="campo min-h-11 px-3 text-[15px] font-normal" value={item} onChange={(e) => setItem(e.target.value)}>
                  <option value="">Elegí del catálogo…</option>
                  {familias.map((f) => (
                    <optgroup key={f.id} label={f.nombre}>
                      {items
                        .filter((i) => i.familia === f.id)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nombre}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-[14px] font-semibold">
                Pieza
                <input
                  className="campo min-h-11 px-3.5 text-[15px] font-normal"
                  inputMode="numeric"
                  placeholder="36 o 11 21"
                  value={piezasTexto}
                  onChange={(e) => setPiezasTexto(e.target.value)}
                  aria-describedby="rapida-piezas"
                />
                <span id="rapida-piezas" className="text-[13px] font-normal text-ink3">
                  {piezas.length ? `Piezas ${piezas.join(', ')}` : 'Opcional, en notación FDI'}
                </span>
              </label>
            </div>
          </Paso>

          <Paso n={3} titulo="Día y horario del despacho" listo={!!fecha}>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Día">
              {dias.map((d) => (
                <Chip key={d.clave} on={fecha === d.clave} onClick={() => setFecha(fecha === d.clave ? null : d.clave)}>
                  {d.texto}
                  {d.clave === sugerido && <span className="ml-1 text-[12px] text-ink3">sugerido</span>}
                </Chip>
              ))}
            </div>
            {fecha && (despacho.data?.horarios ?? []).length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Horario">
                {despacho.data!.horarios.map((h) => (
                  <Chip key={h} on={hora === h} onClick={() => setHora(hora === h ? null : h)}>
                    {h.slice(0, 5)}
                  </Chip>
                ))}
              </div>
            )}
            <p className="m-0 text-[13px] text-ink3">Sin día queda "sin fecha"; sin horario, vence al fin de la jornada.</p>
          </Paso>

          <label className="flex min-h-11 items-center gap-3 text-[15px]">
            <input type="checkbox" className="size-5 accent-ac" checked={impresion} onChange={(e) => setImpresion(e.target.checked)} />
            Llega la impresión con el cadete
          </label>

          {crear.error && <Aviso>{error?.message ?? crear.error.message}</Aviso>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="lg" disabled={!!falta || crear.isPending}>
              {crear.isPending ? 'Creando…' : 'Crear caso'}
            </Button>
            {falta && <span className="text-[14px] text-ink3">{falta}</span>}
          </div>
        </form>
      </Card>
    </div>
  )
}

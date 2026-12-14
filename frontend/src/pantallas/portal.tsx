/**
 * El pedido que carga el odontólogo desde su celular (D30), en demo: todavía no hay cuentas, así que se
 * elige un odontólogo de prueba con la sesión del laboratorio. Entra "por confirmar" y lo toma Recepción.
 * No muestra nada interno (carga de cada día, prioridad, notas) ni simula una firma.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Camera, Check, FileBox, Info, PenLine, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, pedir, type Esquemas } from '../api/cliente'
import { SelectorTrabajo } from '../components/SelectorTrabajo'
import { Avatar } from '../components/ui/avatar-foto'
import { BuscadorOpciones, coincide } from '../components/ui/buscador-opciones'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { DibujoTrabajo, DienteColor } from '../components/ui/dibujos'
import { Field, FieldTexto } from '../components/ui/field'
import { SelectorPiezas } from '../components/ui/selector-piezas'
import { piezasLupa, proximosHabiles, tipoDeArchivo } from '../lib/alta'
import { TONOS_VITA } from '../lib/casos'
import { subirArchivo } from '../lib/subir'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'

type Item = Esquemas['Item']

const VACIO = {
  profesional: null as string | null,
  cliente: null as string | null,
  paciente: '',
  familia: null as string | null,
  item: null as string | null,
  material: null as string | null,
  soporte: 'munon' as 'munon' | 'implante',
  implante: { marca: '', diametro: '', conexion: '' },
  piezas: [] as string[],
  color: null as string | null,
  sinColor: false,
  archivos: [] as File[],
  impresion: false,
  fecha: null as string | null,
  notas: '',
}

type IdPaso = 'quien' | 'trabajo' | 'pieza' | 'color' | 'archivos' | 'fecha'
const ORDEN: IdPaso[] = ['quien', 'trabajo', 'pieza', 'color', 'archivos', 'fecha']
const TITULO: Record<IdPaso, string> = { quien: 'Quién pide', trabajo: 'Trabajo', pieza: 'Pieza', color: 'Color', archivos: 'Escaneo y fotos', fecha: 'Fecha' }
const iniciales = (o: { nombre: string; apellido: string }) => `${o.nombre[0] ?? ''}${o.apellido[0] ?? ''}`

/** Un paso: abierto, o plegado en una línea con lo que se eligió. */
function Paso({ n, id, abierto, listo, resumen, onAbrir, falta, siguiente, onSeguir, children }: { n: number; id: IdPaso; abierto: boolean; listo: boolean; resumen: ReactNode; onAbrir: () => void; falta: string; siguiente?: string; onSeguir: () => void; children: ReactNode }) {
  if (!abierto)
    return (
      <button type="button" onClick={onAbrir} className={cn('flex min-h-14 items-center gap-3 rounded-[18px] px-3.5 py-2 text-left', listo ? 'lamina' : 'border border-dashed border-ctl')}>
        <span aria-hidden className={cn('grid size-8 shrink-0 place-items-center rounded-full font-mono text-[14px]', listo ? 'bg-ok text-white' : 'border border-ctl text-ink2')}>
          {listo ? <Check className="size-4" strokeWidth={3} /> : n}
        </span>
        <span className="grid min-w-0 flex-1 leading-snug">
          <span className="text-[13px] text-ink2">{TITULO[id]}</span>
          {listo && <span className="truncate text-[15px] font-semibold">{resumen}</span>}
        </span>
        {listo && <span className="text-[14px] font-semibold text-acT">Cambiar</span>}
      </button>
    )
  return (
    <Card className="grid gap-4 p-4" role="region" aria-label={TITULO[id]}>
      <h2 className="m-0 text-[18px] font-semibold">{n}. {TITULO[id]}</h2>
      {children}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14px] text-ink2">{falta && `Falta: ${falta}`}</span>
        {siguiente && (
          <Button variant="secondary" disabled={!!falta} onClick={onSeguir}>
            Seguir con {siguiente.toLowerCase()}
          </Button>
        )}
      </div>
    </Card>
  )
}

export function Portal() {
  const [p, setP] = useState(VACIO)
  const [abierto, setAbierto] = useState<IdPaso>('quien')
  const [busca, setBusca] = useState('')
  const set = <K extends keyof typeof VACIO>(k: K, v: (typeof VACIO)[K]) => setP((x) => ({ ...x, [k]: v }))

  const profesionales = useQuery({ queryKey: ['profesionales', { activos: true }], queryFn: () => pedir(api.GET('/api/profesionales', { params: { query: { activos: true } } })) })
  const catalogo = useQuery({ queryKey: ['catalogo'], queryFn: () => pedir(api.GET('/api/catalogo')) })
  const despacho = useQuery({ queryKey: ['horarios-despacho'], queryFn: () => pedir(api.GET('/api/laboratorio/despacho')) })
  const suyos = useQuery({
    queryKey: ['casos', { profesional: p.profesional }],
    queryFn: () => pedir(api.GET('/api/casos', { params: { query: { profesional: p.profesional!, limit: 30 } } })),
    enabled: !!p.profesional,
  })

  const od = profesionales.data?.find((o) => o.id === p.profesional)
  const clinica = od?.clientes_detalle.find((c) => c.id === p.cliente)
  const items = catalogo.data?.items ?? []
  const familias = (catalogo.data?.familias ?? []).filter((f) => f.activa !== false && items.some((i) => i.familia === f.id && i.activo !== false))
  const familia = familias.find((f) => f.id === p.familia)
  const item = items.find((i) => i.id === p.item)
  const pedidos = item?.datos_pedidos ?? []
  const varias = pedidos.includes('Piezas')
  const soloImplante = pedidos.includes('Marca')
  const conSoporte = soloImplante || pedidos.includes('Muñón o implante')
  const soporte = soloImplante ? 'implante' : p.soporte
  const materiales = item?.materiales ?? []
  const minimo = item?.dias_minimos ?? 3
  const dias = proximosHabiles(minimo + 8, despacho.data?.feriados ?? []).filter((d) => d.habiles >= minimo)
  const fecha = dias.find((d) => d.clave === p.fecha)

  const repetidos = new Map<string, number>()
  for (const c of suyos.data?.results ?? []) for (const t of c.trabajos) repetidos.set(t.item, (repetidos.get(t.item) ?? 0) + 1)
  const frecuentes = [...repetidos].sort((a, b) => b[1] - a[1]).map(([id]) => id)

  const faltaImplante = conSoporte && soporte === 'implante' && !(p.implante.marca && p.implante.diametro && p.implante.conexion)
  const hayEscaneo = p.archivos.some((a) => tipoDeArchivo(a.name) === 'escaneo')
  const falta: Record<IdPaso, string> = {
    quien: !od ? 'quién sos' : !p.cliente ? 'la clínica' : p.paciente.trim().length < 2 ? 'las iniciales del paciente' : '',
    trabajo: !item ? 'el trabajo' : materiales.length > 1 && !p.material ? 'el material' : faltaImplante ? 'los datos del implante' : '',
    pieza: p.piezas.length ? '' : 'la pieza',
    color: p.color || p.sinColor ? '' : 'el color',
    archivos: hayEscaneo || p.impresion ? '' : 'el escaneo, o marcar que va una impresión',
    fecha: p.fecha ? '' : 'el día',
  }
  const pendiente = ORDEN.find((id) => falta[id])

  const enviar = useMutation({
    mutationFn: async () => {
      const caso = await pedir(
        api.POST('/api/casos', {
          body: {
            cliente: p.cliente!,
            profesional: p.profesional!,
            paciente: p.paciente.trim(),
            fecha_prometida: p.fecha,
            observaciones: p.notas.trim(),
            orden_origen: '',
            orden_numero: '',
            orden_firmada: false,
            llega_impresion: p.impresion,
            por_confirmar: true,
            pasar_a_revision: false,
            urgente: false,
            urgente_motivo: '',
            urgente_con_recargo: false,
            trabajos: [
              {
                item: p.item!,
                piezas: piezasLupa(p.piezas, familia?.nombre ?? '', soporte, p.material),
                material: p.material ?? materiales[0] ?? '',
                color: p.sinColor ? '' : (p.color ?? ''),
                soporte: conSoporte ? soporte : '',
                implante_marca: conSoporte && soporte === 'implante' ? p.implante.marca : '',
                implante_diametro: conSoporte && soporte === 'implante' ? p.implante.diametro : '',
                implante_conexion: conSoporte && soporte === 'implante' ? p.implante.conexion : '',
                observaciones: '',
              },
            ],
          },
        }),
      )
      // Los archivos se suben con el pedido ya creado: si uno falla, el pedido existe y se avisa cuál faltó.
      const fallidos: string[] = []
      const escaneos: string[] = []
      for (const f of p.archivos) {
        const tipo = tipoDeArchivo(f.name)
        try {
          const subido = await subirArchivo(caso.id, f, { tipo, categoria: tipo === 'escaneo' ? 'Escaneo' : tipo === 'foto' ? 'Foto' : '', comentario: '' })
          if (tipo === 'escaneo') escaneos.push(subido.id)
        } catch {
          fallidos.push(f.name)
        }
      }
      if (escaneos.length) {
        try {
          await pedir(api.POST('/api/casos/{id}/versiones', { params: { path: { id: caso.id } }, body: { origen: 'inicial', archivos: escaneos, descripcion: 'Escaneo del odontólogo', incluye_base: true } }))
        } catch {
          fallidos.push('la vista del escaneo')
        }
      }
      return { codigo: caso.codigo, fallidos }
    },
  })

  const paso = (id: IdPaso, resumen: ReactNode, children: ReactNode) => {
    const i = ORDEN.indexOf(id)
    const sig = ORDEN[i + 1]
    return (
      <Paso id={id} n={i + 1} abierto={abierto === id} listo={!falta[id]} resumen={resumen} onAbrir={() => setAbierto(id)} falta={falta[id]} siguiente={sig && TITULO[sig]} onSeguir={() => setAbierto(sig)}>
        {children}
      </Paso>
    )
  }

  if (enviar.data)
    return (
      <main className="mx-auto grid max-w-[480px] content-start gap-4 p-4 pt-10">
        <Card className="grid justify-items-center gap-3 p-6 text-center">
          <span aria-hidden className="grid size-14 place-items-center rounded-full bg-ok text-white">
            <Check className="size-7" strokeWidth={3} />
          </span>
          <h1 className="m-0 text-[22px] font-semibold">Pedido enviado</h1>
          <span className="display text-[28px] font-bold">{enviar.data.codigo}</span>
          <p className="m-0 text-[15px] text-ink2">El laboratorio lo revisa y confirma la fecha. Si falta algo, te escriben.</p>
          {enviar.data.fallidos.length > 0 && <Aviso>No se pudo subir: {enviar.data.fallidos.join(', ')}. Mandalo de nuevo al laboratorio.</Aviso>}
          <Button onClick={() => (setP(VACIO), setAbierto('quien'), enviar.reset())}>Cargar otro pedido</Button>
          <Link to="/casos" className="flex min-h-11 items-center text-[14px] font-semibold text-acT">Volver al laboratorio</Link>
        </Card>
      </main>
    )

  return (
    <main className="mx-auto grid max-w-[480px] content-start gap-3 p-4 pb-10">
      <header className="flex items-center gap-3">
        <Link to="/casos" aria-label="Volver al laboratorio" className="grid size-11 place-items-center rounded-[12px] border border-ctl bg-sf text-ink">
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h1 className="m-0 text-[22px] font-semibold">Nuevo pedido</h1>
      </header>
      <p className="m-0 flex items-start gap-2 rounded-[14px] bg-waS p-3 text-[14px]">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-wa" />
        Demo: elegís un odontólogo de prueba. El portal real pide un código por mail antes de entrar.
      </p>

      {paso('quien', `${od?.nombre_completo}, paciente ${p.paciente.toUpperCase()}`, (
        <>
          {od ? (
            <div className="ficha tono-azul">
              <Avatar ini={iniciales(od)} />
              <span className="grid min-w-0 flex-1">
                <span className="ficha-valor">{od.nombre_completo}</span>
                <span className="ficha-pie">{clinica?.razon_social ?? 'Elegí la clínica'}</span>
              </span>
              <button type="button" aria-label="Elegir otro odontólogo" onClick={() => setP((x) => ({ ...x, profesional: null, cliente: null }))} className="grid size-11 place-items-center rounded-[12px]">
                <X aria-hidden className="size-5" />
              </button>
            </div>
          ) : (
            <BuscadorOpciones
              etiqueta="Buscar odontólogo"
              placeholder="Escribí tu nombre"
              valor={busca}
              onValor={setBusca}
              vacio="No hay ningún odontólogo con ese nombre."
              grupos={[
                {
                  titulo: 'Odontólogos de prueba',
                  opciones: (profesionales.data ?? [])
                    .filter((o) => !busca.trim() || coincide(o.nombre_completo, busca))
                    .slice(0, 8)
                    .map((o) => ({
                      id: o.id,
                      titulo: o.nombre_completo,
                      detalle: o.clientes_detalle.map((c) => c.razon_social).join(', '),
                      marca: <Avatar ini={iniciales(o)} />,
                      onElegir: () => {
                        setP((x) => ({ ...x, profesional: o.id, cliente: o.clientes_detalle.length === 1 ? o.clientes_detalle[0].id : null }))
                        setBusca('')
                      },
                    })),
                },
              ]}
            />
          )}
          {od && od.clientes_detalle.length > 1 && (
            <div className="flex flex-wrap gap-2.5" role="group" aria-label="Clínica">
              {od.clientes_detalle.map((c) => (
                <button key={c.id} type="button" aria-pressed={p.cliente === c.id} onClick={() => set('cliente', c.id)} className="chip min-h-11 rounded-[14px] px-3.5">{c.razon_social}</button>
              ))}
            </div>
          )}
          <Field label="Paciente (solo iniciales)" value={p.paciente} maxLength={12} onChange={(e) => set('paciente', e.target.value)} placeholder="J. G." />
        </>
      ))}

      {paso('trabajo', `${item?.nombre ?? ''}${p.material && materiales.length > 1 ? `, ${p.material}` : ''}`, (
        <>
          <SelectorTrabajo
            familias={familias}
            items={items}
            familiaId={p.familia}
            itemId={p.item}
            frecuentes={frecuentes}
            tituloFrecuentes="Lo que más pedís"
            onFamilia={(id) => setP((x) => ({ ...x, familia: id, item: null, material: null }))}
            onItem={(i: Item) => setP((x) => ({ ...x, familia: i.familia, item: i.id, material: i.materiales?.length === 1 ? i.materiales[0] : null, piezas: i.datos_pedidos?.includes('Piezas') ? x.piezas : x.piezas.slice(0, 1), fecha: null }))}
            onCambiar={() => setP((x) => ({ ...x, familia: null, item: null, material: null }))}
          />
          {materiales.length > 1 && (
            <div className="flex flex-wrap gap-2.5" role="group" aria-label="Material">
              {materiales.map((m) => (
                <button key={m} type="button" aria-pressed={p.material === m} onClick={() => set('material', m)} className="chip min-h-11 rounded-[14px] px-3.5">{m}</button>
              ))}
            </div>
          )}
          {conSoporte && !soloImplante && (
            <div className="grid gap-2.5" role="group" aria-label="Sobre qué va">
              {([['munon', 'Muñón', 'El diente del paciente, tallado'], ['implante', 'Implante', 'Un tornillo en el hueso']] as const).map(([id, titulo, explica]) => (
                <button key={id} type="button" aria-pressed={p.soporte === id} onClick={() => set('soporte', id)} className="chip flex items-center gap-3 rounded-[18px] p-2 text-left">
                  <DibujoTrabajo dibujo={id} color={id === 'implante' ? 'var(--in)' : undefined} />
                  <span className="grid leading-snug">
                    <span className="text-[15px] font-semibold">{titulo}</span>
                    <span className="text-[13px] text-ink2">{explica}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {conSoporte && soporte === 'implante' && (
            <div className="grid gap-3">
              {([['marca', 'Marca', 'Neodent'], ['diametro', 'Diámetro (mm)', '4.3'], ['conexion', 'Conexión', 'Cono morse']] as const).map(([k, l, ej]) => (
                <Field key={k} label={l} value={p.implante[k]} onChange={(e) => set('implante', { ...p.implante, [k]: e.target.value })} placeholder={ej} />
              ))}
            </div>
          )}
        </>
      ))}

      {paso('pieza', p.piezas.join(', '), (
        <SelectorPiezas
          seleccion={p.piezas}
          multiple={varias}
          onToggle={(n) => set('piezas', p.piezas.includes(n) ? p.piezas.filter((x) => x !== n) : varias ? [...p.piezas, n] : [n])}
          onCambiar={(piezas) => set('piezas', varias ? piezas : piezas.slice(-1))}
        />
      ))}

      {paso('color', p.sinColor ? 'Lo define el laboratorio' : (p.color ?? ''), (
        <>
          <div className="grid gap-2" role="group" aria-label="Color, guía Vita">
            {['A', 'B', 'C', 'D'].map((letra) => (
              <div key={letra} className="grid grid-cols-5 gap-2">
                {Object.entries(TONOS_VITA)
                  .filter(([c]) => c.startsWith(letra))
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([c, hex]) => (
                    <button key={c} type="button" aria-pressed={p.color === c} aria-label={`Color ${c}`} onClick={() => setP((x) => ({ ...x, color: c, sinColor: false }))} className="chip grid justify-items-center gap-1 rounded-[14px] px-1 py-2">
                      <DienteColor hex={hex} />
                      <span className="text-[13px] font-semibold">{c}</span>
                    </button>
                  ))}
              </div>
            ))}
          </div>
          <button type="button" aria-pressed={p.sinColor} onClick={() => setP((x) => ({ ...x, sinColor: !x.sinColor, color: null }))} className="chip min-h-11 rounded-[14px] px-3.5">Que lo defina el laboratorio</button>
        </>
      ))}

      {paso('archivos', [p.archivos.length ? `${p.archivos.length} ${p.archivos.length === 1 ? 'archivo' : 'archivos'}` : '', p.impresion ? 'va una impresión' : ''].filter(Boolean).join(', '), (
        <>
          <label className="grid cursor-pointer justify-items-center gap-1 rounded-[18px] border-2 border-dashed border-ctl px-4 py-6 text-center focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-fo">
            <Camera aria-hidden className="size-6 text-acT" />
            <span className="text-[15px] font-semibold">Sumar escaneo o fotos</span>
            <span className="text-[13px] text-ink2">STL, PLY, OBJ, JPG o PNG</span>
            <input
              type="file"
              multiple
              accept=".stl,.ply,.obj,image/jpeg,image/png"
              className="sr-only"
              onChange={(e) => {
                const nuevos = [...(e.target.files ?? [])]
                setP((x) => ({ ...x, archivos: [...x.archivos, ...nuevos] }))
                e.target.value = ''
              }}
            />
          </label>
          {p.archivos.map((a, i) => (
            <div key={`${a.name}-${i}`} className="flex items-center gap-3">
              <span aria-hidden className="disco tono-agua">
                <FileBox className="size-5" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[14px]">{a.name}</span>
              <button type="button" aria-label={`Quitar ${a.name}`} onClick={() => set('archivos', p.archivos.filter((_, j) => j !== i))} className="grid size-11 place-items-center rounded-[12px]">
                <X aria-hidden className="size-4" />
              </button>
            </div>
          ))}
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]">
            <input type="checkbox" className="size-5 accent-ac" checked={p.impresion} onChange={(e) => set('impresion', e.target.checked)} />
            Mando una impresión con el cadete
          </label>
        </>
      ))}

      {paso('fecha', fecha ? `${fecha.semana} ${fecha.dia}/${fecha.mes}` : '', (
        <>
          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Para cuándo">
            {dias.map((d) => (
              <button key={d.clave} type="button" aria-pressed={p.fecha === d.clave} onClick={() => set('fecha', d.clave)} className="chip hoja-dia">
                <span className="dia-semana">{d.semana}</span>
                <span className="display text-[28px] leading-none font-bold">{d.dia}<span className="text-[14px] font-medium text-ink2">/{d.mes}</span></span>
              </button>
            ))}
          </div>
          <span className="text-[13px] text-ink2">Este trabajo lleva {minimo} días hábiles como mínimo. El laboratorio confirma la fecha.</span>
        </>
      ))}

      <FieldTexto label="Indicaciones (opcional)" value={p.notas} onChange={(e) => set('notas', e.target.value)} placeholder="Contacto ajustado, encía retraída" />

      <div className="flex items-start gap-3 rounded-[18px] border border-dashed border-ctl p-3.5">
        <PenLine aria-hidden className="mt-0.5 size-5 shrink-0 text-ink2" />
        <span className="text-[14px] text-ink2">
          <strong className="font-semibold text-ink">La firma de la orden todavía no está.</strong> Este pedido no queda firmado.
        </span>
      </div>

      {enviar.error && <Aviso>{enviar.error.message}</Aviso>}
      <Button size="lg" disabled={!!pendiente || enviar.isPending} onClick={() => enviar.mutate()}>
        {enviar.isPending ? 'Enviando…' : 'Enviar pedido'}
      </Button>
      {pendiente && <span className="text-center text-[14px] text-ink2">Falta: {falta[pendiente]}</span>}
    </main>
  )
}

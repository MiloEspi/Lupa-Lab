/**
 * El pizarrón del día en pantalla (S14d): las notas de un día por hora (lo sin hora abajo) con
 * "Hecho" para todos, y "Anotar" para cargar una nueva. Reemplaza lo que hoy se escribe en el
 * pizarrón del taller. Borrar o editar lo de otro es de Supervisión; el backend lo decide.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, pedir } from '../api/cliente'
import { NOMBRE_ROL } from '../lib/casos'
import { paraQuien, useBorrarNota, useMarcarHecha, useRefrescarNotas, type Nota } from '../lib/pizarron'
import { cn } from '../lib/utils'
import { Aviso } from '../ui/marco'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

const nombreRol = (rol: string) => NOMBRE_ROL[rol] ?? rol

/** Una nota: la hora, el tipo, el texto y a quién nombra. Tocar el círculo la marca como hecha. */
export function FilaDeNota({ nota }: { nota: Nota }) {
  const marcar = useMarcarHecha()
  const borrar = useBorrarNota()
  const para = paraQuien(nota, nombreRol)
  const detalle = [nota.profesional_nombre, nota.cliente_nombre].filter(Boolean).join(' · ')
  return (
    <li className={cn('grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[12px] border border-ln px-2.5 py-2', nota.hecha ? 'bg-bg2/60' : 'bg-sf2')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={nota.hecha}
        aria-label={nota.hecha ? `Deshacer: ${nota.texto}` : `Marcar como hecho: ${nota.texto}`}
        onClick={() => marcar.mutate({ id: nota.id, hecha: !nota.hecha })}
        disabled={marcar.isPending}
        className={cn('grid size-11 shrink-0 place-items-center rounded-full border-2', nota.hecha ? 'border-ok bg-ok text-white' : 'border-ctl bg-sf text-transparent hover:border-ok hover:text-ok')}
      >
        <Check aria-hidden className="size-5" strokeWidth={2.4} />
      </button>
      <span className={cn('grid min-w-0 leading-snug', nota.hecha && 'text-ink3 line-through')}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {nota.hora && <strong className="font-semibold tabular-nums">{nota.hora}</strong>}
          <Badge tone="info">{nota.tipo}</Badge>
          {para && <span className="text-[13px] font-medium text-acT">{para}</span>}
        </span>
        <span>{nota.texto}</span>
        <span className="text-[13px] text-ink3 no-underline">
          {detalle}
          {nota.caso && nota.caso_codigo && (
            <>
              {detalle && ' · '}
              <Link to={`/casos/${nota.caso}`} className="text-acT">
                {nota.caso_codigo}
              </Link>
            </>
          )}
          {nota.hecha && nota.hecha_por_nombre && `${detalle || nota.caso ? ' · ' : ''}la hizo ${nota.hecha_por_nombre}`}
        </span>
      </span>
      {nota.puede_editar ? (
        <Button type="button" variant="ghost" size="icon" aria-label={`Borrar: ${nota.texto}`} onClick={() => borrar.mutate(nota.id)} disabled={borrar.isPending}>
          <Trash2 aria-hidden className="size-4" />
        </Button>
      ) : (
        <span />
      )}
    </li>
  )
}

export function ListaDeNotas({ notas, vacio }: { notas: Nota[]; vacio: string }) {
  if (notas.length === 0) return <p className="m-0 text-ink3">{vacio}</p>
  return (
    <ul className="m-0 grid list-none gap-1.5 p-0">
      {notas.map((n) => (
        <FilaDeNota key={n.id} nota={n} />
      ))}
    </ul>
  )
}

/** "Anotar": el tipo (los define el laboratorio), el texto, una hora si hay y para quién es. */
export function AnotarEnElPizarron({ fecha }: { fecha: string }) {
  const [abierto, setAbierto] = useState(false)
  const config = useQuery({ queryKey: ['pizarron', 'config'], queryFn: () => pedir(api.GET('/api/laboratorio/pizarron')), enabled: abierto })
  const refrescar = useRefrescarNotas()
  const [tipo, setTipo] = useState('')
  const [texto, setTexto] = useState('')
  const [hora, setHora] = useState('')
  const [para, setPara] = useState('')
  const tipos = config.data?.tipos ?? []
  const tipoElegido = tipo || tipos[0] || ''

  const anotar = useMutation({
    mutationFn: () => {
      const [clase, valor] = para.split(':')
      return pedir(
        api.POST('/api/pizarron/notas', {
          body: {
            fecha,
            hora: hora || null,
            tipo: tipoElegido,
            texto,
            para_membresia: clase === 'persona' ? valor : null,
            para_rol: clase === 'rol' ? (valor as never) : null,
          },
        }),
      )
    },
    onSuccess: () => {
      refrescar()
      setTexto('')
      setHora('')
      setPara('')
      setAbierto(false)
    },
  })

  if (!abierto) {
    return (
      <Button variant="secondary" onClick={() => setAbierto(true)} className="justify-self-start">
        <Plus aria-hidden className="size-4" /> Anotar
      </Button>
    )
  }
  return (
    <form
      className="grid gap-3 rounded-[14px] border border-ln bg-sf2 p-3"
      onSubmit={(e) => {
        e.preventDefault()
        anotar.mutate()
      }}
    >
      <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-[14px] font-semibold">Qué es</legend>
        {tipos.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tipoElegido === t}
            onClick={() => setTipo(t)}
            className={cn('min-h-11 rounded-full border px-4 text-[15px]', tipoElegido === t ? 'border-acT bg-acS font-semibold text-acT' : 'border-ctl bg-sf text-ink2')}
          >
            {t}
          </button>
        ))}
      </fieldset>
      <label className="grid gap-1.5 text-[14px] font-semibold">
        Qué hay que anotar
        <input className="campo min-h-11 px-3 font-normal" value={texto} maxLength={300} onChange={(e) => setTexto(e.target.value)} placeholder="Viene el Dr. Gómez a ver un color" autoFocus required />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5 text-[14px] font-semibold">
          Hora (si la hay)
          <input type="time" step={300} className="campo min-h-11 px-3 font-normal" value={hora} onChange={(e) => setHora(e.target.value)} />
        </label>
        <label className="grid min-w-[180px] flex-1 gap-1.5 text-[14px] font-semibold">
          Para quién
          <select className="campo min-h-11 px-3 font-normal" value={para} onChange={(e) => setPara(e.target.value)}>
            <option value="">Para todos</option>
            <optgroup label="Un rol">
              {['recepcion', 'revision', 'cad', 'produccion', 'control', 'supervision'].map((r) => (
                <option key={r} value={`rol:${r}`}>
                  {nombreRol(r)}
                </option>
              ))}
            </optgroup>
            <optgroup label="Una persona">
              {(config.data?.personas ?? []).map((p) => (
                <option key={p.id} value={`persona:${p.id}`}>
                  {p.nombre}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
      {anotar.error && <Aviso>{anotar.error.message}</Aviso>}
      <div className="flex gap-2">
        <Button type="submit" disabled={anotar.isPending || !texto.trim() || !tipoElegido}>
          Anotar
        </Button>
        <Button type="button" variant="ghost" onClick={() => setAbierto(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

const NOMBRE_CAMPO: Record<string, string> = { color: 'color', material: 'material', soporte: 'soporte', observaciones: 'indicaciones', piezas: 'piezas' }
const VALOR: Record<string, string> = { munon: 'muñón', implante: 'implante' }

/** "color A2 a A3, soporte muñón a implante, implante — a Nobel · Ø 4.3": la diferencia en palabras, sin los nombres internos de los campos. */
export function describirCambios(cambios: { campo: string; antes?: unknown; despues?: unknown }[]) {
  const txt = (v: unknown) => VALOR[String(v ?? '')] ?? (String(v ?? '') || '')
  const partes = cambios
    .filter((d) => !d.campo.startsWith('implante_'))
    .map((d) => `${NOMBRE_CAMPO[d.campo] ?? d.campo} ${txt(d.antes) || '—'} a ${txt(d.despues) || '—'}`)
  const imp = cambios.filter((d) => d.campo.startsWith('implante_'))
  if (imp.length) {
    const unir = (lado: 'antes' | 'despues') => imp.map((d) => (d.campo === 'implante_diametro' && txt(d[lado]) ? `Ø ${txt(d[lado])}` : txt(d[lado]))).filter(Boolean).join(' · ')
    partes.push(`implante ${unir('antes') || '—'} a ${unir('despues') || '—'}`)
  }
  return partes.join(', ')
}

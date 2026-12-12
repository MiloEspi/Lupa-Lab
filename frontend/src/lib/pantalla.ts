/** El ancho de la pantalla, para cuando en el celular cambia qué se muestra y no solo cómo (eso va en CSS). */
import { useSyncExternalStore } from 'react'

function useMedia(consulta: string) {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(consulta)
      m.addEventListener('change', avisar)
      return () => m.removeEventListener('change', avisar)
    },
    () => window.matchMedia(consulta).matches,
  )
}

/** Celular en vertical (por debajo de `sm`). */
export const useCelular = () => useMedia('(max-width: 639.98px)')
/** Sin lugar para el menú lateral fijo (por debajo de `lg`): celular y tableta. */
export const useSinMenuFijo = () => useMedia('(max-width: 1023.98px)')

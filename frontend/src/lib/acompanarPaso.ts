/**
 * El movimiento de la página cuando un paso de un formulario se pliega y se abre otro. Es uno solo y va junto
 * con el pliegue: antes la página se corregía recién cuando los pasos terminaban de moverse, y se veía como un
 * sube y baja.
 */

/** Lo que tarda en plegarse un paso: tiene que coincidir con `.plegable` de identidad.css. */
const MS = 340
const AIRE = 16

const alturaDelPliegue = (paso: HTMLElement) => paso.querySelector<HTMLElement>('.plegable')?.offsetHeight ?? 0
const margenDe = (el: HTMLElement) => parseFloat(getComputedStyle(el).scrollMarginTop) || AIRE
const entre = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)

let cuadro = 0
let soltar = () => {}

/** Lleva `el` derecho desde donde está hasta `hasta` (distancia al borde de arriba de la ventana). */
function deslizar(el: HTMLElement, hasta: number) {
  cancelAnimationFrame(cuadro)
  soltar()
  const desde = el.getBoundingClientRect().top
  const raiz = document.documentElement
  const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : MS
  const mover = (avance: number) => window.scrollBy({ top: el.getBoundingClientRect().top - (desde + (hasta - desde) * avance), behavior: 'instant' })
  if (!ms) return mover(1)

  // El navegador también corrige el scroll cuando cambia el alto de la página: acá se pisaría con esto.
  raiz.style.overflowAnchor = 'none'
  const parar = () => {
    cancelAnimationFrame(cuadro)
    soltar()
  }
  // Si la persona mueve la página, manda ella.
  addEventListener('wheel', parar, { passive: true })
  addEventListener('touchstart', parar, { passive: true })
  soltar = () => {
    raiz.style.overflowAnchor = ''
    removeEventListener('wheel', parar)
    removeEventListener('touchstart', parar)
    soltar = () => {}
  }
  const inicio = performance.now()
  // El pliegue puede arrancar un cuadro después que esto: se sigue sosteniendo la posición hasta que termine.
  const plegando = () => [...document.querySelectorAll('.plegable, .paso-tarjeta')].some((x) => x.getAnimations().some((a) => a instanceof CSSTransition))
  const paso = (ahora: number) => {
    const t = entre((ahora - inicio) / ms, 0, 1)
    if (!el.isConnected) return soltar()
    mover(1 - (1 - t) ** 3)
    if (t < 1 || (plegando() && ahora - inicio < ms * 4)) cuadro = requestAnimationFrame(paso)
    else soltar()
  }
  cuadro = requestAnimationFrame(paso)
}

/**
 * Se abre `abre` y, si había otro abierto, se pliega `cierra`. La cabecera del que se abre queda donde va a
 * caer sola, salvo que se vaya de la pantalla: entonces queda arriba, con el resumen del paso anterior a la
 * vista, y si no entra entero se sube lo necesario.
 */
export function acompanarPaso(abre: HTMLElement, cierra: HTMLElement | null) {
  const desde = abre.getBoundingClientRect().top
  const margen = margenDe(abre)
  const cierraArriba = !!cierra && !!(cierra.compareDocumentPosition(abre) & Node.DOCUMENT_POSITION_FOLLOWING)
  const caeEn = desde - (cierraArriba ? alturaDelPliegue(cierra) : 0)
  const resumenAnterior = cierraArriba ? cierra.offsetHeight - alturaDelPliegue(cierra) + AIRE : 0
  const contenido = abre.querySelector('.plegable')?.firstElementChild?.scrollHeight ?? 0
  const altoFinal = abre.offsetHeight - alturaDelPliegue(abre) + contenido
  const masAbajo = innerHeight - altoFinal - AIRE
  deslizar(abre, masAbajo < margen ? margen : entre(caeEn, Math.min(margen + resumenAnterior, masAbajo), masAbajo))
}

/** No queda nada por completar: se pliega el último paso y queda a mano el botón de confirmar. */
export function acompanarCierre(cierra: HTMLElement | null, boton: HTMLElement) {
  const costado = boton.closest('aside')
  // Con el resumen al costado el botón ya se ve: alcanza con que el paso que se pliega no se escape. En pantallas
  // medianas el resumen baja debajo del formulario, y ahí sí hay que ir a buscarlo.
  if (costado && cierra && costado.getBoundingClientRect().left >= cierra.getBoundingClientRect().right) {
    deslizar(cierra, entre(cierra.getBoundingClientRect().top, margenDe(cierra), innerHeight / 2))
    return
  }
  const desde = boton.getBoundingClientRect().top
  const caeEn = desde - (cierra ? alturaDelPliegue(cierra) : 0)
  deslizar(boton, entre(caeEn, AIRE, innerHeight - boton.offsetHeight - AIRE * 4))
}

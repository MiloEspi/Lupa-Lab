# Identidad visual de Ocludent

Sale de la cabecera del caso (`components/CabeceraCaso.tsx`, `cabecera-caso.css`) y de las
herramientas del caso (`components/ui/herramienta.tsx`). Toda pantalla nueva o que se toque
usa estas piezas (`src/identidad.css`) en lugar de inventar estilos sueltos.

## Lo que la hace reconocible

1. **Rótulo mono + dato en exhibición.** El nombre del dato va en `.rotulo` (IBM Plex Mono,
   versalitas espaciadas); el dato en Bricolage Grotesque, negrita. Nunca dos textos iguales
   uno arriba del otro.
2. **El color dice qué es, siempre igual.** Se usa con una clase `tono-*`:
   - `tono-azul`: tiempo y fechas (lista para, despacho, fecha límite en regla).
   - `tono-violeta`: el caso, su registro y quién lo hace (registrar cambio, responsable, colaboradores).
   - `tono-ambar`: atención (pausa, no llega, vence pronto).
   - `tono-rojo`: urgente, vencido o atrasado.
   - `tono-agua`: imprimir, información.
   - `tono-verde`: hecho.
   - `tono-tinta`: todavía sin dato.
   Siempre con texto o ícono además del color.
3. **Ícono en disco sólido** (`.disco`) con relieve: arriba más claro, sombra del mismo tono.
   Es la marca de "esto es un dato del caso" (como el calendario de "Prometido").
4. **Lo que falta se ve punteado.** Sin responsable, sin hora, sin fecha: `.disco-vacio` y
   `.ficha[data-vacia="true"]`. Nunca un bloque gris lleno con "Sin dato".
5. **Relieve, no bordes de costado.** Las tarjetas llevan brillo arriba (`inset` blanco), una
   sombra larga del tono y radios grandes (18 a 22 px). Nada de `border-left` de color.
6. **Vidrio con velo de color** para lo que se abre o es protagonista: `.vidrio-caso` en la
   cabecera, `.lamina-edicion` para editar algo debajo de su ficha.
7. **Lo indispensable a la vista, el detalle en el hover.** Una tarjeta de caso muestra código,
   etapa, estado, tipo, pieza y odontólogo, y como mucho una señal de apuro. Quién la tiene, el
   trabajo, el material y los avisos menores van al vistazo (`ConVistazo`, con `detalle`).
8. **Movimiento con resorte y corto**: subir 2 px al pasar el mouse, "pop" al elegir. Todo se
   apaga con `prefers-reduced-motion`.

## Piezas

| Pieza | Para qué |
| --- | --- |
| `.ficha` + `tono-*` | Un dato del caso: disco, rótulo, valor, pie. Si se puede cambiar es un `<button>` que abre su lámina (aparece el lápiz). |
| `.lamina-edicion` + `tono-*` | El editor que se abre debajo de una ficha. Título en `.lamina-titulo`. |
| `.chip` (index.css) | Elegir entre opciones: personas, días, horas. Elegido = azul sólido. |
| `.segmentos` | Pocas opciones chicas pegadas a otra elección (los minutos de la hora). |
| `Herramienta` | Acción del caso con su tono. |
| `.boton-tono` + `tono-*` | Botón secundario que lleva el color de su ficha. |

## Cómo se escribe

- Títulos de editor como pregunta: "¿Quién hace Revisión técnica y para cuándo?".
- Botón principal con el resultado: "Asignársela a Raúl", no "Guardar".
- Lo que se va a guardar se muestra antes como ficha (previa), no como frase suelta.

# Identidad visual de Ocludent

Sale de la cabecera del caso (`components/CabeceraCaso.tsx`, `cabecera-caso.css`) y de las
herramientas del caso (`components/ui/herramienta.tsx`). Toda pantalla nueva o que se toque
usa estas piezas (`src/identidad.css`) en lugar de inventar estilos sueltos.

Qué le gusta al usuario y qué componente va con cada tipo de dato: skill `interfaz-lupa`
(`.claude/skills/interfaz-lupa/SKILL.md`). Control: `npm run identidad`.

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
9. **Cada cosa se parece a lo que es.** Personas con avatar, trabajos con su dibujo, piezas como
   dientes, días como hojas de calendario, horas con reloj. Nada de cuadraditos iguales.
10. **Azul es lo que se toca.** El botón principal es azul siempre (`.azul-marca`), también adentro
    de un caso, donde `--ac` es el color de la familia. Ese color pinta la cabecera, no los controles.

## Medidas

- **Letra** (px): 11 rótulo · 13 pie · 14 secundario · 15 cuerpo · 18 dato · 22 título · 28 cifra.
  De 32 para arriba es exhibición y es libre. El valor de un campo mide 16 para que el iPhone no
  haga zoom (lo pone `.campo-nombre`).
- **Radio** (px): 12 chico · 14 bloque · 15 botón · 18 ficha · 22 tarjeta · `full` píldora.

## Piezas

| Pieza | Para qué |
| --- | --- |
| `.ficha` + `tono-*` | Un dato del caso: disco, rótulo, valor, pie. Si se puede cambiar es un `<button>` que abre su lámina (aparece el lápiz). |
| `<Portada>` + `<Kpi>` | La cabecera de una pantalla (vidrio con las luces y el título) y sus números abajo; un `Kpi` con `onClick` además filtra. |
| `.lamina-edicion` + `tono-*` | El editor que se abre debajo de una ficha. Título en `.lamina-titulo`. |
| `.chip` (index.css) | Elegir entre opciones. Elegido = azul suave con una tilde en la esquina (`aria-pressed`); `data-sin-tilde` para los que se quitan con una cruz. |
| `<Field>`, `<FieldTexto>` | Todo campo de texto: el nombre va adentro. `falta` lo marca punteado; `error` y `hint` van abajo. |
| `<BuscadorOpciones>` | Elegir de una lista que crece (odontólogos, catálogo). Agrupa, muestra lo frecuente antes de escribir y se maneja con el teclado. |
| `<SelectorTrabajo>` | Elegir un trabajo: buscador, frecuentes y ramas → familias → tipos. |
| `<SelectorPiezas>`, `<MiniOdontograma>`, `<Diente>` | Piezas FDI dibujadas como dientes. |
| `<DibujoTrabajo>` | El dibujo de un trabajo, con el color de su familia. Se elige por el nombre. |
| `.chip.hoja-dia` | Un día para elegir: día de la semana, número, carga en barra y palabra. |
| `<Reloj>` + `momentoDelDia` | Un horario. |
| `<DienteColor>` | Un color de la guía VITA. |
| `<Segmented>` | Cambiar de vista entre pocas opciones cortas. Es el único selector segmentado. |
| `<Interruptor>` | Sí o no que se aplica al tocarlo. |
| `.boton-decision` | La decisión que cierra una pantalla (aprobar, devolver), con `data-tono`. |
| `.paso-boton` + `.flecha-paso` + `.plegable` | Algo que se despliega: toda la cabecera es el botón, la flecha gira y el cuerpo crece de alto. Con `aria-expanded`, `data-abierto` e `inert` cerrado. Ver `Seccion` en `nuevo-caso.tsx`. |
| `.segmentos` | Pocas opciones chicas pegadas a otra elección (los minutos de la hora). |
| `Herramienta` | Acción del caso con su tono. |
| `.boton-tono` + `tono-*` | Botón secundario que lleva el color de su ficha. |

## Cómo se escribe

- Títulos de editor como pregunta: "¿Quién hace Revisión técnica y para cuándo?".
- Botón principal con el resultado: "Asignársela a Raúl", no "Guardar".
- Lo que se va a guardar se muestra antes como ficha (previa), no como frase suelta.

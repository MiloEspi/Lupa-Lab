---
name: interfaz-lupa
description: Lenguaje visual y gustos de Camilo para las pantallas de Lupa Lab. Usala siempre que crees, cambies o revises algo que se ve en frontend/src (una pantalla, un formulario, una tarjeta, una lista, un botón, un estado vacío), aunque el pedido sea funcional y nadie mencione el diseño.
---

# Interfaz de Lupa Lab

Camilo no quiere dirigir el diseño pantalla por pantalla: tiene que salir bien solo. Esta skill
dice qué le gusta y cómo decidir. Las piezas y su código están en `frontend/IDENTIDAD.md`: leelo
antes de escribir. El modelo a copiar es **Nuevo caso** (`frontend/src/pantallas/nuevo-caso.tsx`).

## La regla principal

**Cada cosa se tiene que parecer a lo que es.** Mirando sin leer se tiene que distinguir una
persona, un tipo de trabajo, un día, una hora, un color. Lo que más le molesta, en sus palabras:
"los componentes cuadraditos insulsos no tienen personalidad y el diseño no ayuda a entender qué
cosas son".

| Si el dato es… | Se muestra con… | Nunca |
| --- | --- | --- |
| Una persona | `<Avatar>` (color estable por persona) + nombre | Un chip con el apellido solo |
| Una clínica o cliente | Ícono de edificio sobre `bg-infoS` + nombre | Igual que una persona |
| Un tipo de trabajo | `<DibujoTrabajo nombre color>` + nombre + familia abajo | Una lista de textos |
| Una pieza dental | `<SelectorPiezas>` / `<MiniOdontograma>` / `<Diente>` | Cuadraditos con números |
| Un color | `<DienteColor hex>` + código VITA, ordenado por letra | Un círculo o el código solo |
| Un día | `.chip.hoja-dia`: día de la semana arriba, número grande, carga | "mar 15/12" en un botón |
| Una hora | `<Reloj hora>` + hora + `momentoDelDia(hora)` | "09:00" suelto |
| Un archivo | Disco `tono-agua` con su ícono + qué es | Solo el nombre del archivo |
| Un estado o una cantidad | Barra o disco de color **y** la palabra ("Con lugar", "Lleno") | Solo el color o solo el número |

Si aparece un tipo de cosa que no está en la tabla, dibujalo en `components/ui/dibujos.tsx`,
usalo en la pantalla y sumá la fila acá.

## Lo que eligió

- **Tarjetas**: vidrio con velo de color y relieve. Nada plano ni gris.
- **Recorridos largos**: pasos que se despliegan con animación, uno abierto por vez. El orden se
  sugiere, no se obliga: cualquiera se abre en cualquier momento y se puede seguir sin completar.
  Cada uno lleva su dibujo (no un número en un círculo punteado) y una flecha grande a la derecha.
  Cerrado muestra lo cargado con una tilde verde, o solo su nombre si falta.
- **Resumen al costado**: lo que se va cargando se ve armarse, con su dibujo, y ahí se confirma. La pieza va en número
  grande (28), sin mini odontograma: los dientes dibujados van solo donde se eligen.
- **Elegido**: azul suave con una tilde en la esquina (`.chip` con `aria-pressed`).
- **Campos**: el nombre adentro, arriba del valor (`<Field>`, `<FieldTexto>`).
- **Botón principal**: azul con relieve, igual en todas las pantallas. Uno solo por vista.
- **Aire**: intermedio. Ni apretado ni una pantalla vacía.

## Cómo se elige entre opciones

La cantidad decide el componente. El catálogo y los odontólogos crecen: pensá la pantalla con 200.

1. **Hasta 4 opciones fijas**: tarjetas `.chip` con dibujo y una línea que explica.
2. **Entre 5 y 12**: chips agrupados por categoría con su rótulo. Nunca una tira sin orden.
3. **Más, o si puede crecer**: `<BuscadorOpciones>`. Las opciones aparecen al escribir, y antes de
   escribir ya muestra las más usadas.
4. **Con jerarquía** (rama, familia, tipo): las ramas dibujadas son lo principal. El buscador y los
   atajos frecuentes van arriba y en chico, así no se corren cuando una rama se despliega. Con una
   rama abierta, las demás se achican a una línea. Ver `components/SelectorTrabajo.tsx`.

Siempre ofrecé primero lo probable: lo que más pide ese odontólogo, el día con lugar, repetir el
último pedido. Si el sistema no sabe cuál es, muestra las posibles y elige la persona; no adivina.

## Formularios

- El orden es el de la conversación: quién, qué, dónde, cómo, cuándo.
- El botón para seguir dice a dónde va ("Seguir con pieza"). Azul si el paso está completo; si no,
  secundario, con "Falta: color. Lo podés completar después" al lado. No lo apagues.
- Lo que no se empezó se ve calmo (gris, "Falta"). El ámbar es solo para lo que quedó a medias.
- Si elegir una opción completa el paso, se avanza solo. Si se está escribiendo, no.
- Se puede cargar todo con el teclado: Enter elige y avanza, y el foco va al paso que se abre.
- Al final se confirma en el resumen del costado. No hagas una pantalla aparte para revisar.
- Lo opcional lo dice y no frena.

## Lo que no va

- Muchos bordes punteados, textos de ayuda y avisos juntos: lo satura. La ayuda va solo en lo abierto.
- Tiras de botones iguales sin dibujo ni orden.
- El mismo control en dos lugares, o dos tiras parecidas sin un rótulo que diga qué elige cada una.
- Un `<select>` para elegir algo importante.
- Barras de color al costado de una tarjeta.
- Teñir botones con el color de la familia: ese color solo pinta la cabecera del caso.
- Letras o radios fuera de la escala (la de `IDENTIDAD.md`).
- En tableros, conclusiones o recomendaciones en lugar de datos.

## Antes de dar por terminada una pantalla

1. `npm run identidad` en `frontend/` sin avisos en lo que cambiaste.
2. Miralo en el navegador a 1280 px y a 375 px. Que nada se corte, se tape ni corra de costado.
3. Recorrelo con el teclado.
4. Tapá los textos con la imaginación: ¿todavía se entiende qué es cada cosa? Si no, falta dibujo.
5. Si Camilo corrige algo del aspecto, sumalo acá en una línea para que no tenga que repetirlo.

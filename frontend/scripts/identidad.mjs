/**
 * Control de identidad visual: avisa lo que se sale del lenguaje de la app antes de que se acumule.
 *
 *   npm run identidad            solo las líneas que cambiaste (contra el último commit)
 *   npm run identidad -- --todo  todo el frontend, con un resumen por regla
 *
 * Mira solo lo cambiado para no frenar a nadie por lo que ya estaba: cada pantalla se pone al día cuando se toca.
 * Si algo está bien aunque rompa una regla, poné `identidad: ok` en un comentario de esa línea y por qué.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const git = (...a) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })

const TEXTOS = [11, 13, 14, 15, 18, 22, 28]
const RADIOS = [12, 14, 15, 18, 22]
const cerca = (lista, n) => lista.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))

const REGLAS = [
  {
    id: 'tamaño de letra',
    ve: (l) => [...l.matchAll(/(?<![\w-])text-\[([\d.]+)px\]/g)].filter(([, n]) => Number(n) < 32 && !TEXTOS.includes(Number(n))).map(([t, n]) => `${t}: usá text-[${cerca(TEXTOS, Number(n))}px]`),
  },
  {
    id: 'radio',
    ve: (l) => [...l.matchAll(/rounded(-[a-z]+)?-\[([\d.]+)px\]/g)].filter(([, , n]) => Number(n) > 6 && !RADIOS.includes(Number(n))).map(([t, p = '', n]) => `${t}: usá rounded${p}-[${cerca(RADIOS, Number(n))}px]`),
  },
  {
    id: 'borde de costado',
    ve: (l) => (/border-l-(\[[3-9]|[248]\b)|inset_[3-9]px_0_0/.test(l) ? ['Nada de barras de color al costado: usá relieve, velo o un borde entero'] : []),
  },
  {
    id: 'campo a mano',
    // Los campos base y los buscadores viven en components/ui. Casillas, archivos y fechas nativas quedan afuera.
    salvo: /components\/ui\/|DondeEsta|scripts\//,
    ve: (l) => (/<(input|textarea)\b/.test(l) && !/type="(checkbox|radio|file|hidden|date|time|range)"/.test(l) && /placeholder|value=/.test(l) ? ['Usá <Field> o <FieldTexto> (nombre adentro), o <BuscadorOpciones> si se elige de una lista'] : []),
  },
  {
    id: 'lista desplegable',
    ve: (l) => (/<select\b/.test(l) ? ['Un <select> esconde las opciones: usá .chip con su dibujo si son pocas, <BuscadorOpciones> si son muchas'] : []),
  },
]

const sirve = (a) => /^src\/.*\.tsx$/.test(a)

/** Las líneas a mirar: [archivo, número, texto]. */
function lineas(todo) {
  const enteras = (archivos) => archivos.filter(sirve).flatMap((a) => readFileSync(join(raiz, a), 'utf8').split(/\r?\n/).map((t, i) => [a, i + 1, t]))
  const nuevos = git('ls-files', '--others', '--exclude-standard').split('\n')
  if (todo) return enteras([...git('ls-files').split('\n').filter((a) => !git('ls-files', '--deleted').split('\n').includes(a)), ...nuevos])
  const salida = enteras(nuevos)
  let archivo = ''
  let n = 0
  for (const l of git('diff', 'HEAD', '-U0', '--relative', '--no-color', '--', 'src').split(/\r?\n/)) {
    if (l.startsWith('+++ ')) archivo = l.slice(6)
    else if (l.startsWith('@@')) n = Number(l.match(/\+(\d+)/)[1])
    else if (l.startsWith('+') && sirve(archivo)) salida.push([archivo, n++, l.slice(1)])
  }
  return salida
}

const todo = process.argv.includes('--todo')
const avisos = lineas(todo).flatMap(([a, n, t]) =>
  t.includes('identidad: ok') ? [] : REGLAS.filter((r) => !r.salvo?.test(a)).flatMap((r) => r.ve(t).map((m) => ({ regla: r.id, donde: `${a}:${n}`, m }))),
)

if (!avisos.length) console.log('Identidad: todo en regla.')
else {
  if (todo) {
    const suma = (clave) => Object.entries(avisos.reduce((o, x) => ({ ...o, [clave(x)]: (o[clave(x)] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])
    console.log('Por regla:')
    for (const [k, v] of suma((x) => x.regla)) console.log(`  ${String(v).padStart(4)}  ${k}`)
    console.log('\nPor archivo:')
    for (const [k, v] of suma((x) => x.donde.split(':')[0]).slice(0, 15)) console.log(`  ${String(v).padStart(4)}  ${k}`)
  } else for (const x of avisos) console.log(`${x.donde}  [${x.regla}] ${x.m}`)
  console.log(`\n${avisos.length} avisos. El porqué de cada regla: frontend/IDENTIDAD.md`)
  // Con --todo informa la deuda que ya había; con los cambios propios, corta.
  process.exitCode = todo ? 0 : 1
}

# Mostrar la app en otra computadora

Un laboratorio de muestra con 200 días de historia (unos 2.800 casos) y un día de trabajo en marcha:
urgentes, pausas, cambios sin leer, cajas tomadas con su hora, pizarrón, menciones y escaneos 3D. Todo
es inventado. El tablero no tiene números escritos: los calcula de esos casos, igual que en el uso real.

## En tu casa, una vez

Necesitás Docker Desktop, Python 3.12, Node 22 e internet. Con Docker Desktop abierto:

```powershell
git pull
.\presentacion.cmd
```

Tarda unos minutos: instala lo que falta, carga los datos y abre el navegador ya adentro, como administración.

## El día de la reunión

Abrí Docker Desktop y volvé a correrlo **ese mismo día**, un rato antes. Las fechas se cuentan desde
el momento de la carga: con datos de ayer, lo prometido para hoy aparece atrasado. Tarda alrededor de
un minuto y no necesita internet si no cambió nada desde la última vez.

| Para | Comando |
|---|---|
| Ponerle el nombre del laboratorio que visitás | `.\presentacion.ps1 -Nombre "Laboratorio Pérez"` |
| Abrirla sin volver a empezar | `.\presentacion.ps1 -SinCargar` |
| Entrar con otros roles | `.\presentacion.ps1 -ConIngreso` |

Si Windows no deja correr el `.ps1`, usá `presentacion.cmd` con los mismos agregados. Para pasar de un
modo de ingreso al otro, cerrá antes las dos ventanas minimizadas.

Con `-ConIngreso` entrás con `recepcion@`, `revision@`, `cad@`, `produccion@`, `control@` o `admin@`
`demo.lupalab.local` y la `SEMILLA_PASSWORD` de `backend/.env`.

## Qué tener en cuenta

- Cada carga **borra lo que se haya hecho en la presentación anterior** y empieza de nuevo. Usa una base
  aparte (`lupalab_presentacion`): la de desarrollo no se toca.
- Al terminar de cargar dice qué casos tienen la corona diseñada sobre el escaneo: son los mejores para abrir.
- El tablero dice "Historia simulada". Es a propósito: los números no son de un laboratorio real.
- Los odontólogos no tienen WhatsApp, para no escribirle a un desconocido. Si querés mostrar el envío,
  cargale tu número a uno en Clientes.
- Es solo para esta computadora. En producción no corre (exige `DEBUG`).

"""
El orden de qué hacer primero (S14e, docs/14 §12). Vive acá y en ningún otro lado: Mis cajas, el
Despacho, "Hoy", la cola de Prioridades y "Para atender" del Tablero piden el nivel y la clave de
orden a este módulo. Nadie vuelve a ordenar por su cuenta, así un cambio de criterio se hace una vez.

De más a menos urgente: un urgente (el odontólogo paga el recargo y el laboratorio deja todo), un
cambio de ficha sin leer (hay que leerlo antes de seguir), lo demorado, lo que no llega, lo atrasado,
lo que está esperando (revisión técnica, el odontólogo) y, por último, lo que va bien, por vencimiento.

La prioridad manual del odontólogo (alta, normal o baja, la pone Supervisión) desempata dentro de un
mismo vencimiento: nunca adelanta algo que vence después. Los vencimientos salen de los horarios de
despacho, así que muchos casos comparten la misma hora exacta y el desempate sí se usa.
"""

from datetime import date
from enum import IntEnum


class Nivel(IntEnum):
    URGENTE = 0
    CAMBIO_SIN_LEER = 1
    DEMORADA = 2
    NO_LLEGA = 3
    ATRASADO = 4
    ESPERANDO = 5
    NORMAL = 6


#: Cómo se llama cada nivel en la API (`grupo` de la cola, `tipo` de "Para atender").
NOMBRES = {
    Nivel.URGENTE: 'urgente',
    Nivel.CAMBIO_SIN_LEER: 'sin_leer',
    Nivel.DEMORADA: 'demorada',
    Nivel.NO_LLEGA: 'no_llega',
    Nivel.ATRASADO: 'atrasado',
    Nivel.ESPERANDO: 'esperando',
    Nivel.NORMAL: 'normal',
}
POR_NOMBRE = {nombre: nivel for nivel, nombre in NOMBRES.items()}
#: Los motivos que usa "Para atender" y no son un nivel propio caen en el que corresponde:
#: esperar al odontólogo y un problema de producción piden atención sin tener un plazo.
POR_NOMBRE.update({'espera': Nivel.ESPERANDO, 'problema': Nivel.ESPERANDO})


def nivel(
    *,
    urgente=False,
    cambio_sin_leer=False,
    demorada=False,
    no_llega=False,
    atrasado=False,
    esperando=False,
) -> Nivel:
    """El motivo más fuerte de un caso (o de una caja). El resto se muestra, pero no decide el lugar."""
    if urgente:
        return Nivel.URGENTE
    if cambio_sin_leer:
        return Nivel.CAMBIO_SIN_LEER
    if demorada:
        return Nivel.DEMORADA
    if no_llega:
        return Nivel.NO_LLEGA
    if atrasado:
        return Nivel.ATRASADO
    if esperando:
        return Nivel.ESPERANDO
    return Nivel.NORMAL


def nivel_de_motivo(motivo: str) -> Nivel:
    return POR_NOMBRE.get(motivo, Nivel.NORMAL)


#: Prioridad del odontólogo → lugar dentro de un mismo vencimiento.
PESO_ODONTOLOGO = {'alta': 0, 'normal': 1, 'baja': 2}


def clave(
    nivel_: Nivel, *, frenado=False, le_toca=True, cuando=None, fecha=None, numero=0, prioridad_odontologo='normal'
) -> tuple:
    """La clave para `sort`. Lo frenado (pausa o espera del odontólogo: no se puede trabajar) va
    después de todo lo que sí, pero un urgente frenado sigue antes que un común frenado. Dentro de
    un nivel va primero lo que le toca a quien mira (su rol), después lo que vence antes (sin fecha,
    al final) y, con el mismo vencimiento, el odontólogo de prioridad alta antes que el de baja."""
    return (
        frenado,
        nivel_,
        not le_toca,
        cuando.timestamp() if cuando is not None else float('inf'),
        PESO_ODONTOLOGO.get(prioridad_odontologo, 1),
        fecha or date.max,
        numero,
    )

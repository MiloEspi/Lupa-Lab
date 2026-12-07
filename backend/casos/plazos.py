"""
Plazo de cada etapa (charla con Ocludent, 06/12/2026): "el fresado de tal pieza tiene que estar
antes del 28; si el 28 no está, aparece en piezas demoradas".

El caso se promete para un día y un horario de despacho. Cada paso de la ruta dice cuántos días
hábiles lleva. El vencimiento de cada etapa se cuenta hacia atrás desde el despacho: la última
vence a la hora del despacho, y cada etapa corre a las anteriores tantos días hábiles como lleva.
Las reglas de "qué es demorado" viven acá y en ningún otro lado.

Compromiso (S14c): quien tiene la etapa dice a qué hora la termina; si es después del
vencimiento, "no llega". Feriados: los carga el laboratorio y se saltean como los fines de semana.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone

from .models import Caso, EtapaTrabajo


def momento_de_despacho(caso):
    """Cuándo sale el caso: el día prometido, a su horario o al fin de la jornada."""
    if caso.fecha_prometida is None:
        return None
    laboratorio = caso.laboratorio
    hora = caso.hora_despacho or laboratorio.fin_de_jornada
    return datetime.combine(caso.fecha_prometida, hora, tzinfo=ZoneInfo(laboratorio.zona_horaria))


def es_habil(fecha, feriados=()):
    """Lunes a viernes y no feriado del laboratorio."""
    return fecha.weekday() < 5 and fecha not in feriados


def restar_dias_habiles(momento, dias, feriados=()):
    """Misma hora, `dias` días hábiles antes: se saltean fines de semana y feriados."""
    while dias > 0:
        momento -= timedelta(days=1)
        if es_habil(momento.date(), feriados):
            dias -= 1
    return momento


def calcular_vencimientos(caso, trabajos=None):
    """Recalcula el vencimiento de cada etapa de cada trabajo. No toca lo que Supervisión
    fijó a mano: eso lo decidió una persona."""
    despacho = momento_de_despacho(caso)
    feriados = set(caso.laboratorio.feriados)
    for trabajo in trabajos if trabajos is not None else caso.trabajos.all():
        etapas = list(trabajo.etapas.all())
        momento = despacho
        cambiadas = []
        for etapa in reversed(etapas):
            if not etapa.vence_a_mano and etapa.vence != momento:
                etapa.vence = momento
                cambiadas.append(etapa)
            if momento is not None:
                momento = restar_dias_habiles(momento, etapa.dias, feriados)
        EtapaTrabajo.objects.bulk_update(cambiadas, ['vence'])


def recalcular_laboratorio(laboratorio):
    """Al cambiar los feriados, los casos abiertos con fecha se recalculan (menos lo fijado a
    mano). Los entregados y cancelados quedan como estaban: son historia."""
    casos = Caso.objects.filter(
        laboratorio=laboratorio, estado=Caso.Estado.ABIERTO, fecha_prometida__isnull=False
    ).prefetch_related('trabajos__etapas')
    for caso in casos:
        caso.laboratorio = laboratorio  # con los feriados nuevos, sin volver a leerlo
        calcular_vencimientos(caso)


def esta_demorada(etapa, ahora=None):
    """En curso y con el vencimiento pasado. Una etapa hecha tarde ya no está demorada:
    lo que importa es lo que hay que mover ahora."""
    return (
        etapa.estado == EtapaTrabajo.Estado.EN_CURSO
        and etapa.vence is not None
        and etapa.vence < (ahora or timezone.now())
    )


def no_llega(etapa):
    """Quien la tiene se comprometió a una hora posterior al vencimiento: se sabe antes de que
    la pieza se demore, y hay tiempo de mover algo."""
    return (
        etapa.estado == EtapaTrabajo.Estado.EN_CURSO
        and etapa.compromiso is not None
        and etapa.vence is not None
        and etapa.compromiso > etapa.vence
    )


def compromiso_vencido(etapa, ahora=None):
    """Pasó la hora que dijo y la etapa sigue abierta: que la actualice."""
    return (
        etapa.estado == EtapaTrabajo.Estado.EN_CURSO
        and etapa.compromiso is not None
        and etapa.compromiso < (ahora or timezone.now())
    )

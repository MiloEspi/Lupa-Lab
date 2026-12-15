"""Alta rápida para lo artesanal (S14e, plan de diciembre §8).

Conviven lo digital y lo artesanal: el odontólogo que trabaja "a mano" llama por teléfono o manda
la impresión con el cadete, y Recepción tiene que anotar el pedido en menos de 30 segundos. Entra
con lo mínimo (odontólogo, trabajo, pieza, día y horario) y queda la marca `ficha_por_completar`.
El resto se completa después, cuando llega la impresión: eso no es un cambio del odontólogo, así
que no crea una versión nueva, no frena el caso y no le cuenta un cambio en su perfil.
"""

from django.db import transaction
from rest_framework.exceptions import ValidationError

from auditoria.servicios import registrar
from cuentas.permisos import Accion, exigir

from .models import Caso, RevisionFicha, foto_de_trabajos
from .servicios import crear_caso


def clinica_de(profesional, cliente=None):
    """La clínica del caso: la elegida (si es una de las suyas) o la única con la que trabaja.
    Con varias hay que elegir; sin ninguna, va por el alta completa."""
    clinicas = list(profesional.clientes.filter(activo=True))
    if cliente is not None:
        if cliente not in clinicas:
            raise ValidationError(
                {'cliente': [f'{profesional.nombre_completo} no trabaja con {cliente.razon_social}.']}
            )
        return cliente
    if len(clinicas) == 1:
        return clinicas[0]
    if not clinicas:
        raise ValidationError(
            {'cliente': [f'{profesional.nombre_completo} no tiene clínica cargada: usá el alta completa.']}
        )
    raise ValidationError({'cliente': [f'{profesional.nombre_completo} trabaja con varias clínicas: elegí una.']})


def alta_rapida(request, *, profesional, item, piezas, cliente=None, llega_impresion=True, **datos):
    exigir(request.membresia, Accion.CREAR_CASO, 'Tu rol no puede crear casos.')
    return crear_caso(
        request,
        cliente=clinica_de(profesional, cliente),
        profesional=profesional,
        trabajos=[{'item': item, 'piezas': {pieza: {} for pieza in piezas}}],
        llega_impresion=llega_impresion,
        ficha_por_completar=True,
        **datos,
    )


@transaction.atomic
def completar_ficha(request, caso, *, trabajos, **datos_caso):
    """`trabajos` es [(trabajo, {campo: valor})] ya validado con las reglas del alta; `datos_caso`
    trae paciente u observaciones del caso, si vinieron."""
    exigir(request.membresia, Accion.CREAR_CASO, 'Tu rol no puede completar fichas.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    if caso.estado != Caso.Estado.ABIERTO:
        raise ValidationError({'detail': f'El caso está {caso.get_estado_display().lower()}: no se puede cambiar.'})
    if not caso.ficha_por_completar:
        raise ValidationError({'detail': 'La ficha ya está completa: los cambios van por "Registrar cambio".'})
    antes = foto_de_trabajos(caso)
    for trabajo, campos in trabajos:
        for campo, valor in campos.items():
            setattr(trabajo, campo, valor)
        if campos:
            trabajo.save(update_fields=list(campos))
    for campo, valor in datos_caso.items():
        setattr(caso, campo, valor)
    caso.ficha_por_completar = False
    caso.save(update_fields=[*datos_caso, 'ficha_por_completar'])
    despues = foto_de_trabajos(caso)
    # La versión 1 se termina de escribir: es la ficha del alta, ahora completa.
    RevisionFicha.objects.filter(caso=caso, version=1).update(trabajos=despues)
    registrar(request, 'ficha_completada', caso, antes={'trabajos': antes}, despues={'trabajos': despues, **datos_caso})
    return caso

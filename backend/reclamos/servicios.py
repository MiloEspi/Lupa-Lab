"""Las reglas de los reclamos. Lo que cambia algo se audita después de guardar."""

from django.db import transaction
from rest_framework.exceptions import ValidationError

from auditoria.servicios import registrar
from casos import servicios as casos
from casos.models import CAMPOS_DE_FICHA, Caso
from cuentas.permisos import Accion, exigir
from hilo.servicios import mensaje_de_sistema

from .models import Reclamo


def motivo_valido(laboratorio, motivo: str) -> str:
    """El motivo tal como está en la lista del laboratorio (sin importar mayúsculas), o un error."""
    buscado = (motivo or '').strip().casefold()
    for opcion in laboratorio.motivos_de_reclamo:
        if opcion.casefold() == buscado:
            return opcion
    raise ValidationError({'motivo': [f'Elegí uno de: {", ".join(laboratorio.motivos_de_reclamo)}.']})


def _trabajos_para_rehacer(caso):
    """Los mismos trabajos, con la ficha como quedó al entregar."""
    return [
        {'item': t.item, **{campo: getattr(t, campo) for campo in CAMPOS_DE_FICHA}}
        for t in caso.trabajos.select_related('item').order_by('orden')
    ]


@transaction.atomic
def registrar_reclamo(request, caso, *, motivo, detalle='', rehacer=False, fecha_prometida=None):
    """Un reclamo sobre un caso entregado. Si hay que rehacer, abre un caso nuevo con el mismo
    odontólogo, cliente, paciente y ficha, que pasa por Recepción como cualquier otro."""
    membresia = request.membresia
    exigir(membresia, Accion.REGISTRAR_RECLAMO, 'Un reclamo lo registra Recepción o Supervisión.')
    if caso.estado != Caso.Estado.ENTREGADO:
        raise ValidationError({'detail': 'Solo se reclama sobre un caso entregado.'})
    motivo = motivo_valido(membresia.laboratorio, motivo)
    detalle = (detalle or '').strip()
    nuevo = None
    if rehacer:
        texto = f'Rehace {caso.codigo} por un reclamo ({motivo.lower()}).'
        nuevo = casos.crear_caso(
            request,
            trabajos=_trabajos_para_rehacer(caso),
            cliente=caso.cliente,
            profesional=caso.profesional,
            paciente=caso.paciente,
            fecha_prometida=fecha_prometida,
            observaciones=f'{texto} {detalle}'.strip(),
        )
    reclamo = Reclamo.objects.create(
        laboratorio=membresia.laboratorio,
        caso=caso,
        motivo=motivo,
        detalle=detalle,
        registrado_por=membresia,
        caso_rehecho=nuevo,
    )
    registrar(
        request,
        'reclamo_registrado',
        caso,
        despues={'motivo': motivo, 'detalle': detalle, 'caso_rehecho': str(nuevo.pk) if nuevo else None},
    )
    aviso = f'Reclamo del odontólogo: {motivo.lower()}.'
    if detalle:
        aviso += f' {detalle}'
    if nuevo is not None:
        aviso += f' Se abrió {nuevo.codigo} para rehacerlo.'
        mensaje_de_sistema(nuevo, f'Este caso rehace {caso.codigo}: reclamo por {motivo.lower()}.')
    mensaje_de_sistema(caso, aviso)
    return reclamo

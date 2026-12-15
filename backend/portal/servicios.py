"""Lo que el odontólogo puede hacer: cargar un pedido, sumarle archivos y mandarlo firmado."""

from datetime import timedelta

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from archivos.models import Archivo, VersionEscaneo
from auditoria.servicios import registrar
from casos.models import Caso, RevisionFicha, Trabajo, foto_de_trabajos
from casos.plazos import calcular_vencimientos
from casos.servicios import _copiar_ruta, siguiente_numero

from .sesion import autor_de

MALLAS = {'stl', 'ply', 'obj'}


def primer_dia_posible(laboratorio, dias_minimos):
    dia, faltan = timezone.localdate(), max(dias_minimos, 1)
    while faltan:
        dia += timedelta(days=1)
        if dia.weekday() < 5 and dia not in laboratorio.feriados:
            faltan -= 1
    return dia


def validar_fecha_pedida(laboratorio, fecha, trabajos):
    if fecha is None:
        return
    minimo = primer_dia_posible(laboratorio, max(t['item'].dias_minimos or 3 for t in trabajos))
    if fecha < minimo:
        raise ValidationError({'fecha_pedida': [f'Para este trabajo, desde el {minimo.strftime("%d/%m")}.']})
    if fecha.weekday() >= 5 or fecha in laboratorio.feriados:
        raise ValidationError({'fecha_pedida': ['Ese día el laboratorio no entrega.']})


def crear_pedido(request, profesional, *, trabajos, **datos):
    """El caso nace «por confirmar» y sin fecha prometida: el laboratorio no se compromete con
    una fecha que no eligió. La que pide el odontólogo queda aparte."""
    laboratorio, autor = profesional.laboratorio, autor_de(profesional)
    validar_fecha_pedida(laboratorio, datos.get('fecha_pedida'), trabajos)
    caso = Caso.objects.create(
        laboratorio=laboratorio,
        numero=siguiente_numero(laboratorio),
        creado_por=autor,
        profesional=profesional,
        por_confirmar=True,
        orden_origen=Caso.OrigenOrden.DIGITAL,
        **datos,
    )
    for orden, datos_trabajo in enumerate(trabajos, start=1):
        _copiar_ruta(Trabajo.objects.create(caso=caso, orden=orden, **datos_trabajo))
    calcular_vencimientos(caso)
    RevisionFicha.objects.create(caso=caso, version=1, trabajos=foto_de_trabajos(caso), creada_por=autor)
    registrar(
        request,
        'caso_creado',
        caso,
        despues={'numero': caso.numero, 'trabajos': len(trabajos), 'portal': True},
        usuario=autor,
        laboratorio=laboratorio,
    )
    return caso


def cerrar_pedido(request, profesional, caso, *, firma=None):
    """Último paso, con los archivos ya subidos: arma la primera versión del escaneo y, si firmó,
    deja la orden firmada con lo que decía al momento de firmar."""
    autor, laboratorio = autor_de(profesional), profesional.laboratorio
    listos = caso.archivos.filter(estado=Archivo.Estado.LISTO)
    mallas = list(listos.filter(tipo=Archivo.Tipo.ESCANEO, formato__in=MALLAS, version__isnull=True))
    if mallas and not caso.versiones.exists():
        version = VersionEscaneo.objects.create(
            caso=caso,
            numero=1,
            origen=VersionEscaneo.Origen.INICIAL,
            descripcion='Escaneo del odontólogo',
            incluye_base=True,
            creada_por=autor,
        )
        Archivo.objects.filter(pk__in=[a.pk for a in mallas]).update(version=version)
    if firma is None:
        return caso
    if caso.orden_firmada:
        raise ValidationError({'firma': ['La orden de este pedido ya está firmada.']})
    imagen = listos.filter(pk=firma, tipo=Archivo.Tipo.ORDEN).first()
    if imagen is None:
        raise ValidationError({'firma': ['La firma no llegó. Probá de nuevo.']})
    caso.orden_firmada, caso.orden_fecha = True, timezone.localdate()
    caso.save(update_fields=['orden_firmada', 'orden_fecha', 'actualizado'])
    # La evidencia la arma el servidor: quién, cuándo, desde dónde y qué decía el pedido.
    registrar(
        request,
        'orden_firmada',
        caso,
        despues={
            'firmante': profesional.nombre_completo,
            'mail': profesional.email,
            'paciente': caso.paciente,
            'trabajos': foto_de_trabajos(caso),
            'imagen_sha256': imagen.sha256,
        },
        usuario=autor,
        laboratorio=laboratorio,
    )
    return caso

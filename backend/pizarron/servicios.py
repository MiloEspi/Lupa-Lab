"""Las reglas del pizarrón. Cada acción que cambia algo se audita después de guardar."""

from datetime import time

from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from auditoria.servicios import registrar
from cuentas.models import Membresia, Rol

from .models import NotaDelDia

_CAMPOS = ['fecha', 'hora', 'tipo', 'texto', 'profesional', 'cliente', 'caso', 'para_membresia', 'para_rol']


def foto(nota) -> dict:
    """La nota tal como está, para la auditoría (antes y después)."""
    valores = {}
    for campo in _CAMPOS:
        valor = (
            getattr(nota, f'{campo}_id', None)
            if campo in ('profesional', 'cliente', 'caso', 'para_membresia')
            else getattr(nota, campo)
        )
        valores[campo] = (
            valor.strftime('%H:%M') if isinstance(valor, time) else (str(valor) if valor is not None else None)
        )
    return valores


def _consulta():
    return NotaDelDia.objects.select_related(
        'profesional',
        'cliente',
        'caso',
        'para_membresia__usuario',
        'creada_por__usuario',
        'hecha_por__usuario',
    ).prefetch_related('caso__trabajos__item__familia')


def _orden(nota):
    # Lo pendiente primero, por hora; lo sin hora después de lo que tiene; lo hecho al final.
    return (nota.hecha, nota.hora is None, nota.hora or time.min, nota.creado)


def notas_del_dia(laboratorio, fecha):
    notas = list(_consulta().filter(laboratorio=laboratorio, fecha=fecha))
    return sorted(notas, key=_orden)


def notas_para(membresia, fecha):
    """Lo que está anotado para esta persona (o para uno de sus roles) y todavía no se hizo."""
    notas = _consulta().filter(
        Q(para_membresia=membresia) | Q(para_rol__in=list(membresia.roles)),
        laboratorio=membresia.laboratorio,
        fecha=fecha,
        hecha_en__isnull=True,
    )
    return sorted(notas, key=_orden)


def puede_cambiar(membresia, nota) -> bool:
    """Editar o borrar una nota: su autor, o Supervisión. Marcarla como hecha es de todos."""
    from cuentas.permisos import Accion, puede

    if not puede(membresia, Accion.USAR_PIZARRON):
        return False
    return nota.creada_por_id == membresia.id or Rol.SUPERVISION in membresia.roles


def _exigir_que_pueda_cambiar(membresia, nota):
    if not puede_cambiar(membresia, nota):
        raise PermissionDenied('Esta nota la cambia quien la anotó o Supervisión.')


def crear(request, datos):
    membresia = request.membresia
    nota = NotaDelDia.objects.create(laboratorio=membresia.laboratorio, creada_por=membresia, **datos)
    registrar(request, 'nota_creada', nota, despues=foto(nota))
    return nota


def editar(request, nota, datos):
    _exigir_que_pueda_cambiar(request.membresia, nota)
    antes = foto(nota)
    # Anotar "para una persona" saca el rol y al revés: nunca quedan los dos.
    if datos.get('para_membresia') is not None and 'para_rol' not in datos:
        datos['para_rol'] = None
    if datos.get('para_rol') is not None and 'para_membresia' not in datos:
        datos['para_membresia'] = None
    for campo, valor in datos.items():
        setattr(nota, campo, valor)
    nota.save()
    registrar(request, 'nota_editada', nota, antes=antes, despues=foto(nota))
    return nota


def marcar_hecha(request, nota, hecha: bool):
    membresia = request.membresia
    nota.hecha_en, nota.hecha_por = (timezone.now(), membresia) if hecha else (None, None)
    nota.save(update_fields=['hecha_en', 'hecha_por', 'actualizado'])
    registrar(request, 'nota_hecha', nota, despues={'hecha': hecha})
    return nota


def borrar(request, nota):
    _exigir_que_pueda_cambiar(request.membresia, nota)
    antes, pk = foto(nota), nota.pk
    nota.delete()
    nota.pk = pk  # Django lo borra del objeto; la auditoría necesita saber de cuál fue.
    registrar(request, 'nota_borrada', nota, antes=antes)


def personas_para_anotar(laboratorio):
    """A quién se le puede dejar una nota: el equipo activo (la cuenta de la tele no trabaja)."""
    miembros = (
        Membresia.objects.filter(laboratorio=laboratorio, activa=True, tipo=Membresia.Tipo.EQUIPO)
        .select_related('usuario')
        .order_by('usuario__nombre', 'usuario__apellido', 'usuario__email')
    )
    return [
        {'id': m.id, 'nombre': m.usuario.nombre_visible, 'roles': list(m.roles)}
        for m in miembros
        if any(rol != Rol.PANTALLA for rol in m.roles)
    ]

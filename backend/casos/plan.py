"""
Plan del día por etapa (S14f). Lo pidió el laboratorio: que cada uno diga qué va a hacer hoy y
mañana, con horario, para que el jefe lo vea y las etapas que siguen se organicen con eso.

No es texto libre: cada renglón es una etapa de un caso ("Corona C-0123 · Fresado · jueves · lista
para las 14:00"). Tomar la etapa es asignársela: la etapa guarda quién la tiene (`asignada_a`) y para
cuándo (`compromiso`, "lista para"), también antes de que empiece. Supervisión asigna o reasigna
(acción `reasignar`). Cada compromiso queda en `CompromisoEtapa`, para comparar lo primero que se
dijo con cuándo se terminó.

Se toma lo que ya se puede hacer (la etapa en curso) o lo que llega dentro del plan: la etapa que
sigue, si quien tiene la anterior ya dijo para cuándo la termina, y para después de esa hora. Con el
caso en CAD no se promete el Maquillaje: no se sabe cuándo llega y la caja quedaría reservada a
nombre de alguien que quizá esté tapado. Pregunta abierta al laboratorio.

Todo el equipo ve todos los planes: el de Maquillaje sabe para qué hora sale el Fresado del caso 24.
Si se cumplió (a tiempo, tarde, no llegó) lo ve solo Supervisión: no se arma un ranking público.
La ventana del plan es un dato del laboratorio (`habiles_del_plan`): hoy y el próximo día hábil.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from auditoria.servicios import registrar
from cuentas.models import Membresia, Rol
from cuentas.permisos import Accion, exigir, puede, puede_avanzar_etapa

from .models import Caso, ColaboradorEtapa, CompromisoEtapa, EtapaTrabajo
from .plazos import es_habil, no_llega

_DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
#: Quienes tienen plan: los que trabajan etapas. Administración y la tele, no.
ROLES_CON_PLAN = {Rol.RECEPCION, Rol.REVISION, Rol.CAD, Rol.PRODUCCION, Rol.CONTROL, Rol.SUPERVISION}


class TomadaPorOtro(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'Esta etapa la tomó otra persona.'


def _nombre(membresia):
    return membresia.usuario.nombre_visible if membresia is not None else None


def ventana(laboratorio, ahora=None):
    """Hasta cuándo llega el plan: el fin de la jornada del último día que abarca (hoy y los
    días hábiles siguientes que fije el laboratorio)."""
    zona = ZoneInfo(laboratorio.zona_horaria)
    dia = (ahora or timezone.now()).astimezone(zona).date()
    faltan = laboratorio.habiles_del_plan
    while faltan > 0:
        dia += timedelta(days=1)
        if es_habil(dia, laboratorio.feriados):
            faltan -= 1
    return datetime.combine(dia, laboratorio.fin_de_jornada, tzinfo=zona)


def _texto(momento):
    local = timezone.localtime(momento)
    return f'{_DIAS[local.weekday()]} {local.day}/{local.month} a las {local:%H:%M}'


def anotar_compromiso(etapa, quien, para, registrado_por, ahora):
    """Deja la etapa en manos de `quien`, lista para `para`, y lo guarda en la historia."""
    etapa.asignada_a, etapa.asignada_en = quien, ahora
    etapa.asignada_por = registrado_por
    etapa.compromiso, etapa.compromiso_por, etapa.compromiso_en = para, quien, ahora
    etapa.save(
        update_fields=['asignada_a', 'asignada_por', 'asignada_en', 'compromiso', 'compromiso_por', 'compromiso_en']
    )
    CompromisoEtapa.objects.create(etapa=etapa, membresia=quien, para=para, registrado_por=registrado_por)


def exigir_libre_o_mia(membresia, etapa):
    """Una etapa que tomó otro no se pisa: la reasigna Supervisión (pregunta abierta al laboratorio)."""
    if etapa.asignada_a_id and etapa.asignada_a_id != membresia.pk and not puede(membresia, Accion.REASIGNAR):
        raise TomadaPorOtro(
            f'"{etapa.nombre}" la tomó {_nombre(etapa.asignada_a)}: si la tenés que hacer vos, pedile a '
            'Supervisión que te la pase.'
        )


def _anterior_y_actual(etapa):
    etapas = list(etapa.trabajo.etapas.select_related('asignada_a__usuario').order_by('orden'))
    anterior = next((e for e in reversed(etapas) if e.orden < etapa.orden), None)
    actual = next((e for e in etapas if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
    return anterior, actual


def exigir_que_llegue(etapa, para):
    """Una etapa que todavía no empezó se toma solo si es la que sigue y quien tiene la anterior ya
    dijo para cuándo la termina; y para después de esa hora."""
    if etapa.estado != EtapaTrabajo.Estado.PENDIENTE:
        return
    anterior, actual = _anterior_y_actual(etapa)
    if anterior is None or anterior.estado != EtapaTrabajo.Estado.EN_CURSO:
        donde = f'está en {actual.nombre}' if actual is not None else 'no está en curso'
        raise ValidationError(
            {
                'detail': f'Todavía no: el trabajo {donde}. '
                f'"{etapa.nombre}" se planifica cuando le llegue a la etapa anterior.'
            }
        )
    if anterior.compromiso is None:
        raise ValidationError(
            {
                'detail': f'Todavía no: "{anterior.nombre}" no tiene hora. '
                'Se toma cuando quien la tiene diga para cuándo la termina.'
            }
        )
    if para <= anterior.compromiso:
        raise ValidationError({'para': [f'Te llega el {_texto(anterior.compromiso)}: elegí una hora posterior.']})


def _caso_abierto(etapa):
    caso = Caso.objects.select_for_update().get(pk=etapa.trabajo.caso_id)
    if caso.estado != Caso.Estado.ABIERTO:
        raise ValidationError({'detail': f'El caso está {caso.get_estado_display().lower()}: no se planifica.'})
    return caso


@transaction.atomic
def tomar(request, etapa, *, para, membresia=None):
    """La toma quien tiene su rol, o Supervisión se la asigna a alguien que lo tenga."""
    yo = request.membresia
    exigir(yo, Accion.PLANIFICAR_DIA, 'Tu rol no planifica etapas.')
    caso = _caso_abierto(etapa)
    etapa = EtapaTrabajo.objects.select_for_update(of=('self',)).select_related('asignada_a__usuario').get(pk=etapa.pk)
    if etapa.estado == EtapaTrabajo.Estado.HECHA:
        raise ValidationError({'detail': f'"{etapa.nombre}" ya está hecha.'})
    para_otro = membresia is not None and membresia.pk != yo.pk
    if para_otro:
        exigir(yo, Accion.REASIGNAR, 'Asignarle una etapa a otra persona lo hace Supervisión.')
        if not membresia.activa or not puede_avanzar_etapa(membresia, etapa):
            raise ValidationError({'membresia': [f'{_nombre(membresia)} no hace "{etapa.nombre}".']})
        quien = membresia
    else:
        if not puede_avanzar_etapa(yo, etapa):
            raise PermissionDenied(f'"{etapa.nombre}" la hace {etapa.get_rol_display()}.')
        exigir_libre_o_mia(yo, etapa)
        quien = yo
    ahora = timezone.now()
    if para <= ahora:
        raise ValidationError({'para': ['Esa hora ya pasó.']})
    hasta = ventana(caso.laboratorio, ahora)
    if para > hasta:
        raise ValidationError(
            {'para': [f'El plan llega hasta el {_texto(hasta)}. Lo que sigue se planifica más adelante.']}
        )
    exigir_que_llegue(etapa, para)
    antes = {
        'asignada_a': _nombre(etapa.asignada_a),
        'para': etapa.compromiso.isoformat() if etapa.compromiso else None,
    }
    anotar_compromiso(etapa, quien, para, yo, ahora)
    # Si se la pasan a quien colaboraba, ahora es el responsable: deja de figurar como colaborador.
    etapa.colaboraciones.filter(membresia=quien).delete()
    registrar(
        request,
        'etapa_asignada' if para_otro else 'etapa_tomada',
        caso,
        antes={'etapa': etapa.nombre, **antes},
        despues={
            'trabajo': str(etapa.trabajo_id),
            'etapa': etapa.nombre,
            'asignada_a': _nombre(quien),
            'para': para.isoformat(),
            'no_llega': no_llega(etapa),
        },
    )
    return etapa


@transaction.atomic
def soltar(request, etapa):
    """Quien la tomó (o Supervisión) la deja libre. La historia de compromisos queda."""
    yo = request.membresia
    exigir(yo, Accion.PLANIFICAR_DIA, 'Tu rol no planifica etapas.')
    caso = _caso_abierto(etapa)
    etapa = EtapaTrabajo.objects.select_for_update(of=('self',)).select_related('asignada_a__usuario').get(pk=etapa.pk)
    if etapa.asignada_a_id is None:
        raise ValidationError({'detail': f'"{etapa.nombre}" no la tiene nadie.'})
    if etapa.asignada_a_id != yo.pk and not puede(yo, Accion.REASIGNAR):
        raise PermissionDenied('La suelta quien la tomó, o Supervisión.')
    antes = {
        'asignada_a': _nombre(etapa.asignada_a),
        'para': etapa.compromiso.isoformat() if etapa.compromiso else None,
    }
    etapa.asignada_a = etapa.asignada_por = etapa.asignada_en = None
    etapa.compromiso = etapa.compromiso_por = etapa.compromiso_en = None
    etapa.save(
        update_fields=['asignada_a', 'asignada_por', 'asignada_en', 'compromiso', 'compromiso_por', 'compromiso_en']
    )
    # Libre es libre: sin responsable no hay con quién colaborar.
    colaboraciones = etapa.colaboraciones.select_related('membresia__usuario')
    colaboradores = [_nombre(c.membresia) for c in colaboraciones]
    etapa.colaboraciones.all().delete()
    if colaboradores:
        antes['colaboradores'] = colaboradores
    registrar(
        request,
        'etapa_soltada',
        caso,
        antes={'etapa': etapa.nombre, **antes},
        despues={'trabajo': str(etapa.trabajo_id)},
    )
    return etapa


# --- Colaboradores: la etapa la hacen entre varios ------------------------------------------


def _etapa_abierta_para_colaborar(etapa):
    caso = _caso_abierto(etapa)
    etapa = (
        EtapaTrabajo.objects.select_for_update(of=('self',))
        .select_related('asignada_a__usuario', 'trabajo')
        .get(pk=etapa.pk)
    )
    if etapa.estado == EtapaTrabajo.Estado.HECHA:
        raise ValidationError({'detail': f'"{etapa.nombre}" ya está hecha.'})
    return caso, etapa


@transaction.atomic
def sumar_colaborador(request, etapa, membresia):
    """El responsable de la etapa (o Supervisión) suma a alguien que también hace esa etapa. Sumarse
    solo a la etapa de otro no: lo decide quien la tiene, que sabe cómo la reparte (pregunta abierta al
    laboratorio)."""
    yo = request.membresia
    exigir(yo, Accion.SUMAR_COLABORADOR, 'Tu rol no suma colaboradores.')
    caso, etapa = _etapa_abierta_para_colaborar(etapa)
    if etapa.asignada_a_id is None:
        raise ValidationError(
            {'detail': f'Primero alguien tiene que tomar "{etapa.nombre}": después suma con quién la hace.'}
        )
    if etapa.asignada_a_id != yo.pk and not puede(yo, Accion.REASIGNAR):
        raise PermissionDenied(
            f'Suma colaboradores quien tiene "{etapa.nombre}" ({_nombre(etapa.asignada_a)}) o Supervisión.'
        )
    if membresia.pk == etapa.asignada_a_id:
        raise ValidationError({'membresia': [f'{_nombre(membresia)} ya es quien tiene "{etapa.nombre}".']})
    if not membresia.activa or not puede_avanzar_etapa(membresia, etapa):
        raise ValidationError({'membresia': [f'{_nombre(membresia)} no hace "{etapa.nombre}".']})
    if etapa.colaboraciones.filter(membresia=membresia).exists():
        raise ValidationError({'membresia': [f'{_nombre(membresia)} ya colabora en "{etapa.nombre}".']})
    ColaboradorEtapa.objects.create(etapa=etapa, membresia=membresia, sumado_por=yo)
    registrar(
        request,
        'colaborador_sumado',
        caso,
        despues={
            'trabajo': str(etapa.trabajo_id),
            'etapa': etapa.nombre,
            'colaborador': _nombre(membresia),
            'responsable': _nombre(etapa.asignada_a),
        },
    )
    return etapa


@transaction.atomic
def sacar_colaborador(request, etapa, membresia):
    """Lo saca el responsable o Supervisión; o se sale el colaborador mismo."""
    yo = request.membresia
    exigir(yo, Accion.SUMAR_COLABORADOR, 'Tu rol no cambia colaboradores.')
    caso, etapa = _etapa_abierta_para_colaborar(etapa)
    colaboracion = etapa.colaboraciones.filter(membresia=membresia).first()
    if colaboracion is None:
        raise NotFound(f'{_nombre(membresia)} no colabora en "{etapa.nombre}".')
    if yo.pk not in (etapa.asignada_a_id, membresia.pk) and not puede(yo, Accion.REASIGNAR):
        raise PermissionDenied(
            f'Saca colaboradores quien tiene "{etapa.nombre}" o Supervisión; cada uno puede salirse.'
        )
    colaboracion.delete()
    registrar(
        request,
        'colaborador_sacado',
        caso,
        antes={'etapa': etapa.nombre, 'colaborador': _nombre(membresia)},
        despues={'trabajo': str(etapa.trabajo_id), 'se_salio': yo.pk == membresia.pk},
    )
    return etapa


# --- Los planes del equipo ----------------------------------------------------------------------


def _cumplimiento(etapa, primero, ahora):
    """Contra lo primero que dijo quien la tiene: terminada antes (a tiempo) o después (tarde); sin
    terminar y ya pasada la hora, no llegó."""
    if primero is None:
        return None
    if etapa.estado == EtapaTrabajo.Estado.HECHA:
        return 'a_tiempo' if etapa.fin <= primero.para else 'tarde'
    return 'no_llego' if ahora > primero.para else None


def _piezas(trabajo, tope=3):
    return trabajo.donde(tope)


def planes(laboratorio, quien_mira, ahora=None):
    """El plan de cada persona del equipo: lo que tomó para hoy y lo que sigue hasta el fin de la
    ventana, más lo que ya terminó hoy. El cumplimiento va solo si quien mira puede verlo."""
    ahora = ahora or timezone.now()
    hasta = ventana(laboratorio, ahora)
    desde = timezone.localtime(ahora).replace(hour=0, minute=0, second=0, microsecond=0)
    con_cumplimiento = puede(quien_mira, Accion.VER_CUMPLIMIENTO)

    pendientes = (
        ~Q(estado=EtapaTrabajo.Estado.HECHA)
        & Q(trabajo__caso__estado=Caso.Estado.ABIERTO)
        & (Q(compromiso__lte=hasta) | Q(compromiso__isnull=True, estado=EtapaTrabajo.Estado.EN_CURSO))
    )
    hechas_hoy = Q(estado=EtapaTrabajo.Estado.HECHA, fin__gte=desde)
    etapas = (
        EtapaTrabajo.objects.filter(trabajo__caso__laboratorio=laboratorio, asignada_a__isnull=False)
        .exclude(trabajo__caso__estado=Caso.Estado.CANCELADO)
        .filter(pendientes | hechas_hoy)
        .select_related('trabajo__caso', 'trabajo__item__familia')
        .prefetch_related(
            'trabajo__caso__trabajos__item__familia', 'trabajo__etapas__asignada_a__usuario', 'compromisos'
        )
    )
    por_persona = {}
    for etapa in etapas:
        trabajo, caso = etapa.trabajo, etapa.trabajo.caso
        # Dónde está hoy el trabajo: la etapa del plan es la que le toca a la persona, que puede no haber llegado.
        actual = next((e for e in trabajo.etapas.all() if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
        primero = next(
            (c for c in etapa.compromisos.all() if c.vigente and c.membresia_id == etapa.asignada_a_id), None
        )
        por_persona.setdefault(etapa.asignada_a_id, []).append(
            {
                'caso': caso.pk,
                'trabajo': trabajo.pk,
                'orden': etapa.orden,
                'codigo': caso.codigo,
                'item': trabajo.item.nombre,
                'familia': trabajo.item.familia.nombre,
                'color_familia': trabajo.item.familia.color,
                'pieza': _piezas(trabajo),
                'etapa': etapa.nombre,
                'esta_en': actual.nombre if actual is not None else None,
                'esta_con': _nombre(actual.asignada_a) if actual is not None and actual.asignada_a_id else None,
                'estado': etapa.estado,
                'para': etapa.compromiso,
                'iniciada': etapa.iniciada_en is not None,
                'hecha': etapa.fin if etapa.estado == EtapaTrabajo.Estado.HECHA else None,
                'vence': etapa.vence,
                'no_llega': no_llega(etapa),
                'urgente': caso.urgente,
                'cumplimiento': _cumplimiento(etapa, primero, ahora) if con_cumplimiento else None,
            }
        )

    personas = []
    equipo = Membresia.objects.filter(laboratorio=laboratorio, activa=True).select_related('usuario')
    for membresia in equipo:
        if not ROLES_CON_PLAN & set(membresia.roles):
            continue
        items = por_persona.get(membresia.pk, [])
        # Lo hecho al final; lo demás por la hora en que lo tiene listo.
        items.sort(key=lambda i: (i['hecha'] is not None, i['para'] is None, i['para'] or ahora, i['codigo']))
        cumplimiento = None
        if con_cumplimiento:
            cumplimiento = {
                clave: sum(i['cumplimiento'] == clave for i in items) for clave in ('a_tiempo', 'tarde', 'no_llego')
            }
        personas.append(
            {
                'membresia': membresia.pk,
                'nombre': _nombre(membresia),
                'roles': [r for r in membresia.roles if r in ROLES_CON_PLAN],
                'es_quien_mira': membresia.pk == quien_mira.pk,
                'items': items,
                'cumplimiento': cumplimiento,
            }
        )
    # Primero quien mira; después el resto, por nombre.
    personas.sort(key=lambda p: (not p['es_quien_mira'], p['nombre'].lower()))
    return {'hasta': hasta, 'con_cumplimiento': con_cumplimiento, 'personas': personas}


# --- Para tomar: lo que se puede sumar al día, en Mis cajas ----------------------------------


def _fila(etapa, anterior=None, actual=None):
    trabajo, caso = etapa.trabajo, etapa.trabajo.caso
    return {
        'caso': caso.pk,
        'trabajo': trabajo.pk,
        'orden': etapa.orden,
        'codigo': caso.codigo,
        'item': trabajo.item.nombre,
        'familia': trabajo.item.familia.nombre,
        'color_familia': trabajo.item.familia.color,
        'pieza': _piezas(trabajo),
        'etapa': etapa.nombre,
        'vence': etapa.vence,
        'urgente': caso.urgente,
        # Lo que llega: desde cuándo, de qué etapa y de quién.
        'desde': anterior.compromiso if anterior is not None else None,
        'anterior': anterior.nombre if anterior is not None else None,
        'de': _nombre(anterior.asignada_a) if anterior is not None and anterior.asignada_a_id else None,
        # Lo lejano: dónde está el trabajo ahora.
        'esta_en': actual.nombre if actual is not None else None,
    }


def para_tomar(membresia, ahora=None, tope_lejos=12):
    """Lo que esta persona puede sumar a su día: lo que ya está en su rol y no tomó nadie (`ya`, con
    el orden de Mis cajas), lo que le llega antes de que termine el plan (`llega`) y, solo para que
    lo vea venir, lo que está más lejos (`lejos`, no se toma). Una fila por trabajo en `llega` y
    `lejos`: la primera etapa de su rol que falta."""
    from .tablero import mis_cajas

    ahora = ahora or timezone.now()
    hasta = ventana(membresia.laboratorio, ahora)
    roles = set(membresia.roles)
    ya = [c for c in mis_cajas(membresia) if c['asignada_a'] is None]

    trabajos = {}
    etapas = (
        EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=membresia.laboratorio,
            trabajo__caso__estado=Caso.Estado.ABIERTO,
            estado=EtapaTrabajo.Estado.PENDIENTE,
            rol__in=roles,
        )
        .select_related('trabajo__caso', 'trabajo__item__familia')
        .prefetch_related('trabajo__etapas__asignada_a__usuario', 'trabajo__caso__trabajos__item__familia')
        .order_by('trabajo_id', 'orden')
    )
    for etapa in etapas:
        trabajos.setdefault(etapa.trabajo_id, etapa)  # la primera que me toca de cada trabajo
    llega, lejos = [], []
    for etapa in trabajos.values():
        todas = sorted(etapa.trabajo.etapas.all(), key=lambda e: e.orden)
        anterior = next((e for e in reversed(todas) if e.orden < etapa.orden), None)
        actual = next((e for e in todas if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
        if etapa.asignada_a_id is not None:
            continue  # ya está en el plan de alguien
        if (
            anterior is not None
            and anterior.estado == EtapaTrabajo.Estado.EN_CURSO
            and anterior.compromiso is not None
            and anterior.compromiso < hasta
        ):
            llega.append(_fila(etapa, anterior=anterior))
        else:
            lejos.append(_fila(etapa, actual=actual))
    llega.sort(key=lambda f: (not f['urgente'], f['desde'], f['codigo']))
    lejos.sort(key=lambda f: (not f['urgente'], f['vence'] is None, f['vence'] or ahora, f['codigo']))
    return {'hasta': hasta, 'ya': ya, 'llega': llega, 'lejos': lejos[:tope_lejos]}

"""
Las reglas del caso, fuera de las vistas: así las prueban los tests directo y las usan
igual la API, el QR de producción (S13) y lo que venga.
"""

from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from auditoria.servicios import registrar
from cuentas.models import Rol
from cuentas.permisos import Accion, exigir, puede, puede_avanzar_etapa, puede_confirmar_cambio

from .models import (
    Caso,
    CompromisoEtapa,
    ConfirmacionLectura,
    ContadorCasos,
    EtapaTrabajo,
    RevisionFicha,
    RevisionTecnica,
    Trabajo,
    foto_de_trabajos,
)
from .plan import anotar_compromiso, exigir_libre_o_mia
from .plazos import calcular_vencimientos, no_llega


class CambioSinConfirmar(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'Hay un cambio de ficha sin confirmar: primero tiene que leerlo quien tiene el trabajo.'


class EnEspera(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'El caso está en espera del odontólogo: avanza cuando llegue lo que se pidió.'


class PorConfirmar(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'El pedido lo cargó el odontólogo: primero lo tiene que confirmar Recepción.'


class CasoPausado(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'El caso está pausado: Recepción lo tiene que reanudar para que siga.'


def siguiente_numero(laboratorio) -> int:
    contador, _ = ContadorCasos.objects.get_or_create(laboratorio=laboratorio)
    contador = ContadorCasos.objects.select_for_update().get(pk=contador.pk)
    contador.ultimo += 1
    contador.save(update_fields=['ultimo'])
    return contador.ultimo


def _copiar_ruta(trabajo):
    """Copia la ruta de la plantilla y arranca la primera etapa. Desde acá es del trabajo."""
    ahora = timezone.now()
    pasos = list(trabajo.item.plantilla_etapas.pasos.all())
    EtapaTrabajo.objects.bulk_create(
        EtapaTrabajo(
            trabajo=trabajo,
            orden=paso.orden,
            nombre=paso.nombre,
            rol=paso.rol,
            en_consultorio=paso.en_consultorio,
            dias=paso.dias,
            estado=EtapaTrabajo.Estado.EN_CURSO if i == 0 else EtapaTrabajo.Estado.PENDIENTE,
            inicio=ahora if i == 0 else None,
        )
        for i, paso in enumerate(pasos)
    )


@transaction.atomic
def crear_caso(
    request, *, trabajos, pasar_a_revision=False, urgente=False, urgente_motivo='', urgente_con_recargo=False, **datos
):
    membresia = request.membresia
    exigir(membresia, Accion.CREAR_CASO, 'Tu rol no puede crear casos.')
    if urgente:
        exigir(membresia, Accion.MARCAR_URGENTE, 'Tu rol no puede marcar casos como urgentes.')
        datos.update(
            urgente=True,
            urgente_desde=timezone.now(),
            urgente_por=membresia,
            urgente_motivo=urgente_motivo.strip()[:200],
            urgente_con_recargo=urgente_con_recargo,
        )
    caso = Caso.objects.create(
        laboratorio=membresia.laboratorio,
        numero=siguiente_numero(membresia.laboratorio),
        creado_por=request.user,
        **datos,
    )
    for orden, datos_trabajo in enumerate(trabajos, start=1):
        trabajo = Trabajo.objects.create(caso=caso, orden=orden, **datos_trabajo)
        _copiar_ruta(trabajo)
    calcular_vencimientos(caso)
    RevisionFicha.objects.create(caso=caso, version=1, trabajos=foto_de_trabajos(caso), creada_por=request.user)
    despues = {'numero': caso.numero, 'trabajos': len(trabajos)}
    if caso.ficha_por_completar:
        despues['rapida'] = True
    registrar(request, 'caso_creado', caso, despues=despues)
    if urgente:
        _dejar_constancia_de_urgente(request, caso)
    if pasar_a_revision:
        # "Crear caso y pasar a revisión": quien lo carga completa la etapa de Recepción.
        for trabajo in caso.trabajos.all():
            actual = trabajo.etapa_actual
            if actual is not None and actual.rol == Rol.RECEPCION and puede_avanzar_etapa(membresia, actual):
                avanzar(request, trabajo)
    return caso


@transaction.atomic
def confirmar_pedido(request, caso, *, fecha_prometida=None, hora_despacho=None):
    """Recepción toma el pedido que cargó el odontólogo: puede mover la fecha que pidió, y
    el caso pasa a Revisión técnica."""
    exigir(request.membresia, Accion.CREAR_CASO, 'Los pedidos los confirma Recepción.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if not caso.por_confirmar:
        raise ValidationError({'detail': 'Este pedido ya está confirmado.'})
    caso.por_confirmar = False
    if fecha_prometida is not None:
        caso.fecha_prometida, caso.hora_despacho = fecha_prometida, hora_despacho
    caso.save(update_fields=['por_confirmar', 'fecha_prometida', 'hora_despacho', 'actualizado'])
    calcular_vencimientos(caso)
    registrar(request, 'pedido_confirmado', caso, despues={'fecha_prometida': str(caso.fecha_prometida or '')})
    for trabajo in caso.trabajos.all():
        actual = trabajo.etapa_actual
        if actual is not None and actual.rol == Rol.RECEPCION and puede_avanzar_etapa(request.membresia, actual):
            avanzar(request, trabajo)
    return caso


def _exigir_abierto(caso):
    if caso.estado != Caso.Estado.ABIERTO:
        raise ValidationError({'detail': f'El caso está {caso.get_estado_display().lower()}: no se puede cambiar.'})


@transaction.atomic
def avanzar(request, trabajo, *, desde_revision=False):
    """Termina la etapa en curso y arranca la siguiente. Solo quien tiene el rol de esa etapa
    (o Supervisión). No avanza con un cambio sin confirmar (S7) ni en espera del odontólogo
    (S12). La revisión técnica de un trabajo con checklist se cierra solo con `revisar`: si
    no, "Falta" no frenaría nada."""
    caso = Caso.objects.select_for_update().get(pk=trabajo.caso_id)
    _exigir_abierto(caso)
    if caso.por_confirmar:
        raise PorConfirmar()
    if caso.cambio_pendiente_id:
        raise CambioSinConfirmar()
    if caso.en_espera:
        raise EnEspera()
    if caso.pausado:
        raise CasoPausado()
    etapas = list(trabajo.etapas.select_for_update())
    actual = next((e for e in etapas if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
    if actual is None:
        raise ValidationError({'detail': 'Este trabajo ya pasó por todas sus etapas.'})
    if not puede_avanzar_etapa(request.membresia, actual):
        raise PermissionDenied(f'"{actual.nombre}" la avanza {actual.get_rol_display()}.')
    if actual.rol == Rol.REVISION and not desde_revision and trabajo.item.plantilla_checklist_id:
        raise ValidationError({'detail': 'La revisión técnica se cierra con el checklist, desde Revisión.'})
    ahora = timezone.now()
    actual.estado, actual.fin, actual.hecha_por = EtapaTrabajo.Estado.HECHA, ahora, request.membresia
    actual.save(update_fields=['estado', 'fin', 'hecha_por'])
    siguiente = next((e for e in etapas if e.orden > actual.orden), None)
    if siguiente is not None:
        siguiente.estado, siguiente.inicio = EtapaTrabajo.Estado.EN_CURSO, ahora
        siguiente.save(update_fields=['estado', 'inicio'])
    registrar(
        request,
        'etapa_terminada',
        caso,
        despues={
            'trabajo': str(trabajo.pk),
            'etapa': actual.nombre,
            'siguiente': siguiente.nombre if siguiente else None,
        },
    )
    return trabajo


@transaction.atomic
def iniciar_etapa(request, trabajo):
    """El técnico toca "Iniciar" al empezar a trabajar la etapa (S13). No cambia de etapa:
    solo deja quién y cuándo, para medir cuánto espera cada trabajo en la fila y cuánto
    lleva trabajarlo. Mismas reglas que `avanzar`: lo inicia quien tiene el rol de la etapa
    (o Supervisión) y no con un cambio sin confirmar ni en espera del odontólogo."""
    caso = Caso.objects.select_for_update().get(pk=trabajo.caso_id)
    _exigir_abierto(caso)
    if caso.por_confirmar:
        raise PorConfirmar()
    if caso.cambio_pendiente_id:
        raise CambioSinConfirmar()
    if caso.en_espera:
        raise EnEspera()
    if caso.pausado:
        raise CasoPausado()
    actual = next((e for e in trabajo.etapas.select_for_update() if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
    if actual is None:
        raise ValidationError({'detail': 'Este trabajo ya pasó por todas sus etapas.'})
    if not puede_avanzar_etapa(request.membresia, actual):
        raise PermissionDenied(f'"{actual.nombre}" la inicia {actual.get_rol_display()}.')
    if actual.iniciada_en is not None:
        # No se pisa: si dos personas escanean la misma caja, queda la primera.
        quien = actual.iniciada_por.usuario.nombre_visible if actual.iniciada_por_id else 'alguien'
        raise ValidationError({'detail': f'"{actual.nombre}" ya la inició {quien}.'})
    ahora, yo = timezone.now(), request.membresia
    actual.iniciada_en, actual.iniciada_por = ahora, yo
    campos = ['iniciada_en', 'iniciada_por']
    despues = {'trabajo': str(trabajo.pk), 'etapa': actual.nombre}
    # Plan del día (S14f): la tiene quien la trabaja. Si la había tomado otro no se frena (la
    # pantalla avisa antes); queda constancia de quién la tenía. Un colaborador la inicia sin
    # quedársela: el responsable sigue siendo quien la tomó.
    colabora = actual.colaboraciones.filter(membresia=yo).exists()
    if actual.asignada_a_id != yo.pk and not colabora:
        if actual.asignada_a_id is not None:
            despues['la_habia_tomado'] = actual.asignada_a.usuario.nombre_visible
        actual.asignada_a, actual.asignada_por, actual.asignada_en = yo, yo, ahora
        campos += ['asignada_a', 'asignada_por', 'asignada_en']
    actual.save(update_fields=campos)
    registrar(request, 'etapa_iniciada', caso, despues=despues)
    return trabajo


#: Más allá de esto un compromiso ya no es "lo termino a tal hora": es un plazo, y eso lo fija
#: Supervisión con el vencimiento.
DIAS_MAXIMOS_DE_COMPROMISO = 14


@transaction.atomic
def comprometer(request, trabajo, hora):
    """Quien tiene la etapa dice a qué hora la termina ("el exocad lo termino a las 14"). La hora
    es libre. Si pasa el vencimiento se guarda igual (lo dice una persona) y queda marcado que no
    llega. Sin hora, se borra. Mismas reglas que iniciar: su rol o Supervisión, y la caja tiene que
    poder trabajarse (sin cambio sin leer, espera ni pausa)."""
    caso = Caso.objects.select_for_update().get(pk=trabajo.caso_id)
    _exigir_abierto(caso)
    if caso.cambio_pendiente_id:
        raise CambioSinConfirmar()
    if caso.en_espera:
        raise EnEspera()
    if caso.pausado:
        raise CasoPausado()
    actual = next((e for e in trabajo.etapas.select_for_update() if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
    if actual is None:
        raise ValidationError({'detail': 'Este trabajo ya pasó por todas sus etapas.'})
    if not puede_avanzar_etapa(request.membresia, actual):
        raise PermissionDenied(f'"{actual.nombre}" la hace {actual.get_rol_display()}.')
    exigir_libre_o_mia(request.membresia, actual)
    ahora = timezone.now()
    if hora is not None and hora <= ahora:
        raise ValidationError({'hora': ['Esa hora ya pasó.']})
    if hora is not None and hora > ahora + timedelta(days=DIAS_MAXIMOS_DE_COMPROMISO):
        raise ValidationError({'hora': [f'Elegí una hora dentro de los próximos {DIAS_MAXIMOS_DE_COMPROMISO} días.']})
    antes = actual.compromiso
    if hora is not None:
        # Decir a qué hora la termina es tomarla (S14f): queda a su nombre y en la historia.
        anotar_compromiso(actual, request.membresia, hora, request.membresia, ahora)
    else:
        actual.compromiso, actual.compromiso_por, actual.compromiso_en = None, None, None
        actual.save(update_fields=['compromiso', 'compromiso_por', 'compromiso_en'])
    registrar(
        request,
        'compromiso_fijado',
        caso,
        antes={'etapa': actual.nombre, 'compromiso': antes.isoformat() if antes else None},
        despues={
            'trabajo': str(trabajo.pk),
            'etapa': actual.nombre,
            'compromiso': hora.isoformat() if hora else None,
            'no_llega': no_llega(actual),
        },
    )
    return trabajo


@transaction.atomic
def reportar_problema(request, trabajo, texto):
    """Producción avisa que algo salió mal (fresa rota, pieza astillada, falta material).
    No frena el caso: queda en la conversación, en la etapa, y como evento para que
    Supervisión lo vea (el push llega con la S15). Quien decide qué hacer es una persona."""
    exigir(request.membresia, Accion.AVANZAR_PRODUCCION, 'Los problemas de producción los reporta Producción.')
    caso = Caso.objects.select_for_update().get(pk=trabajo.caso_id)
    _exigir_abierto(caso)
    texto = texto.strip()
    if not texto:
        raise ValidationError({'texto': ['Contá qué pasó.']})
    actual = trabajo.etapa_actual
    from hilo.models import Mensaje

    Mensaje.objects.create(
        caso=caso,
        autor=request.membresia,
        tipo=Mensaje.Tipo.EQUIPO,
        texto=texto[:1000],
        nota='Problema en producción',
        etapa=actual.nombre if actual else '',
        etapa_orden=actual.orden - 1 if actual else None,
    )
    registrar(
        request,
        'problema_reportado',
        caso,
        despues={'trabajo': str(trabajo.pk), 'etapa': actual.nombre if actual else None, 'texto': texto[:1000]},
    )
    return trabajo


@transaction.atomic
def entregar(request, caso):
    exigir(request.membresia, Accion.ENTREGAR, 'Tu rol no puede entregar casos.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    pendientes = [t for t in caso.trabajos.prefetch_related('etapas') if not t.terminado]
    if pendientes:
        raise ValidationError({'detail': 'Hay trabajos que no terminaron todas sus etapas.'})
    caso.estado = Caso.Estado.ENTREGADO
    caso.save(update_fields=['estado', 'actualizado'])
    registrar(request, 'caso_entregado', caso)
    return caso


def listo_para_despachar(trabajo) -> bool:
    """Terminó todas sus etapas, o solo le falta la última y es de Recepción ("Listo para
    retirar"): la caja está armada esperando el despacho. Si la última es de otro rol (un
    control final), todavía no está lista."""
    actual = trabajo.etapa_actual
    if actual is None:
        return trabajo.terminado
    ultima = list(trabajo.etapas.all())[-1]
    return actual.orden == ultima.orden and actual.rol == Rol.RECEPCION


@transaction.atomic
def despachar(request, caso):
    """La caja sale en el despacho: cierra "Listo para retirar" si hace falta y entrega el
    caso. Solo lo que está listo: si a un trabajo le falta una etapa de producción, no sale."""
    exigir(request.membresia, Accion.ENTREGAR, 'Tu rol no puede despachar casos.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    trabajos = list(caso.trabajos.prefetch_related('etapas'))
    if not all(listo_para_despachar(t) for t in trabajos):
        raise ValidationError({'detail': 'Todavía no está listo: hay trabajos en producción.'})
    for trabajo in trabajos:
        if trabajo.etapa_actual is not None:
            avanzar(request, trabajo)
    return entregar(request, caso)


@transaction.atomic
def cambiar_despacho(request, caso, fecha, hora):
    """Supervisión mueve el día o el horario del despacho; los vencimientos se recalculan
    (menos los que alguien fijó a mano)."""
    exigir(request.membresia, Accion.CAMBIAR_FECHA, 'La fecha prometida la cambia Supervisión.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    antes = {'fecha_prometida': str(caso.fecha_prometida or ''), 'hora_despacho': _hora(caso.hora_despacho)}
    caso.fecha_prometida, caso.hora_despacho = fecha, hora if fecha else None
    caso.save(update_fields=['fecha_prometida', 'hora_despacho', 'actualizado'])
    calcular_vencimientos(caso, caso.trabajos.prefetch_related('etapas'))
    despues = {'fecha_prometida': str(caso.fecha_prometida or ''), 'hora_despacho': _hora(caso.hora_despacho)}
    registrar(request, 'despacho_cambiado', caso, antes=antes, despues=despues)
    from hilo.servicios import mensaje_de_sistema

    cuando = caso.fecha_prometida.strftime('%d/%m') if caso.fecha_prometida else 'sin fecha'
    if caso.hora_despacho:
        cuando += f' a las {_hora(caso.hora_despacho)}'
    mensaje_de_sistema(caso, f'{request.membresia.usuario.nombre_visible} pasó el despacho para el {cuando}.')
    return caso


def _hora(hora):
    return hora.strftime('%H:%M') if hora else ''


@transaction.atomic
def fijar_vencimiento(request, caso, trabajo, orden, vence):
    """Supervisión fija para cuándo tiene que estar una etapa ("el fresado, antes del jueves a
    las 14"). Sin fecha, la etapa vuelve al cálculo desde el despacho."""
    exigir(request.membresia, Accion.CAMBIAR_FECHA, 'Los vencimientos los fija Supervisión.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    etapa = trabajo.etapas.filter(orden=orden).first()
    if etapa is None:
        raise ValidationError({'detail': 'Ese trabajo no tiene esa etapa.'})
    if etapa.estado == EtapaTrabajo.Estado.HECHA:
        raise ValidationError({'detail': f'"{etapa.nombre}" ya está hecha.'})
    antes = etapa.vence
    etapa.vence, etapa.vence_a_mano = vence, vence is not None
    etapa.save(update_fields=['vence', 'vence_a_mano'])
    if vence is None:
        calcular_vencimientos(caso, [trabajo])
        etapa.refresh_from_db(fields=['vence'])
    registrar(
        request,
        'vencimiento_fijado',
        caso,
        antes={'etapa': etapa.nombre, 'vence': antes.isoformat() if antes else None},
        despues={
            'etapa': etapa.nombre,
            'vence': etapa.vence.isoformat() if etapa.vence else None,
            'a_mano': vence is not None,
        },
    )
    return caso


@transaction.atomic
def cancelar(request, caso, motivo):
    exigir(request.membresia, Accion.CANCELAR_CASO, 'Tu rol no puede cancelar casos.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if not motivo.strip():
        raise ValidationError({'motivo': ['Contá por qué se cancela.']})
    caso.estado, caso.motivo_cancelacion = Caso.Estado.CANCELADO, motivo.strip()[:200]
    caso.save(update_fields=['estado', 'motivo_cancelacion', 'actualizado'])
    registrar(request, 'caso_cancelado', caso, despues={'motivo': caso.motivo_cancelacion})
    return caso


@transaction.atomic
def pausar(request, caso, motivo):
    """Frena el caso a mano: nadie avanza ni inicia etapas hasta reanudarlo. Pide el motivo
    porque queda en la conversación y en la auditoría, y es lo que el equipo lee para saber por qué."""
    exigir(request.membresia, Accion.PAUSAR_CASO, 'Tu rol no puede pausar casos.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if caso.pausado:
        raise ValidationError({'detail': 'El caso ya está pausado.'})
    motivo = motivo.strip()
    if not motivo:
        raise ValidationError({'motivo': ['Contá por qué se pausa.']})
    caso.pausado, caso.pausa_desde, caso.pausa_motivo = True, timezone.now(), motivo[:200]
    caso.save(update_fields=['pausado', 'pausa_desde', 'pausa_motivo', 'actualizado'])
    from hilo.servicios import mensaje_de_sistema

    mensaje_de_sistema(caso, f'{request.membresia.usuario.nombre_visible} pausó el caso: {caso.pausa_motivo}.')
    registrar(request, 'caso_pausado', caso, despues={'motivo': caso.pausa_motivo})
    return caso


@transaction.atomic
def reanudar(request, caso):
    exigir(request.membresia, Accion.PAUSAR_CASO, 'Tu rol no puede reanudar casos.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if not caso.pausado:
        raise ValidationError({'detail': 'El caso no está pausado.'})
    caso.pausado, caso.pausa_desde, caso.pausa_motivo = False, None, ''
    caso.save(update_fields=['pausado', 'pausa_desde', 'pausa_motivo', 'actualizado'])
    from hilo.servicios import mensaje_de_sistema

    mensaje_de_sistema(caso, f'{request.membresia.usuario.nombre_visible} reanudó el caso.')
    registrar(request, 'caso_reanudado', caso)
    return caso


def _dejar_constancia_de_urgente(request, caso):
    """El aviso en la conversación y la auditoría de una marca de urgente, venga del alta o de después."""
    from hilo.servicios import mensaje_de_sistema

    recargo = ' con recargo' if caso.urgente_con_recargo else ''
    motivo = f': {caso.urgente_motivo}' if caso.urgente_motivo else ''
    mensaje_de_sistema(caso, f'{request.membresia.usuario.nombre_visible} marcó el caso como urgente{recargo}{motivo}.')
    registrar(
        request,
        'caso_urgente_marcado',
        caso,
        despues={'motivo': caso.urgente_motivo, 'con_recargo': caso.urgente_con_recargo},
    )


@transaction.atomic
def marcar_urgente(request, caso, motivo='', con_recargo=False):
    """El odontólogo pidió la pieza con prioridad (y paga un recargo): el caso pasa al principio de
    todo. No frena nada ni acorta los plazos solos: cuánto se adelanta lo decide el laboratorio y,
    mientras tanto, Supervisión fija el despacho a mano. El motivo es opcional (por teléfono
    no siempre se cuenta) pero queda en la conversación y en la auditoría. El recargo es solo una
    constancia: el cobro es del ERP (D7)."""
    exigir(request.membresia, Accion.MARCAR_URGENTE, 'Tu rol no puede marcar casos como urgentes.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if caso.urgente:
        raise ValidationError({'detail': 'El caso ya es urgente.'})
    caso.urgente, caso.urgente_desde, caso.urgente_por = True, timezone.now(), request.membresia
    caso.urgente_motivo, caso.urgente_con_recargo = motivo.strip()[:200], con_recargo
    caso.save(
        update_fields=[
            'urgente',
            'urgente_desde',
            'urgente_por',
            'urgente_motivo',
            'urgente_con_recargo',
            'actualizado',
        ]
    )
    _dejar_constancia_de_urgente(request, caso)
    return caso


@transaction.atomic
def quitar_urgente(request, caso):
    """Solo Supervisión: es quien reordena el taller, y una marca que cualquiera saca deja de ser
    confiable. Queda en la conversación y en la auditoría con lo que había."""
    exigir(request.membresia, Accion.QUITAR_URGENTE, 'La marca de urgente la saca Supervisión.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if not caso.urgente:
        raise ValidationError({'detail': 'El caso no es urgente.'})
    antes = {'motivo': caso.urgente_motivo, 'con_recargo': caso.urgente_con_recargo}
    caso.urgente, caso.urgente_desde, caso.urgente_por = False, None, None
    caso.urgente_motivo, caso.urgente_con_recargo = '', False
    caso.save(
        update_fields=[
            'urgente',
            'urgente_desde',
            'urgente_por',
            'urgente_motivo',
            'urgente_con_recargo',
            'actualizado',
        ]
    )
    from hilo.servicios import mensaje_de_sistema

    mensaje_de_sistema(caso, f'{request.membresia.usuario.nombre_visible} sacó la marca de urgente.')
    registrar(request, 'caso_urgente_quitado', caso, antes=antes)
    return caso


def roles_que_confirman(revision) -> list[str]:
    """Los roles de la etapa actual de cada trabajo que cambió. Un trabajo que ya terminó
    sus etapas está en manos de Recepción (lo entrega)."""
    ids = {c['trabajo'] for c in revision.cambios}
    roles = []
    for trabajo in revision.caso.trabajos.prefetch_related('etapas'):
        if str(trabajo.pk) not in ids:
            continue
        actual = trabajo.etapa_actual
        rol = actual.rol if actual is not None else Rol.RECEPCION
        if rol not in roles:
            roles.append(rol)
    return roles


@transaction.atomic
def registrar_cambio(request, caso, trabajo, cambios, motivo):
    """Aplica el cambio al trabajo, crea la versión siguiente de la ficha y frena el caso.
    `cambios` ya viene validado (mismas reglas fijas que el alta)."""
    exigir(request.membresia, Accion.REGISTRAR_CAMBIO, 'Tu rol no puede registrar cambios.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if caso.ficha_por_completar:
        # La versión 1 de un alta rápida todavía se está escribiendo: lo que pide el odontólogo
        # entra al completarla, no como un cambio que frena y cuenta en su perfil.
        raise ValidationError(
            {'detail': 'Primero completá la ficha del alta rápida: lo que pide el odontólogo va ahí.'}
        )
    if not motivo.strip():
        raise ValidationError({'motivo': ['Contá qué pidió el odontólogo y por dónde llegó.']})
    diferencias = [
        {'trabajo': str(trabajo.pk), 'campo': campo, 'antes': getattr(trabajo, campo), 'despues': valor}
        for campo, valor in cambios.items()
        if getattr(trabajo, campo) != valor
    ]
    if not diferencias:
        raise ValidationError({'detail': 'No cambia nada: los datos son los mismos que ya tiene la ficha.'})
    for campo, valor in cambios.items():
        setattr(trabajo, campo, valor)
    trabajo.save(update_fields=list(cambios))
    # Si había otro cambio sin leer, este lo incluye: se confirman juntos.
    anteriores = caso.cambio_pendiente.cambios if caso.cambio_pendiente_id else []
    caso.version_ficha += 1
    revision = RevisionFicha.objects.create(
        caso=caso,
        version=caso.version_ficha,
        trabajos=foto_de_trabajos(caso),
        cambios=_juntar(anteriores, diferencias),
        motivo=motivo.strip()[:300],
        creada_por=request.user,
    )
    caso.cambio_pendiente = revision
    caso.save(update_fields=['version_ficha', 'cambio_pendiente', 'actualizado'])
    registrar(request, 'cambio_registrado', caso, despues={'version': revision.version, 'cambios': diferencias})
    from hilo.servicios import mensaje_de_sistema

    detalle = ', '.join(f'{d["campo"]} {d["antes"] or "—"} a {d["despues"] or "—"}' for d in diferencias)
    mensaje_de_sistema(
        caso,
        f'Cambio registrado: {detalle}. Motivo: {revision.motivo}',
        version_ficha=revision.version,
        nota=f'Lo registró {request.user.nombre_visible}',
    )
    return caso


def _juntar(anteriores, nuevos):
    """Un campo que cambió dos veces queda con el valor original y el último."""
    por_clave = {(c['trabajo'], c['campo']): dict(c) for c in anteriores}
    for c in nuevos:
        clave = (c['trabajo'], c['campo'])
        if clave in por_clave:
            por_clave[clave]['despues'] = c['despues']
        else:
            por_clave[clave] = dict(c)
    return [c for c in por_clave.values() if c['antes'] != c['despues']]


@transaction.atomic
def confirmar_cambio(request, caso, *, rehacer=False, trabajo=None, volver_a=None, comentario=''):
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    revision = caso.cambio_pendiente
    if revision is None:
        raise ValidationError({'detail': 'No hay ningún cambio para confirmar.'})
    roles = roles_que_confirman(revision)
    if not puede_confirmar_cambio(request.membresia, roles):
        nombres = ', '.join(Rol(r).label for r in roles)
        raise PermissionDenied(f'Este cambio lo confirma quien tiene el trabajo ahora: {nombres}.')
    destino = _volver(caso, trabajo, volver_a) if rehacer else None
    ConfirmacionLectura.objects.create(
        revision=revision,
        membresia=request.membresia,
        rehacer=rehacer,
        volver_a=destino.nombre if destino else '',
        comentario=comentario.strip()[:300],
    )
    caso.cambio_pendiente = None
    caso.save(update_fields=['cambio_pendiente', 'actualizado'])
    registrar(
        request,
        'cambio_confirmado',
        caso,
        despues={'version': revision.version, 'rehacer': rehacer, 'volver_a': destino.nombre if destino else None},
    )
    return caso


def _volver(caso, trabajo_id, orden):
    """Vuelve el trabajo a una etapa que ya pasó: esa queda en curso y las siguientes, pendientes."""
    trabajo = caso.trabajos.filter(pk=trabajo_id).first() if trabajo_id else caso.trabajos.first()
    if trabajo is None:
        raise ValidationError({'trabajo': ['Ese trabajo no es de este caso.']})
    etapas = list(trabajo.etapas.select_for_update())
    actual = next((e for e in etapas if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)
    tope = actual.orden if actual is not None else len(etapas) + 1
    destino = next((e for e in etapas if e.orden == orden), None)
    if destino is None or destino.orden >= tope:
        raise ValidationError({'volver_a': ['Se vuelve a una etapa por la que el trabajo ya pasó.']})
    for etapa in etapas:
        if etapa.orden >= destino.orden:
            etapa.estado, etapa.inicio, etapa.fin, etapa.hecha_por = EtapaTrabajo.Estado.PENDIENTE, None, None, None
            etapa.iniciada_en, etapa.iniciada_por = None, None
            # La hora que alguien prometió, y quién la tenía, eran de la vuelta anterior: ya no valen.
            etapa.compromiso, etapa.compromiso_por, etapa.compromiso_en = None, None, None
            etapa.asignada_a, etapa.asignada_por, etapa.asignada_en = None, None, None
            CompromisoEtapa.objects.filter(etapa=etapa).update(vigente=False)
            etapa.colaboraciones.all().delete()
            etapa.save(
                update_fields=[
                    'asignada_a',
                    'asignada_por',
                    'asignada_en',
                    'estado',
                    'inicio',
                    'fin',
                    'hecha_por',
                    'iniciada_en',
                    'iniciada_por',
                    'compromiso',
                    'compromiso_por',
                    'compromiso_en',
                ]
            )
    destino.estado, destino.inicio = EtapaTrabajo.Estado.EN_CURSO, timezone.now()
    destino.save(update_fields=['estado', 'inicio'])
    return destino


# --- Revisión técnica (S12) -----------------------------------------------------------------


def en_revision(caso):
    """Los trabajos del caso que están en una etapa de Revisión técnica y el checklist que
    les toca: los puntos de sus plantillas, sin repetir, en orden."""
    trabajos = [
        t
        for t in caso.trabajos.select_related('item__plantilla_checklist').prefetch_related('etapas')
        if (e := t.etapa_actual) is not None and e.rol == Rol.REVISION
    ]
    items = []
    for t in trabajos:
        for texto in t.item.plantilla_checklist.items if t.item.plantilla_checklist else []:
            if texto not in items:
                items.append(texto)
    return trabajos, items


#: Puntos del checklist que se marcan y quedan registrados, pero en "Falta" no impiden aprobar:
#: la orden firmada puede llegar después (D20). Si el laboratorio le cambia el texto al punto,
#: vuelve a frenar como cualquier otro. La pantalla repite la regla en pantallas/revision.tsx.
NO_FRENAN = {'orden firmada'}


def _frena(texto):
    return texto.strip().lower() not in NO_FRENAN


def _lista(textos):
    return ', '.join(textos).lower()


@transaction.atomic
def revisar(request, caso, *, marcas, decision, mensaje=''):
    """
    Cierra una pasada de la revisión técnica. Reglas: se marcan todos los puntos; con algo
    en "Falta" no se aprueba (se pide o se aprueba con nota técnica), salvo los puntos de
    NO_FRENAN; "pedir" deja el caso en espera y el mensaje en la conversación (lo manda una
    persona por WhatsApp, D15).
    """
    exigir(request.membresia, Accion.REVISAR, 'La revisión técnica la hace Revisión técnica.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if caso.cambio_pendiente_id:
        raise CambioSinConfirmar()
    if caso.pausado:
        raise CasoPausado()
    trabajos, items = en_revision(caso)
    if not trabajos:
        raise ValidationError({'detail': 'Este caso no está en revisión técnica.'})
    if len(marcas) != len(items):
        raise ValidationError({'marcas': [f'El checklist tiene {len(items)} puntos.']})
    pares = list(zip(items, marcas, strict=True))
    sin_marcar = [t for t, m in pares if m not in RevisionTecnica.Marca.values]
    if sin_marcar:
        raise ValidationError({'marcas': [f'Marcá todos los puntos. Falta revisar: {_lista(sin_marcar)}.']})
    faltan = [t for t, m in pares if m == RevisionTecnica.Marca.FALTA]
    dudas = [t for t, m in pares if m == RevisionTecnica.Marca.DUDA]
    frenan = [t for t in faltan if _frena(t)]
    if decision == RevisionTecnica.Decision.APROBAR and frenan:
        raise ValidationError(
            {'decision': [f'No se aprueba con puntos en "Falta" ({_lista(frenan)}). Pedilos o aprobá con nota.']}
        )
    mensaje = mensaje.strip()
    pedir = decision == RevisionTecnica.Decision.PEDIR
    if pedir and not mensaje:
        raise ValidationError({'mensaje': ['Escribí qué le pedís al odontólogo.']})

    from hilo.models import Mensaje
    from hilo.servicios import etapa_del_caso, mensaje_de_sistema

    revision = RevisionTecnica.objects.create(
        caso=caso,
        items=[{'texto': t, 'marca': m} for t, m in pares],
        decision=decision,
        mensaje=mensaje if pedir else '',
        por=request.membresia,
    )
    if pedir:
        caso.en_espera, caso.espera_desde = True, timezone.now()
        caso.save(update_fields=['en_espera', 'espera_desde', 'actualizado'])
        etapa, orden = etapa_del_caso(caso)
        Mensaje.objects.create(
            caso=caso,
            autor=request.membresia,
            tipo=Mensaje.Tipo.ODONTOLOGO,
            texto=mensaje,
            nota='Pedido por WhatsApp desde la revisión técnica',
            etapa=etapa,
            etapa_orden=orden,
        )
    else:
        texto = f'Revisión técnica: {revision.get_decision_display().lower()}.'
        if dudas:
            texto += f' Con duda: {_lista(dudas)}.'
        if faltan:
            texto += f' Falta: {_lista(faltan)}.'
        # Antes de avanzar, así el mensaje queda en la etapa de la revisión.
        mensaje_de_sistema(caso, texto)
        for trabajo in trabajos:
            avanzar(request, trabajo, desde_revision=True)
    registrar(request, 'revision_tecnica', caso, despues={'decision': decision, 'faltan': faltan, 'dudas': dudas})
    return revision


@transaction.atomic
def llego_lo_pedido(request, caso):
    """Llegó lo que se le pidió al odontólogo: el caso vuelve a la bandeja de revisión. Lo
    marca Revisión técnica o Recepción, que es quien suele recibirlo."""
    membresia = request.membresia
    if not (puede(membresia, Accion.REVISAR) or puede(membresia, Accion.REGISTRAR_CAMBIO)):
        raise PermissionDenied('Lo marca Revisión técnica o Recepción.')
    caso = Caso.objects.select_for_update().get(pk=caso.pk)
    _exigir_abierto(caso)
    if not caso.en_espera:
        raise ValidationError({'detail': 'El caso no está esperando nada del odontólogo.'})
    caso.en_espera, caso.espera_desde = False, None
    caso.save(update_fields=['en_espera', 'espera_desde', 'actualizado'])
    from hilo.servicios import mensaje_de_sistema

    mensaje_de_sistema(caso, f'Llegó lo que se le pidió al odontólogo (lo marcó {membresia.usuario.nombre_visible}).')
    registrar(request, 'espera_resuelta', caso)
    return caso

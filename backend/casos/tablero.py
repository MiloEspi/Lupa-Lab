"""
Lo que se lee de los casos sin cambiarlos (S14): "Mis cajas de hoy" para quien trabaja y el
tablero para Supervisión. Todo sale de lo que ya guardan las etapas y las marcas del caso;
no hay tablas nuevas. Las reglas de "qué es atrasado" viven acá y en ningún otro lado.
"""

from collections import Counter, defaultdict
from datetime import timedelta

from django.db.models import Avg, Count, Max, Q
from django.utils import timezone

from auditoria.models import Evento
from cuentas.models import Membresia, Rol
from pizarron import servicios as pizarron

from . import prioridad, servicios
from .models import Caso, EtapaTrabajo, Trabajo
from .plazos import compromiso_vencido, es_habil, esta_demorada, no_llega

#: Días calendario que muestra el gráfico de carga: hacia atrás y hacia adelante.
DIAS_ATRAS, DIAS_ADELANTE = 13, 7
#: Un problema reportado pide atención este tiempo; después lo tiene la conversación del caso.
DIAS_DE_UN_PROBLEMA = 3
#: Esperar al odontólogo recién es "para atender" pasado este tiempo.
HORAS_DE_ESPERA = 24
#: Cuántas filas trae "Para atender ahora".
MAX_PARA_ATENDER = 12

ROLES_DE_PRODUCCION = [Rol.RECEPCION, Rol.REVISION, Rol.CAD, Rol.PRODUCCION, Rol.CONTROL]


def _horas(desde, ahora):
    return max((ahora - desde).total_seconds() / 3600, 0)


def _piezas(trabajo, tope=3) -> str:
    claves = list((trabajo.piezas or {}).keys())
    texto = ', '.join(claves[:tope])
    return texto + ('…' if len(claves) > tope else '')


_DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']


def _cuando(momento):
    """ "hoy 14:00", "mañana 9:30" o "jue 10/12 14:00", como en la pantalla."""
    local = timezone.localtime(momento)
    dias = (local.date() - timezone.localdate()).days
    dia = {0: 'hoy', 1: 'mañana'}.get(dias, f'{_DIAS[local.weekday()]} {local.day}/{local.month}')
    return f'{dia} {local:%H:%M}'


def _nombre(membresia):
    return membresia.usuario.nombre_visible if membresia is not None else None


def _compromiso(etapa):
    """La hora que dijo quien tiene la etapa, quién la dijo y si con esa hora no llega."""
    return {
        'compromiso': etapa.compromiso,
        'compromiso_por': _nombre(etapa.compromiso_por) if etapa.compromiso_por_id else None,
        'no_llega': no_llega(etapa),
    }


def _bloqueo(caso):
    """Qué frena al caso, si algo. El cambio sin leer va primero: es lo que hay que hacer antes."""
    if caso.cambio_pendiente_id:
        return 'cambio'
    if caso.pausado:
        return 'pausa'
    if caso.en_espera:
        return 'espera'
    return None


# --- Mis cajas de hoy --------------------------------------------------------------------------


def mis_cajas(membresia):
    """Las cajas cuya etapa en curso le toca a esta persona, lo urgente primero. Supervisión
    no tiene cajas propias (ve todo en el tablero) y un trabajo terminado no es de nadie.
    Con el plan del día (S14f): primero las que tomé, después las de mi rol que no tomó nadie y al
    final las que tomó otro; dentro de cada grupo, el orden de siempre."""
    hoy, ahora = timezone.localdate(), timezone.now()
    etapas = (
        EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=membresia.laboratorio,
            trabajo__caso__estado=Caso.Estado.ABIERTO,
            estado=EtapaTrabajo.Estado.EN_CURSO,
            rol__in=membresia.roles,
        )
        .select_related(
            'trabajo__caso__profesional', 'trabajo__item__familia', 'compromiso_por__usuario', 'asignada_a__usuario'
        )
        .prefetch_related('trabajo__caso__trabajos__item__familia')
    )
    cajas = []
    for etapa in etapas:
        trabajo, caso = etapa.trabajo, etapa.trabajo.caso
        bloqueo = _bloqueo(caso)
        atrasado = caso.fecha_prometida is not None and caso.fecha_prometida < hoy
        demorada = esta_demorada(etapa, ahora)
        vencido = compromiso_vencido(etapa, ahora)
        cajas.append(
            {
                'caso': caso.pk,
                'trabajo': trabajo.pk,
                'codigo': caso.codigo,
                'numero': caso.numero,
                'item': trabajo.item.nombre,
                'material': trabajo.material,
                'pieza': _piezas(trabajo),
                'orden': etapa.orden,
                'familia': trabajo.item.familia.nombre,
                'color_familia': trabajo.item.familia.color,
                'etapa': etapa.nombre,
                'iniciada': etapa.iniciada_en is not None,
                'fecha_prometida': caso.fecha_prometida,
                'atrasado': atrasado,
                'vence': etapa.vence,
                'demorada': demorada,
                'bloqueo': bloqueo,
                'urgente': caso.urgente,
                'prioridad_odontologo': caso.profesional.prioridad,
                **_compromiso(etapa),
                'compromiso_vencido': vencido,
                'asignada_a': _nombre(etapa.asignada_a) if etapa.asignada_a_id else None,
                'es_mia': etapa.asignada_a_id == membresia.pk,
                # Solo para ordenar: se quitan antes de devolver.
                '_grupo': 0 if etapa.asignada_a_id == membresia.pk else 1 if etapa.asignada_a_id is None else 2,
                '_nivel': prioridad.nivel(
                    urgente=caso.urgente,
                    cambio_sin_leer=bloqueo == 'cambio',
                    # Pasarse de la hora que uno dijo es lo mismo que pasarse del vencimiento.
                    demorada=demorada or vencido,
                    no_llega=no_llega(etapa),
                    atrasado=atrasado,
                ),
            }
        )
    # El orden de qué hacer primero es uno solo (casos/prioridad.py): lo frenado (pausa o espera)
    # al final, porque no se puede trabajar, y el resto por nivel y por la hora que dijo quien la
    # tiene (o el vencimiento).
    cajas.sort(
        key=lambda c: (
            c['_grupo'],
            prioridad.clave(
                c['_nivel'],
                frenado=c['bloqueo'] in ('pausa', 'espera'),
                cuando=c['compromiso'] or c['vence'],
                fecha=c['fecha_prometida'],
                numero=c['numero'],
                prioridad_odontologo=c['prioridad_odontologo'],
            ),
        )
    )
    for c in cajas:
        del c['_nivel'], c['_grupo']
    return cajas


def en_camino(membresia):
    """Lo que está en la etapa anterior a una de las mías: el de Fresado ve lo que está en
    Diseño, para qué hora vence y quién lo tiene, y se organiza. Lo que ya es mío no aparece."""
    roles = set(membresia.roles)
    if not roles or Rol.SUPERVISION in roles and len(roles) == 1:
        return []
    etapas = (
        EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=membresia.laboratorio,
            trabajo__caso__estado=Caso.Estado.ABIERTO,
            estado=EtapaTrabajo.Estado.EN_CURSO,
        )
        .exclude(rol__in=roles)
        .select_related(
            'trabajo__caso',
            'trabajo__item__familia',
            'iniciada_por__usuario',
            'compromiso_por__usuario',
            'asignada_a__usuario',
        )
        .prefetch_related('trabajo__etapas', 'trabajo__caso__trabajos__item__familia')
    )
    ahora = timezone.now()
    filas = []
    for etapa in etapas:
        trabajo = etapa.trabajo
        siguiente = next((e for e in trabajo.etapas.all() if e.orden > etapa.orden), None)
        if siguiente is None or siguiente.rol not in roles:
            continue
        caso = trabajo.caso
        filas.append(
            {
                'caso': caso.pk,
                'trabajo': trabajo.pk,
                'codigo': caso.codigo,
                'item': trabajo.item.nombre,
                'pieza': _piezas(trabajo),
                'etapa': etapa.nombre,
                'sigue': siguiente.nombre,
                'quien': etapa.iniciada_por.usuario.nombre_visible if etapa.iniciada_por_id else None,
                # Quién la tomó en su plan del día (S14f), aunque todavía no la haya empezado.
                'asignada_a': _nombre(etapa.asignada_a) if etapa.asignada_a_id else None,
                'vence': etapa.vence,
                'demorada': esta_demorada(etapa, ahora),
                'bloqueo': _bloqueo(caso),
                'urgente': caso.urgente,
                **_compromiso(etapa),
            }
        )
    # Un urgente primero y, después, por cuándo llega: la hora que dijo quien la tiene y, si no
    # dijo, el vencimiento.
    filas.sort(
        key=lambda f: (
            prioridad.nivel(urgente=f['urgente']),
            f['compromiso'] is None,
            f['compromiso'] or f['vence'] or ahora,
            f['vence'] is None,
            f['codigo'],
        )
    )
    return filas


def terminadas_hoy(membresia):
    """Lo que esta persona cerró hoy: lo último primero. Es para cerrar el día sabiendo qué se hizo."""
    desde = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
    etapas = (
        EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=membresia.laboratorio,
            estado=EtapaTrabajo.Estado.HECHA,
            hecha_por=membresia,
            fin__gte=desde,
        )
        .select_related('trabajo__caso', 'trabajo__item__familia')
        .prefetch_related('trabajo__caso__trabajos__item__familia')
        .order_by('-fin')
    )
    return [
        {
            'caso': e.trabajo.caso_id,
            'trabajo': e.trabajo_id,
            'codigo': e.trabajo.caso.codigo,
            'item': e.trabajo.item.nombre,
            'pieza': _piezas(e.trabajo),
            'etapa': e.nombre,
            'fin': e.fin,
        }
        for e in etapas
    ]


def notas_para_mi(membresia):
    """Las notas de hoy que me dejaron a mí o a mi rol y todavía no se hicieron."""
    return pizarron.notas_para(membresia, timezone.localdate())


# --- Despacho del día --------------------------------------------------------------------------


def _hora(hora):
    return hora.strftime('%H:%M') if hora else None


_NADA_PENDIENTE = {
    'etapa': None,
    'rol': None,
    'quien': None,
    'vence': None,
    'demorada': False,
    'compromiso': None,
    'compromiso_por': None,
    'no_llega': False,
}


def _quien_y_donde(trabajo, ahora):
    """Dónde está lo que falta de un trabajo: la etapa en curso, de qué rol, quién la tomó."""
    actual = trabajo.etapa_actual
    if actual is None:
        return _NADA_PENDIENTE
    return {
        'etapa': actual.nombre,
        'rol': actual.rol,
        'quien': actual.iniciada_por.usuario.nombre_visible if actual.iniciada_por_id else None,
        'vence': actual.vence,
        'demorada': esta_demorada(actual, ahora),
        **_compromiso(actual),
    }


def despacho(laboratorio, fecha):
    """Los casos prometidos para ese día, por horario de despacho: qué está listo, qué falta
    (dónde y con quién) y qué ya salió. Los horarios del laboratorio aparecen aunque estén
    vacíos; un horario viejo que ya no está, o "sin horario", van al final."""
    ahora = timezone.now()
    casos = (
        Caso.objects.filter(laboratorio=laboratorio, fecha_prometida=fecha)
        .exclude(estado=Caso.Estado.CANCELADO)
        .select_related('profesional', 'cliente')
        .prefetch_related(
            'trabajos__item__familia',
            'trabajos__etapas__iniciada_por__usuario',
            'trabajos__etapas__compromiso_por__usuario',
        )
        .order_by('numero')
    )
    grupos = {h: [] for h in sorted(laboratorio.horarios_despacho)}
    for caso in casos:
        trabajos = list(caso.trabajos.all())
        pendientes = (
            []
            if caso.estado == Caso.Estado.ENTREGADO
            else [t for t in trabajos if not servicios.listo_para_despachar(t)]
        )
        if caso.estado == Caso.Estado.ENTREGADO:
            estado = 'despachado'
        else:
            estado = 'falta' if pendientes else 'listo'
        # De lo que falta se muestra el trabajo más atrasado del caso (el primero que no está).
        donde = _quien_y_donde(pendientes[0], ahora) if pendientes else _NADA_PENDIENTE
        primero = trabajos[0] if trabajos else None
        grupos.setdefault(caso.hora_despacho, []).append(
            {
                'caso': caso.pk,
                'codigo': caso.codigo,
                'profesional': caso.profesional.nombre_completo,
                'cliente': caso.cliente.razon_social,
                'item': primero.item.nombre if primero else '',
                'pieza': _piezas(primero) if primero else '',
                'trabajos': len(trabajos),
                'estado': estado,
                'bloqueo': _bloqueo(caso) if estado == 'falta' else None,
                'urgente': caso.urgente,
                'prioridad_odontologo': caso.profesional.prioridad,
                **donde,
            }
        )
    orden_estado = {'falta': 0, 'listo': 1, 'despachado': 2}
    horarios = []
    claves = [h for h in grupos if h is not None]
    claves = sorted(claves) + ([None] if None in grupos else [])
    for hora in claves:
        filas = grupos[hora]
        filas.sort(
            key=lambda f: (
                orden_estado[f['estado']],
                prioridad.nivel(urgente=f['urgente'], cambio_sin_leer=f['bloqueo'] == 'cambio', demorada=f['demorada']),
                # Un mismo horario es un mismo vencimiento: desempata la prioridad del odontólogo.
                prioridad.PESO_ODONTOLOGO.get(f['prioridad_odontologo'], 1),
                f['codigo'],
            )
        )
        horarios.append(
            {
                'hora': _hora(hora),
                'casos': filas,
                'listos': sum(1 for f in filas if f['estado'] == 'listo'),
                'faltan': sum(1 for f in filas if f['estado'] == 'falta'),
                'despachados': sum(1 for f in filas if f['estado'] == 'despachado'),
            }
        )
    return {'fecha': fecha, 'horarios': horarios}


def hoy(laboratorio, fecha):
    """Todo lo del día en una pantalla (S14d): los despachos por horario, el pizarrón y las piezas
    demoradas. Para todo el equipo y para la tele del taller; no cambia nada."""
    demoradas = _demoradas(laboratorio, timezone.now())
    return {
        'fecha': fecha,
        'despachos': despacho(laboratorio, fecha)['horarios'],
        'notas': pizarron.notas_del_dia(laboratorio, fecha),
        'demoradas': demoradas,
        'urgentes': urgentes(laboratorio),
    }


def urgentes(laboratorio):
    """Los urgentes abiertos, el último marcado primero: es lo que la tele muestra fijo arriba
    ("dejan todo"). Dónde está cada uno, quién lo tiene y por qué es urgente."""
    casos = (
        _abiertos(laboratorio)
        .filter(urgente=True)
        .select_related('profesional', 'urgente_por__usuario')
        .prefetch_related('trabajos__item__familia', 'trabajos__etapas__iniciada_por__usuario')
        .order_by('-urgente_desde')
    )
    filas = []
    for caso in casos:
        trabajo = next((t for t in caso.trabajos.all() if t.etapa_actual is not None), None)
        trabajo = trabajo or next(iter(caso.trabajos.all()), None)
        actual = trabajo.etapa_actual if trabajo is not None else None
        filas.append(
            {
                'caso': caso.pk,
                'codigo': caso.codigo,
                'item': trabajo.item.nombre if trabajo is not None else '',
                'pieza': _piezas(trabajo) if trabajo is not None else '',
                'profesional': caso.profesional.nombre_completo,
                'etapa': actual.nombre if actual is not None else None,
                'quien': actual.iniciada_por.usuario.nombre_visible if actual and actual.iniciada_por_id else None,
                'fecha_prometida': caso.fecha_prometida,
                'hora_despacho': _hora(caso.hora_despacho),
                'bloqueo': _bloqueo(caso),
                'motivo': caso.urgente_motivo,
                'con_recargo': caso.urgente_con_recargo,
                'desde': caso.urgente_desde,
                'por': _nombre(caso.urgente_por),
            }
        )
    return filas


# --- Prioridades -------------------------------------------------------------------------------


def prioridades(membresia):
    """La cola de "qué hago primero" para todo el equipo (S14e): los casos que piden atención, cada
    uno una vez, con su motivo más fuerte y los demás, en el orden de casos/prioridad.py. Lo que le
    toca al rol de quien mira va marcado y, dentro de un mismo nivel, primero. Lo que va bien no
    está: la cola es corta a propósito."""
    laboratorio = membresia.laboratorio
    ahora, hoy = timezone.now(), timezone.localdate()
    roles = set(membresia.roles)
    casos = (
        _abiertos(laboratorio)
        .select_related('profesional', 'urgente_por__usuario')
        .prefetch_related(
            'trabajos__item__familia',
            'trabajos__etapas__iniciada_por__usuario',
            'trabajos__etapas__compromiso_por__usuario',
        )
    )
    filas = []
    for caso in casos:
        actuales = [(t, t.etapa_actual) for t in caso.trabajos.all()]
        actuales = [(t, e) for t, e in actuales if e is not None]
        demorada = any(esta_demorada(e, ahora) for _, e in actuales)
        no_llega_ = any(no_llega(e) for _, e in actuales)
        atrasado = caso.fecha_prometida is not None and caso.fecha_prometida < hoy
        # Esperando: la revisión técnica todavía no la tomó nadie, o falta algo del odontólogo.
        esperando = caso.en_espera or any(e.rol == Rol.REVISION and e.iniciada_en is None for _, e in actuales)
        motivos = {
            'urgente': caso.urgente,
            'sin_leer': caso.cambio_pendiente_id is not None,
            'demorada': demorada,
            'no_llega': no_llega_,
            'atrasado': atrasado,
            'esperando': esperando,
        }
        activos = [nombre for nombre, es in motivos.items() if es]
        if not activos:
            continue
        nivel = prioridad.nivel(
            urgente=motivos['urgente'],
            cambio_sin_leer=motivos['sin_leer'],
            demorada=demorada,
            no_llega=no_llega_,
            atrasado=atrasado,
            esperando=esperando,
        )
        # El trabajo que explica el motivo: el demorado o el que no llega; si no, el primero en curso.
        foco = next(((t, e) for t, e in actuales if esta_demorada(e, ahora) or no_llega(e)), None)
        foco = foco or (actuales[0] if actuales else None)
        trabajo, etapa = foco if foco else (next(iter(caso.trabajos.all()), None), None)
        le_toca = etapa is not None and etapa.rol in roles
        filas.append(
            {
                'caso': caso.pk,
                'codigo': caso.codigo,
                'item': trabajo.item.nombre if trabajo is not None else '',
                # El tipo y su color: la tarjeta de Prioridades se ve igual que las de Mis cajas y Planes.
                'familia': trabajo.item.familia.nombre if trabajo is not None else '',
                'color_familia': trabajo.item.familia.color if trabajo is not None else '',
                'pieza': _piezas(trabajo) if trabajo is not None else '',
                'profesional': caso.profesional.nombre_completo,
                'etapa': etapa.nombre if etapa is not None else None,
                'rol': etapa.rol if etapa is not None else None,
                'quien': etapa.iniciada_por.usuario.nombre_visible if etapa and etapa.iniciada_por_id else None,
                'vence': etapa.vence if etapa is not None else None,
                'fecha_prometida': caso.fecha_prometida,
                'hora_despacho': _hora(caso.hora_despacho),
                'bloqueo': _bloqueo(caso),
                'urgente': caso.urgente,
                'urgente_motivo': caso.urgente_motivo,
                'urgente_con_recargo': caso.urgente_con_recargo,
                'prioridad_odontologo': caso.profesional.prioridad,
                'grupo': prioridad.NOMBRES[nivel],
                'motivos': activos,
                'le_toca': le_toca,
                **(
                    _compromiso(etapa)
                    if etapa is not None
                    else {'compromiso': None, 'compromiso_por': None, 'no_llega': False}
                ),
                '_clave': prioridad.clave(
                    nivel,
                    le_toca=le_toca,
                    cuando=(etapa.compromiso or etapa.vence) if etapa is not None else None,
                    fecha=caso.fecha_prometida,
                    numero=caso.numero,
                    prioridad_odontologo=caso.profesional.prioridad,
                ),
            }
        )
    filas.sort(key=lambda f: f['_clave'])
    for fila in filas:
        del fila['_clave']
    totales = {nombre: 0 for nivel, nombre in prioridad.NOMBRES.items() if nivel != prioridad.Nivel.NORMAL}
    for fila in filas:
        totales[fila['grupo']] += 1
    return {'hoy': hoy, 'casos': filas, 'totales': totales}


# --- Tablero -----------------------------------------------------------------------------------


def desde_del_periodo(periodo, hoy):
    if periodo == 'semana':
        return hoy - timedelta(days=hoy.weekday())
    if periodo == 'mes':
        return hoy.replace(day=1)
    return hoy


def _resumen(caso):
    """Qué es y dónde está el caso, en una línea: para las listas del tablero."""
    trabajo = next(iter(caso.trabajos.all()), None)
    actual = trabajo.etapa_actual if trabajo is not None else None
    return {
        'caso': caso.pk,
        'codigo': caso.codigo,
        'etapa': actual.nombre if actual is not None else None,
        'item': trabajo.item.nombre if trabajo is not None else '',
        'pieza': _piezas(trabajo) if trabajo is not None else '',
        'profesional': caso.profesional.nombre_completo,
    }


def _abiertos(laboratorio):
    return Caso.objects.filter(laboratorio=laboratorio, estado=Caso.Estado.ABIERTO)


def _atrasados(laboratorio, hoy):
    casos = (
        _abiertos(laboratorio)
        .filter(fecha_prometida__lt=hoy)
        .select_related('profesional')
        .prefetch_related('trabajos__item__familia', 'trabajos__etapas')
        .order_by('fecha_prometida', 'numero')
    )
    filas = [{**_resumen(c), 'dias': (hoy - c.fecha_prometida).days, '_caso': c} for c in casos]
    en_espera = sum(1 for f in filas if f['_caso'].en_espera)
    pausados = sum(1 for f in filas if f['_caso'].pausado and not f['_caso'].en_espera)
    return {
        'total': len(filas),
        'en_espera': en_espera,
        'pausados': pausados,
        'en_produccion': len(filas) - en_espera - pausados,
        'casos': filas,
    }


def _cambios_sin_leer(laboratorio, ahora):
    casos = (
        _abiertos(laboratorio)
        .filter(cambio_pendiente__isnull=False)
        .select_related('profesional', 'cambio_pendiente')
        .prefetch_related('trabajos__item__familia', 'trabajos__etapas')
        .order_by('cambio_pendiente__creado')
    )
    filas = []
    for caso in casos:
        revision = caso.cambio_pendiente
        filas.append(
            {
                **_resumen(caso),
                'falta': servicios.roles_que_confirman(revision),
                'horas': int(_horas(revision.creado, ahora)),
                'cambios': revision.cambios,
                '_caso': caso,
            }
        )
    return {'total': len(filas), 'casos': filas}


def _entregas(laboratorio, desde, hoy):
    del_periodo = Caso.objects.filter(laboratorio=laboratorio, fecha_prometida__range=(desde, hoy)).exclude(
        estado=Caso.Estado.CANCELADO
    )
    cuentas = del_periodo.aggregate(
        prometidos=Count('id'), entregados=Count('id', filter=Q(estado=Caso.Estado.ENTREGADO))
    )
    return {'prometidos': cuentas['prometidos'], 'entregados': cuentas['entregados']}


def _dias(laboratorio, hoy):
    """Trabajos por fecha prometida, día calendario por día calendario. Los fines de semana y
    los feriados van marcados (`habil`) para que la pantalla los esconda si están vacíos."""
    feriados = set(laboratorio.feriados)
    primero, ultimo = hoy - timedelta(days=DIAS_ATRAS), hoy + timedelta(days=DIAS_ADELANTE)
    prometidos = Trabajo.objects.filter(
        caso__laboratorio=laboratorio, caso__fecha_prometida__range=(primero, ultimo)
    ).exclude(caso__estado=Caso.Estado.CANCELADO)
    filas = prometidos.values('caso__fecha_prometida').annotate(
        trabajos=Count('id'), entregados=Count('id', filter=Q(caso__estado=Caso.Estado.ENTREGADO))
    )
    por_fecha = {f['caso__fecha_prometida']: f for f in filas}
    # De qué es cada día: las familias van siempre en el orden del catálogo, así cada color ocupa su lugar.
    familias = defaultdict(list)
    for f in (
        prometidos.values('caso__fecha_prometida', 'item__familia__nombre', 'item__familia__color')
        .annotate(cuantos=Count('id'))
        .order_by('item__familia__orden', 'item__familia__nombre')
    ):
        familias[f['caso__fecha_prometida']].append(
            {'nombre': f['item__familia__nombre'], 'color': f['item__familia__color'], 'trabajos': f['cuantos']}
        )
    dias = []
    for i in range((ultimo - primero).days + 1):
        fecha = primero + timedelta(days=i)
        fila = por_fecha.get(fecha)
        dias.append(
            {
                'fecha': fecha,
                'trabajos': fila['trabajos'] if fila else 0,
                'entregados': fila['entregados'] if fila else 0,
                'familias': familias.get(fecha, []),
                'hoy': fecha == hoy,
                'futuro': fecha > hoy,
                'habil': es_habil(fecha, feriados),
            }
        )
    return dias


def _etapas(laboratorio, ahora):
    """Casos y demora promedio por etapa. El caso que espera al odontólogo se cuenta aparte
    (es la que más demora) y no en la etapa donde quedó: ahí no hay nadie trabajándolo."""
    en_curso = EtapaTrabajo.objects.filter(
        trabajo__caso__laboratorio=laboratorio,
        trabajo__caso__estado=Caso.Estado.ABIERTO,
        estado=EtapaTrabajo.Estado.EN_CURSO,
    ).select_related('trabajo__caso')
    grupos = defaultdict(lambda: {'casos': set(), 'horas': [], 'orden': [], 'roles': Counter()})
    espera = {'casos': set(), 'horas': [], 'orden': [], 'roles': Counter()}
    for etapa in en_curso:
        caso = etapa.trabajo.caso
        grupo = espera if caso.en_espera else grupos[etapa.nombre]
        grupo['casos'].add(caso.pk)
        grupo['orden'].append(etapa.orden)
        grupo['roles'][etapa.rol] += 1
        desde = caso.espera_desde if caso.en_espera and caso.espera_desde else etapa.inicio
        if desde is not None:
            grupo['horas'].append(_horas(desde, ahora))

    filas = []
    for nombre, g in grupos.items():
        filas.append(_fila_de_etapa(nombre, g, espera=False))
    if espera['casos']:
        # Se ubica pegada a donde se frenaron los casos (Revisión técnica, casi siempre).
        filas.append(_fila_de_etapa('Esperando odontólogo', espera, espera=True, corrimiento=0.5))
    listos = (
        _abiertos(laboratorio)
        .exclude(trabajos__etapas__estado__in=[EtapaTrabajo.Estado.PENDIENTE, EtapaTrabajo.Estado.EN_CURSO])
        .annotate(ultimo_fin=Max('trabajos__etapas__fin'))
    )
    listos = list(listos)
    if listos:
        horas = [_horas(c.ultimo_fin, ahora) for c in listos if c.ultimo_fin]
        filas.append(
            {
                'nombre': 'Listos para entregar',
                'casos': len(listos),
                'horas': round(sum(horas) / len(horas), 1) if horas else None,
                'espera': False,
                'rol': None,
                '_orden': 10_000,
            }
        )
    filas.sort(key=lambda f: f['_orden'])
    for f in filas:
        del f['_orden']
    return filas


def _fila_de_etapa(nombre, g, *, espera, corrimiento=0):
    orden = sum(g['orden']) / len(g['orden']) + corrimiento
    horas = round(sum(g['horas']) / len(g['horas']), 1) if g['horas'] else None
    # Quien espera al odontólogo no está en manos de ningún área.
    rol = None if espera else g['roles'].most_common(1)[0][0]
    return {
        'nombre': nombre,
        'casos': len(g['casos']),
        'horas': horas,
        'espera': espera,
        'rol': rol,
        '_orden': orden,
    }


def _roles(laboratorio):
    en_curso = EtapaTrabajo.objects.filter(
        trabajo__caso__laboratorio=laboratorio,
        trabajo__caso__estado=Caso.Estado.ABIERTO,
        estado=EtapaTrabajo.Estado.EN_CURSO,
    )
    cuentas = {
        r['rol']: r
        for r in en_curso.values('rol').annotate(
            en_fila=Count('id', filter=Q(iniciada_en__isnull=True)),
            en_mano=Count('id', filter=Q(iniciada_en__isnull=False)),
        )
    }
    miembros = list(Membresia.objects.filter(laboratorio=laboratorio, activa=True, tipo=Membresia.Tipo.EQUIPO))
    filas = []
    for rol in ROLES_DE_PRODUCCION:
        c = cuentas.get(rol.value, {})
        filas.append(
            {
                'rol': rol.value,
                'nombre': rol.label,
                'personas': sum(1 for m in miembros if rol.value in m.roles),
                'en_fila': c.get('en_fila', 0),
                'en_mano': c.get('en_mano', 0),
            }
        )
    return filas


def _gente(laboratorio):
    """Lo que cada persona tiene en la mano ahora (etapas que inició y no cerró)."""
    en_mano = dict(
        EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=laboratorio,
            trabajo__caso__estado=Caso.Estado.ABIERTO,
            estado=EtapaTrabajo.Estado.EN_CURSO,
            iniciada_por__isnull=False,
        )
        .values_list('iniciada_por')
        .annotate(n=Count('id'))
    )
    miembros = (
        Membresia.objects.filter(laboratorio=laboratorio, activa=True, tipo=Membresia.Tipo.EQUIPO)
        .exclude(roles__contains=[Rol.ADMINISTRACION], roles__len=1)
        .select_related('usuario')
    )
    filas = [
        {'nombre': m.usuario.nombre_visible, 'roles': list(m.roles), 'en_mano': en_mano.get(m.pk, 0)} for m in miembros
    ]
    filas.sort(key=lambda f: (-f['en_mano'], f['nombre']))
    return filas


def _demoradas(laboratorio, ahora):
    """Piezas demoradas: la etapa en curso pasó su vencimiento. Avisa antes que "atrasado"
    (que mira solo la fecha prometida del caso): si el fresado no está a tiempo, el despacho
    tampoco va a estar."""
    en_curso = (
        EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=laboratorio,
            trabajo__caso__estado=Caso.Estado.ABIERTO,
            estado=EtapaTrabajo.Estado.EN_CURSO,
            vence__isnull=False,
        )
        .select_related(
            'trabajo__caso__profesional',
            'trabajo__item__familia',
            'iniciada_por__usuario',
            'compromiso_por__usuario',
        )
        .prefetch_related('trabajo__caso__trabajos__item__familia')
        .order_by('vence')
    )
    fin_del_dia = timezone.localtime(ahora).replace(hour=23, minute=59, second=59, microsecond=0)
    filas, vencen_hoy, no_llegan = [], 0, []
    for etapa in en_curso:
        if etapa.vence >= ahora:
            vencen_hoy += etapa.vence <= fin_del_dia
            if no_llega(etapa):
                # Todavía no se demoró, pero quien la tiene dijo una hora posterior al
                # vencimiento: es el aviso temprano (solo para "Para atender").
                no_llegan.append(etapa)
            continue
        trabajo, caso = etapa.trabajo, etapa.trabajo.caso
        filas.append(
            {
                'caso': caso.pk,
                'codigo': caso.codigo,
                'item': trabajo.item.nombre,
                'pieza': _piezas(trabajo),
                'profesional': caso.profesional.nombre_completo,
                'etapa': etapa.nombre,
                'rol': etapa.rol,
                'quien': etapa.iniciada_por.usuario.nombre_visible if etapa.iniciada_por_id else None,
                'vence': etapa.vence,
                'horas': int(_horas(etapa.vence, ahora)),
                'fecha_prometida': caso.fecha_prometida,
                'hora_despacho': _hora(caso.hora_despacho),
                'bloqueo': _bloqueo(caso),
                'urgente': caso.urgente,
                'compromiso': etapa.compromiso,
                'compromiso_por': _nombre(etapa.compromiso_por) if etapa.compromiso_por_id else None,
            }
        )
    return {'total': len(filas), 'vencen_hoy': vencen_hoy, 'casos': filas, 'no_llegan': no_llegan}


def _para_atender(atrasados, sin_leer, laboratorio, ahora, demoradas=None):
    """Lo que Supervisión tiene que mirar ahora, por prioridad (casos/prioridad.py): un urgente,
    un cambio sin leer, lo demorado, lo que no llega, lo atrasado, lo que espera. Un mismo caso
    aparece una vez, con el motivo más fuerte, y los otros motivos en `motivos`."""
    filas = {}

    def sumar(caso_id, tipo, fila):
        if caso_id in filas:
            filas[caso_id]['motivos'].append(tipo)
        else:
            filas[caso_id] = {'tipo': tipo, 'motivos': [tipo], **fila}

    for f in urgentes(laboratorio):
        detalle = f'{f["item"]} {f["pieza"]}'.strip()
        detalle += f' en {f["etapa"]}' if f['etapa'] else ''
        detalle += f', {f["profesional"]}'
        if f['con_recargo']:
            detalle += ' · con recargo'
        if f['motivo']:
            detalle += f' · {f["motivo"]}'
        sumar(
            f['caso'],
            'urgente',
            {'caso': f['caso'], 'codigo': f['codigo'], 'detalle': detalle, 'horas': int(_horas(f['desde'], ahora))},
        )
    for f in sin_leer['casos']:
        campos = ', '.join(sorted({c['campo'] for c in f['cambios']})) or 'la ficha'
        quienes = ', '.join(Rol(r).label for r in f['falta'])
        sumar(
            f['caso'],
            'sin_leer',
            {
                'caso': f['caso'],
                'codigo': f['codigo'],
                'detalle': f'Cambió {campos}, falta {quienes}',
                'horas': f['horas'],
            },
        )
    for f in (demoradas or {}).get('casos', []):
        if f['compromiso']:
            donde = f'{f["compromiso_por"] or "quien la tiene"} la termina {_cuando(f["compromiso"])}'
        elif f['quien']:
            donde = f'la tiene {f["quien"]}'
        else:
            donde = f'en la fila de {Rol(f["rol"]).label}'
        detalle = f'{f["etapa"]} de {f["item"]} {f["pieza"]}'.strip() + f' venció, {donde}'
        sumar(
            f['caso'], 'demorada', {'caso': f['caso'], 'codigo': f['codigo'], 'detalle': detalle, 'horas': f['horas']}
        )
    for etapa in (demoradas or {}).get('no_llegan', []):
        trabajo, caso = etapa.trabajo, etapa.trabajo.caso
        quien = _nombre(etapa.compromiso_por) if etapa.compromiso_por_id else 'Quien la tiene'
        detalle = (
            f'{etapa.nombre} de {trabajo.item.nombre} {_piezas(trabajo)}'.strip()
            + f': {quien} la termina {_cuando(etapa.compromiso)} y vence {_cuando(etapa.vence)}'
        )
        sumar(
            caso.pk,
            'no_llega',
            {'caso': caso.pk, 'codigo': caso.codigo, 'detalle': detalle, 'horas': int(_horas(ahora, etapa.vence))},
        )
    for f in atrasados['casos']:
        detalle = f'{f["item"]} {f["pieza"]}'.strip()
        detalle += f' en {f["etapa"]}' if f['etapa'] else ''
        detalle += f', {f["profesional"]}'
        sumar(f['caso'], 'atrasado', {'caso': f['caso'], 'codigo': f['codigo'], 'detalle': detalle, 'dias': f['dias']})
    esperando = (
        _abiertos(laboratorio)
        .filter(en_espera=True, espera_desde__lte=ahora - timedelta(hours=HORAS_DE_ESPERA))
        .prefetch_related('trabajos__item__familia')
        .order_by('espera_desde')
    )
    for caso in esperando:
        ultimo = caso.revisiones_tecnicas.filter(decision='pedir').first()
        detalle = ultimo.mensaje[:140] if ultimo else 'Falta algo del odontólogo'
        sumar(
            caso.pk,
            'espera',
            {
                'caso': caso.pk,
                'codigo': caso.codigo,
                'detalle': detalle,
                'horas': int(_horas(caso.espera_desde, ahora)),
            },
        )
    problemas = Evento.objects.filter(
        laboratorio=laboratorio,
        accion='problema_reportado',
        cuando__gte=ahora - timedelta(days=DIAS_DE_UN_PROBLEMA),
    ).order_by('-cuando')
    abiertos = {str(c.pk): c for c in _abiertos(laboratorio).prefetch_related('trabajos__item__familia')}
    vistos = set()
    for evento in problemas:
        caso = abiertos.get(evento.objeto_id)
        if caso is None or caso.pk in vistos:
            continue
        vistos.add(caso.pk)
        sumar(
            caso.pk,
            'problema',
            {
                'caso': caso.pk,
                'codigo': caso.codigo,
                'detalle': (evento.despues or {}).get('texto', 'Problema en producción'),
                'horas': int(_horas(evento.cuando, ahora)),
            },
        )
    # Cada motivo se sumó en orden de fuerza, así que ya viene ordenado; el sort estable deja
    # explícito de dónde sale el orden y asegura que un urgente nunca quede fuera del tope.
    ordenadas = sorted(filas.values(), key=lambda f: prioridad.nivel_de_motivo(f['tipo']))
    return ordenadas[:MAX_PARA_ATENDER]


def _piloto(laboratorio):
    """Lo que mide el piloto desde el arranque (docs/03 §14). Un dato que todavía no se puede
    medir es `None`, nunca cero: un cero se lee como "va perfecto"."""
    casos = Caso.objects.filter(laboratorio=laboratorio).exclude(estado=Caso.Estado.CANCELADO)
    carga = casos.aggregate(prom=Avg('segundos_carga'))['prom']
    return {
        'casos': casos.count(),
        'segundos_carga': round(carga) if carga is not None else None,
        'cambios_perdidos': None,
        'entregas_a_tiempo': entregas_a_tiempo(laboratorio, casos),
    }


def entregas_a_tiempo(laboratorio, casos):
    """De los casos entregados con fecha prometida, cuántos salieron ese día o antes. La fecha
    de entrega es la del evento `caso_entregado` (la del caso cambia con cualquier edición)."""
    entregados = list(casos.filter(estado=Caso.Estado.ENTREGADO, fecha_prometida__isnull=False))
    fechas = {}
    for e in Evento.objects.filter(
        laboratorio=laboratorio, accion='caso_entregado', objeto_id__in=[str(c.pk) for c in entregados]
    ).order_by('cuando'):
        fechas[e.objeto_id] = timezone.localtime(e.cuando).date()
    a_tiempo = 0
    for caso in entregados:
        entrega = fechas.get(str(caso.pk), timezone.localtime(caso.actualizado).date())
        if entrega <= caso.fecha_prometida:
            a_tiempo += 1
    return {'a_tiempo': a_tiempo, 'entregados': len(entregados)}


def tablero(laboratorio, periodo):
    ahora = timezone.now()
    hoy = timezone.localdate()
    atrasados = _atrasados(laboratorio, hoy)
    sin_leer = _cambios_sin_leer(laboratorio, ahora)
    demoradas = _demoradas(laboratorio, ahora)
    para_atender = _para_atender(atrasados, sin_leer, laboratorio, ahora, demoradas)
    for lista in (atrasados['casos'], sin_leer['casos']):
        for fila in lista:
            fila.pop('_caso', None)
    return {
        'periodo': periodo,
        'hoy': hoy,
        'capacidad': laboratorio.capacidad_diaria,
        'en_curso': _abiertos(laboratorio).count(),
        'entregas': _entregas(laboratorio, desde_del_periodo(periodo, hoy), hoy),
        'atrasados': atrasados,
        'cambios_sin_leer': sin_leer,
        'demoradas': demoradas,
        'dias': _dias(laboratorio, hoy),
        'etapas': _etapas(laboratorio, ahora),
        'roles': _roles(laboratorio),
        'gente': _gente(laboratorio),
        'para_atender': para_atender,
        'piloto': _piloto(laboratorio),
    }

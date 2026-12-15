"""Plan del día por etapa (S14f). Cada persona toma etapas de casos y dice para cuándo las tiene
listas ("Corona C-0123 · Fresado · jueves · lista para las 14:00"). Tomar la etapa es asignársela;
Supervisión asigna o reasigna. Todo el equipo ve todos los planes, para organizarse con lo que
viene; si se cumplió (a tiempo, tarde, no llegó) lo ve solo Supervisión. Escritos antes que el código.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import Evento
from casos import plan
from casos.models import Caso, CompromisoEtapa, EtapaTrabajo
from catalogo.models import ItemCatalogo
from conftest import PASSWORD
from cuentas.models import Membresia, Rol

pytestmark = pytest.mark.django_db

CORONA = {'36': {}}
FRESADO, SINTERIZADO = 4, 5
TZ = ZoneInfo('America/Argentina/Buenos_Aires')


@pytest.fixture
def equipo(laboratorio, crear_persona):
    def con_sesion(email, roles):
        membresia = crear_persona(laboratorio, email, roles)
        cliente = APIClient()
        r = cliente.post('/api/auth/ingresar', {'email': email, 'password': PASSWORD}, format='json')
        assert r.status_code == 200
        cliente.membresia = membresia
        return cliente

    return {
        'rita': con_sesion('rita@lab-a.test', [Rol.RECEPCION]),
        'pedro': con_sesion('pedro@lab-a.test', [Rol.PRODUCCION]),
        'juan': con_sesion('juan@lab-a.test', [Rol.PRODUCCION]),
        'carla': con_sesion('carla@lab-a.test', [Rol.CAD]),
        'sole': con_sesion('sole@lab-a.test', [Rol.SUPERVISION]),
        'tele': con_sesion('tele@lab-a.test', [Rol.PANTALLA]),
    }


@pytest.fixture
def crear(equipo, catalogo, cliente_y_profesional):
    """Una corona prometida para dentro de dos semanas, con la etapa `en` en curso (por ORM: el
    recorrido real por la API ya tiene sus tests). Por defecto, en Fresado: lo que se toma."""
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')

    def hacer(en=FRESADO):
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'fecha_prometida': str(timezone.localdate() + timedelta(days=14)),
            'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': 'Zirconio'}],
        }
        r = equipo['rita'].post('/api/casos', datos, format='json')
        assert r.status_code == 201, r.content
        caso = Caso.objects.get(pk=r.json()['id'])
        trabajo = caso.trabajos.get()
        ahora = timezone.now()
        for etapa in trabajo.etapas.all():
            if etapa.orden < en:
                etapa.estado, etapa.inicio, etapa.fin = EtapaTrabajo.Estado.HECHA, ahora, ahora
            elif etapa.orden == en:
                etapa.estado, etapa.inicio, etapa.fin = EtapaTrabajo.Estado.EN_CURSO, ahora, None
            else:
                etapa.estado, etapa.inicio = EtapaTrabajo.Estado.PENDIENTE, None
            etapa.save()
        return caso, trabajo

    return hacer


def _ruta(caso, trabajo, orden, accion='tomar'):
    return f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/etapas/{orden}/{accion}'


def _en(horas):
    return (timezone.now() + timedelta(hours=horas)).isoformat()


def _tomar(cliente, caso, trabajo, orden=FRESADO, esperado=200, **datos):
    datos.setdefault('para', _en(1))
    r = cliente.post(_ruta(caso, trabajo, orden), datos, format='json')
    assert r.status_code == esperado, r.content
    return r.json()


def _etapa(trabajo, orden=FRESADO):
    return EtapaTrabajo.objects.get(trabajo=trabajo, orden=orden)


# --- La ventana del plan: hoy y el próximo día hábil (dato del laboratorio) ---------------------


def test_la_ventana_es_hoy_y_el_proximo_dia_habil(laboratorio):
    viernes = datetime(2026, 12, 11, 10, tzinfo=TZ)
    assert plan.ventana(laboratorio, viernes) == datetime(2026, 12, 14, 18, tzinfo=TZ)  # lunes al cierre


def test_la_ventana_saltea_feriados_y_la_fija_el_laboratorio(laboratorio):
    viernes = datetime(2026, 12, 11, 10, tzinfo=TZ)
    laboratorio.feriados = [datetime(2026, 12, 14).date()]
    assert plan.ventana(laboratorio, viernes) == datetime(2026, 12, 15, 18, tzinfo=TZ)
    laboratorio.habiles_del_plan = 0  # solo hoy
    assert plan.ventana(laboratorio, viernes) == datetime(2026, 12, 11, 18, tzinfo=TZ)


# --- Tomar una etapa ------------------------------------------------------------------------


def test_tomar_la_etapa_en_curso_es_comprometerse(equipo, crear):
    caso, trabajo = crear()  # el Fresado está en la mano de Producción, sin empezar
    pedro = equipo['pedro']
    para = _en(2)
    respuesta = _tomar(pedro, caso, trabajo, para=para)
    etapa = _etapa(trabajo)
    assert etapa.asignada_a == pedro.membresia
    assert etapa.asignada_por == pedro.membresia
    assert etapa.compromiso == datetime.fromisoformat(para)
    fresado = next(e for e in respuesta['trabajos'][0]['etapas'] if e['orden'] == FRESADO)
    assert fresado['asignada_a'] == {'id': str(pedro.membresia.pk), 'nombre': pedro.membresia.usuario.nombre_visible}
    # Queda en la historia, para comparar lo que dijo primero con cuándo la terminó.
    assert CompromisoEtapa.objects.filter(etapa=etapa, membresia=pedro.membresia).count() == 1
    assert Evento.objects.filter(accion='etapa_tomada', objeto_id=str(caso.pk)).exists()


# --- Qué etapa se puede tomar (S14f, segunda parte) ----------------------------------------------
# Solo lo que ya se puede hacer o lo que llega dentro del plan: con el caso en CAD no se promete
# el Maquillaje, porque no se sabe cuándo llega. Pregunta abierta al laboratorio.


def _con_hora(trabajo, orden, horas, quien):
    etapa = _etapa(trabajo, orden)
    plan.anotar_compromiso(etapa, quien, timezone.now() + timedelta(hours=horas), quien, timezone.now())
    return etapa


def test_la_que_sigue_se_toma_si_la_anterior_tiene_hora(equipo, crear):
    caso, trabajo = crear()
    _con_hora(trabajo, FRESADO, 2, equipo['juan'].membresia)  # Juan dice: el Fresado sale en 2 horas
    _tomar(equipo['pedro'], caso, trabajo, orden=SINTERIZADO, para=_en(3))
    assert _etapa(trabajo, SINTERIZADO).asignada_a == equipo['pedro'].membresia


def test_la_que_sigue_no_se_promete_antes_de_que_llegue(equipo, crear):
    caso, trabajo = crear()
    _con_hora(trabajo, FRESADO, 2, equipo['juan'].membresia)
    error = _tomar(equipo['pedro'], caso, trabajo, orden=SINTERIZADO, esperado=400, para=_en(1))
    assert 'para' in error


def test_la_que_sigue_sin_hora_de_la_anterior_todavia_no_se_toma(equipo, crear):
    caso, trabajo = crear()
    error = _tomar(equipo['pedro'], caso, trabajo, orden=SINTERIZADO, esperado=400, para=_en(3))
    assert 'Fresado' in error['detail']


def test_lo_que_esta_lejos_no_se_toma_ni_lo_asigna_supervision(equipo, crear):
    caso, trabajo = crear(en=1)  # recién entra: el Fresado es para más adelante
    assert 'Recepción' in _tomar(equipo['pedro'], caso, trabajo, esperado=400)['detail']
    _tomar(equipo['sole'], caso, trabajo, esperado=400, membresia=str(equipo['juan'].membresia.pk))
    assert _etapa(trabajo).asignada_a is None


# --- "Para tomar" en Mis cajas ---------------------------------------------------------------


def _para_tomar(cliente, esperado=200):
    r = cliente.get('/api/vistas/para-tomar')
    assert r.status_code == esperado, r.content
    return r.json() if esperado == 200 else None


def test_para_tomar_separa_lo_que_ya_esta_lo_que_llega_y_lo_que_esta_lejos(equipo, crear):
    libre, _ = crear()
    mia, t_mia = crear()
    llega, t_llega = crear(en=3)  # en Diseño; Carla dice que lo termina en 2 horas
    _con_hora(t_llega, 3, 2, equipo['carla'].membresia)
    lejos, _ = crear(en=1)
    _tomar(equipo['pedro'], mia, t_mia)

    datos = _para_tomar(equipo['pedro'])
    # Lo que ya está en mi rol y no tomó nadie (lo mío va a "Mi día", no acá).
    assert [(c['codigo'], c['etapa'], c['orden']) for c in datos['ya']] == [(libre.codigo, 'Fresado', FRESADO)]
    # Lo que llega antes de que termine el plan, con desde qué hora y quién lo tiene. También el
    # Sinterizado de lo que tomé: el Fresado tiene mi hora.
    llegan = {f['codigo']: f for f in datos['llega']}
    assert set(llegan) == {llega.codigo, mia.codigo}
    fila = llegan[llega.codigo]
    assert (fila['codigo'], fila['etapa'], fila['orden']) == (llega.codigo, 'Fresado', FRESADO)
    assert fila['anterior'] == 'Diseño exocad'
    assert fila['de'] == equipo['carla'].membresia.usuario.nombre_visible
    assert fila['desde'] is not None
    # Lo lejano se ve, pero no se toma: una fila por trabajo, la primera etapa que me toca.
    por_codigo = {f['codigo']: f for f in datos['lejos']}
    assert por_codigo[lejos.codigo]['etapa'] == 'Fresado'
    assert por_codigo[lejos.codigo]['esta_en'] == 'Recepción'
    # El Sinterizado de lo libre está lejos: el Fresado todavía no tiene hora.
    assert por_codigo[libre.codigo]['etapa'] == 'Sinterizado'
    assert mia.codigo not in por_codigo
    assert datos['hasta'] is not None


def test_para_tomar_es_de_quien_planifica(equipo, crear):
    crear()
    assert _para_tomar(equipo['carla'])['ya'] == []  # el Fresado no es de CAD
    _para_tomar(equipo['tele'], esperado=403)


def test_solo_toma_la_etapa_quien_tiene_su_rol(equipo, crear):
    caso, trabajo = crear()
    _tomar(equipo['carla'], caso, trabajo, esperado=403)
    _tomar(equipo['tele'], caso, trabajo, esperado=403)


def test_para_cuando_va_dentro_del_plan(equipo, crear):
    caso, trabajo = crear()
    assert 'para' in _tomar(equipo['pedro'], caso, trabajo, esperado=400, para=_en(-1))
    assert 'para' in _tomar(equipo['pedro'], caso, trabajo, esperado=400, para=_en(24 * 6))


def test_una_etapa_tomada_por_otro_la_reasigna_supervision(equipo, crear):
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    error = _tomar(equipo['juan'], caso, trabajo, esperado=409)
    assert 'pedro' in error['detail'].lower()
    # Pedro puede corregir su hora: sigue siendo suya.
    _tomar(equipo['pedro'], caso, trabajo, para=_en(3))
    assert CompromisoEtapa.objects.filter(etapa=_etapa(trabajo)).count() == 2


def test_supervision_asigna_a_alguien_con_el_rol(equipo, crear):
    caso, trabajo = crear()
    juan = equipo['juan'].membresia
    _tomar(equipo['sole'], caso, trabajo, membresia=str(juan.pk))
    etapa = _etapa(trabajo)
    assert etapa.asignada_a == juan
    assert etapa.asignada_por == equipo['sole'].membresia
    assert Evento.objects.filter(accion='etapa_asignada', objeto_id=str(caso.pk)).exists()
    # A alguien sin el rol de la etapa, no.
    carla = equipo['carla'].membresia
    assert 'membresia' in _tomar(equipo['sole'], caso, trabajo, esperado=400, membresia=str(carla.pk))


def test_sin_ser_supervision_no_se_asigna_a_otro(equipo, crear):
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo, esperado=403, membresia=str(equipo['juan'].membresia.pk))


def test_una_persona_de_otro_laboratorio_no_se_asigna(equipo, crear, otro_laboratorio, crear_persona):
    caso, trabajo = crear()
    ajena = crear_persona(otro_laboratorio, 'pablo@lab-b.test', [Rol.PRODUCCION])
    assert 'membresia' in _tomar(equipo['sole'], caso, trabajo, esperado=400, membresia=str(ajena.pk))


def test_una_etapa_hecha_no_se_toma(equipo, crear):
    caso, trabajo = crear(en=SINTERIZADO)  # el Fresado ya está hecho
    _tomar(equipo['pedro'], caso, trabajo, esperado=400)


def test_soltar_la_etapa_la_deja_libre_y_guarda_la_historia(equipo, crear):
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    assert equipo['juan'].post(_ruta(caso, trabajo, FRESADO, 'soltar')).status_code == 403
    assert equipo['pedro'].post(_ruta(caso, trabajo, FRESADO, 'soltar')).status_code == 200
    etapa = _etapa(trabajo)
    assert etapa.asignada_a is None and etapa.compromiso is None
    assert CompromisoEtapa.objects.filter(etapa=etapa).count() == 1
    assert Evento.objects.filter(accion='etapa_soltada', objeto_id=str(caso.pk)).exists()


def test_supervision_puede_soltar_la_de_cualquiera(equipo, crear):
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    assert equipo['sole'].post(_ruta(caso, trabajo, FRESADO, 'soltar')).status_code == 200


# --- Con el resto del flujo -------------------------------------------------------------------


def test_iniciar_una_etapa_que_tomo_otro_avisa_pero_no_frena(equipo, crear):
    caso, trabajo = crear(en=FRESADO)
    _tomar(equipo['pedro'], caso, trabajo)
    r = equipo['juan'].post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/iniciar')
    assert r.status_code == 200, r.content
    # La trabaja quien la empezó; queda constancia de que la había tomado otro.
    assert _etapa(trabajo).asignada_a == equipo['juan'].membresia
    evento = Evento.objects.get(accion='etapa_iniciada', objeto_id=str(caso.pk))
    assert evento.despues['la_habia_tomado'] == equipo['pedro'].membresia.usuario.nombre_visible


def test_iniciar_una_etapa_libre_la_toma(equipo, crear):
    caso, trabajo = crear(en=FRESADO)
    assert equipo['pedro'].post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/iniciar').status_code == 200
    assert _etapa(trabajo).asignada_a == equipo['pedro'].membresia


def test_decir_a_que_hora_termina_la_etapa_en_curso_tambien_la_toma(equipo, crear):
    caso, trabajo = crear(en=FRESADO)
    r = equipo['pedro'].post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/compromiso', {'hora': _en(2)}, format='json')
    assert r.status_code == 200, r.content
    etapa = _etapa(trabajo)
    assert etapa.asignada_a == equipo['pedro'].membresia
    assert CompromisoEtapa.objects.filter(etapa=etapa).count() == 1


def test_volver_a_una_etapa_borra_quien_la_tenia(equipo, crear):
    from casos import servicios

    caso, trabajo = crear(en=SINTERIZADO)
    etapa = _etapa(trabajo)
    etapa.asignada_a = equipo['pedro'].membresia
    etapa.save()
    CompromisoEtapa.objects.create(
        etapa=etapa, membresia=etapa.asignada_a, para=timezone.now(), registrado_por=etapa.asignada_a
    )
    servicios._volver(caso, trabajo.pk, FRESADO)
    etapa.refresh_from_db()
    assert etapa.asignada_a is None
    # La historia queda, pero era de la vuelta anterior: no cuenta para el cumplimiento.
    assert not CompromisoEtapa.objects.get(etapa=etapa).vigente


# --- Los planes del equipo ------------------------------------------------------------------


def _planes(cliente, esperado=200):
    r = cliente.get('/api/planes')
    assert r.status_code == esperado, r.content
    return r.json() if esperado == 200 else None


def _de(planes, cliente):
    return next(p for p in planes['personas'] if p['membresia'] == str(cliente.membresia.pk))


def test_todo_el_equipo_ve_todos_los_planes(equipo, crear):
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo, para=_en(2))
    for quien in ('rita', 'carla', 'juan', 'sole'):
        items = _de(_planes(equipo[quien]), equipo['pedro'])['items']
        assert [(i['codigo'], i['etapa']) for i in items] == [(caso.codigo, 'Fresado')]
        assert items[0]['para'] is not None
    _planes(equipo['tele'], esperado=403)


def test_el_plan_dice_donde_esta_hoy_el_trabajo(equipo, crear):
    # Pedro toma el Sinterizado, que todavía no le llegó: el trabajo sigue en el Fresado.
    caso, trabajo = crear()
    _con_hora(trabajo, FRESADO, 2, equipo['juan'].membresia)
    _tomar(equipo['pedro'], caso, trabajo, orden=SINTERIZADO, para=_en(3))
    item = _de(_planes(equipo['rita']), equipo['pedro'])['items'][0]
    assert (item['etapa'], item['esta_en']) == ('Sinterizado', 'Fresado')
    assert item['esta_con'] == equipo['juan'].membresia.usuario.nombre_visible


def test_el_plan_trae_tambien_lo_que_ya_termino_hoy(equipo, crear):
    caso, trabajo = crear(en=FRESADO)
    _tomar(equipo['pedro'], caso, trabajo)
    assert equipo['pedro'].post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/avanzar').status_code == 200
    item = _de(_planes(equipo['juan']), equipo['pedro'])['items'][0]
    assert item['hecha'] is not None


def test_el_cumplimiento_lo_ve_solo_supervision(equipo, crear):
    a_tiempo, t1 = crear(en=FRESADO)
    tarde, t2 = crear(en=FRESADO)
    no_llego, t3 = crear()
    pedro = equipo['pedro']
    for caso, trabajo in ((a_tiempo, t1), (tarde, t2), (no_llego, t3)):
        _tomar(pedro, caso, trabajo, para=_en(1))
    # "Tarde" y "no llegó": lo que dijo ya pasó.
    CompromisoEtapa.objects.filter(etapa__trabajo__in=[t2, t3]).update(para=timezone.now() - timedelta(minutes=5))
    EtapaTrabajo.objects.filter(trabajo=t3, orden=FRESADO).update(compromiso=timezone.now() - timedelta(minutes=5))
    for caso, trabajo in ((a_tiempo, t1), (tarde, t2)):
        assert pedro.post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/avanzar').status_code == 200

    plan_de_pedro = _de(_planes(equipo['sole']), pedro)
    assert plan_de_pedro['cumplimiento'] == {'a_tiempo': 1, 'tarde': 1, 'no_llego': 1}
    por_codigo = {i['codigo']: i['cumplimiento'] for i in plan_de_pedro['items']}
    assert por_codigo == {a_tiempo.codigo: 'a_tiempo', tarde.codigo: 'tarde', no_llego.codigo: 'no_llego'}

    # El resto ve el plan, pero no cómo le fue a cada uno: no es un ranking.
    plan_visto_por_juan = _de(_planes(equipo['juan']), pedro)
    assert plan_visto_por_juan['cumplimiento'] is None
    assert {i['cumplimiento'] for i in plan_visto_por_juan['items']} == {None}


def test_mis_cajas_primero_lo_mio_despues_lo_libre_y_al_final_lo_de_otros(equipo, crear):
    de_juan, t1 = crear(en=FRESADO)
    libre, _ = crear(en=FRESADO)
    mia, t3 = crear(en=FRESADO)
    _tomar(equipo['juan'], de_juan, t1)
    _tomar(equipo['pedro'], mia, t3)
    cajas = equipo['pedro'].get('/api/vistas/mis-cajas').json()['cajas']
    assert [c['codigo'] for c in cajas] == [mia.codigo, libre.codigo, de_juan.codigo]
    assert [c['asignada_a'] for c in cajas] == [
        equipo['pedro'].membresia.usuario.nombre_visible,
        None,
        equipo['juan'].membresia.usuario.nombre_visible,
    ]
    assert [c['es_mia'] for c in cajas] == [True, False, False]


def test_viene_en_camino_dice_quien_la_tomo(equipo, crear):
    caso, trabajo = crear(en=FRESADO)
    _tomar(equipo['pedro'], caso, trabajo, para=_en(2))
    # La que sigue al Fresado es otra etapa de Producción: la ve quien no tiene Producción.
    filas = equipo['carla'].get('/api/vistas/mis-cajas').json().get('en_camino', [])
    assert all(f.get('asignada_a') in (None, equipo['pedro'].membresia.usuario.nombre_visible) for f in filas)


def test_la_linea_del_caso_dice_quien_la_tiene(equipo, crear):
    from casos import donde

    caso, trabajo = crear(en=FRESADO)
    _tomar(equipo['pedro'], caso, trabajo, para=_en(2))
    caso = Caso.objects.get(pk=caso.pk)
    assert f'la tiene {equipo["pedro"].membresia.usuario.nombre_visible}' in donde.linea(caso)


def test_los_permisos_nuevos(equipo):
    from cuentas.permisos import Accion, puede

    sole, pedro = equipo['sole'].membresia, equipo['pedro'].membresia
    tele = Membresia.objects.get(pk=equipo['tele'].membresia.pk)
    assert puede(pedro, Accion.PLANIFICAR_DIA) and puede(pedro, Accion.VER_PLANES)
    assert not puede(pedro, Accion.VER_CUMPLIMIENTO)
    assert puede(sole, Accion.VER_CUMPLIMIENTO)
    assert not puede(tele, Accion.VER_PLANES)

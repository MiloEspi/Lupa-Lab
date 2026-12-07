"""
Despacho y plazo por etapa (charla con Ocludent, 06/12/2026). Escritos antes que el código.

- El laboratorio despacha todos los días en horarios fijos (9, 10, 11...) que elige él. El caso
  se promete para un día y un horario de despacho.
- Cada paso de la ruta dice cuántos días hábiles lleva. Con eso cada etapa del caso tiene un
  vencimiento, calculado hacia atrás desde el momento del despacho ("el fresado tiene que estar
  antes del 28"). Una etapa en curso con el vencimiento pasado es una pieza demorada.
- "Despacho de hoy": por horario, qué está listo, qué falta (dónde y con quién) y qué salió.
"""

from datetime import date, datetime, time, timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from casos.models import Caso, EtapaTrabajo
from catalogo.models import ItemCatalogo
from conftest import PASSWORD, aprobar_revision
from cuentas.models import Rol

pytestmark = pytest.mark.django_db

CORONA = {'36': {'toothSelection': 'tooth-base', 'toothSubstrate': 'crownprep', 'restorationType': 'crown'}}


@pytest.fixture
def equipo(laboratorio, crear_persona):
    def con_sesion(email, roles):
        crear_persona(laboratorio, email, roles)
        cliente = APIClient()
        r = cliente.post('/api/auth/ingresar', {'email': email, 'password': PASSWORD}, format='json')
        assert r.status_code == 200
        return cliente

    return {
        'recepcion': con_sesion('rita@lab-a.test', [Rol.RECEPCION]),
        'produccion': con_sesion('pablo@lab-a.test', [Rol.PRODUCCION]),
        'cad': con_sesion('carla@lab-a.test', [Rol.CAD]),
        'supervision': con_sesion('sole@lab-a.test', [Rol.SUPERVISION]),
        'administracion': con_sesion('ada@lab-a.test', [Rol.ADMINISTRACION]),
    }


def _miercoles_que_viene(desde=None):
    """Un miércoles a más de una semana: el día anterior es martes y tres días hábiles antes
    es el viernes de la semana anterior (así se prueba que se saltea el fin de semana)."""
    dia = (desde or timezone.localdate()) + timedelta(days=8)
    return dia + timedelta(days=(2 - dia.weekday()) % 7)


@pytest.fixture
def alta(equipo, catalogo, cliente_y_profesional):
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')

    def hacer(fecha=None, hora='10:00', quien='recepcion', esperado=201):
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'paciente': 'JP',
            'fecha_prometida': fecha.isoformat() if fecha else None,
            'hora_despacho': hora,
            'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': 'Zirconio', 'color': 'A2'}],
        }
        r = equipo[quien].post('/api/casos', datos, format='json')
        assert r.status_code == esperado, r.content
        return r.json()

    return hacer


def _vences(caso):
    return {e['nombre']: e['vence'] for e in caso['trabajos'][0]['etapas']}


def _local(texto):
    return timezone.localtime(datetime.fromisoformat(texto)) if texto else None


def _llevar_a(cliente, caso, etapa):
    ruta = f'/api/casos/{caso["id"]}'
    trabajo = caso['trabajos'][0]['id']
    while (actual := cliente.get(ruta).json()['trabajos'][0]['etapa_actual']) and actual['nombre'] != etapa:
        if actual['nombre'] == 'Revisión técnica':
            assert aprobar_revision(cliente, caso['id']).status_code == 201
        else:
            assert cliente.post(f'{ruta}/trabajos/{trabajo}/avanzar').status_code == 200
    return cliente.get(ruta).json()


# --- Horarios de despacho -------------------------------------------------------------------


def test_el_laboratorio_arranca_con_horarios_de_despacho(equipo):
    r = equipo['recepcion'].get('/api/laboratorio/despacho')
    assert r.status_code == 200
    assert r.json()['horarios'] == ['09:00', '10:00', '11:00']


def test_administracion_elige_los_horarios(equipo):
    r = equipo['administracion'].put(
        '/api/laboratorio/despacho', {'horarios': ['14:00', '09:30', '09:30'], 'fin_de_jornada': '17:00'}, format='json'
    )
    assert r.status_code == 200, r.content
    # Ordenados y sin repetir: así se muestran en el alta.
    assert r.json()['horarios'] == ['09:30', '14:00']
    assert r.json()['fin_de_jornada'] == '17:00'


def test_solo_administracion_cambia_los_horarios(equipo):
    for quien in ('recepcion', 'supervision', 'produccion'):
        r = equipo[quien].put('/api/laboratorio/despacho', {'horarios': ['08:00']}, format='json')
        assert r.status_code == 403, quien


def test_el_alta_guarda_el_dia_y_el_horario_de_despacho(alta):
    fecha = _miercoles_que_viene()
    caso = alta(fecha, '11:00')
    assert caso['fecha_prometida'] == fecha.isoformat()
    assert caso['hora_despacho'] == '11:00'


def test_el_horario_tiene_que_ser_uno_de_los_del_laboratorio(alta):
    r = alta(_miercoles_que_viene(), '10:45', esperado=400)
    assert 'hora_despacho' in r


def test_sin_dia_no_hay_horario(alta):
    r = alta(None, '10:00', esperado=400)
    assert 'hora_despacho' in r


# --- Vencimiento de cada etapa --------------------------------------------------------------


def test_cada_paso_de_la_ruta_dice_cuantos_dias_lleva(catalogo):
    corona = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    dias = {p.nombre: p.dias for p in corona.plantilla_etapas.pasos.all()}
    assert dias['Recepción'] == 0
    assert dias['Diseño exocad'] == 1
    assert dias['Fresado'] == 1


def test_los_vencimientos_salen_hacia_atras_desde_el_despacho(alta):
    miercoles = _miercoles_que_viene()
    vences = {nombre: _local(v) for nombre, v in _vences(alta(miercoles, '10:00')).items()}
    a_las_10 = time(10, 0)
    # La última etapa vence a la hora del despacho; cada una corre a las anteriores tantos
    # días hábiles como lleva.
    assert vences['Listo para retirar'].date() == miercoles
    assert vences['Listo para retirar'].time() == a_las_10
    assert vences['Sinterizado'].date() == miercoles
    assert vences['Fresado'].date() == miercoles - timedelta(days=1)  # martes
    assert vences['Diseño exocad'].date() == miercoles - timedelta(days=2)  # lunes
    viernes = miercoles - timedelta(days=5)
    assert vences['Revisión técnica'].date() == viernes  # se saltea sábado y domingo
    assert vences['Recepción'].date() == viernes
    assert all(v.time() == a_las_10 for v in vences.values())


def test_sin_horario_vence_al_fin_de_la_jornada(alta):
    miercoles = _miercoles_que_viene()
    vences = _vences(alta(miercoles, None))
    assert _local(vences['Listo para retirar']).time() == time(18, 0)


def test_sin_fecha_prometida_no_hay_vencimientos(alta):
    assert set(_vences(alta(None, None)).values()) == {None}


def test_la_ruta_editada_lleva_sus_dias_al_caso(equipo, alta, catalogo):
    corona = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    ruta = corona.plantilla_etapas
    pasos = [
        {'nombre': p.nombre, 'rol': p.rol, 'en_consultorio': p.en_consultorio, 'dias': p.dias} for p in ruta.pasos.all()
    ]
    for paso in pasos:
        if paso['nombre'] == 'Diseño exocad':
            paso['dias'] = 2
    r = equipo['administracion'].patch(f'/api/catalogo/rutas/{ruta.id}', {'pasos': pasos}, format='json')
    assert r.status_code == 200, r.content
    miercoles = _miercoles_que_viene()
    caso = alta(miercoles, '09:00')
    etapas = {e['nombre']: e for e in caso['trabajos'][0]['etapas']}
    assert etapas['Diseño exocad']['dias'] == 2
    assert _local(etapas['Revisión técnica']['vence']).date() == miercoles - timedelta(days=6)  # jueves anterior


def test_supervision_cambia_el_despacho_y_se_recalculan_los_vencimientos(equipo, alta):
    miercoles = _miercoles_que_viene()
    caso = alta(miercoles, '10:00')
    jueves = miercoles + timedelta(days=1)
    r = equipo['supervision'].post(
        f'/api/casos/{caso["id"]}/despacho',
        {'fecha_prometida': jueves.isoformat(), 'hora_despacho': '09:00'},
        format='json',
    )
    assert r.status_code == 200, r.content
    assert r.json()['hora_despacho'] == '09:00'
    fresado = _local(_vences(r.json())['Fresado'])
    assert (fresado.date(), fresado.time()) == (miercoles, time(9, 0))


def test_recepcion_no_cambia_el_despacho(equipo, alta):
    caso = alta(_miercoles_que_viene(), '10:00')
    r = equipo['recepcion'].post(
        f'/api/casos/{caso["id"]}/despacho',
        {'fecha_prometida': caso['fecha_prometida'], 'hora_despacho': '09:00'},
        format='json',
    )
    assert r.status_code == 403


def test_supervision_fija_un_vencimiento_a_mano_y_no_lo_pisa_el_recalculo(equipo, alta):
    miercoles = _miercoles_que_viene()
    caso = alta(miercoles, '10:00')
    sup = equipo['supervision']
    trabajo = caso['trabajos'][0]['id']
    fresado = next(e for e in caso['trabajos'][0]['etapas'] if e['nombre'] == 'Fresado')
    a_mano = timezone.make_aware(datetime.combine(miercoles - timedelta(days=2), time(14, 0)))
    ruta = f'/api/casos/{caso["id"]}/trabajos/{trabajo}/etapas/{fresado["orden"]}/vence'
    r = sup.post(ruta, {'vence': a_mano.isoformat()}, format='json')
    assert r.status_code == 200, r.content
    etapa = next(e for e in r.json()['trabajos'][0]['etapas'] if e['nombre'] == 'Fresado')
    assert etapa['vence_a_mano'] is True
    # Cambiar el despacho recalcula todo menos lo fijado a mano.
    r = sup.post(
        f'/api/casos/{caso["id"]}/despacho',
        {'fecha_prometida': (miercoles + timedelta(days=1)).isoformat(), 'hora_despacho': '09:00'},
        format='json',
    )
    assert _local(_vences(r.json())['Fresado']) == timezone.localtime(a_mano)
    # Sin fecha vuelve al cálculo.
    r = sup.post(ruta, {'vence': None}, format='json')
    etapa = next(e for e in r.json()['trabajos'][0]['etapas'] if e['nombre'] == 'Fresado')
    assert etapa['vence_a_mano'] is False
    assert _local(etapa['vence']).date() == miercoles


def test_produccion_no_fija_vencimientos(equipo, alta):
    caso = alta(_miercoles_que_viene(), '10:00')
    ruta = f'/api/casos/{caso["id"]}/trabajos/{caso["trabajos"][0]["id"]}/etapas/4/vence'
    assert equipo['produccion'].post(ruta, {'vence': None}, format='json').status_code == 403


# --- Piezas demoradas -----------------------------------------------------------------------


def _vencer(caso, etapa, horas=5):
    EtapaTrabajo.objects.filter(trabajo_id=caso['trabajos'][0]['id'], nombre=etapa).update(
        vence=timezone.now() - timedelta(hours=horas)
    )


def test_una_etapa_en_curso_vencida_es_una_pieza_demorada(equipo, alta):
    sup = equipo['supervision']
    caso = _llevar_a(sup, alta(_miercoles_que_viene(), '10:00'), 'Fresado')
    _vencer(caso, 'Fresado')
    tablero = sup.get('/api/vistas/tablero').json()
    [demorada] = tablero['demoradas']['casos']
    assert demorada['caso'] == caso['id']
    assert demorada['etapa'] == 'Fresado'
    assert demorada['rol'] == 'produccion'
    assert demorada['horas'] >= 5
    assert any(f['tipo'] == 'demorada' for f in tablero['para_atender'])


def test_una_etapa_vencida_que_ya_se_hizo_no_esta_demorada(equipo, alta):
    sup = equipo['supervision']
    caso = _llevar_a(sup, alta(_miercoles_que_viene(), '10:00'), 'Fresado')
    _vencer(caso, 'Diseño exocad')
    assert sup.get('/api/vistas/tablero').json()['demoradas']['casos'] == []


def test_lo_que_vence_hoy_se_cuenta_aparte(equipo, alta):
    sup = equipo['supervision']
    caso = _llevar_a(sup, alta(_miercoles_que_viene(), '10:00'), 'Fresado')
    fin_del_dia = timezone.localtime().replace(hour=23, minute=59)
    EtapaTrabajo.objects.filter(trabajo_id=caso['trabajos'][0]['id'], nombre='Fresado').update(vence=fin_del_dia)
    assert sup.get('/api/vistas/tablero').json()['demoradas']['vencen_hoy'] == 1


def test_la_caja_demorada_se_marca_y_sube(equipo, alta):
    sup = equipo['supervision']
    tranquila = _llevar_a(sup, alta(_miercoles_que_viene(), '10:00'), 'Fresado')
    demorada = _llevar_a(sup, alta(_miercoles_que_viene() + timedelta(days=7), '10:00'), 'Fresado')
    _vencer(demorada, 'Fresado')
    cajas = equipo['produccion'].get('/api/vistas/mis-cajas').json()['cajas']
    assert [c['caso'] for c in cajas] == [demorada['id'], tranquila['id']]
    assert cajas[0]['demorada'] is True
    assert cajas[0]['vence'] is not None
    assert cajas[1]['demorada'] is False


def test_la_caja_dice_cuando_termina_lo_que_viene_en_camino(equipo, alta):
    """Fresado ve lo que está en Diseño (la etapa anterior a la suya) para organizarse."""
    sup = equipo['supervision']
    caso = _llevar_a(sup, alta(_miercoles_que_viene(), '10:00'), 'Diseño exocad')
    r = equipo['produccion'].get('/api/vistas/mis-cajas').json()
    [viene] = r['en_camino']
    assert viene['caso'] == caso['id']
    assert viene['etapa'] == 'Diseño exocad'
    assert viene['sigue'] == 'Fresado'
    assert viene['vence'] is not None


# --- Despacho del día -----------------------------------------------------------------------


def _despacho(cliente, fecha):
    r = cliente.get('/api/vistas/despacho', {'fecha': fecha.isoformat()})
    assert r.status_code == 200, r.content
    return r.json()


def test_el_despacho_agrupa_por_horario_y_separa_listos_de_los_que_faltan(equipo, alta):
    sup = equipo['supervision']
    miercoles = _miercoles_que_viene()
    listo = _llevar_a(sup, alta(miercoles, '09:00'), 'Listo para retirar')
    falta = _llevar_a(sup, alta(miercoles, '09:00'), 'Fresado')
    otro_horario = alta(miercoles, '11:00')
    sin_horario = alta(miercoles, None)
    alta(miercoles + timedelta(days=1), '09:00')  # otro día: no aparece

    d = _despacho(equipo['recepcion'], miercoles)
    horarios = {h['hora']: h for h in d['horarios']}
    assert list(horarios) == ['09:00', '10:00', '11:00', None]
    nueve = horarios['09:00']
    assert (nueve['listos'], nueve['faltan'], nueve['despachados']) == (1, 1, 0)
    estados = {c['caso']: c for c in nueve['casos']}
    assert estados[listo['id']]['estado'] == 'listo'
    assert estados[falta['id']]['estado'] == 'falta'
    assert estados[falta['id']]['etapa'] == 'Fresado'
    assert estados[falta['id']]['rol'] == 'produccion'
    assert horarios['10:00']['casos'] == []
    assert [c['caso'] for c in horarios['11:00']['casos']] == [otro_horario['id']]
    assert [c['caso'] for c in horarios[None]['casos']] == [sin_horario['id']]


def test_lo_que_falta_dice_quien_lo_tiene(equipo, alta):
    sup = equipo['supervision']
    miercoles = _miercoles_que_viene()
    caso = _llevar_a(sup, alta(miercoles, '09:00'), 'Fresado')
    r = equipo['produccion'].post(f'/api/casos/{caso["id"]}/trabajos/{caso["trabajos"][0]["id"]}/iniciar')
    assert r.status_code == 200
    [fila] = _despacho(sup, miercoles)['horarios'][0]['casos']
    assert fila['quien'] == equipo['produccion'].get('/api/auth/yo').json()['usuario']['nombre_visible']


def test_despachar_entrega_el_caso_y_queda_en_despachados(equipo, alta):
    sup = equipo['supervision']
    miercoles = _miercoles_que_viene()
    caso = _llevar_a(sup, alta(miercoles, '09:00'), 'Listo para retirar')
    r = equipo['recepcion'].post(f'/api/casos/{caso["id"]}/despachar')
    assert r.status_code == 200, r.content
    assert r.json()['estado'] == Caso.Estado.ENTREGADO
    [fila] = _despacho(equipo['recepcion'], miercoles)['horarios'][0]['casos']
    assert fila['estado'] == 'despachado'


def test_no_se_despacha_lo_que_no_esta_listo(equipo, alta):
    sup = equipo['supervision']
    caso = _llevar_a(sup, alta(_miercoles_que_viene(), '09:00'), 'Fresado')
    r = equipo['recepcion'].post(f'/api/casos/{caso["id"]}/despachar')
    assert r.status_code == 400


def test_produccion_no_ve_el_despacho(equipo):
    r = equipo['produccion'].get('/api/vistas/despacho', {'fecha': date.today().isoformat()})
    assert r.status_code == 403


def test_el_despacho_es_de_hoy_si_no_se_dice_la_fecha(equipo):
    r = equipo['recepcion'].get('/api/vistas/despacho')
    assert r.status_code == 200
    assert r.json()['fecha'] == timezone.localdate().isoformat()

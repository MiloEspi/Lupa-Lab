"""
Compromiso de hora y feriados (S14c, charla con Ocludent del 06/12/2026). Escritos antes que el
código.

- Quien tiene la etapa se compromete a una hora ("el exocad de este caso lo termino a las 14").
  La hora es libre: no tiene nada que ver con los horarios de despacho. La etapa siguiente lo ve en
  "Viene en camino" y se organiza; si la hora pasa el vencimiento de la etapa, se avisa antes de
  que la pieza se demore.
- El laboratorio carga sus feriados: el cálculo de plazos los saltea como a los fines de semana y
  no se promete un despacho para un feriado.
"""

from datetime import time, timedelta

import pytest
from django.utils import timezone

from auditoria.models import Evento
from casos import servicios
from casos.models import Caso, EtapaTrabajo
from casos.tests_plazos import _llevar_a, _local, _miercoles_que_viene, _vences, alta, equipo  # noqa: F401

pytestmark = pytest.mark.django_db


def _ruta(caso):
    return f'/api/casos/{caso["id"]}/trabajos/{caso["trabajos"][0]["id"]}/compromiso'


def _en(horas, minuto=37):
    """Una hora libre (no "en punto" ni de despacho), `horas` desde ahora."""
    return (timezone.localtime() + timedelta(hours=horas)).replace(minute=minuto, second=0, microsecond=0)


def _etapa(caso, nombre):
    return next(e for e in caso['trabajos'][0]['etapas'] if e['nombre'] == nombre)


def _nombre(cliente):
    return cliente.get('/api/auth/yo').json()['usuario']['nombre_visible']


@pytest.fixture
def en_diseno(equipo, alta):  # noqa: F811
    def hacer(fecha=None, hora='10:00'):
        return _llevar_a(equipo['supervision'], alta(fecha or _miercoles_que_viene(), hora), 'Diseño exocad')

    return hacer


# --- Comprometerse a una hora -------------------------------------------------------------------


def test_quien_tiene_la_etapa_se_compromete_a_una_hora_libre(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    hora = _en(3)
    r = equipo['cad'].post(_ruta(caso), {'hora': hora.isoformat()}, format='json')
    assert r.status_code == 200, r.content
    diseno = _etapa(r.json(), 'Diseño exocad')
    assert _local(diseno['compromiso']) == hora
    assert diseno['compromiso_por'] == _nombre(equipo['cad'])
    assert diseno['no_llega'] is False


def test_supervision_tambien_se_compromete_pero_no_otro_rol(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    datos = {'hora': _en(2).isoformat()}
    assert equipo['produccion'].post(_ruta(caso), datos, format='json').status_code == 403
    assert equipo['recepcion'].post(_ruta(caso), datos, format='json').status_code == 403
    assert equipo['supervision'].post(_ruta(caso), datos, format='json').status_code == 200


def test_la_hora_tiene_que_ser_futura_y_no_tan_lejana(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    pasada = timezone.localtime() - timedelta(hours=1)
    lejana = timezone.localtime() + timedelta(days=15)
    assert equipo['cad'].post(_ruta(caso), {'hora': pasada.isoformat()}, format='json').status_code == 400
    assert equipo['cad'].post(_ruta(caso), {'hora': lejana.isoformat()}, format='json').status_code == 400


def test_el_compromiso_se_cambia_y_se_borra(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    cad = equipo['cad']
    cad.post(_ruta(caso), {'hora': _en(2).isoformat()}, format='json')
    r = cad.post(_ruta(caso), {'hora': _en(4).isoformat()}, format='json')
    assert _local(_etapa(r.json(), 'Diseño exocad')['compromiso']) == _en(4)
    r = cad.post(_ruta(caso), {'hora': None}, format='json')
    diseno = _etapa(r.json(), 'Diseño exocad')
    assert (diseno['compromiso'], diseno['compromiso_por']) == (None, None)


def test_queda_en_la_auditoria(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    equipo['cad'].post(_ruta(caso), {'hora': _en(2).isoformat()}, format='json')
    evento = Evento.objects.get(accion='compromiso_fijado', objeto_id=caso['id'])
    assert evento.despues['etapa'] == 'Diseño exocad'
    assert evento.despues['compromiso'] is not None


def test_con_el_caso_pausado_no_se_compromete(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    Caso.objects.filter(pk=caso['id']).update(pausado=True)
    assert equipo['cad'].post(_ruta(caso), {'hora': _en(2).isoformat()}, format='json').status_code == 409


def test_terminar_la_etapa_deja_el_compromiso_como_historia(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    cad = equipo['cad']
    cad.post(_ruta(caso), {'hora': _en(2).isoformat()}, format='json')
    r = cad.post(f'/api/casos/{caso["id"]}/trabajos/{caso["trabajos"][0]["id"]}/avanzar')
    assert r.status_code == 200
    assert _etapa(r.json(), 'Diseño exocad')['compromiso'] is not None


def test_volver_a_una_etapa_anterior_borra_los_compromisos_que_vuelven(equipo, alta):  # noqa: F811
    caso = _llevar_a(equipo['supervision'], alta(_miercoles_que_viene(), '10:00'), 'Fresado')
    equipo['produccion'].post(_ruta(caso), {'hora': _en(2).isoformat()}, format='json')
    servicios._volver(
        Caso.objects.get(pk=caso['id']), caso['trabajos'][0]['id'], _etapa(caso, 'Diseño exocad')['orden']
    )
    fresado = EtapaTrabajo.objects.get(trabajo_id=caso['trabajos'][0]['id'], nombre='Fresado')
    assert (fresado.compromiso, fresado.compromiso_por_id) == (None, None)


# --- Si con esa hora no llega ---------------------------------------------------------------------


def _vence_en(caso, nombre, horas):
    EtapaTrabajo.objects.filter(trabajo_id=caso['trabajos'][0]['id'], nombre=nombre).update(
        vence=timezone.now() + timedelta(hours=horas)
    )


def test_si_la_hora_pasa_el_vencimiento_avisa_que_no_llega(equipo, en_diseno):  # noqa: F811
    caso = en_diseno()
    _vence_en(caso, 'Diseño exocad', 1)
    r = equipo['cad'].post(_ruta(caso), {'hora': _en(3).isoformat()}, format='json')
    # Se guarda igual: lo dice una persona. Pero queda marcado para que se vea antes de la demora.
    assert r.status_code == 200
    assert _etapa(r.json(), 'Diseño exocad')['no_llega'] is True
    [caja] = equipo['cad'].get('/api/vistas/mis-cajas').json()['cajas']
    assert caja['no_llega'] is True
    assert _local(caja['compromiso']) == _en(3)
    tablero = equipo['supervision'].get('/api/vistas/tablero').json()
    [fila] = [f for f in tablero['para_atender'] if f['caso'] == caso['id']]
    assert fila['tipo'] == 'no_llega'
    assert 'Diseño exocad' in fila['detalle']


# --- Lo ve la etapa siguiente ---------------------------------------------------------------------


def test_viene_en_camino_dice_cuando_llega_y_ordena_por_eso(equipo, en_diseno):  # noqa: F811
    tarde = en_diseno()
    temprano = en_diseno(_miercoles_que_viene() + timedelta(days=7))
    sin_hora = en_diseno()
    cad = equipo['cad']
    cad.post(_ruta(tarde), {'hora': _en(5).isoformat()}, format='json')
    cad.post(_ruta(temprano), {'hora': _en(1).isoformat()}, format='json')
    filas = equipo['produccion'].get('/api/vistas/mis-cajas').json()['en_camino']
    assert [f['caso'] for f in filas] == [temprano['id'], tarde['id'], sin_hora['id']]
    assert _local(filas[0]['compromiso']) == _en(1)
    assert filas[0]['compromiso_por'] == _nombre(cad)
    assert filas[2]['compromiso'] is None


def test_el_despacho_dice_para_cuando_la_terminan(equipo, en_diseno):  # noqa: F811
    miercoles = _miercoles_que_viene()
    caso = en_diseno(miercoles, '09:00')
    equipo['cad'].post(_ruta(caso), {'hora': _en(2).isoformat()}, format='json')
    d = equipo['recepcion'].get('/api/vistas/despacho', {'fecha': miercoles.isoformat()}).json()
    [fila] = d['horarios'][0]['casos']
    assert _local(fila['compromiso']) == _en(2)
    assert fila['compromiso_por'] == _nombre(equipo['cad'])


# --- Feriados -------------------------------------------------------------------------------------


def _feriados(cliente, fechas, esperado=200):
    datos = {'horarios': ['09:00', '10:00', '11:00'], 'feriados': [f.isoformat() for f in fechas]}
    r = cliente.put('/api/laboratorio/despacho', datos, format='json')
    assert r.status_code == esperado, r.content
    return r.json()


def test_administracion_carga_los_feriados(equipo):  # noqa: F811
    miercoles = _miercoles_que_viene()
    r = _feriados(equipo['administracion'], [miercoles + timedelta(days=7), miercoles, miercoles])
    # Ordenados y sin repetir.
    assert r['feriados'] == [miercoles.isoformat(), (miercoles + timedelta(days=7)).isoformat()]
    assert equipo['recepcion'].get('/api/laboratorio/despacho').json()['feriados'] == r['feriados']


def test_solo_administracion_carga_feriados(equipo):  # noqa: F811
    _feriados(equipo['supervision'], [_miercoles_que_viene()], esperado=403)


def test_los_vencimientos_saltean_los_feriados(equipo, alta):  # noqa: F811
    miercoles = _miercoles_que_viene()
    martes = miercoles - timedelta(days=1)
    _feriados(equipo['administracion'], [martes])
    vences = {nombre: _local(v) for nombre, v in _vences(alta(miercoles, '10:00')).items()}
    # Fresado vencía el martes; con el martes feriado, el lunes. Diseño, el viernes anterior.
    assert vences['Fresado'].date() == miercoles - timedelta(days=2)
    assert vences['Diseño exocad'].date() == miercoles - timedelta(days=5)


def test_cargar_un_feriado_recalcula_los_casos_abiertos(equipo, alta):  # noqa: F811
    miercoles = _miercoles_que_viene()
    caso = alta(miercoles, '10:00')
    _feriados(equipo['administracion'], [miercoles - timedelta(days=1)])
    r = equipo['recepcion'].get(f'/api/casos/{caso["id"]}').json()
    assert _local(_vences(r)['Fresado']).date() == miercoles - timedelta(days=2)


def test_no_se_promete_un_despacho_para_un_feriado(equipo, alta):  # noqa: F811
    miercoles = _miercoles_que_viene()
    _feriados(equipo['administracion'], [miercoles])
    r = alta(miercoles, '10:00', esperado=400)
    assert 'fecha_prometida' in r


def test_el_grafico_de_carga_marca_el_feriado(equipo):  # noqa: F811
    hoy = timezone.localdate()
    dia = next(hoy + timedelta(days=n) for n in range(1, 7) if (hoy + timedelta(days=n)).weekday() < 5)
    _feriados(equipo['administracion'], [dia])
    dias = {d['fecha']: d for d in equipo['supervision'].get('/api/vistas/tablero').json()['dias']}
    assert dias[dia.isoformat()]['habil'] is False


def test_un_vencimiento_cae_a_la_misma_hora_aunque_haya_feriados(equipo, alta):  # noqa: F811
    miercoles = _miercoles_que_viene()
    _feriados(equipo['administracion'], [miercoles - timedelta(days=1)])
    vences = _vences(alta(miercoles, '11:00'))
    assert all(_local(v).time() == time(11, 0) for v in vences.values())

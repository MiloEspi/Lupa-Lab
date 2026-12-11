"""Colaboradores de una etapa (S14f). Una etapa tiene un responsable (quien la tomó, `asignada_a`):
promete la hora ("lista para") y es en quien se mide el cumplimiento. Si la hacen entre varios (el
Fresado: una parte Juan, otra Mercedes), el responsable o Supervisión suman colaboradores; qué hizo
cada uno se cuenta en el comentario de la etapa. Cualquiera de ellos la puede iniciar o terminar.
Escritos antes que el código.
"""

import pytest

from auditoria.models import Evento
from casos.models import EtapaTrabajo
from casos.tests_plan import FRESADO, _etapa, _tomar, crear, equipo  # noqa: F401 (fixtures)
from cuentas.models import Rol

pytestmark = pytest.mark.django_db


def _ruta(caso, trabajo, orden=FRESADO, membresia=None):
    base = f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/etapas/{orden}/colaboradores'
    return f'{base}/{membresia.pk}' if membresia is not None else base


def _sumar(cliente, caso, trabajo, a, esperado=200, orden=FRESADO):
    r = cliente.post(_ruta(caso, trabajo, orden), {'membresia': str(a.pk)}, format='json')
    assert r.status_code == esperado, r.content
    return r.json()


def _sacar(cliente, caso, trabajo, a, esperado=200):
    r = cliente.delete(_ruta(caso, trabajo, membresia=a))
    assert r.status_code == esperado, r.content
    return r.json()


def _colaboradores(respuesta, orden=FRESADO):
    etapa = next(e for e in respuesta['trabajos'][0]['etapas'] if e['orden'] == orden)
    return [c['nombre'] for c in etapa['colaboradores']]


# --- Sumar -----------------------------------------------------------------------------------


def test_quien_tiene_la_etapa_suma_a_un_colaborador(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro, juan = equipo['pedro'], equipo['juan']
    _tomar(pedro, caso, trabajo)
    datos = _sumar(pedro, caso, trabajo, juan.membresia)
    assert _colaboradores(datos) == [juan.membresia.usuario.nombre_visible]
    # El responsable no cambia: sigue siendo quien la tomó.
    assert _etapa(trabajo).asignada_a == pedro.membresia
    evento = Evento.objects.get(accion='colaborador_sumado')
    assert evento.despues['etapa'] == 'Fresado'
    assert evento.despues['colaborador'] == juan.membresia.usuario.nombre_visible


def test_supervision_suma_colaboradores_aunque_no_la_tenga(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    _sumar(equipo['sole'], caso, trabajo, equipo['juan'].membresia)
    assert list(_etapa(trabajo).colaboraciones.values_list('membresia', flat=True)) == [equipo['juan'].membresia.pk]


def test_nadie_se_suma_solo_a_la_etapa_de_otro(equipo, crear):  # noqa: F811
    """Lo suma quien la tiene (sabe con quién la reparte) o Supervisión. Pregunta abierta al laboratorio."""
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    _sumar(equipo['juan'], caso, trabajo, equipo['juan'].membresia, esperado=403)
    _sumar(equipo['rita'], caso, trabajo, equipo['juan'].membresia, esperado=403)


def test_se_suma_solo_a_quien_hace_esa_etapa(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    r = _sumar(equipo['pedro'], caso, trabajo, equipo['carla'].membresia, esperado=400)  # CAD no fresa
    assert 'membresia' in r


def test_primero_alguien_la_tiene_que_tomar(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    r = _sumar(equipo['sole'], caso, trabajo, equipo['juan'].membresia, esperado=400)
    assert 'tomar' in r['detail']


def test_no_se_suma_al_responsable_ni_dos_veces(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro, juan = equipo['pedro'], equipo['juan']
    _tomar(pedro, caso, trabajo)
    _sumar(pedro, caso, trabajo, pedro.membresia, esperado=400)
    _sumar(pedro, caso, trabajo, juan.membresia)
    _sumar(pedro, caso, trabajo, juan.membresia, esperado=400)


def test_no_se_suma_en_una_etapa_hecha(equipo, crear):  # noqa: F811
    caso, trabajo = crear(en=FRESADO + 1)  # el Fresado ya está hecho
    _sumar(equipo['sole'], caso, trabajo, equipo['juan'].membresia, esperado=400)


def test_la_pantalla_no_suma(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    _sumar(equipo['tele'], caso, trabajo, equipo['juan'].membresia, esperado=403)


def test_alguien_de_otro_laboratorio_no_se_suma(equipo, crear, otro_laboratorio, crear_persona):  # noqa: F811
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    ajeno = crear_persona(otro_laboratorio, 'ajeno@lab-b.test', [Rol.PRODUCCION])
    _sumar(equipo['pedro'], caso, trabajo, ajeno, esperado=400)


# --- Lo que hace (y no hace) un colaborador -------------------------------------------------


def test_el_colaborador_no_cambia_la_hora(equipo, crear):  # noqa: F811
    """La hora la promete el responsable (o la cambia Supervisión)."""
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    _sumar(equipo['pedro'], caso, trabajo, equipo['juan'].membresia)
    _tomar(equipo['juan'], caso, trabajo, esperado=409)


def test_el_colaborador_la_inicia_sin_quedarse_con_ella(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro, juan = equipo['pedro'], equipo['juan']
    _tomar(pedro, caso, trabajo)
    _sumar(pedro, caso, trabajo, juan.membresia)
    r = juan.post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/iniciar')
    assert r.status_code == 200, r.content
    etapa = _etapa(trabajo)
    assert etapa.iniciada_por == juan.membresia
    assert etapa.asignada_a == pedro.membresia  # sigue siendo de Pedro


def test_el_colaborador_la_termina_y_queda_con_quien(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro, juan = equipo['pedro'], equipo['juan']
    _tomar(pedro, caso, trabajo)
    _sumar(pedro, caso, trabajo, juan.membresia)
    r = juan.post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/avanzar')
    assert r.status_code == 200, r.content
    etapa = _etapa(trabajo)
    assert etapa.estado == EtapaTrabajo.Estado.HECHA and etapa.hecha_por == juan.membresia
    assert _colaboradores(r.json()) == [juan.membresia.usuario.nombre_visible]


# --- Sacar ------------------------------------------------------------------------------------


def test_lo_saca_el_responsable_supervision_o_el_mismo(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro, juan, sole = equipo['pedro'], equipo['juan'], equipo['sole']
    _tomar(pedro, caso, trabajo)
    for quien_saca in (pedro, sole, juan):
        _sumar(pedro, caso, trabajo, juan.membresia)
        assert _colaboradores(_sacar(quien_saca, caso, trabajo, juan.membresia)) == []
    assert Evento.objects.filter(accion='colaborador_sacado').count() == 3


def test_otro_no_saca_colaboradores(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    _sumar(equipo['pedro'], caso, trabajo, equipo['juan'].membresia)
    _sacar(equipo['rita'], caso, trabajo, equipo['juan'].membresia, esperado=403)


def test_sacar_a_quien_no_colabora_da_404(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    _tomar(equipo['pedro'], caso, trabajo)
    _sacar(equipo['pedro'], caso, trabajo, equipo['juan'].membresia, esperado=404)


# --- Con el resto del plan ------------------------------------------------------------------


def test_soltar_deja_la_etapa_libre_y_sin_colaboradores(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro = equipo['pedro']
    _tomar(pedro, caso, trabajo)
    _sumar(pedro, caso, trabajo, equipo['juan'].membresia)
    r = pedro.post(f'/api/casos/{caso.pk}/trabajos/{trabajo.pk}/etapas/{FRESADO}/soltar')
    assert r.status_code == 200, r.content
    assert _colaboradores(r.json()) == []


def test_pasarle_la_etapa_a_un_colaborador_lo_deja_de_responsable(equipo, crear):  # noqa: F811
    caso, trabajo = crear()
    pedro, juan = equipo['pedro'], equipo['juan']
    _tomar(pedro, caso, trabajo)
    _sumar(pedro, caso, trabajo, juan.membresia)
    datos = _tomar(equipo['sole'], caso, trabajo, membresia=str(juan.membresia.pk))
    assert _etapa(trabajo).asignada_a == juan.membresia
    assert _colaboradores(datos) == []  # no es colaborador de sí mismo

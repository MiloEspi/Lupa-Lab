from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from catalogo.models import ItemCatalogo
from conftest import PASSWORD
from cuentas.models import Rol

pytestmark = pytest.mark.django_db


@pytest.fixture
def nuevo_caso(cliente, entrar, recepcion, catalogo, cliente_y_profesional):
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    entrar(recepcion)

    def crear():
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'fecha_prometida': str(timezone.localdate() + timedelta(days=7)),
            'trabajos': [{'item': str(item.id), 'color': 'A2'}],
        }
        r = cliente.post('/api/casos', datos, format='json')
        assert r.status_code == 201, r.content
        return r.json()

    return crear


@pytest.fixture
def caso(nuevo_caso):
    return nuevo_caso()


@pytest.fixture
def sofi(laboratorio, crear_persona):
    return crear_persona(laboratorio, 'sofi@lab-a.test', [Rol.CAD])


def como(membresia):
    otro = APIClient()
    r = otro.post('/api/auth/ingresar', {'email': membresia.usuario.email, 'password': PASSWORD}, format='json')
    assert r.status_code == 200, r.content
    return otro


def mencionar(cliente, caso, *membresias, texto='@sofi mirá el margen'):
    r = cliente.post(
        f'/api/casos/{caso["id"]}/mensajes',
        {'texto': texto, 'menciones': [str(m.id) for m in membresias]},
        format='json',
    )
    assert r.status_code == 201, r.content
    return r.json()


def test_una_mencion_llega_a_la_entrada_de_quien_etiquetaron(cliente, caso, sofi):
    mensaje = mencionar(cliente, caso, sofi)
    entrada = como(sofi)
    assert entrada.get('/api/avisos/contador').json() == {'no_leidos': 1}
    [aviso] = entrada.get('/api/avisos').json()
    assert aviso['tipo'] == 'mencion'
    assert aviso['leido'] is False
    assert aviso['de'] == 'rita@lab-a.test'
    assert aviso['caso'] == caso['id']
    assert aviso['mensaje'] == mensaje['id']
    assert aviso['texto'] == '@sofi mirá el margen'
    assert aviso['etapa'] == 'Recepción'
    # Quien escribió no recibe nada.
    assert cliente.get('/api/avisos/contador').json() == {'no_leidos': 0}


def test_etiquetarse_a_uno_mismo_no_avisa(cliente, caso, recepcion):
    mencionar(cliente, caso, recepcion, texto='@rita acordarme')
    assert cliente.get('/api/avisos').json() == []


def test_abrir_el_caso_marca_leidas_sus_menciones_y_no_las_de_otro(cliente, caso, nuevo_caso, sofi):
    mencionar(cliente, caso, sofi)
    otro_caso = nuevo_caso()
    mencionar(cliente, otro_caso, sofi)
    entrada = como(sofi)
    r = entrada.post('/api/avisos/leer', {'caso': caso['id']}, format='json')
    assert r.json() == {'no_leidos': 1}
    avisos = entrada.get('/api/avisos').json()
    # Los no leídos van primero.
    assert [(a['caso'], a['leido']) for a in avisos] == [(otro_caso['id'], False), (caso['id'], True)]
    assert entrada.post('/api/avisos/leer', {}, format='json').json() == {'no_leidos': 0}


def test_marcar_uno_solo(cliente, caso, sofi):
    mencionar(cliente, caso, sofi)
    mencionar(cliente, caso, sofi, texto='@sofi y esto también')
    entrada = como(sofi)
    primero = entrada.get('/api/avisos').json()[0]
    assert entrada.post('/api/avisos/leer', {'avisos': [primero['id']]}, format='json').json() == {'no_leidos': 1}


def test_nadie_marca_ni_ve_los_avisos_de_otro(cliente, caso, sofi, laboratorio, otro_laboratorio, crear_persona):
    mencionar(cliente, caso, sofi)
    aviso = como(sofi).get('/api/avisos').json()[0]
    # Otra persona del mismo laboratorio: no lo ve ni lo puede marcar.
    cami = crear_persona(laboratorio, 'cami@lab-a.test', [Rol.SUPERVISION])
    otra = como(cami)
    assert otra.get('/api/avisos').json() == []
    otra.post('/api/avisos/leer', {'avisos': [aviso['id']]}, format='json')
    # Alguien de otro laboratorio, tampoco.
    ajena = como(crear_persona(otro_laboratorio, 'ana@lab-b.test', [Rol.SUPERVISION]))
    assert ajena.get('/api/avisos').json() == []
    ajena.post('/api/avisos/leer', {}, format='json')
    assert como(sofi).get('/api/avisos/contador').json() == {'no_leidos': 1}


def test_sin_sesion_no_hay_entrada():
    assert APIClient().get('/api/avisos').status_code in (401, 403)

"""
El pedido que carga el odontólogo (demo del portal, D30): entra "por confirmar", no avanza
hasta que Recepción lo confirma, y al confirmarlo pasa a Revisión técnica.
"""

from datetime import timedelta

import pytest
from django.utils import timezone

from casos.tests_revision import CORONA, equipo  # noqa: F401
from catalogo.models import ItemCatalogo

pytestmark = pytest.mark.django_db


@pytest.fixture
def datos(catalogo, cliente_y_profesional):
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    return {
        'cliente': str(clinica.id),
        'profesional': str(profesional.id),
        'paciente': 'JP',
        'fecha_prometida': str(timezone.localdate() + timedelta(days=7)),
        'por_confirmar': True,
        'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': 'Zirconio', 'color': 'A2'}],
    }


@pytest.fixture
def pedido(equipo, datos):  # noqa: F811
    r = equipo['recepcion'].post('/api/casos', datos, format='json')
    assert r.status_code == 201, r.content
    return r.json()


def _confirmar(cliente, caso, **datos):
    return cliente.post(f'/api/casos/{caso["id"]}/confirmar-pedido', datos, format='json')


def test_entra_por_confirmar_y_queda_en_recepcion(pedido):
    assert pedido['por_confirmar'] is True
    assert pedido['trabajos'][0]['etapa_actual']['rol'] == 'recepcion'


def test_no_avanza_sin_confirmar(equipo, pedido):  # noqa: F811
    trabajo = pedido['trabajos'][0]['id']
    base = f'/api/casos/{pedido["id"]}/trabajos/{trabajo}'
    assert equipo['recepcion'].post(f'{base}/avanzar').status_code == 409
    assert equipo['recepcion'].post(f'{base}/iniciar').status_code == 409


def test_no_se_puede_pedir_por_confirmar_y_pasar_a_revision(equipo, datos):  # noqa: F811
    r = equipo['recepcion'].post('/api/casos', {**datos, 'pasar_a_revision': True}, format='json')
    assert r.status_code == 400


def test_confirmar_pasa_a_revision_con_la_fecha_elegida(equipo, pedido):  # noqa: F811
    fecha = str(timezone.localdate() + timedelta(days=10))
    r = _confirmar(equipo['recepcion'], pedido, fecha_prometida=fecha)
    assert r.status_code == 200, r.content
    assert r.json()['por_confirmar'] is False
    assert r.json()['fecha_prometida'] == fecha
    assert r.json()['trabajos'][0]['etapa_actual']['rol'] == 'revision'
    assert _confirmar(equipo['recepcion'], pedido).status_code == 400


def test_confirmar_es_de_quien_crea_casos(equipo, pedido):  # noqa: F811
    assert _confirmar(equipo['cad'], pedido).status_code == 403

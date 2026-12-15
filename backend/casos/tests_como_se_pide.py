"""Cómo se pide cada trabajo: una pieza, varias (puente), una arcada o nada."""

import importlib
from datetime import timedelta

import pytest
from django.apps import apps
from django.utils import timezone

from catalogo.models import ItemCatalogo

pytestmark = pytest.mark.django_db


@pytest.fixture
def pedir(cliente, entrar, recepcion, catalogo, cliente_y_profesional):
    clinica, profesional = cliente_y_profesional
    entrar(recepcion)

    def pedir_(codigo, **trabajo):
        item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo=codigo)
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'paciente': 'jp',
            'fecha_prometida': str(timezone.localdate() + timedelta(days=10)),
            'trabajos': [{'item': str(item.id), **trabajo}],
        }
        return cliente.post('/api/casos', datos, format='json')

    return pedir_


def test_el_catalogo_dice_como_se_pide_cada_trabajo(cliente, entrar, recepcion, catalogo):
    entrar(recepcion)
    items = {i['codigo']: i for i in cliente.get('/api/catalogo').json()['items']}
    assert (items['COR-ZM']['grupo'], items['COR-ZM']['que_es'], items['COR-ZM']['donde']) == (
        'fijos',
        'Corona',
        'pieza',
    )
    assert (items['PUE-ZM']['que_es'], items['PUE-ZM']['donde']) == ('Puente', 'piezas')
    assert (items['NYL-COM']['que_es'], items['NYL-COM']['donde']) == ('Completa', 'arcada')
    assert (items['PLA-BRU']['grupo'], items['PLA-BRU']['donde']) == ('placas', 'arcada')
    assert items['REP-PRO']['donde'] == 'ninguno'


def test_un_puente_lleva_varias_piezas_en_un_caso(pedir):
    r = pedir('PUE-ZM', piezas={'24': {}, '25': {}, '26': {}}, material='Zirconio', color='A2')
    assert r.status_code == 201, r.content
    assert set(r.json()['trabajos'][0]['piezas']) == {'24', '25', '26'}


def test_una_corona_lleva_una_sola_pieza(pedir):
    r = pedir('COR-ZM', piezas={'23': {}, '25': {}}, material='Zirconio', color='A2')
    assert r.status_code == 400
    assert 'puente' in str(r.json()['trabajos'])


def test_una_placa_va_en_una_arcada_sin_piezas(pedir):
    r = pedir('PLA-BRU', arcada='superior')
    assert r.status_code == 201, r.content
    assert r.json()['trabajos'][0]['arcada'] == 'superior'


def test_la_arcada_no_queda_en_un_trabajo_de_piezas(pedir):
    r = pedir('COR-ZM', piezas={'36': {}}, arcada='inferior', material='Zirconio')
    assert r.status_code == 201, r.content
    assert r.json()['trabajos'][0]['arcada'] == ''


def test_la_migracion_ubica_los_trabajos_y_suma_puentes_sin_repetirlos(catalogo):
    migracion = importlib.import_module('catalogo.migrations.0008_como_se_pide')
    items = ItemCatalogo.objects.filter(laboratorio=catalogo)
    # Así estaba un catálogo de antes: sin ubicar y sin puentes.
    items.filter(codigo__startswith='PUE-').delete()
    items.update(grupo='', que_es='', donde='')

    migracion.ubicar(apps, None)
    migracion.ubicar(apps, None)

    corona = items.get(codigo='COR-ZM')
    assert (corona.grupo, corona.que_es, corona.donde) == ('fijos', 'Corona', 'pieza')
    puente = items.get(codigo='PUE-ZM')
    assert puente.familia_id == corona.familia_id
    assert puente.plantilla_etapas_id == corona.plantilla_etapas_id
    assert 'Piezas' in puente.datos_pedidos
    assert items.filter(codigo__startswith='PUE-').count() == 5

"""
Reclamos y rehechos después de entregar (S14e, docs/14 §7). Escritos antes que el código.

Un odontólogo vuelve con una pieza entregada ("no ajusta", "el color no es"): se registra un reclamo
sobre el caso, con un motivo de la lista del laboratorio, y si hay que rehacerla se abre un caso nuevo
enlazado. Es dato de producción, no del ERP: sale en el perfil del odontólogo.
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import Evento
from catalogo.models import ItemCatalogo
from conftest import PASSWORD, aprobar_revision
from cuentas.models import Rol
from hilo.models import Mensaje
from reclamos.models import Reclamo

pytestmark = pytest.mark.django_db

CORONA = {'36': {'toothSelection': 'tooth-base', 'toothSubstrate': 'crownprep', 'restorationType': 'crown'}}


def _sesion(email):
    cliente = APIClient()
    r = cliente.post('/api/auth/ingresar', {'email': email, 'password': PASSWORD}, format='json')
    assert r.status_code == 200
    return cliente


@pytest.fixture
def equipo(laboratorio, crear_persona):
    personas = {
        'recepcion': ('rita@lab-a.test', [Rol.RECEPCION]),
        'produccion': ('pedro@lab-a.test', [Rol.PRODUCCION]),
        'supervision': ('sole@lab-a.test', [Rol.SUPERVISION]),
        'administracion': ('ada@lab-a.test', [Rol.ADMINISTRACION]),
    }
    for email, roles in personas.values():
        crear_persona(laboratorio, email, roles)
    return {nombre: _sesion(email) for nombre, (email, _) in personas.items()}


@pytest.fixture
def entregado(equipo, catalogo, cliente_y_profesional):
    """Una corona entregada al odontólogo."""
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')

    def hacer(entregar=True):
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'paciente': 'JP',
            'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': 'Zirconio', 'color': 'A2'}],
        }
        r = equipo['recepcion'].post('/api/casos', datos, format='json')
        assert r.status_code == 201, r.content
        creado = r.json()
        sup, ruta, trabajo = equipo['supervision'], f'/api/casos/{creado["id"]}', creado['trabajos'][0]['id']
        while sup.get(ruta).json()['trabajos'][0]['etapa_actual']['nombre'] != 'Listo para retirar':
            if sup.get(ruta).json()['trabajos'][0]['etapa_actual']['nombre'] == 'Revisión técnica':
                assert aprobar_revision(sup, creado['id']).status_code == 201
            else:
                assert sup.post(f'{ruta}/trabajos/{trabajo}/avanzar').status_code == 200
        if entregar:
            assert equipo['recepcion'].post(f'{ruta}/despachar').status_code == 200
        return sup.get(ruta).json()

    return hacer


def _reclamar(cliente, caso, motivo='Color', detalle='Quedó más claro que la guía', **extra):
    datos = {'motivo': motivo, 'detalle': detalle, **extra}
    return cliente.post(f'/api/casos/{caso["id"]}/reclamos', datos, format='json')


def test_recepcion_registra_un_reclamo_sobre_un_caso_entregado(equipo, entregado):
    caso = entregado()
    r = _reclamar(equipo['recepcion'], caso)
    assert r.status_code == 201, r.content
    reclamo = r.json()
    assert reclamo['motivo'] == 'Color'
    assert reclamo['detalle'] == 'Quedó más claro que la guía'
    assert reclamo['registrado_por'] == 'rita@lab-a.test'
    assert reclamo['caso_rehecho'] is None
    assert Evento.objects.filter(accion='reclamo_registrado').exists()
    assert Mensaje.objects.filter(caso_id=caso['id'], tipo='sistema', texto__contains='Reclamo').exists()
    lista = equipo['produccion'].get(f'/api/casos/{caso["id"]}/reclamos').json()
    assert [x['id'] for x in lista['reclamos']] == [reclamo['id']]
    assert lista['rehace'] is None


def test_un_caso_abierto_no_tiene_reclamos(equipo, entregado):
    caso = entregado(entregar=False)
    r = _reclamar(equipo['recepcion'], caso)
    assert r.status_code == 400
    assert 'entregado' in r.json()['detail']


def test_el_motivo_sale_de_la_lista_del_laboratorio(equipo, entregado):
    caso = entregado()
    assert _reclamar(equipo['recepcion'], caso, motivo='Se lo comió el perro').status_code == 400
    # Sin importar mayúsculas: se guarda como está en la lista.
    r = _reclamar(equipo['recepcion'], caso, motivo='ajuste')
    assert r.status_code == 201
    assert r.json()['motivo'] == 'Ajuste'


def test_lo_registra_recepcion_o_supervision(equipo, entregado):
    caso = entregado()
    assert _reclamar(equipo['produccion'], caso).status_code == 403
    assert _reclamar(equipo['administracion'], caso).status_code == 403
    assert _reclamar(equipo['supervision'], caso).status_code == 201


def test_rehacer_abre_un_caso_nuevo_enlazado(equipo, entregado):
    caso = entregado()
    fecha = (timezone.localdate() + timedelta(days=3)).isoformat()
    r = _reclamar(
        equipo['recepcion'],
        caso,
        motivo='Fractura',
        detalle='Se partió al cementar',
        rehacer=True,
        fecha_prometida=fecha,
    )
    assert r.status_code == 201, r.content
    rehecho = r.json()['caso_rehecho']
    assert rehecho is not None
    nuevo = equipo['recepcion'].get(f'/api/casos/{rehecho["id"]}').json()
    assert nuevo['estado'] == 'abierto'
    assert nuevo['codigo'] == rehecho['codigo']
    assert nuevo['profesional']['id'] == caso['profesional']['id']
    assert nuevo['cliente']['id'] == caso['cliente']['id']
    assert nuevo['paciente'] == 'JP'
    assert nuevo['fecha_prometida'] == fecha
    assert nuevo['trabajos'][0]['item'] == caso['trabajos'][0]['item']
    assert nuevo['trabajos'][0]['piezas'] == CORONA
    assert nuevo['trabajos'][0]['color'] == 'A2'
    assert nuevo['trabajos'][0]['etapa_actual']['nombre'] == 'Recepción'
    assert caso['codigo'] in nuevo['observaciones']
    # El caso nuevo sabe de cuál viene.
    vista = equipo['recepcion'].get(f'/api/casos/{rehecho["id"]}/reclamos').json()
    assert vista['rehace']['caso'] == caso['id']
    assert vista['rehace']['codigo'] == caso['codigo']
    assert vista['rehace']['motivo'] == 'Fractura'
    assert Mensaje.objects.filter(caso_id=rehecho['id'], tipo='sistema', texto__contains=caso['codigo']).exists()


def test_los_reclamos_salen_en_el_perfil(equipo, entregado, cliente_y_profesional):
    profesional = cliente_y_profesional[1]
    perfil = equipo['recepcion'].get(f'/api/profesionales/{profesional.id}/perfil').json()
    assert perfil['reclamos'] == {'total': 0, 'rehechos': 0, 'por_motivo': [], 'recientes': []}
    uno, otro = entregado(), entregado()
    _reclamar(equipo['recepcion'], uno, motivo='Color')
    _reclamar(equipo['recepcion'], otro, motivo='Color', rehacer=True)
    _reclamar(equipo['recepcion'], otro, motivo='Ajuste')
    reclamos = equipo['recepcion'].get(f'/api/profesionales/{profesional.id}/perfil').json()['reclamos']
    assert reclamos['total'] == 3
    assert reclamos['rehechos'] == 1
    assert reclamos['por_motivo'] == [{'motivo': 'Color', 'cantidad': 2}, {'motivo': 'Ajuste', 'cantidad': 1}]
    assert len(reclamos['recientes']) == 3


def test_otro_laboratorio_no_ve_ni_registra(equipo, entregado, otro_laboratorio, crear_persona):
    caso = entregado()
    crear_persona(otro_laboratorio, 'otra@lab-b.test', [Rol.SUPERVISION])
    ajeno = _sesion('otra@lab-b.test')
    assert ajeno.get(f'/api/casos/{caso["id"]}/reclamos').status_code == 404
    assert _reclamar(ajeno, caso).status_code == 404
    assert not Reclamo.objects.exists()


# --- Motivos: son datos del laboratorio -------------------------------------------------------


def test_administracion_cambia_los_motivos(equipo, laboratorio):
    r = equipo['recepcion'].get('/api/laboratorio/reclamos')
    assert r.status_code == 200
    assert r.json()['motivos'] == ['Ajuste', 'Color', 'Fractura', 'Otro']
    r = equipo['administracion'].put(
        '/api/laboratorio/reclamos', {'motivos': ['Ajuste', ' ajuste ', 'Oclusión', '']}, format='json'
    )
    assert r.status_code == 200, r.content
    assert r.json()['motivos'] == ['Ajuste', 'Oclusión']
    assert Evento.objects.filter(accion='motivos_de_reclamo_cambiados').exists()
    assert equipo['recepcion'].put('/api/laboratorio/reclamos', {'motivos': ['x']}, format='json').status_code == 403
    assert equipo['administracion'].put('/api/laboratorio/reclamos', {'motivos': []}, format='json').status_code == 400

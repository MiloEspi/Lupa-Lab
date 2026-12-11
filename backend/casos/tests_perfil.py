"""
Perfil del odontólogo (charla con Ocludent, 06/12/2026): antes de arrancar a revisar o diseñar,
quien lo hace ve para quién es (cuánto pide, qué pide, si cancela, si cambia la ficha seguido,
si hay que pedirle cosas). Sale de lo que el sistema ya guarda; lo que todavía no se guarda
(plata, impagos, reclamos) viene `None`, nunca cero: un cero se lee como "nunca debió nada".
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from casos.models import Caso
from catalogo.models import ItemCatalogo
from conftest import PASSWORD
from cuentas.models import Rol
from directorio.models import Profesional

pytestmark = pytest.mark.django_db

CORONA = {'36': {'toothSelection': 'tooth-base', 'toothSubstrate': 'crownprep', 'restorationType': 'crown'}}


@pytest.fixture
def sesion(laboratorio, crear_persona):
    def con(email, roles):
        crear_persona(laboratorio, email, roles)
        cliente = APIClient()
        assert (
            cliente.post('/api/auth/ingresar', {'email': email, 'password': PASSWORD}, format='json').status_code == 200
        )
        return cliente

    return con


@pytest.fixture
def recepcion(sesion):
    return sesion('rita@lab-a.test', [Rol.RECEPCION])


@pytest.fixture
def pedir(recepcion, catalogo, cliente_y_profesional):
    clinica, profesional = cliente_y_profesional

    def hacer(codigo='COR-ZM', material='Zirconio', a=None):
        item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo=codigo)
        datos = {
            'cliente': str(clinica.id),
            'profesional': str((a or profesional).id),
            'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': material, 'color': 'A2'}],
        }
        r = recepcion.post('/api/casos', datos, format='json')
        assert r.status_code == 201, r.content
        return r.json()

    return hacer


def _perfil(cliente, profesional):
    r = cliente.get(f'/api/profesionales/{profesional.id}/perfil')
    assert r.status_code == 200, r.content
    return r.json()


def test_el_perfil_cuenta_los_pedidos_por_estado(recepcion, pedir, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    pedir()
    entregado = pedir()
    cancelado = pedir()
    Caso.objects.filter(pk=entregado['id']).update(estado=Caso.Estado.ENTREGADO)
    r = recepcion.post(f'/api/casos/{cancelado["id"]}/cancelar', {'motivo': 'No lo retiró'}, format='json')
    assert r.status_code == 200
    p = _perfil(recepcion, profesional)
    assert p['casos'] == {'total': 3, 'abiertos': 1, 'entregados': 1, 'cancelados': 1}
    [c] = p['cancelados']
    assert c['codigo'] == cancelado['codigo']
    assert c['motivo'] == 'No lo retiró'


def test_el_perfil_separa_por_tipo_de_trabajo(recepcion, pedir, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    pedir()
    pedir()
    pedir('COR-DS', 'Disilicato')
    p = _perfil(recepcion, profesional)
    por_tipo = {f['item']: f['trabajos'] for f in p['por_tipo']}
    assert por_tipo['Monolítica de zirconio'] == 2
    assert sum(por_tipo.values()) == 3
    # El más pedido primero.
    assert p['por_tipo'][0]['item'] == 'Monolítica de zirconio'


def test_el_perfil_trae_los_ultimos_doce_meses(recepcion, pedir, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    viejo = pedir()
    pedir()
    hace_tres_meses = timezone.localdate() - timedelta(days=95)
    Caso.objects.filter(pk=viejo['id']).update(fecha_ingreso=hace_tres_meses)
    p = _perfil(recepcion, profesional)
    assert len(p['por_mes']) == 12
    assert p['por_mes'][-1]['casos'] == 1
    assert sum(m['casos'] for m in p['por_mes']) == 2
    assert p['primer_pedido'] == hace_tres_meses.isoformat()


def test_el_perfil_cuenta_cambios_de_ficha_y_pedidos_de_revision(recepcion, pedir, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    caso = pedir()
    pedir()
    r = recepcion.post(
        f'/api/casos/{caso["id"]}/cambios',
        {'trabajo': caso['trabajos'][0]['id'], 'motivo': 'Pidió A3', 'cambios': {'color': 'A3'}},
        format='json',
    )
    assert r.status_code == 201
    p = _perfil(recepcion, profesional)
    assert p['cambios'] == {'casos': 1, 'total': 1}
    assert p['pedidos_de_revision'] == 0


def test_lo_que_todavia_no_se_guarda_viene_sin_datos(recepcion, pedir, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    pedir()
    p = _perfil(recepcion, profesional)
    assert p['facturado'] is None
    assert p['impagos'] is None
    # Los reclamos se registran desde S14e (reclamos/tests.py): sin ninguno, es cero de verdad.
    assert p['reclamos']['total'] == 0


def test_el_perfil_es_solo_de_ese_profesional(recepcion, pedir, cliente_y_profesional, laboratorio):
    clinica, profesional = cliente_y_profesional
    otro = Profesional.objects.create(laboratorio=laboratorio, nombre='Ana', apellido='Paz')
    otro.clientes.add(clinica)
    pedir()
    pedir(a=otro)
    assert _perfil(recepcion, profesional)['casos']['total'] == 1


def test_todo_el_equipo_ve_el_perfil(sesion, pedir, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    for i, rol in enumerate([Rol.REVISION, Rol.CAD, Rol.PRODUCCION, Rol.ADMINISTRACION]):
        cliente = sesion(f'p{i}@lab-a.test', [rol])
        assert cliente.get(f'/api/profesionales/{profesional.id}/perfil').status_code == 200, rol


def test_el_perfil_de_otro_laboratorio_da_404(recepcion, otro_laboratorio):
    ajeno = Profesional.objects.create(laboratorio=otro_laboratorio, nombre='X', apellido='Y')
    assert recepcion.get(f'/api/profesionales/{ajeno.id}/perfil').status_code == 404

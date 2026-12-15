"""El portal del odontólogo (D30): entra con su mail, ve solo lo suyo y no toca nada del laboratorio."""

import hashlib
import re

import pytest
from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import Evento
from casos.models import Caso
from casos.tests_revision import CORONA
from catalogo.models import ItemCatalogo

from . import servicios

pytestmark = pytest.mark.django_db


@pytest.fixture
def odontologo(cliente_y_profesional):
    cliente, profesional = cliente_y_profesional
    profesional.email = 'ana@ejemplo.test'
    profesional.save(update_fields=['email'])
    profesional.clientes.add(cliente)
    return cliente, profesional


def _ingresar(email='ana@ejemplo.test'):
    api = APIClient()
    assert api.post('/api/portal/codigo', {'email': email}, format='json').status_code == 200
    codigo = re.search(r'\d{6}', mail.outbox[-1].subject).group()
    assert api.post('/api/portal/entrar', {'codigo': codigo}, format='json').status_code == 204
    return api


def _pedido(catalogo, cliente, **extra):
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    return {
        'cliente': str(cliente.pk),
        'paciente': 'jg',
        'trabajos': [{'item': str(item.pk), 'piezas': CORONA, 'material': 'Zirconio', 'color': 'A2'}],
        **extra,
    }


def test_sin_ingresar_no_hay_nada(odontologo):
    assert APIClient().get('/api/portal/yo').status_code == 401


def test_un_mail_desconocido_contesta_igual_y_no_manda_nada(odontologo):
    r = APIClient().post('/api/portal/codigo', {'email': 'nadie@ejemplo.test'}, format='json')
    assert r.status_code == 200 and r.data == {'codigo_demo': None} and not mail.outbox


def test_el_codigo_se_agota_a_los_cinco_intentos(odontologo):
    api = APIClient()
    api.post('/api/portal/codigo', {'email': 'ana@ejemplo.test'}, format='json')
    codigo = re.search(r'\d{6}', mail.outbox[-1].subject).group()
    malo = '000000' if codigo != '000000' else '111111'
    for _ in range(5):
        assert api.post('/api/portal/entrar', {'codigo': malo}, format='json').status_code == 400
    assert api.post('/api/portal/entrar', {'codigo': codigo}, format='json').status_code == 400


def test_haber_entrado_al_portal_no_abre_el_laboratorio(odontologo):
    api = _ingresar()
    for ruta in ('/api/casos', '/api/profesionales', '/api/clientes', '/api/auth/yo', '/api/catalogo'):
        assert api.get(ruta).status_code in (401, 403), ruta


def test_el_portal_exige_csrf(odontologo):
    api = APIClient(enforce_csrf_checks=True)
    assert api.post('/api/portal/codigo', {'email': 'ana@ejemplo.test'}, format='json').status_code == 403


def test_el_pedido_entra_por_confirmar_sin_fecha_prometida(odontologo, catalogo):
    cliente, profesional = odontologo
    api = _ingresar()
    pedida = servicios.primer_dia_posible(profesional.laboratorio, 10)
    r = api.post('/api/portal/pedidos', _pedido(catalogo, cliente, fecha_pedida=str(pedida)), format='json')
    assert r.status_code == 201, r.data
    caso = Caso.objects.get(pk=r.data['id'])
    assert caso.por_confirmar and caso.fecha_prometida is None and caso.fecha_pedida == pedida
    assert caso.profesional == profesional and caso.paciente == 'JG'


def test_no_puede_pedir_antes_del_minimo(odontologo, catalogo):
    cliente, _ = odontologo
    r = _ingresar().post(
        '/api/portal/pedidos', _pedido(catalogo, cliente, fecha_pedida=str(timezone.localdate())), format='json'
    )
    assert r.status_code == 400 and 'fecha_pedida' in r.data


def test_no_puede_pedir_para_una_clinica_ajena(odontologo, catalogo, cliente_y_profesional):
    cliente, profesional = odontologo
    profesional.clientes.clear()
    r = _ingresar().post('/api/portal/pedidos', _pedido(catalogo, cliente), format='json')
    assert r.status_code == 400 and 'cliente' in r.data


def test_sube_la_firma_y_queda_la_orden_firmada_con_su_evidencia(odontologo, catalogo, settings, tmp_path):
    settings.ARCHIVOS_DIR = tmp_path
    cliente, _ = odontologo
    api = _ingresar()
    caso = api.post('/api/portal/pedidos', _pedido(catalogo, cliente), format='json').data['id']
    contenido = b'firma de prueba'
    r = api.post(
        f'/api/portal/pedidos/{caso}/archivos',
        {
            'tipo': 'orden',
            'nombre': 'firma.png',
            'tamano': len(contenido),
            'sha256': hashlib.sha256(contenido).hexdigest(),
        },
        format='json',
    )
    assert r.status_code == 201, r.data
    assert r.data['subida']['url'].startswith('/api/portal/subida/')
    assert api.put(r.data['subida']['url'], contenido, content_type='image/png').status_code == 200
    archivo = r.data['archivo']['id']
    assert api.post(f'/api/portal/pedidos/{caso}/archivos/{archivo}/listo').status_code == 200
    assert api.post(f'/api/portal/pedidos/{caso}/cerrar', {'firma': archivo}, format='json').status_code == 204
    guardado = Caso.objects.get(pk=caso)
    assert guardado.orden_firmada and guardado.orden_fecha == timezone.localdate()
    evidencia = Evento.objects.get(accion='orden_firmada').despues
    assert evidencia['paciente'] == 'JG' and evidencia['trabajos'][0]['color'] == 'A2'


def test_otro_odontologo_no_toca_el_pedido(odontologo, catalogo, laboratorio):
    from directorio.models import Profesional

    cliente, _ = odontologo
    caso = _ingresar().post('/api/portal/pedidos', _pedido(catalogo, cliente), format='json').data['id']
    Profesional.objects.create(laboratorio=laboratorio, nombre='Beto', apellido='Otro', email='beto@ejemplo.test')
    otro = _ingresar('beto@ejemplo.test')
    assert otro.post(f'/api/portal/pedidos/{caso}/cerrar', {}, format='json').status_code == 404


def test_entrar_al_portal_no_cierra_la_sesion_del_laboratorio(odontologo, laboratorio, crear_persona):
    from conftest import PASSWORD
    from cuentas.models import Rol

    crear_persona(laboratorio, 'recepcion@ejemplo.test', [Rol.RECEPCION])
    api = APIClient()
    assert (
        api.post(
            '/api/auth/ingresar', {'email': 'recepcion@ejemplo.test', 'password': PASSWORD}, format='json'
        ).status_code
        == 200
    )
    api.post('/api/portal/codigo', {'email': 'ana@ejemplo.test'}, format='json')
    codigo = re.search(r'\d{6}', mail.outbox[-1].subject).group()
    assert api.post('/api/portal/entrar', {'codigo': codigo}, format='json').status_code == 204
    assert api.get('/api/portal/yo').status_code == 200
    assert api.get('/api/auth/yo').status_code == 200
    assert api.get('/api/portal/yo').status_code == 200

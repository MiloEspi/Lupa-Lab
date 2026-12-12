import os
import subprocess
import sys

import pytest
from django.conf import settings
from django.test import override_settings

from cuentas.models import Rol

pytestmark = pytest.mark.django_db

YO = '/api/auth/yo'
EMAIL = 'admin@demo.lupalab.local'
CON_MIDDLEWARE = [m for m in settings.MIDDLEWARE if 'SinLogin' not in m]
CON_MIDDLEWARE.insert(
    CON_MIDDLEWARE.index('cuentas.middleware.LaboratorioActivoMiddleware'), 'cuentas.sin_login.SinLoginMiddleware'
)


def prendido(email=EMAIL, debug=True):
    return override_settings(DEBUG=debug, SIN_LOGIN=email, MIDDLEWARE=CON_MIDDLEWARE)


@pytest.fixture
def demo(laboratorio, crear_persona):
    return crear_persona(laboratorio, EMAIL, [Rol.CAD])


def test_entra_solo_como_el_usuario_de_demo(cliente, demo):
    with prendido():
        respuesta = cliente.get(YO)
    assert respuesta.status_code == 200
    assert respuesta.json()['usuario']['email'] == EMAIL


def test_apagado_pide_ingresar(cliente, demo):
    assert cliente.get(YO).status_code == 401


def test_sin_debug_no_entra(cliente, demo):
    with prendido(debug=False):
        assert cliente.get(YO).status_code == 401


def test_solo_usuarios_de_demo(cliente, recepcion):
    with prendido(email=recepcion.usuario.email):
        assert cliente.get(YO).status_code == 401


@pytest.mark.parametrize(
    'origen',
    [{'REMOTE_ADDR': '192.168.0.20'}, {'HTTP_X_FORWARDED_FOR': '192.168.0.20'}, {'HTTP_X_FORWARDED_FOR': 'cualquiera'}],
)
def test_otra_computadora_no_entra(cliente, demo, origen):
    with prendido():
        assert cliente.get(YO, **origen).status_code == 401


def test_la_configuracion_no_arranca_sin_debug():
    entorno = {**os.environ, 'DEBUG': 'False', 'SECRET_KEY': 'x', 'SIN_LOGIN': EMAIL}
    r = subprocess.run(
        [sys.executable, '-c', 'import config.settings'],
        cwd=settings.BASE_DIR,
        env=entorno,
        capture_output=True,
        text=True,
    )
    assert r.returncode != 0
    assert 'SIN_LOGIN' in r.stderr

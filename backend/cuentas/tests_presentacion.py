"""La semilla para mostrar la app: que deje algo para ver en cada pantalla y que no toque lo ajeno."""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from archivos.models import Archivo
from casos.models import Caso
from cuentas.management.commands.semilla_presentacion import NOMBRE, a_las
from cuentas.models import Laboratorio, Usuario

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def entorno(settings, tmp_path, monkeypatch):
    settings.DEBUG = True
    settings.ARCHIVOS_DIR = str(tmp_path)
    monkeypatch.setenv('SEMILLA_PASSWORD', 'una-clave-de-prueba')


def cargar(**opciones):
    # Pocas semanas alcanzan: la de verdad son 200 días.
    call_command('semilla_presentacion', dias=40, **opciones)


def test_cada_pantalla_tiene_algo_para_mostrar(client, settings):
    cargar()
    client.force_login(Usuario.objects.get(email='admin@demo.lupalab.local'))
    tablero = client.get('/api/vistas/indicadores').json()
    assert tablero['titulares']['entregados'] > 100
    assert tablero['simulado'] is True
    for ruta in ('tablero', 'hoy', 'prioridades'):
        assert client.get(f'/api/vistas/{ruta}').status_code == 200
    hoy = client.get('/api/vistas/hoy').json()
    assert len(hoy['urgentes']) == 3
    assert hoy['notas']

    abiertos = Caso.objects.filter(estado=Caso.Estado.ABIERTO)
    assert abiertos.filter(pausado=True).count() == 2
    assert abiertos.filter(cambio_pendiente__isnull=False).exists()
    assert abiertos.filter(ficha_por_completar=True).count() == 1
    assert abiertos.filter(trabajos__etapas__estado='en_curso', trabajos__etapas__rol='revision').exists()
    # Los escaneos están de verdad, no solo anotados.
    archivo = Archivo.objects.filter(tipo=Archivo.Tipo.ESCANEO).first()
    with open(f'{settings.ARCHIVOS_DIR}/{archivo.clave}', 'rb') as f:
        assert len(f.read()) == archivo.tamano


@pytest.mark.parametrize(
    ('dia', 'hora'),
    [(14, 8), (14, 22), (19, 10), (31, 17)],
    ids=['al abrir', 'de noche', 'sábado', 'fin de año'],
)
def test_se_puede_cargar_a_cualquier_hora(dia, hora):
    with a_las(datetime(2026, 12, dia, hora, 5, tzinfo=ZoneInfo('America/Argentina/Buenos_Aires'))):
        cargar()
    abiertos = Caso.objects.filter(estado=Caso.Estado.ABIERTO)
    assert abiertos.filter(urgente=True).count() == 3
    assert abiertos.filter(trabajos__etapas__asignada_a__isnull=False).exists()


def test_rehacerla_reemplaza_solo_la_presentacion(laboratorio):
    cargar()
    primera = Laboratorio.objects.get(nombre=NOMBRE)
    cargar(nombre='Laboratorio del Cliente')
    assert not Laboratorio.objects.filter(pk=primera.pk).exists()
    assert set(Laboratorio.objects.values_list('nombre', flat=True)) == {laboratorio.nombre, 'Laboratorio del Cliente'}
    # Uno con el mismo nombre que no salió de la semilla no se toca: se avisa.
    with pytest.raises(CommandError):
        cargar(nombre=laboratorio.nombre)
    assert Laboratorio.objects.filter(nombre='Laboratorio del Cliente').exists()


def test_no_corre_en_produccion(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        cargar()
    assert not Laboratorio.objects.exists()

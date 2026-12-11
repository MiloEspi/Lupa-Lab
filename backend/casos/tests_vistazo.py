"""Vistazo del caso (S14f, tercera parte): lo que se ve al pasar el mouse por una caja en Mis cajas,
para reconocer el trabajo sin abrirlo ("ah, es la corona del bruxista de Gómez"). Escritos antes
que el código.
"""

from datetime import timedelta

import pytest
from django.utils import timezone

from archivos.models import Archivo
from casos.models import Caso
from catalogo.models import ItemCatalogo
from cuentas.models import Rol
from hilo.models import Mensaje

pytestmark = pytest.mark.django_db


@pytest.fixture
def caso(recepcion, entrar, cliente, catalogo, cliente_y_profesional):
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    entrar(recepcion)
    r = cliente.post(
        '/api/casos',
        {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'paciente': 'J. G.',
            'fecha_prometida': str(timezone.localdate() + timedelta(days=7)),
            'observaciones': 'Paciente bruxista: contacto oclusal liviano.',
            'trabajos': [{'item': str(item.id), 'piezas': {'36': {}}, 'material': 'Zirconio', 'color': 'A2'}],
        },
        format='json',
    )
    assert r.status_code == 201, r.content
    return Caso.objects.get(pk=r.json()['id'])


def _vistazo(cliente, caso, esperado=200):
    r = cliente.get(f'/api/casos/{caso.pk}/vistazo')
    assert r.status_code == esperado, r.content
    return r.json() if esperado == 200 else None


def test_el_vistazo_trae_lo_que_sirve_para_reconocer_el_trabajo(cliente, caso):
    v = _vistazo(cliente, caso)
    assert v['codigo'] == caso.codigo
    assert v['paciente'] == 'J. G.'
    assert v['odontologo'] and v['clinica']
    assert v['observaciones'].startswith('Paciente bruxista')
    [t] = v['trabajos']
    assert (t['item'], t['material'], t['color'], t['piezas']) == ('Monolítica de zirconio', 'Zirconio', 'A2', ['36'])
    assert t['color_familia'].startswith('#')
    # La ruta, para ver dónde está y quién tiene cada etapa.
    assert t['etapas'][0]['estado'] == 'en_curso'
    assert {'nombre', 'estado', 'quien'} <= set(t['etapas'][0])
    assert v['foto'] is None and v['ultimo_mensaje'] is None


def test_el_vistazo_trae_la_ultima_foto_y_lo_ultimo_que_se_hablo(cliente, caso, recepcion):
    foto = Archivo.objects.create(
        laboratorio=caso.laboratorio,
        caso=caso,
        tipo=Archivo.Tipo.FOTO,
        nombre='color.jpg',
        formato='jpg',
        tamano=10,
        sha256='0' * 64,
        clave=f'{caso.pk}/color.jpg',
        estado=Archivo.Estado.LISTO,
        subido_por=recepcion.usuario,
    )
    Mensaje.objects.create(caso=caso, autor=recepcion, texto='Llamó: lo quiere un toque más claro.')
    Mensaje.objects.create(caso=caso, tipo=Mensaje.Tipo.SISTEMA, texto='Etapa terminada.')
    v = _vistazo(cliente, caso)
    assert v['foto'] == f'/api/casos/{caso.pk}/archivos/{foto.pk}/contenido'
    # Lo automático no cuenta: lo que ayuda a recordar es lo que escribió una persona.
    assert v['ultimo_mensaje']['texto'] == 'Llamó: lo quiere un toque más claro.'
    assert v['ultimo_mensaje']['autor'] == recepcion.usuario.nombre_visible


def test_el_vistazo_de_otro_laboratorio_no_se_ve(caso, otro_laboratorio, crear_persona, entrar, cliente):
    ajena = crear_persona(otro_laboratorio, 'pablo@lab-b.test', [Rol.PRODUCCION])
    entrar(ajena)
    _vistazo(cliente, caso, esperado=404)


def test_las_cajas_traen_el_color_de_su_familia(cliente, caso):
    datos = cliente.get('/api/vistas/para-tomar').json()
    assert datos['ya'][0]['color_familia'].startswith('#')

"""
Urgentes con recargo y cola de prioridades (S14e, docs/14 §12). Escritos antes que el código.

Un odontólogo que necesita una pieza ya paga un 50 % más y el laboratorio deja todo para hacerla
primero. Lupa Lab no maneja plata (D7): "con recargo" es solo una marca; el cobro es del ERP.
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import Evento
from casos import prioridad
from casos.models import Caso, EtapaTrabajo
from catalogo.models import ItemCatalogo
from conftest import PASSWORD, aprobar_revision
from cuentas.models import Rol
from hilo.models import Mensaje

pytestmark = pytest.mark.django_db

CORONA = {'36': {'toothSelection': 'tooth-base', 'toothSubstrate': 'crownprep', 'restorationType': 'crown'}}


@pytest.fixture
def equipo(laboratorio, crear_persona):
    def con_sesion(email, roles):
        crear_persona(laboratorio, email, roles)
        cliente = APIClient()
        r = cliente.post('/api/auth/ingresar', {'email': email, 'password': PASSWORD}, format='json')
        assert r.status_code == 200
        return cliente

    return {
        'recepcion': con_sesion('rita@lab-a.test', [Rol.RECEPCION]),
        'revision': con_sesion('rena@lab-a.test', [Rol.REVISION]),
        'cad': con_sesion('carla@lab-a.test', [Rol.CAD]),
        'produccion': con_sesion('pablo@lab-a.test', [Rol.PRODUCCION]),
        'control': con_sesion('cora@lab-a.test', [Rol.CONTROL]),
        'supervision': con_sesion('sole@lab-a.test', [Rol.SUPERVISION]),
        'administracion': con_sesion('ada@lab-a.test', [Rol.ADMINISTRACION]),
    }


@pytest.fixture
def crear(equipo, catalogo, cliente_y_profesional):
    """Una corona con la fecha prometida en `dias`, llevada hasta `etapa`."""
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')

    def hacer(etapa='Recepción', dias=7, **extra):
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'paciente': 'JP',
            'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': 'Zirconio', 'color': 'A2'}],
            **extra,
        }
        r = equipo['recepcion'].post('/api/casos', datos, format='json')
        assert r.status_code == 201, r.content
        creado = r.json()
        Caso.objects.filter(pk=creado['id']).update(fecha_prometida=timezone.localdate() + timedelta(days=dias))
        sup = equipo['supervision']
        ruta = f'/api/casos/{creado["id"]}'
        trabajo = creado['trabajos'][0]['id']
        while sup.get(ruta).json()['trabajos'][0]['etapa_actual']['nombre'] != etapa:
            actual = sup.get(ruta).json()['trabajos'][0]['etapa_actual']['nombre']
            if actual == 'Revisión técnica':
                assert aprobar_revision(sup, creado['id']).status_code == 201
            else:
                assert sup.post(f'{ruta}/trabajos/{trabajo}/avanzar').status_code == 200
        return sup.get(ruta).json()

    return hacer


def _marcar(cliente, caso, motivo='Lo necesita para mañana', con_recargo=True):
    datos = {'motivo': motivo, 'con_recargo': con_recargo}
    return cliente.post(f'/api/casos/{caso["id"]}/urgente', datos, format='json')


def _quitar(cliente, caso):
    return cliente.post(f'/api/casos/{caso["id"]}/urgente/quitar')


def _cajas(cliente):
    r = cliente.get('/api/vistas/mis-cajas')
    assert r.status_code == 200, r.content
    return r.json()['cajas']


# --- Marcar y sacar ---------------------------------------------------------------------------


def test_recepcion_marca_urgente_y_queda_registrado(equipo, crear):
    caso = crear('Fresado')
    r = _marcar(equipo['recepcion'], caso)
    assert r.status_code == 200, r.content
    c = r.json()
    assert c['urgente'] is True
    assert c['urgente_motivo'] == 'Lo necesita para mañana'
    assert c['urgente_con_recargo'] is True
    assert c['urgente_por'] == 'rita@lab-a.test'
    assert c['urgente_desde'] is not None
    assert Mensaje.objects.filter(caso_id=caso['id'], tipo='sistema', texto__contains='urgente').exists()
    evento = Evento.objects.get(accion='caso_urgente_marcado')
    assert evento.despues['con_recargo'] is True


def test_el_caso_nace_sin_urgencia(equipo, crear):
    caso = crear('Fresado')
    assert caso['urgente'] is False
    assert caso['urgente_motivo'] == ''
    assert caso['urgente_por'] is None


def test_supervision_tambien_marca(equipo, crear):
    assert _marcar(equipo['supervision'], crear('Fresado')).status_code == 200


def test_el_motivo_es_opcional_y_el_recargo_tambien(equipo, crear):
    caso = crear('Fresado')
    r = equipo['recepcion'].post(f'/api/casos/{caso["id"]}/urgente', {}, format='json')
    assert r.status_code == 200, r.content
    assert r.json()['urgente_motivo'] == ''
    assert r.json()['urgente_con_recargo'] is False


@pytest.mark.parametrize('rol', ['revision', 'cad', 'produccion', 'control', 'administracion'])
def test_los_otros_roles_no_marcan(equipo, crear, rol):
    caso = crear('Fresado')
    assert _marcar(equipo[rol], caso).status_code == 403
    assert equipo['supervision'].get(f'/api/casos/{caso["id"]}').json()['urgente'] is False


def test_no_se_marca_dos_veces(equipo, crear):
    caso = crear('Fresado')
    assert _marcar(equipo['recepcion'], caso).status_code == 200
    assert _marcar(equipo['supervision'], caso).status_code == 400


def test_un_caso_cerrado_no_se_marca(equipo, crear):
    caso = crear('Fresado')
    Caso.objects.filter(pk=caso['id']).update(estado=Caso.Estado.ENTREGADO)
    assert _marcar(equipo['recepcion'], caso).status_code == 400


def test_solo_supervision_saca_la_marca(equipo, crear):
    caso = crear('Fresado')
    _marcar(equipo['recepcion'], caso)
    assert _quitar(equipo['recepcion'], caso).status_code == 403
    assert equipo['supervision'].get(f'/api/casos/{caso["id"]}').json()['urgente'] is True

    r = _quitar(equipo['supervision'], caso)
    assert r.status_code == 200
    c = r.json()
    assert c['urgente'] is False
    assert c['urgente_motivo'] == ''
    assert c['urgente_por'] is None
    assert c['urgente_desde'] is None
    assert Evento.objects.filter(accion='caso_urgente_quitado').exists()
    assert Mensaje.objects.filter(caso_id=caso['id'], tipo='sistema', texto__contains='sacó').exists()


def test_sacar_lo_que_no_es_urgente_es_un_error(equipo, crear):
    assert _quitar(equipo['supervision'], crear('Fresado')).status_code == 400


def test_se_marca_al_cargar_el_caso(equipo, crear):
    caso = crear('Recepción', urgente=True, urgente_motivo='Se le rompió el provisorio', urgente_con_recargo=True)
    assert caso['urgente'] is True
    assert caso['urgente_motivo'] == 'Se le rompió el provisorio'
    assert caso['urgente_por'] == 'rita@lab-a.test'
    assert Evento.objects.filter(accion='caso_urgente_marcado').exists()


def test_un_caso_de_otro_laboratorio_da_404(equipo, crear, otro_laboratorio, crear_persona):
    crear_persona(otro_laboratorio, 'olga@lab-b.test', [Rol.SUPERVISION])
    ajeno = APIClient()
    assert (
        ajeno.post('/api/auth/ingresar', {'email': 'olga@lab-b.test', 'password': PASSWORD}, format='json').status_code
        == 200
    )
    caso = crear('Fresado')
    assert _marcar(ajeno, caso).status_code == 404
    assert _quitar(ajeno, caso).status_code == 404


# --- Un solo orden ----------------------------------------------------------------------------


def test_el_orden_de_los_niveles_es_uno_solo():
    n = prioridad.Nivel
    orden = [n.URGENTE, n.CAMBIO_SIN_LEER, n.DEMORADA, n.NO_LLEGA, n.ATRASADO, n.ESPERANDO, n.NORMAL]
    assert orden == sorted(orden)
    assert len(set(orden)) == len(orden)


def test_el_nivel_toma_el_motivo_mas_fuerte():
    nivel = prioridad.nivel
    assert nivel(urgente=True, cambio_sin_leer=True, demorada=True) == prioridad.Nivel.URGENTE
    assert nivel(cambio_sin_leer=True, demorada=True, atrasado=True) == prioridad.Nivel.CAMBIO_SIN_LEER
    assert nivel(demorada=True, no_llega=True) == prioridad.Nivel.DEMORADA
    assert nivel(no_llega=True, atrasado=True) == prioridad.Nivel.NO_LLEGA
    assert nivel(atrasado=True, esperando=True) == prioridad.Nivel.ATRASADO
    assert nivel(esperando=True) == prioridad.Nivel.ESPERANDO
    assert nivel() == prioridad.Nivel.NORMAL


def test_un_urgente_va_primero_en_mis_cajas_aunque_otro_este_atrasado(equipo, crear):
    atrasado = crear('Fresado', dias=-3)
    tranquilo = crear('Fresado', dias=9)
    _marcar(equipo['recepcion'], tranquilo)
    cajas = _cajas(equipo['produccion'])
    assert [c['caso'] for c in cajas] == [tranquilo['id'], atrasado['id']]
    assert cajas[0]['urgente'] is True
    assert cajas[1]['urgente'] is False


def test_un_urgente_de_otro_rol_sigue_primero_en_la_cola_de_prioridades(equipo, crear):
    en_diseno = crear('Diseño exocad', dias=1)
    atrasado = crear('Fresado', dias=-2)
    _marcar(equipo['recepcion'], en_diseno)
    r = equipo['produccion'].get('/api/vistas/prioridades')
    assert r.status_code == 200, r.content
    casos = r.json()['casos']
    assert [f['caso'] for f in casos] == [en_diseno['id'], atrasado['id']]
    assert casos[0]['grupo'] == 'urgente'
    # No le toca a Producción (está en diseño) pero lo ve, y lo que le toca va marcado.
    assert [f['le_toca'] for f in casos] == [False, True]


def test_un_urgente_frenado_queda_despues_de_lo_que_se_puede_trabajar(equipo, crear):
    frenado = crear('Fresado', dias=5)
    _marcar(equipo['recepcion'], frenado)
    assert (
        equipo['recepcion']
        .post(f'/api/casos/{frenado["id"]}/pausar', {'motivo': 'Falta el color'}, format='json')
        .status_code
        == 200
    )
    normal = crear('Fresado', dias=9)
    assert [c['caso'] for c in _cajas(equipo['produccion'])] == [normal['id'], frenado['id']]


def test_la_cola_trae_el_motivo_mas_fuerte_de_cada_caso_y_los_otros(equipo, crear):
    caso = crear('Fresado', dias=-1)
    equipo['recepcion'].post(
        f'/api/casos/{caso["id"]}/cambios',
        {'trabajo': caso['trabajos'][0]['id'], 'motivo': 'Otro color', 'cambios': {'color': 'A3'}},
        format='json',
    )
    _marcar(equipo['recepcion'], caso)
    [fila] = equipo['supervision'].get('/api/vistas/prioridades').json()['casos']
    assert fila['grupo'] == 'urgente'
    assert fila['motivos'] == ['urgente', 'sin_leer', 'atrasado']
    assert fila['urgente'] is True
    assert fila['etapa'] == 'Fresado'
    # El tipo y su color, para dibujar la tarjeta igual que en Mis cajas y Planes.
    assert fila['familia'] and fila['color_familia'].startswith('#')


def test_la_cola_ordena_cambio_demorada_no_llega_atrasado_y_esperando_revision(equipo, crear):
    esperando = crear('Revisión técnica', dias=4)
    atrasado = crear('Fresado', dias=-1)
    no_llega = crear('Fresado', dias=6)
    demorada = crear('Fresado', dias=6)
    con_cambio = crear('Fresado', dias=6)
    ahora = timezone.now()
    EtapaTrabajo.objects.filter(trabajo__caso_id=demorada['id'], estado='en_curso').update(
        vence=ahora - timedelta(hours=2)
    )
    EtapaTrabajo.objects.filter(trabajo__caso_id=no_llega['id'], estado='en_curso').update(
        vence=ahora + timedelta(hours=3), compromiso=ahora + timedelta(hours=5)
    )
    equipo['recepcion'].post(
        f'/api/casos/{con_cambio["id"]}/cambios',
        {'trabajo': con_cambio['trabajos'][0]['id'], 'motivo': 'Otro color', 'cambios': {'color': 'A3'}},
        format='json',
    )
    casos = equipo['supervision'].get('/api/vistas/prioridades').json()['casos']
    assert [(f['grupo'], f['caso']) for f in casos] == [
        ('sin_leer', con_cambio['id']),
        ('demorada', demorada['id']),
        ('no_llega', no_llega['id']),
        ('atrasado', atrasado['id']),
        ('esperando', esperando['id']),
    ]


def test_lo_que_va_bien_no_esta_en_la_cola(equipo, crear):
    crear('Fresado', dias=8)
    r = equipo['supervision'].get('/api/vistas/prioridades').json()
    assert r['casos'] == []
    assert r['totales']['urgente'] == 0


def test_los_totales_cuentan_por_grupo(equipo, crear):
    _marcar(equipo['recepcion'], crear('Fresado', dias=5))
    _marcar(equipo['recepcion'], crear('Diseño exocad', dias=5))
    crear('Fresado', dias=-1)
    totales = equipo['supervision'].get('/api/vistas/prioridades').json()['totales']
    assert totales['urgente'] == 2
    assert totales['atrasado'] == 1


def test_la_cola_es_de_todo_el_equipo_pero_no_de_administracion(equipo, crear):
    for rol in ('recepcion', 'revision', 'cad', 'produccion', 'control', 'supervision'):
        assert equipo[rol].get('/api/vistas/prioridades').status_code == 200
    assert equipo['administracion'].get('/api/vistas/prioridades').status_code == 403


def test_la_cola_no_mezcla_laboratorios(equipo, crear, otro_laboratorio, crear_persona):
    _marcar(equipo['recepcion'], crear('Fresado'))
    crear_persona(otro_laboratorio, 'olga@lab-b.test', [Rol.SUPERVISION])
    ajeno = APIClient()
    ajeno.post('/api/auth/ingresar', {'email': 'olga@lab-b.test', 'password': PASSWORD}, format='json')
    assert ajeno.get('/api/vistas/prioridades').json()['casos'] == []


def test_los_casos_cerrados_no_estan_en_la_cola(equipo, crear):
    caso = crear('Fresado')
    _marcar(equipo['recepcion'], caso)
    Caso.objects.filter(pk=caso['id']).update(estado=Caso.Estado.CANCELADO)
    assert equipo['supervision'].get('/api/vistas/prioridades').json()['casos'] == []


# --- Dónde se nota ----------------------------------------------------------------------------


def test_el_urgente_va_primero_en_el_tablero_para_atender(equipo, crear):
    atrasado = crear('Fresado', dias=-5)
    urgente = crear('Fresado', dias=6)
    _marcar(equipo['recepcion'], urgente)
    filas = equipo['supervision'].get('/api/vistas/tablero').json()['para_atender']
    assert [(f['tipo'], f['caso']) for f in filas] == [('urgente', urgente['id']), ('atrasado', atrasado['id'])]
    assert 'Fresado' in filas[0]['detalle']


def test_el_urgente_se_ve_en_el_despacho_y_va_primero(equipo, crear):
    comun = crear('Fresado', dias=0)
    urgente = crear('Fresado', dias=0)
    _marcar(equipo['recepcion'], urgente)
    r = equipo['recepcion'].get('/api/vistas/despacho')
    assert r.status_code == 200, r.content
    filas = [f for h in r.json()['horarios'] for f in h['casos']]
    assert [f['caso'] for f in filas] == [urgente['id'], comun['id']]
    assert filas[0]['urgente'] is True


def test_hoy_lista_los_urgentes_arriba_para_la_tele(equipo, crear):
    urgente = crear('Fresado', dias=4)
    crear('Fresado', dias=4)
    _marcar(equipo['recepcion'], urgente, motivo='Viene el paciente a las 18')
    r = equipo['supervision'].get('/api/vistas/hoy')
    assert r.status_code == 200, r.content
    [fila] = r.json()['urgentes']
    assert fila['caso'] == urgente['id']
    assert fila['etapa'] == 'Fresado'
    assert fila['motivo'] == 'Viene el paciente a las 18'
    assert fila['con_recargo'] is True


def test_el_urgente_de_la_lista_de_casos_viene_primero(equipo, crear):
    viejo = crear('Fresado')
    nuevo = crear('Fresado')
    _marcar(equipo['recepcion'], viejo)
    r = equipo['recepcion'].get('/api/casos', {'estado': 'abierto'}).json()
    assert [c['id'] for c in r['results']] == [viejo['id'], nuevo['id']]


def test_en_camino_muestra_el_urgente_primero(equipo, crear):
    comun = crear('Diseño exocad', dias=2)
    urgente = crear('Diseño exocad', dias=9)
    _marcar(equipo['recepcion'], urgente)
    r = equipo['produccion'].get('/api/vistas/mis-cajas').json()
    assert [f['caso'] for f in r['en_camino']] == [urgente['id'], comun['id']]
    assert r['en_camino'][0]['urgente'] is True

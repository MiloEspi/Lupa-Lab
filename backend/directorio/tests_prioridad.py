"""
Prioridad y nota interna del odontólogo (S14e, docs/14 §7). Escritos antes que el código.

La prioridad (alta, normal o baja, con motivo) la decide Supervisión y desempata dentro de un mismo
vencimiento en el orden de casos/prioridad.py. La nota interna ("siempre pide A2 y después cambia a
A3") la escribe y la lee el equipo; nunca la ve el odontólogo.
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import Evento
from casos import prioridad
from casos.models import Caso, EtapaTrabajo
from catalogo.models import ItemCatalogo
from conftest import PASSWORD
from cuentas.models import Membresia, Rol
from directorio.models import Profesional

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
        'pantalla': ('tele@lab-a.test', [Rol.PANTALLA]),
    }
    for email, roles in personas.values():
        crear_persona(laboratorio, email, roles)
    return {nombre: _sesion(email) for nombre, (email, _) in personas.items()}


@pytest.fixture
def profesional(cliente_y_profesional):
    return cliente_y_profesional[1]


def _prioridad(cliente, profesional, nivel, motivo=''):
    return cliente.post(
        f'/api/profesionales/{profesional.id}/prioridad', {'prioridad': nivel, 'motivo': motivo}, format='json'
    )


# --- Prioridad --------------------------------------------------------------------------------


def test_supervision_pone_prioridad_alta_con_motivo(equipo, profesional):
    r = _prioridad(equipo['supervision'], profesional, 'alta', 'Cliente grande, paga al día')
    assert r.status_code == 200, r.content
    datos = r.json()
    assert datos['prioridad'] == 'alta'
    assert datos['prioridad_motivo'] == 'Cliente grande, paga al día'
    assert datos['prioridad_por'] == 'sole@lab-a.test'
    assert datos['prioridad_desde'] is not None
    evento = Evento.objects.get(accion='prioridad_cambiada')
    assert evento.antes['prioridad'] == 'normal'
    assert evento.despues['prioridad'] == 'alta'


def test_alta_o_baja_piden_motivo_y_normal_lo_borra(equipo, profesional):
    assert _prioridad(equipo['supervision'], profesional, 'baja').status_code == 400
    assert _prioridad(equipo['supervision'], profesional, 'baja', 'Siempre cambia todo').status_code == 200
    r = _prioridad(equipo['supervision'], profesional, 'normal')
    assert r.status_code == 200
    assert (r.json()['prioridad'], r.json()['prioridad_motivo']) == ('normal', '')


def test_solo_supervision_cambia_la_prioridad(equipo, profesional):
    for quien in ('recepcion', 'produccion', 'administracion'):
        assert _prioridad(equipo[quien], profesional, 'alta', 'x').status_code == 403, quien
    profesional.refresh_from_db()
    assert profesional.prioridad == 'normal'


def test_la_prioridad_de_otro_laboratorio_da_404(equipo, otro_laboratorio):
    ajeno = Profesional.objects.create(laboratorio=otro_laboratorio, nombre='Otro', apellido='Lab')
    assert _prioridad(equipo['supervision'], ajeno, 'alta', 'x').status_code == 404


# --- Nota interna -----------------------------------------------------------------------------


def _nota(cliente, profesional, texto):
    return cliente.post(f'/api/profesionales/{profesional.id}/nota-interna', {'texto': texto}, format='json')


def test_el_equipo_escribe_y_lee_la_nota_interna(equipo, profesional):
    r = _nota(equipo['produccion'], profesional, 'Siempre pide A2 y después cambia a A3')
    assert r.status_code == 200, r.content
    interno = equipo['recepcion'].get(f'/api/profesionales/{profesional.id}/interno').json()
    assert interno['nota_interna'] == 'Siempre pide A2 y después cambia a A3'
    assert interno['nota_interna_por'] == 'pedro@lab-a.test'
    assert interno['nota_interna_en'] is not None
    assert Evento.objects.filter(accion='nota_interna_cambiada').exists()
    # Vacía, se borra.
    assert _nota(equipo['supervision'], profesional, '  ').json()['nota_interna'] == ''


def test_la_nota_interna_no_sale_en_el_directorio(equipo, profesional):
    _nota(equipo['produccion'], profesional, 'Mandar foto antes de glasear')
    fila = equipo['recepcion'].get('/api/profesionales').json()[0]
    assert 'nota_interna' not in fila
    assert 'nota_interna' not in equipo['recepcion'].get(f'/api/profesionales/{profesional.id}').json()


def test_ni_la_tele_ni_un_odontologo_ven_lo_interno(equipo, laboratorio, crear_persona, profesional):
    assert equipo['pantalla'].get(f'/api/profesionales/{profesional.id}/interno').status_code == 403
    odontologo = crear_persona(laboratorio, 'julian@consultorio.test', [])
    Membresia.objects.filter(pk=odontologo.pk).update(tipo=Membresia.Tipo.ODONTOLOGO)
    cliente = _sesion('julian@consultorio.test')
    assert cliente.get(f'/api/profesionales/{profesional.id}/interno').status_code == 403
    assert _nota(cliente, profesional, 'x').status_code == 403


def test_el_perfil_trae_la_prioridad_y_la_nota(equipo, profesional):
    _prioridad(equipo['supervision'], profesional, 'alta', 'Cliente grande')
    _nota(equipo['produccion'], profesional, 'Mandar foto antes de glasear')
    perfil = equipo['recepcion'].get(f'/api/profesionales/{profesional.id}/perfil').json()
    assert perfil['prioridad']['nivel'] == 'alta'
    assert perfil['prioridad']['motivo'] == 'Cliente grande'
    assert perfil['nota_interna']['texto'] == 'Mandar foto antes de glasear'


# --- El orden: desempata dentro de un mismo vencimiento --------------------------------------


def test_la_clave_desempata_por_prioridad_solo_con_el_mismo_vencimiento():
    hora = timezone.now()
    normal = prioridad.clave(prioridad.Nivel.NORMAL, cuando=hora, numero=1)
    alta = prioridad.clave(prioridad.Nivel.NORMAL, cuando=hora, numero=2, prioridad_odontologo='alta')
    baja = prioridad.clave(prioridad.Nivel.NORMAL, cuando=hora, numero=0, prioridad_odontologo='baja')
    assert sorted([normal, baja, alta]) == [alta, normal, baja]
    # Lo que vence antes sigue antes, aunque sea de un odontólogo con prioridad baja.
    antes = prioridad.clave(prioridad.Nivel.NORMAL, cuando=hora - timedelta(hours=1), prioridad_odontologo='baja')
    assert antes < alta
    # Y un nivel más urgente le gana a cualquier prioridad.
    demorada = prioridad.clave(prioridad.Nivel.DEMORADA, cuando=hora, prioridad_odontologo='baja')
    assert demorada < alta


@pytest.fixture
def dos_cajas(equipo, catalogo, cliente_y_profesional, laboratorio):
    """Dos coronas en Fresado con el mismo vencimiento: una de un odontólogo común y otra de uno de
    prioridad alta (creada después, con número más alto)."""
    clinica, comun = cliente_y_profesional
    vip = Profesional.objects.create(laboratorio=laboratorio, nombre='Ana', apellido='Vip')
    vip.clientes.add(clinica)
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')
    vence = timezone.now() + timedelta(hours=5)
    casos = []
    for profesional in (comun, vip):
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'trabajos': [{'item': str(item.id), 'piezas': CORONA, 'material': 'Zirconio', 'color': 'A2'}],
        }
        r = equipo['recepcion'].post('/api/casos', datos, format='json')
        assert r.status_code == 201, r.content
        caso = Caso.objects.get(pk=r.json()['id'])
        trabajo = caso.trabajos.get()
        trabajo.etapas.update(estado=EtapaTrabajo.Estado.HECHA)
        trabajo.etapas.filter(nombre='Fresado').update(estado=EtapaTrabajo.Estado.EN_CURSO, vence=vence)
        trabajo.etapas.filter(orden__gt=trabajo.etapas.get(nombre='Fresado').orden).update(
            estado=EtapaTrabajo.Estado.PENDIENTE
        )
        casos.append(caso)
    _prioridad(equipo['supervision'], vip, 'alta', 'Cliente grande')
    return casos


def test_en_mis_cajas_va_primero_el_de_prioridad_alta(equipo, dos_cajas):
    comun, vip = dos_cajas
    cajas = equipo['produccion'].get('/api/vistas/mis-cajas').json()['cajas']
    assert [c['caso'] for c in cajas] == [str(vip.pk), str(comun.pk)]
    assert cajas[0]['prioridad_odontologo'] == 'alta'
    assert cajas[1]['prioridad_odontologo'] == 'normal'


def test_la_cola_de_prioridades_tambien_la_usa(equipo, dos_cajas):
    comun, vip = dos_cajas
    Caso.objects.filter(pk__in=[comun.pk, vip.pk]).update(fecha_prometida=timezone.localdate() - timedelta(days=1))
    filas = equipo['produccion'].get('/api/vistas/prioridades').json()['casos']
    assert [f['caso'] for f in filas] == [str(vip.pk), str(comun.pk)]
    assert filas[0]['prioridad_odontologo'] == 'alta'


def test_el_despacho_muestra_la_prioridad(equipo, dos_cajas):
    comun, vip = dos_cajas
    hoy = timezone.localdate()
    Caso.objects.filter(pk__in=[comun.pk, vip.pk]).update(fecha_prometida=hoy)
    r = equipo['recepcion'].get('/api/vistas/despacho', {'fecha': hoy.isoformat()})
    assert r.status_code == 200, r.content
    casos = [c for h in r.json()['horarios'] for c in h['casos']]
    por_caso = {c['caso']: c['prioridad_odontologo'] for c in casos}
    assert por_caso == {str(comun.pk): 'normal', str(vip.pk): 'alta'}

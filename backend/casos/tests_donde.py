"""
Dónde está el problema de cada caso (S14e, docs/14 §6). Escritos antes que el código.

Ocludent dijo que lo más importante es "saber en qué estado está cada caso y dónde está el
problema". Tres respuestas: el semáforo (una frase arriba del caso), las esperas de cada etapa
(cuánto esperó en la fila y cuánto se trabajó) y el buscador, que contesta en una línea.
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from casos.models import Caso, EtapaTrabajo
from catalogo.models import ItemCatalogo
from conftest import PASSWORD, aprobar_revision
from cuentas.models import Rol

pytestmark = pytest.mark.django_db

CORONA = {'36': {'toothSelection': 'tooth-base', 'toothSubstrate': 'crownprep', 'restorationType': 'crown'}}


@pytest.fixture
def equipo(laboratorio, crear_persona):
    def con_sesion(email, roles, nombre=''):
        membresia = crear_persona(laboratorio, email, roles)
        if nombre:
            membresia.usuario.nombre = nombre
            membresia.usuario.save(update_fields=['nombre'])
        cliente = APIClient()
        r = cliente.post('/api/auth/ingresar', {'email': email, 'password': PASSWORD}, format='json')
        assert r.status_code == 200
        return cliente

    return {
        'recepcion': con_sesion('rita@lab-a.test', [Rol.RECEPCION]),
        'produccion': con_sesion('pedro@lab-a.test', [Rol.PRODUCCION], 'Pedro'),
        'supervision': con_sesion('sole@lab-a.test', [Rol.SUPERVISION]),
        'pantalla': con_sesion('tele@lab-a.test', [Rol.PANTALLA]),
    }


@pytest.fixture
def crear(equipo, catalogo, cliente_y_profesional):
    """Una corona con la fecha prometida en `dias`, llevada hasta `etapa`."""
    clinica, profesional = cliente_y_profesional
    item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')

    def hacer(etapa='Recepción', dias=7, paciente='JP', **extra):
        datos = {
            'cliente': str(clinica.id),
            'profesional': str(profesional.id),
            'paciente': paciente,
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


def _etapa(caso, nombre):
    return EtapaTrabajo.objects.get(trabajo_id=caso['trabajos'][0]['id'], nombre=nombre)


def _semaforo(cliente, caso):
    r = cliente.get(f'/api/casos/{caso["id"]}')
    assert r.status_code == 200, r.content
    return r.json()['semaforo']


# --- Semáforo ---------------------------------------------------------------------------------


def test_un_caso_al_dia_va_bien_y_dice_donde_esta(equipo, crear):
    caso = crear('Fresado')
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'bien'
    assert s['frase'].startswith('Va bien')
    assert 'Fresado' in s['frase']


def test_va_bien_con_la_hora_que_dijo_quien_la_tiene(equipo, crear):
    caso = crear('Fresado')
    trabajo = caso['trabajos'][0]['id']
    ruta = f'/api/casos/{caso["id"]}/trabajos/{trabajo}'
    assert equipo['produccion'].post(f'{ruta}/iniciar').status_code == 200
    hora = timezone.localtime() + timedelta(hours=2)
    assert equipo['produccion'].post(f'{ruta}/compromiso', {'hora': hora.isoformat()}, format='json').status_code == 200
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'bien'
    assert 'Pedro' in s['frase']
    assert f'{hora:%H:%M}' in s['frase']


def test_una_etapa_vencida_se_demora(equipo, crear):
    caso = crear('Fresado')
    EtapaTrabajo.objects.filter(pk=_etapa(caso, 'Fresado').pk).update(vence=timezone.now() - timedelta(hours=1))
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'problema'
    assert s['motivo'] == 'demorada'
    assert s['frase'].startswith('Se demora en Fresado')
    assert 'venció' in s['frase']


def test_pasarse_de_la_hora_que_dijo_es_un_problema(equipo, crear):
    caso = crear('Fresado')
    EtapaTrabajo.objects.filter(pk=_etapa(caso, 'Fresado').pk).update(
        compromiso=timezone.now() - timedelta(minutes=30), vence=timezone.now() + timedelta(days=2)
    )
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'problema'
    assert s['motivo'] == 'demorada'
    assert 'Se pasó de la hora' in s['frase']


def test_si_dijo_una_hora_despues_del_vencimiento_no_llega(equipo, crear):
    caso = crear('Fresado')
    ahora = timezone.now()
    EtapaTrabajo.objects.filter(pk=_etapa(caso, 'Fresado').pk).update(
        vence=ahora + timedelta(hours=2), compromiso=ahora + timedelta(hours=4)
    )
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'atencion'
    assert s['motivo'] == 'no_llega'
    assert s['frase'].startswith('No llega a tiempo en Fresado')


def test_un_cambio_sin_leer_frena_y_va_antes_que_la_demora(equipo, crear):
    caso = crear('Fresado')
    EtapaTrabajo.objects.filter(pk=_etapa(caso, 'Fresado').pk).update(vence=timezone.now() - timedelta(hours=1))
    trabajo = caso['trabajos'][0]['id']
    r = equipo['recepcion'].post(
        f'/api/casos/{caso["id"]}/cambios',
        {'trabajo': trabajo, 'cambios': {'color': 'A3'}, 'motivo': 'Llamó el odontólogo'},
        format='json',
    )
    assert r.status_code in (200, 201), r.content
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'problema'
    assert s['motivo'] == 'sin_leer'
    assert s['frase'] == 'Frenado: cambio sin leer en Fresado'


def test_una_pausa_frena_y_dice_el_motivo(equipo, crear):
    caso = crear('Fresado')
    r = equipo['recepcion'].post(f'/api/casos/{caso["id"]}/pausar', {'motivo': 'El paciente reprogramó'}, format='json')
    assert r.status_code == 200
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'atencion'
    assert s['motivo'] == 'pausa'
    assert s['frase'] == 'Pausado: El paciente reprogramó'


def test_esperar_al_odontologo_dice_desde_cuando(equipo, crear):
    caso = crear('Fresado')
    Caso.objects.filter(pk=caso['id']).update(en_espera=True, espera_desde=timezone.now() - timedelta(days=1))
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'atencion'
    assert s['motivo'] == 'espera'
    assert s['frase'].startswith('Espera al odontólogo desde ayer')


def test_pasada_la_fecha_prometida_esta_atrasado(equipo, crear):
    caso = crear('Fresado')
    Caso.objects.filter(pk=caso['id']).update(fecha_prometida=timezone.localdate() - timedelta(days=2))
    # Que no lo explique la demora de la etapa: el vencimiento queda adelante.
    EtapaTrabajo.objects.filter(pk=_etapa(caso, 'Fresado').pk).update(vence=timezone.now() + timedelta(hours=3))
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'problema'
    assert s['motivo'] == 'atrasado'
    assert s['frase'].startswith('Atrasado: se prometió para el')


def test_listo_para_despachar_y_entregado(equipo, crear):
    caso = crear('Listo para retirar')
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'bien'
    assert s['frase'].startswith('Listo para despachar')
    assert equipo['recepcion'].post(f'/api/casos/{caso["id"]}/despachar').status_code == 200
    s = _semaforo(equipo['recepcion'], caso)
    assert (s['color'], s['frase']) == ('cerrado', 'Entregado')


def test_cancelado_dice_el_motivo(equipo, crear):
    caso = crear('Fresado')
    r = equipo['recepcion'].post(f'/api/casos/{caso["id"]}/cancelar', {'motivo': 'Lo hizo en otro lado'}, format='json')
    assert r.status_code == 200, r.content
    s = _semaforo(equipo['recepcion'], caso)
    assert s['color'] == 'cerrado'
    assert s['frase'] == 'Cancelado: Lo hizo en otro lado'


def test_la_lista_de_casos_tambien_trae_el_semaforo(equipo, crear):
    crear('Fresado')
    fila = equipo['recepcion'].get('/api/casos').json()['results'][0]
    assert fila['semaforo']['color'] == 'bien'


# --- Esperas por etapa ------------------------------------------------------------------------


def test_las_esperas_separan_la_fila_del_trabajo(equipo, crear):
    caso = crear('Fresado')
    ahora = timezone.now()
    diseno = _etapa(caso, 'Diseño exocad')
    EtapaTrabajo.objects.filter(pk=diseno.pk).update(
        inicio=ahora - timedelta(hours=5), iniciada_en=ahora - timedelta(hours=3), fin=ahora - timedelta(hours=1)
    )
    EtapaTrabajo.objects.filter(pk=_etapa(caso, 'Fresado').pk).update(inicio=ahora - timedelta(hours=1))
    r = equipo['recepcion'].get(f'/api/casos/{caso["id"]}/tiempos')
    assert r.status_code == 200, r.content
    trabajo = r.json()['trabajos'][0]
    etapas = {e['nombre']: e for e in trabajo['etapas']}
    assert etapas['Diseño exocad']['espera_min'] == 120
    assert etapas['Diseño exocad']['trabajo_min'] == 120
    # Fresado llegó hace una hora y nadie la tomó: espera y sigue corriendo.
    assert etapas['Fresado']['estado'] == 'en_curso'
    assert 59 <= etapas['Fresado']['espera_min'] <= 61
    assert etapas['Fresado']['trabajo_min'] is None
    # Lo que no llegó todavía no tiene tiempos.
    assert etapas['Sinterizado']['espera_min'] is None
    assert trabajo['mayor_espera'] == 'Diseño exocad'


def test_una_etapa_cerrada_sin_iniciar_no_inventa_la_espera(equipo, crear):
    caso = crear('Revisión técnica')
    recepcion = _etapa(caso, 'Recepción')
    assert recepcion.iniciada_en is None
    trabajo = equipo['recepcion'].get(f'/api/casos/{caso["id"]}/tiempos').json()['trabajos'][0]
    fila = next(e for e in trabajo['etapas'] if e['nombre'] == 'Recepción')
    assert fila['espera_min'] is None
    assert fila['trabajo_min'] is None
    assert fila['total_min'] is not None


def test_las_esperas_de_otro_laboratorio_dan_404(otro_laboratorio, crear_persona, crear):
    caso = crear('Fresado')
    crear_persona(otro_laboratorio, 'otra@lab-b.test', [Rol.SUPERVISION])
    ajeno = APIClient()
    ajeno.post('/api/auth/ingresar', {'email': 'otra@lab-b.test', 'password': PASSWORD}, format='json')
    assert ajeno.get(f'/api/casos/{caso["id"]}/tiempos').status_code == 404


# --- Buscador ---------------------------------------------------------------------------------


def _buscar(cliente, q):
    r = cliente.get('/api/buscar', {'q': q})
    assert r.status_code == 200, r.content
    return r.json()['resultados']


def test_busca_por_numero_con_o_sin_letra(equipo, crear):
    caso = crear('Fresado')
    for q in (caso['codigo'], str(caso['numero']), f'{caso["numero"]:04d}'):
        assert [f['caso'] for f in _buscar(equipo['recepcion'], q)] == [caso['id']], q


def test_busca_por_paciente_odontologo_clinica_y_pieza(equipo, crear):
    caso = crear('Fresado', paciente='MLR')
    for q in ('MLR', 'gomez', 'Clínica', '36'):
        assert caso['id'] in [f['caso'] for f in _buscar(equipo['recepcion'], q)], q


def test_responde_en_una_linea(equipo, crear):
    caso = crear('Fresado')
    trabajo = caso['trabajos'][0]['id']
    ruta = f'/api/casos/{caso["id"]}/trabajos/{trabajo}'
    assert equipo['produccion'].post(f'{ruta}/iniciar').status_code == 200
    hora = timezone.localtime() + timedelta(hours=1)
    equipo['produccion'].post(f'{ruta}/compromiso', {'hora': hora.isoformat()}, format='json')
    fila = _buscar(equipo['recepcion'], caso['codigo'])[0]
    assert fila['linea'].startswith(f'{caso["codigo"]} · en Fresado')
    assert 'la tiene Pedro' in fila['linea']
    assert f'la termina {"hoy" if hora.date() == timezone.localdate() else "mañana"} {hora:%H:%M}' in fila['linea']
    assert 'despacho' in fila['linea']
    assert fila['semaforo']['color'] == 'bien'
    # Lo mismo, por partes, para la ficha del buscador.
    assert fila['donde'] == 'Fresado'
    assert fila['quien'].startswith('Pedro')
    assert fila['termina'] in fila['linea']
    assert fila['trabajo']


def test_sin_nadie_que_la_tome_lo_dice(equipo, crear):
    caso = crear('Fresado')
    fila = _buscar(equipo['recepcion'], caso['codigo'])[0]
    assert 'nadie la tomó' in fila['linea']


def test_lo_abierto_va_antes_que_lo_cerrado(equipo, crear):
    viejo = crear('Fresado')
    equipo['recepcion'].post(f'/api/casos/{viejo["id"]}/cancelar', {'motivo': 'x'}, format='json')
    nuevo = crear('Fresado')
    ids = [f['caso'] for f in _buscar(equipo['recepcion'], 'gomez')]
    assert ids == [nuevo['id'], viejo['id']]


def test_sin_texto_no_devuelve_nada(equipo, crear):
    crear('Fresado')
    assert _buscar(equipo['recepcion'], '  ') == []


def test_el_buscador_no_cruza_laboratorios(otro_laboratorio, crear_persona, crear):
    caso = crear('Fresado')
    crear_persona(otro_laboratorio, 'otra@lab-b.test', [Rol.SUPERVISION])
    ajeno = APIClient()
    ajeno.post('/api/auth/ingresar', {'email': 'otra@lab-b.test', 'password': PASSWORD}, format='json')
    assert _buscar(ajeno, caso['codigo']) == []


def test_la_tele_no_busca(equipo, crear):
    crear('Fresado')
    assert equipo['pantalla'].get('/api/buscar', {'q': 'gomez'}).status_code == 403

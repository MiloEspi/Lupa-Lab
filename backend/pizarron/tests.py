"""
Pizarrón del día y pantalla "Hoy" (S14d, charla con Ocludent del 06/12/2026). Escritos antes que
el código.

- Lo que hoy se anota en el pizarrón del taller (una visita, una consulta, un retiro) pasa a ser una
  nota del día: fecha, hora opcional, tipo, texto, y opcionalmente el odontólogo, el caso y para quién.
  La carga todo el equipo; borrar o editar lo de otro, solo Supervisión.
- Los tipos de nota son datos del laboratorio (los cambia Administración), no una lista en el código.
- "Hoy": una sola pantalla para todo el equipo con los despachos del día, el pizarrón y las piezas
  demoradas. La tele del taller entra con un usuario de rol "pantalla", que solo puede leer eso.
- "Mi día" (Mis cajas) suma lo que cerré hoy y las notas que son mías (por persona o por rol).
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from auditoria.models import Evento
from casos.models import EtapaTrabajo
from casos.tests_plazos import _llevar_a, _miercoles_que_viene, alta, equipo  # noqa: F401
from conftest import PASSWORD
from cuentas.models import Membresia, Rol
from pizarron.models import NotaDelDia

pytestmark = pytest.mark.django_db

NOTAS = '/api/pizarron/notas'


def _hoy():
    return timezone.localdate().isoformat()


def _mia(cliente):
    """El id de la membresía de quien tiene esta sesión."""
    return cliente.get('/api/auth/yo').json()['membresia_activa']['id']


def _nota(sesion, **campos):
    datos = {'tipo': 'visita', 'texto': 'Viene el Dr. Gómez a ver un color', **campos}
    return sesion.post(NOTAS, datos, format='json')


def _ids(respuesta):
    return [n['texto'] for n in respuesta.json()]


@pytest.fixture
def pantalla(laboratorio, crear_persona):
    crear_persona(laboratorio, 'tele@lab-a.test', [Rol.PANTALLA])
    cliente = APIClient()
    r = cliente.post('/api/auth/ingresar', {'email': 'tele@lab-a.test', 'password': PASSWORD}, format='json')
    assert r.status_code == 200
    return cliente


# --- Cargar notas ---------------------------------------------------------------------------------


@pytest.mark.parametrize('quien', ['recepcion', 'produccion', 'cad', 'supervision'])
def test_todo_el_equipo_carga_notas(equipo, quien):  # noqa: F811
    r = _nota(equipo[quien], fecha=_hoy(), hora='10:30')
    assert r.status_code == 201, r.content
    nota = r.json()
    assert nota['tipo'] == 'visita'
    assert nota['hora'] == '10:30'
    assert nota['fecha'] == _hoy()
    assert nota['hecha'] is False
    assert nota['creada_por_nombre']


def test_sin_fecha_es_para_hoy_y_la_hora_es_opcional(equipo):  # noqa: F811
    nota = _nota(equipo['recepcion']).json()
    assert nota['fecha'] == _hoy()
    assert nota['hora'] is None


def test_administracion_y_la_pantalla_no_cargan_notas(equipo, pantalla):  # noqa: F811
    assert _nota(equipo['administracion']).status_code == 403
    assert _nota(pantalla).status_code == 403


def test_el_tipo_tiene_que_ser_uno_del_laboratorio(equipo):  # noqa: F811
    r = _nota(equipo['recepcion'], tipo='cumple')
    assert r.status_code == 400
    assert 'tipo' in r.json()


def test_el_texto_es_obligatorio_y_corto(equipo):  # noqa: F811
    assert _nota(equipo['recepcion'], texto='').status_code == 400
    assert _nota(equipo['recepcion'], texto='x' * 301).status_code == 400


def test_para_una_persona_o_para_un_rol_pero_no_los_dos(equipo):  # noqa: F811
    persona = _mia(equipo['cad'])
    assert _nota(equipo['recepcion'], para_membresia=persona).status_code == 201
    assert _nota(equipo['recepcion'], para_rol='produccion').status_code == 201
    assert _nota(equipo['recepcion'], para_membresia=persona, para_rol='cad').status_code == 400
    assert _nota(equipo['recepcion'], para_rol='no-existe').status_code == 400


def test_no_se_puede_anotar_para_alguien_de_otro_laboratorio(equipo, otro_laboratorio, crear_persona):  # noqa: F811
    ajena = crear_persona(otro_laboratorio, 'otra@lab-b.test', [Rol.CAD])
    assert _nota(equipo['recepcion'], para_membresia=str(ajena.id)).status_code == 400


def test_odontologo_cliente_y_caso_son_opcionales_y_del_laboratorio(
    equipo,  # noqa: F811
    alta,  # noqa: F811
    cliente_y_profesional,
    otro_laboratorio,
):
    from directorio.models import Cliente, Profesional

    clinica, profesional = cliente_y_profesional
    caso = alta(_miercoles_que_viene())
    r = _nota(equipo['recepcion'], profesional=str(profesional.id), cliente=str(clinica.id), caso=caso['id'])
    assert r.status_code == 201, r.content
    nota = r.json()
    assert nota['profesional_nombre'] == 'Julián Gómez'
    assert nota['cliente_nombre'] == 'Clínica Gómez'
    assert nota['caso_codigo'] == caso['codigo']
    ajeno = Profesional.objects.create(laboratorio=otro_laboratorio, nombre='Ana', apellido='Paz')
    ajena = Cliente.objects.create(laboratorio=otro_laboratorio, razon_social='Otra')
    assert _nota(equipo['recepcion'], profesional=str(ajeno.id)).status_code == 400
    assert _nota(equipo['recepcion'], cliente=str(ajena.id)).status_code == 400


# --- El pizarrón de un día ------------------------------------------------------------------------


def test_el_dia_va_por_hora_y_lo_sin_hora_abajo(equipo):  # noqa: F811
    _nota(equipo['recepcion'], texto='sin hora')
    _nota(equipo['recepcion'], texto='a las 15', hora='15:00')
    _nota(equipo['recepcion'], texto='a las 9', hora='09:00')
    r = equipo['produccion'].get(NOTAS)
    assert r.status_code == 200
    assert _ids(r) == ['a las 9', 'a las 15', 'sin hora']


def test_lo_hecho_va_al_final(equipo):  # noqa: F811
    primera = _nota(equipo['recepcion'], texto='primera', hora='09:00').json()
    _nota(equipo['recepcion'], texto='segunda', hora='10:00')
    equipo['recepcion'].post(f'{NOTAS}/{primera["id"]}/hecha', {'hecha': True}, format='json')
    assert _ids(equipo['recepcion'].get(NOTAS)) == ['segunda', 'primera']


def test_cada_dia_tiene_sus_notas(equipo):  # noqa: F811
    manana = (timezone.localdate() + timedelta(days=1)).isoformat()
    _nota(equipo['recepcion'], texto='hoy')
    _nota(equipo['recepcion'], texto='mañana', fecha=manana)
    assert _ids(equipo['cad'].get(NOTAS)) == ['hoy']
    assert _ids(equipo['cad'].get(NOTAS, {'fecha': manana})) == ['mañana']


def test_cada_laboratorio_ve_solo_lo_suyo(equipo, otro_laboratorio, crear_persona):  # noqa: F811
    nota = _nota(equipo['recepcion']).json()
    crear_persona(otro_laboratorio, 'sofi@lab-b.test', [Rol.SUPERVISION])
    otro = APIClient()
    assert otro.post('/api/auth/ingresar', {'email': 'sofi@lab-b.test', 'password': PASSWORD}, format='json')
    assert otro.get(NOTAS).json() == []
    assert otro.delete(f'{NOTAS}/{nota["id"]}').status_code == 404
    assert otro.post(f'{NOTAS}/{nota["id"]}/hecha', {'hecha': True}, format='json').status_code == 404
    assert NotaDelDia.objects.count() == 1


def test_la_pantalla_no_lista_el_pizarron_por_esta_via(equipo, pantalla):  # noqa: F811
    # La pantalla lo lee desde "Hoy"; el resto de la API le está cerrada.
    _nota(equipo['recepcion'])
    assert pantalla.get(NOTAS).status_code == 403


# --- Marcar hecha, editar y borrar ----------------------------------------------------------------


def test_cualquiera_del_equipo_marca_hecha_y_deshace(equipo):  # noqa: F811
    nota = _nota(equipo['recepcion']).json()
    r = equipo['produccion'].post(f'{NOTAS}/{nota["id"]}/hecha', {'hecha': True}, format='json')
    assert r.status_code == 200, r.content
    assert r.json()['hecha'] is True
    assert r.json()['hecha_por_nombre']
    assert r.json()['hecha_en']
    r = equipo['cad'].post(f'{NOTAS}/{nota["id"]}/hecha', {'hecha': False}, format='json')
    assert r.json()['hecha'] is False
    assert r.json()['hecha_por_nombre'] is None


def test_el_autor_edita_y_borra_lo_suyo(equipo):  # noqa: F811
    nota = _nota(equipo['recepcion']).json()
    r = equipo['recepcion'].patch(f'{NOTAS}/{nota["id"]}', {'texto': 'Viene a las 11', 'hora': '11:00'}, format='json')
    assert r.status_code == 200, r.content
    assert r.json()['texto'] == 'Viene a las 11'
    assert r.json()['hora'] == '11:00'
    assert equipo['recepcion'].delete(f'{NOTAS}/{nota["id"]}').status_code == 204
    assert NotaDelDia.objects.count() == 0


def test_lo_de_otro_solo_lo_cambia_supervision(equipo):  # noqa: F811
    nota = _nota(equipo['recepcion']).json()
    assert equipo['produccion'].patch(f'{NOTAS}/{nota["id"]}', {'texto': 'otra cosa'}, format='json').status_code == 403
    assert equipo['produccion'].delete(f'{NOTAS}/{nota["id"]}').status_code == 403
    assert (
        equipo['supervision'].patch(f'{NOTAS}/{nota["id"]}', {'texto': 'otra cosa'}, format='json').status_code == 200
    )
    assert equipo['supervision'].delete(f'{NOTAS}/{nota["id"]}').status_code == 204


def test_cada_nota_dice_si_la_podes_cambiar(equipo):  # noqa: F811
    _nota(equipo['recepcion'])
    assert equipo['recepcion'].get(NOTAS).json()[0]['puede_editar'] is True
    assert equipo['supervision'].get(NOTAS).json()[0]['puede_editar'] is True
    assert equipo['produccion'].get(NOTAS).json()[0]['puede_editar'] is False


def test_las_notas_dejan_auditoria(equipo):  # noqa: F811
    nota = _nota(equipo['recepcion']).json()
    equipo['recepcion'].patch(f'{NOTAS}/{nota["id"]}', {'texto': 'cambió'}, format='json')
    equipo['recepcion'].post(f'{NOTAS}/{nota["id"]}/hecha', {'hecha': True}, format='json')
    equipo['recepcion'].delete(f'{NOTAS}/{nota["id"]}')
    acciones = list(Evento.objects.filter(objeto_id=nota['id']).order_by('cuando').values_list('accion', flat=True))
    assert acciones == ['nota_creada', 'nota_editada', 'nota_hecha', 'nota_borrada']
    editada = Evento.objects.get(accion='nota_editada')
    assert editada.antes['texto'] != editada.despues['texto']


# --- Tipos de nota: datos del laboratorio ---------------------------------------------------------

TIPOS = '/api/laboratorio/pizarron'


def test_el_laboratorio_arranca_con_tipos_y_todos_los_leen(equipo):  # noqa: F811
    r = equipo['produccion'].get(TIPOS)
    assert r.status_code == 200
    assert r.json()['tipos'] == ['visita', 'consulta', 'retiro', 'llamada', 'otro']


def test_la_lista_de_personas_para_anotar_trae_al_equipo_activo(equipo, laboratorio, crear_persona):  # noqa: F811
    crear_persona(laboratorio, 'baja@lab-a.test', [Rol.CAD], activa=False)
    personas = equipo['recepcion'].get(TIPOS).json()['personas']
    emails = {p['nombre'] for p in personas}
    assert 'carla@lab-a.test' in emails
    assert 'baja@lab-a.test' not in emails
    assert all(p['roles'] for p in personas)


def test_administracion_cambia_los_tipos(equipo):  # noqa: F811
    r = equipo['administracion'].put(TIPOS, {'tipos': ['visita', 'retiro de caja', 'reunión']}, format='json')
    assert r.status_code == 200, r.content
    assert r.json()['tipos'] == ['visita', 'retiro de caja', 'reunión']
    assert _nota(equipo['recepcion'], tipo='retiro de caja').status_code == 201
    assert _nota(equipo['recepcion'], tipo='consulta').status_code == 400
    evento = Evento.objects.get(accion='tipos_de_nota_cambiados')
    assert evento.antes['tipos'][0] == 'visita'


def test_los_tipos_no_se_repiten_ni_van_vacios(equipo):  # noqa: F811
    r = equipo['administracion'].put(TIPOS, {'tipos': [' visita ', 'visita', '', 'otro']}, format='json')
    assert r.status_code == 200
    assert r.json()['tipos'] == ['visita', 'otro']
    assert equipo['administracion'].put(TIPOS, {'tipos': []}, format='json').status_code == 400


def test_solo_administracion_cambia_los_tipos(equipo):  # noqa: F811
    for quien in ['recepcion', 'supervision', 'cad']:
        assert equipo[quien].put(TIPOS, {'tipos': ['visita']}, format='json').status_code == 403


def test_un_tipo_que_se_saco_no_borra_las_notas_viejas(equipo):  # noqa: F811
    _nota(equipo['recepcion'], tipo='llamada', texto='llamar al proveedor')
    equipo['administracion'].put(TIPOS, {'tipos': ['visita']}, format='json')
    assert _ids(equipo['recepcion'].get(NOTAS)) == ['llamar al proveedor']


# --- Hoy -----------------------------------------------------------------------------------------

HOY = '/api/vistas/hoy'


def test_hoy_junta_despachos_pizarron_y_demoradas(equipo, alta):  # noqa: F811
    fecha = _miercoles_que_viene()
    caso = alta(fecha, '10:00')
    _nota(equipo['recepcion'], fecha=fecha.isoformat(), texto='retira cajas', tipo='retiro', hora='12:00')
    r = equipo['produccion'].get(HOY, {'fecha': fecha.isoformat()})
    assert r.status_code == 200, r.content
    datos = r.json()
    assert datos['fecha'] == fecha.isoformat()
    diez = next(h for h in datos['despachos'] if h['hora'] == '10:00')
    assert [c['codigo'] for c in diez['casos']] == [caso['codigo']]
    assert [n['texto'] for n in datos['notas']] == ['retira cajas']
    assert datos['demoradas']['total'] == 0


def test_hoy_muestra_las_piezas_demoradas(equipo, alta):  # noqa: F811
    caso = _llevar_a(equipo['supervision'], alta(_miercoles_que_viene()), 'Diseño exocad')
    etapa = EtapaTrabajo.objects.get(trabajo=caso['trabajos'][0]['id'], estado='en_curso')
    etapa.vence = timezone.now() - timedelta(hours=3)
    etapa.save()
    r = equipo['cad'].get(HOY).json()
    assert r['demoradas']['total'] == 1
    assert r['demoradas']['casos'][0]['codigo'] == caso['codigo']


def test_hoy_lo_lee_todo_el_equipo_y_la_pantalla_pero_no_administracion(equipo, pantalla):  # noqa: F811
    for quien in ['recepcion', 'produccion', 'cad', 'supervision']:
        assert equipo[quien].get(HOY).status_code == 200
    assert pantalla.get(HOY).status_code == 200
    assert equipo['administracion'].get(HOY).status_code == 403


def test_hoy_sin_fecha_es_hoy(equipo):  # noqa: F811
    assert equipo['cad'].get(HOY).json()['fecha'] == _hoy()


def test_hoy_no_mezcla_laboratorios(equipo, otro_laboratorio, crear_persona):  # noqa: F811
    _nota(equipo['recepcion'], texto='de A')
    crear_persona(otro_laboratorio, 'sofi@lab-b.test', [Rol.SUPERVISION])
    otro = APIClient()
    assert otro.post('/api/auth/ingresar', {'email': 'sofi@lab-b.test', 'password': PASSWORD}, format='json')
    assert otro.get(HOY).json()['notas'] == []


# --- La pantalla de la tele: solo lee "Hoy" ---------------------------------------------------------


@pytest.mark.parametrize(
    'ruta', ['/api/casos', '/api/clientes', '/api/profesionales', '/api/vistas/mis-cajas', '/api/vistas/despacho']
)
def test_la_pantalla_no_lee_nada_mas(pantalla, ruta):
    assert pantalla.get(ruta).status_code == 403


def test_la_pantalla_entra_y_sabe_quien_es(pantalla):
    yo = pantalla.get('/api/auth/yo').json()
    assert yo['usuario']['email'] == 'tele@lab-a.test'
    assert 'ver_hoy' in yo['permisos']
    assert 'usar_pizarron' not in yo['permisos']


def test_quien_tiene_pantalla_y_otro_rol_no_queda_limitado(laboratorio, crear_persona):
    # El límite es para la cuenta que es SOLO pantalla: si alguien suma un rol de verdad, trabaja.
    crear_persona(laboratorio, 'mixto@lab-a.test', [Rol.PANTALLA, Rol.RECEPCION])
    cliente = APIClient()
    assert cliente.post('/api/auth/ingresar', {'email': 'mixto@lab-a.test', 'password': PASSWORD}, format='json')
    assert cliente.get('/api/casos').status_code == 200


# --- Mi día: lo que cerré hoy y las notas que son mías -----------------------------------------------


def test_mi_dia_suma_lo_que_termine_hoy(equipo, alta):  # noqa: F811
    caso = _llevar_a(equipo['supervision'], alta(_miercoles_que_viene()), 'Diseño exocad')
    assert equipo['cad'].get('/api/vistas/mis-cajas').json()['terminadas_hoy'] == []
    trabajo = caso['trabajos'][0]['id']
    assert equipo['cad'].post(f'/api/casos/{caso["id"]}/trabajos/{trabajo}/avanzar').status_code == 200
    hechas = equipo['cad'].get('/api/vistas/mis-cajas').json()['terminadas_hoy']
    assert [(h['codigo'], h['etapa']) for h in hechas] == [(caso['codigo'], 'Diseño exocad')]
    # Lo que cerró otra persona no es mío.
    assert equipo['produccion'].get('/api/vistas/mis-cajas').json()['terminadas_hoy'] == []


def test_lo_que_se_termino_ayer_no_cuenta_para_hoy(equipo, alta):  # noqa: F811
    caso = _llevar_a(equipo['supervision'], alta(_miercoles_que_viene()), 'Diseño exocad')
    trabajo = caso['trabajos'][0]['id']
    equipo['cad'].post(f'/api/casos/{caso["id"]}/trabajos/{trabajo}/avanzar')
    EtapaTrabajo.objects.filter(trabajo=trabajo, nombre='Diseño exocad').update(fin=timezone.now() - timedelta(days=1))
    assert equipo['cad'].get('/api/vistas/mis-cajas').json()['terminadas_hoy'] == []


def test_mi_dia_trae_las_notas_para_mi_o_para_mi_rol(equipo):  # noqa: F811
    carla = _mia(equipo['cad'])
    _nota(equipo['recepcion'], texto='para Carla', para_membresia=carla)
    _nota(equipo['recepcion'], texto='para CAD', para_rol='cad')
    _nota(equipo['recepcion'], texto='para producción', para_rol='produccion')
    _nota(equipo['recepcion'], texto='para todos')
    mias = equipo['cad'].get('/api/vistas/mis-cajas').json()['notas']
    assert sorted(n['texto'] for n in mias) == ['para CAD', 'para Carla']


def test_las_notas_hechas_o_de_otro_dia_no_estan_en_mi_dia(equipo):  # noqa: F811
    carla = _mia(equipo['cad'])
    hecha = _nota(equipo['recepcion'], texto='hecha', para_membresia=carla).json()
    equipo['cad'].post(f'{NOTAS}/{hecha["id"]}/hecha', {'hecha': True}, format='json')
    manana = (timezone.localdate() + timedelta(days=1)).isoformat()
    _nota(equipo['recepcion'], texto='mañana', para_membresia=carla, fecha=manana)
    assert equipo['cad'].get('/api/vistas/mis-cajas').json()['notas'] == []


def test_supervision_ve_las_notas_de_su_rol_en_mi_dia(equipo):  # noqa: F811
    _nota(equipo['recepcion'], texto='para supervisión', para_rol='supervision')
    assert [n['texto'] for n in equipo['supervision'].get('/api/vistas/mis-cajas').json()['notas']] == [
        'para supervisión'
    ]


def test_la_membresia_de_una_baja_no_rompe_la_nota(equipo, laboratorio):  # noqa: F811
    carla = Membresia.objects.get(usuario__email='carla@lab-a.test')
    _nota(equipo['recepcion'], texto='para Carla', para_membresia=str(carla.id))
    carla.activa = False
    carla.save()
    nota = equipo['recepcion'].get(NOTAS).json()[0]
    assert nota['para_nombre'] == 'carla@lab-a.test'

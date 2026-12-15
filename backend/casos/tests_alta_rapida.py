"""Alta rápida para lo artesanal (S14e): odontólogo, trabajo, pieza, día, horario y "llega impresión
con el cadete", en menos de 30 segundos. El resto de la ficha se completa después, sin frenar el caso
y sin contarle un cambio al odontólogo."""

from datetime import time, timedelta

import pytest
from django.utils import timezone

from auditoria.models import Evento
from catalogo.models import ItemCatalogo
from cuentas.models import Rol
from directorio.models import Cliente

from .models import Caso, RevisionFicha

pytestmark = pytest.mark.django_db


def _habil(dias=7):
    fecha = timezone.localdate() + timedelta(days=dias)
    while fecha.weekday() >= 5:
        fecha += timedelta(days=1)
    return fecha


@pytest.fixture
def corona(catalogo):
    return ItemCatalogo.objects.get(laboratorio=catalogo, codigo='COR-ZM')


@pytest.fixture
def rapida(cliente, entrar, recepcion, cliente_y_profesional, corona):
    entrar(recepcion)
    _, profesional = cliente_y_profesional

    def alta(esperado=201, **cambios):
        datos = {
            'profesional': str(profesional.id),
            'item': str(corona.id),
            'piezas': ['36'],
            'fecha_prometida': str(_habil()),
            'segundos_carga': 22,
        }
        datos.update(cambios)
        r = cliente.post('/api/casos/rapida', datos, format='json')
        assert r.status_code == esperado, r.content
        return r.json()

    return alta


# --- Alta --------------------------------------------------------------------------------


def test_crea_el_caso_con_lo_minimo_y_marca_la_ficha_por_completar(rapida, cliente_y_profesional):
    clinica, _ = cliente_y_profesional
    caso = rapida()
    assert caso['cliente']['id'] == str(clinica.id)  # la única clínica del odontólogo
    assert caso['ficha_por_completar'] is True
    assert caso['llega_impresion'] is True  # lo artesanal: llega la impresión con el cadete
    assert caso['segundos_carga'] == 22
    trabajo = caso['trabajos'][0]
    assert trabajo['piezas'] == {'36': {}}
    assert trabajo['material'] == '' and trabajo['color'] == ''
    assert trabajo['etapa_actual']['nombre'] == 'Recepción'
    assert caso['version_ficha'] == 1


def test_queda_auditado_como_alta_rapida(rapida):
    caso = rapida()
    registro = Evento.objects.get(accion='caso_creado', objeto_id=caso['id'])
    assert registro.despues['rapida'] is True


def test_el_horario_es_uno_del_laboratorio(rapida, laboratorio):
    laboratorio.horarios_despacho = [time(10), time(16)]
    laboratorio.save()
    assert rapida(hora_despacho='16:00')['hora_despacho'] == '16:00'
    error = rapida(esperado=400, hora_despacho='13:00')
    assert 'hora_despacho' in error


def test_se_puede_decir_que_no_llega_impresion(rapida):
    assert rapida(llega_impresion=False)['llega_impresion'] is False


def test_sin_pieza_tambien_entra(rapida):
    # Una placa o algo sin pieza: se completa después.
    assert rapida(piezas=[])['trabajos'][0]['piezas'] == {}


def test_una_pieza_que_no_existe_no_entra(rapida):
    assert 'piezas' in rapida(esperado=400, piezas=['19'])


def test_con_varias_clinicas_hay_que_elegir_una_de_las_suyas(rapida, cliente_y_profesional, laboratorio):
    _, profesional = cliente_y_profesional
    otra = Cliente.objects.create(laboratorio=laboratorio, razon_social='Consultorio Centro')
    profesional.clientes.add(otra)
    assert 'cliente' in rapida(esperado=400)
    assert rapida(cliente=str(otra.id))['cliente']['id'] == str(otra.id)
    ajena = Cliente.objects.create(laboratorio=laboratorio, razon_social='Clínica de otro')
    assert 'cliente' in rapida(esperado=400, cliente=str(ajena.id))


def test_un_odontologo_sin_clinica_va_por_el_alta_completa(rapida, cliente_y_profesional):
    _, profesional = cliente_y_profesional
    profesional.clientes.clear()
    assert 'cliente' in rapida(esperado=400)


def test_la_fecha_no_puede_haber_pasado(rapida):
    assert 'fecha_prometida' in rapida(esperado=400, fecha_prometida=str(timezone.localdate() - timedelta(days=1)))


def test_solo_la_carga_quien_puede_crear_casos(
    cliente, entrar, laboratorio, crear_persona, cliente_y_profesional, corona
):
    entrar(crear_persona(laboratorio, 'pedro@lab-a.test', [Rol.PRODUCCION]))
    _, profesional = cliente_y_profesional
    datos = {'profesional': str(profesional.id), 'item': str(corona.id), 'piezas': ['36']}
    assert cliente.post('/api/casos/rapida', datos, format='json').status_code == 403


def test_un_odontologo_de_otro_laboratorio_no_entra(rapida, otro_laboratorio):
    from directorio.models import Profesional

    ajeno = Profesional.objects.create(laboratorio=otro_laboratorio, nombre='Ana', apellido='Paz')
    assert 'profesional' in rapida(esperado=400, profesional=str(ajeno.id))


# --- Completar la ficha ------------------------------------------------------------------


def _completar(cliente, caso, esperado=200, **datos):
    datos.setdefault('trabajos', [{'trabajo': caso['trabajos'][0]['id'], 'material': 'Zirconio', 'color': 'a2'}])
    r = cliente.post(f'/api/casos/{caso["id"]}/completar', datos, format='json')
    assert r.status_code == esperado, r.content
    return r.json()


def test_completar_la_ficha_saca_la_marca_sin_frenar_ni_contar_un_cambio(rapida, cliente):
    caso = rapida()
    listo = _completar(cliente, caso, paciente='jp', observaciones='Cuello de porcelana')
    assert listo['ficha_por_completar'] is False
    assert listo['paciente'] == 'JP'
    assert listo['observaciones'] == 'Cuello de porcelana'
    assert listo['trabajos'][0]['material'] == 'Zirconio'
    assert listo['trabajos'][0]['color'] == 'A2'
    # Completar no es cambiar: no hay versión nueva ni cambio para confirmar.
    assert listo['version_ficha'] == 1
    assert listo['cambio_pendiente'] is None
    foto = RevisionFicha.objects.get(caso_id=caso['id'], version=1).trabajos
    assert foto[0]['color'] == 'A2'
    assert Evento.objects.filter(accion='ficha_completada', objeto_id=caso['id']).exists()


def test_completar_valida_como_el_alta(rapida, cliente):
    caso = rapida()
    t = caso['trabajos'][0]['id']
    assert 'trabajos' in _completar(cliente, caso, 400, trabajos=[{'trabajo': t, 'material': 'Cera'}])
    assert 'trabajos' in _completar(cliente, caso, 400, trabajos=[{'trabajo': t, 'color': 'Z9'}])
    assert 'trabajos' in _completar(cliente, caso, 400, trabajos=[{'trabajo': t, 'soporte': 'implante'}])


def test_no_se_completa_un_trabajo_de_otro_caso(rapida, cliente):
    uno, otro = rapida(), rapida()
    datos = [{'trabajo': otro['trabajos'][0]['id'], 'material': 'Zirconio'}]
    _completar(cliente, uno, 400, trabajos=datos)


def test_una_ficha_completa_se_cambia_con_registrar_cambio(rapida, cliente):
    caso = rapida()
    _completar(cliente, caso)
    error = _completar(cliente, caso, 400)
    assert 'Registrar cambio' in error['detail']


def test_solo_completa_quien_puede_crear_casos(rapida, cliente, entrar, laboratorio, crear_persona):
    caso = rapida()
    entrar(crear_persona(laboratorio, 'pedro@lab-a.test', [Rol.PRODUCCION]))
    _completar(cliente, caso, 403)


def test_el_perfil_del_odontologo_no_cuenta_el_completado_como_cambio(rapida, cliente, cliente_y_profesional):
    caso = rapida()
    _completar(cliente, caso)
    _, profesional = cliente_y_profesional
    p = cliente.get(f'/api/profesionales/{profesional.id}/perfil').json()
    assert p['cambios'] == {'casos': 0, 'total': 0}


def test_el_alta_completa_nace_con_la_ficha_completa(cliente, entrar, recepcion, cliente_y_profesional, corona):
    entrar(recepcion)
    clinica, profesional = cliente_y_profesional
    datos = {
        'cliente': str(clinica.id),
        'profesional': str(profesional.id),
        'trabajos': [{'item': str(corona.id), 'piezas': {'36': {}}, 'material': 'Zirconio'}],
    }
    caso = cliente.post('/api/casos', datos, format='json').json()
    assert caso['ficha_por_completar'] is False
    assert Caso.objects.get(pk=caso['id']).ficha_por_completar is False


def test_mientras_falta_completar_no_se_registran_cambios(rapida, cliente):
    caso = rapida()
    datos = {'trabajo': caso['trabajos'][0]['id'], 'motivo': 'Llamó', 'cambios': {'color': 'A3'}}
    r = cliente.post(f'/api/casos/{caso["id"]}/cambios', datos, format='json')
    assert r.status_code == 400
    assert 'completá la ficha' in r.json()['detail']

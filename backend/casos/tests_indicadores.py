"""
Indicadores para decidir: los números del tablero de gestión. Casos armados a mano, con horas
redondas, para poder hacer la cuenta en un papel. La jornada va de 8 a 18 (10 horas) y la semana
del 2 de noviembre de 2026 no tiene feriados cargados.
"""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from auditoria.models import Evento
from casos.indicadores import Jornada, indicadores
from casos.models import Caso, EtapaTrabajo, RevisionTecnica, Trabajo
from catalogo.models import ItemCatalogo
from cuentas.models import Membresia, Rol
from reclamos.models import Reclamo

pytestmark = pytest.mark.django_db

ZONA = ZoneInfo('America/Argentina/Buenos_Aires')
AHORA = datetime(2026, 11, 13, 18, tzinfo=ZONA)


def cuando(dia, hora=8, minuto=0):
    return datetime(2026, 11, dia, hora, minuto, tzinfo=ZONA)


@pytest.fixture
def taller(catalogo, crear_persona):
    """Dos personas en Producción y una en CAD, que trabajan desde el lunes 2."""
    gente = {
        'pablo': crear_persona(catalogo, 'pablo@lab-a.test', [Rol.PRODUCCION]),
        'ana': crear_persona(catalogo, 'ana@lab-a.test', [Rol.PRODUCCION]),
        'carla': crear_persona(catalogo, 'carla@lab-a.test', [Rol.CAD]),
        'rita': crear_persona(catalogo, 'rita@lab-a.test', [Rol.RECEPCION]),
    }
    Membresia.objects.update(creado=cuando(2))
    return gente


@pytest.fixture
def caso(catalogo, cliente_y_profesional, taller):
    """Crea un caso con su ruta ya recorrida. Cada paso: (nombre, rol, inicio, iniciada, fin, quién)."""
    clinica, profesional = cliente_y_profesional
    numeros = iter(range(1, 1000))

    def hacer(pasos, *, entro, entregado=None, prometida=date(2026, 11, 6), codigo='COR-ZM', **extra):
        c = Caso.objects.create(
            laboratorio=catalogo,
            numero=next(numeros),
            cliente=clinica,
            profesional=profesional,
            fecha_prometida=prometida,
            estado=Caso.Estado.ENTREGADO if entregado else Caso.Estado.ABIERTO,
            creado_por=taller['rita'].usuario,
            **extra,
        )
        item = ItemCatalogo.objects.get(laboratorio=catalogo, codigo=codigo)
        trabajo = Trabajo.objects.create(caso=c, item=item)
        for orden, (nombre, rol, inicio, iniciada, fin, quien, *consultorio) in enumerate(pasos, start=1):
            EtapaTrabajo.objects.create(
                trabajo=trabajo,
                orden=orden,
                nombre=nombre,
                rol=rol,
                en_consultorio=bool(consultorio),
                estado='hecha' if fin else 'en_curso',
                inicio=inicio,
                iniciada_en=iniciada,
                iniciada_por=taller[quien] if iniciada else None,
                fin=fin,
                hecha_por=taller[quien] if fin else None,
            )
        Caso.objects.filter(pk=c.pk).update(creado=entro)
        if entregado:
            evento(c, 'caso_entregado', entregado)
        return c

    return hacer


def evento(caso, accion, momento, despues=None):
    e = Evento.objects.create(
        laboratorio=caso.laboratorio, accion=accion, objeto_tipo='caso', objeto_id=str(caso.pk), despues=despues
    )
    Evento.objects.filter(pk=e.pk).update(cuando=momento)


def partes(datos):
    return {p['parte']: p['horas'] for p in datos['reparto']['partes'] if p['horas']}


def etapa(datos, nombre):
    return next(e for e in datos['etapas'] if e['nombre'] == nombre)


def rol(datos, nombre):
    return next(r for r in datos['roles'] if r['rol'] == nombre)


# --- El eje de horas -------------------------------------------------------------------------------


def test_la_noche_el_fin_de_semana_y_los_feriados_no_cuentan(laboratorio):
    laboratorio.feriados = [date(2026, 11, 9)]
    j = Jornada(laboratorio, cuando(2), AHORA)
    assert j.pos(cuando(3, 9)) - j.pos(cuando(2, 17)) == pytest.approx(2)
    # Del viernes a las 17 al martes a las 9, con el lunes feriado: una hora de cada lado.
    assert j.pos(cuando(10, 9)) - j.pos(cuando(6, 17)) == pytest.approx(2)
    assert j.pos(cuando(7, 12)) == j.pos(cuando(6, 18))


# --- En qué se va el tiempo ------------------------------------------------------------------------


def test_cada_hora_cae_en_un_solo_lugar_y_las_partes_suman_el_total(caso, catalogo):
    c = caso(
        [
            # Espera 2 h en la fila y se trabaja de 10 a 16, pero de 11 a 14 el caso estuvo pausado.
            ('Fresado', 'produccion', cuando(2, 8), cuando(2, 10), cuando(2, 16), 'pablo'),
            ('Prueba', 'recepcion', cuando(2, 16), None, cuando(3, 12), 'rita', True),
            ('Listo para retirar', 'recepcion', cuando(3, 12), None, cuando(3, 17), 'rita'),
        ],
        entro=cuando(2, 8),
        entregado=cuando(3, 17),
    )
    evento(c, 'caso_pausado', cuando(2, 11))
    evento(c, 'caso_reanudado', cuando(2, 14))
    datos = indicadores(catalogo, '30', ahora=AHORA)
    assert partes(datos) == {'trabajo': 3, 'fila': 2, 'odontologo': 6, 'frenado': 3, 'despacho': 5}
    assert datos['reparto']['dias'] == 1.9
    assert datos['titulares']['dias_mediana'] == 1.9
    assert datos['titulares']['trabajando'] == pytest.approx(3 / 19, abs=0.001)


def test_lo_que_se_le_pide_al_odontologo_no_es_trabajo_de_revision(caso, catalogo, cliente_y_profesional):
    c = caso(
        [('Revisión técnica', 'revision', cuando(2, 8), cuando(2, 8), cuando(4, 9), 'rita')],
        entro=cuando(2, 8),
        entregado=cuando(4, 9),
    )
    evento(c, 'revision_tecnica', cuando(2, 9), {'decision': 'pedir'})
    evento(c, 'espera_resuelta', cuando(4, 8))
    datos = indicadores(catalogo, '30', ahora=AHORA)
    assert partes(datos) == {'trabajo': 2, 'odontologo': 19}
    assert datos['odontologos']['filas'] == [
        {
            'id': cliente_y_profesional[1].pk,
            'nombre': 'Julián Gómez',
            'casos': 1,
            'parte': 1.0,
            'dias_mediana': 2.1,
            'a_tiempo': 1.0,
            'con_pedido': 0.0,
            'con_cambio': 0.0,
            'reclamos': 0,
            'espera_horas': 19.0,
        }
    ]


def test_una_etapa_sin_iniciar_queda_sin_detalle_y_no_se_inventa(caso, catalogo):
    caso(
        [('Fresado', 'produccion', cuando(2, 8), None, cuando(2, 12), 'pablo')],
        entro=cuando(2, 8),
        entregado=cuando(2, 12),
    )
    datos = indicadores(catalogo, '30', ahora=AHORA)
    assert partes(datos) == {'sin_detalle': 4}
    assert etapa(datos, 'Fresado')['fila_prom'] is None
    assert datos['trazabilidad']['con_detalle'] == 0


def test_lo_que_se_perdio_por_volver_atras_es_rehacer(caso, catalogo):
    """Al volver a una etapa se borran sus horas: el hueco con la anterior es el trabajo perdido."""
    caso(
        [
            ('Recepción', 'recepcion', cuando(2, 8), cuando(2, 8), cuando(2, 9), 'rita'),
            ('Diseño exocad', 'cad', cuando(2, 15), cuando(2, 15), cuando(2, 17), 'carla'),
        ],
        entro=cuando(2, 8),
        entregado=cuando(2, 17),
    )
    assert partes(indicadores(catalogo, '30', ahora=AHORA)) == {'trabajo': 3, 'rehacer': 6}


# --- La gente --------------------------------------------------------------------------------------


def test_varias_cajas_a_la_vez_no_son_mas_horas_de_trabajo(caso, catalogo):
    for _ in range(3):
        caso(
            [('Sinterizado', 'produccion', cuando(2, 8), cuando(2, 8), cuando(2, 18), 'pablo')],
            entro=cuando(2, 8),
            entregado=cuando(2, 18),
        )
    r = rol(indicadores(catalogo, '30', ahora=AHORA), 'produccion')
    # Dos personas por diez días hábiles de diez horas; Pablo estuvo ocupado uno.
    assert (r['personas'], r['horas_disponibles'], r['horas_trabajadas']) == (2, 200, 10)
    assert r['ocupacion'] == 0.05


def test_lo_que_se_cerro_sin_iniciar_tambien_ocupo_a_alguien(caso, catalogo):
    caso(
        [('Diseño exocad', 'cad', cuando(2, 8), cuando(2, 8), cuando(2, 12), 'carla')],
        entro=cuando(2, 8),
        entregado=cuando(2, 12),
    )
    caso(
        [('Diseño exocad', 'cad', cuando(3, 8), None, cuando(3, 18), 'carla')],
        entro=cuando(3, 8),
        entregado=cuando(3, 18),
    )
    r = rol(indicadores(catalogo, '30', ahora=AHORA), 'cad')
    assert (r['horas_trabajadas'], r['horas_estimadas']) == (8, 4)


def test_un_caso_frenado_no_esta_ni_en_la_fila_ni_en_mano(caso, catalogo):
    paso = [('Fresado', 'produccion', cuando(12, 8), None, None, 'pablo')]
    caso(paso, entro=cuando(12, 8))
    caso(paso, entro=cuando(12, 8), pausado=True, pausa_desde=cuando(12, 9))
    f = etapa(indicadores(catalogo, '30', ahora=AHORA), 'Fresado')
    assert (f['en_fila'], f['en_mano']) == (1, 0)


# --- Comparar y probar ------------------------------------------------------------------------------


def test_no_recomienda_nada(caso, catalogo):
    """El tablero da datos y herramientas; las decisiones son del laboratorio."""
    datos = indicadores(catalogo, '30', ahora=AHORA)
    assert not {'decisiones', 'sugerencias', 'limite'} & set(datos)


def test_un_plazo_se_prueba_con_lo_que_tardaron_los_casos(caso, catalogo):
    for dias in (1, 1, 2, 4):
        caso(
            [('Fresado', 'produccion', cuando(2, 8), cuando(2, 9), cuando(2, 10), 'pablo')],
            entro=cuando(2, 8),
            entregado=cuando(2 + dias, 8),
        )
    datos = indicadores(catalogo, '30', ahora=AHORA)
    # Día 1: salieron dos de cuatro; día 2, tres; día 3, los mismos tres; día 4, todos.
    assert datos['plazos'] == [0.5, 0.75, 0.75, 1.0]
    assert datos['tipos'][0]['plazos'] == datos['plazos']


def test_cada_etapa_se_compara_con_el_periodo_anterior_si_hay_con_que(caso, catalogo):
    ahora = AHORA + timedelta(days=30)
    for i in range(10):
        caso(
            [('Fresado', 'produccion', cuando(2, 8), cuando(2, 10), cuando(2, 11), 'pablo')],
            entro=cuando(2, 8),
            entregado=cuando(3, 8 + i % 5),
        )
    caso(
        [('Fresado', 'produccion', cuando(27, 8), cuando(27, 9), cuando(27, 10), 'pablo')],
        entro=cuando(27, 8),
        entregado=cuando(27, 12),
    )
    e = etapa(indicadores(catalogo, '30', ahora=ahora), 'Fresado')
    assert (e['fila_prom'], e['fila_antes'], e['trabajo_antes']) == (1, 2, 1)
    # Con un solo período no se inventa la comparación.
    assert etapa(indicadores(catalogo, '30', ahora=AHORA), 'Fresado')['fila_antes'] is None


def test_sin_historia_no_se_rompe_ni_muestra_ceros(catalogo):
    datos = indicadores(catalogo, '90', ahora=AHORA)
    assert datos['titulares']['a_tiempo'] is None
    assert datos['titulares']['dias_mediana'] is None
    assert datos['trazabilidad']['ejemplo'] is None
    assert datos['plazos'] == []
    assert datos['previos'] is None


# --- Cortes y problemas ----------------------------------------------------------------------------


def test_el_motivo_del_retraso_es_la_espera_mas_larga(caso, catalogo):
    caso(
        [
            ('Diseño exocad', 'cad', cuando(2, 8), cuando(2, 9), cuando(2, 10), 'carla'),
            ('Fresado', 'produccion', cuando(2, 10), cuando(9, 10), cuando(9, 11), 'pablo'),
        ],
        entro=cuando(2, 8),
        entregado=cuando(9, 11),
    )
    retrasos = indicadores(catalogo, '30', ahora=AHORA)['problemas']['retrasos']
    assert retrasos == {
        'tarde': 1,
        'entregados': 1,
        'causas': [{'parte': 'fila', 'nombre': 'Fila de Fresado', 'casos': 1}],
    }


def test_compara_escaneo_con_impresion_y_filtra_por_tipo(caso, catalogo, taller):
    paso = [('Fresado', 'produccion', cuando(2, 8), cuando(2, 8), cuando(2, 13), 'pablo')]
    corona = caso(paso, entro=cuando(2, 8), entregado=cuando(2, 13), llega_impresion=True)
    caso(paso, entro=cuando(2, 8), entregado=cuando(2, 13), codigo='ACR-PAR')
    RevisionTecnica.objects.create(
        caso=corona, items=[{'texto': 'Antagonista', 'marca': 'falta'}], decision='pedir', por=taller['rita']
    )
    RevisionTecnica.objects.update(creado=cuando(2, 9))
    r = Reclamo.objects.create(laboratorio=catalogo, caso=corona, motivo='Color', registrado_por=taller['rita'])
    Reclamo.objects.filter(pk=r.pk).update(creado=cuando(5))
    datos = indicadores(catalogo, '30', ahora=AHORA)
    assert [t['entregados'] for t in datos['tipos']] == [1, 1]
    impresion = next(e for e in datos['entradas'] if e['como'] == 'impresion')
    assert (impresion['entregados'], impresion['con_pedido'], impresion['con_reclamo']) == (1, 1.0, 1.0)
    assert datos['problemas']['faltantes'] == {'revisados': 1, 'puntos': [{'nombre': 'Antagonista', 'cantidad': 1}]}

    familia = ItemCatalogo.objects.get(laboratorio=catalogo, codigo='ACR-PAR').familia_id
    solo = indicadores(catalogo, '30', familia, ahora=AHORA)
    assert solo['titulares']['entregados'] == 1
    assert solo['problemas']['reclamos']['total'] == 0
    assert solo['problemas']['faltantes']['revisados'] == 0
    # La gente trabaja para todos: la ocupación no cambia con el filtro.
    assert solo['roles'] == datos['roles']


# --- La API ----------------------------------------------------------------------------------------


def test_solo_supervision_ve_los_indicadores(cliente, entrar, laboratorio, crear_persona, recepcion):
    entrar(recepcion)
    assert cliente.get('/api/vistas/indicadores').status_code == 403
    entrar(crear_persona(laboratorio, 'sole@lab-a.test', [Rol.SUPERVISION]))
    assert cliente.get('/api/vistas/indicadores').status_code == 200
    assert cliente.get('/api/vistas/indicadores?periodo=7').status_code == 400


def test_no_se_mezclan_laboratorios(cliente, entrar, catalogo, otro_laboratorio, crear_persona, caso):
    from catalogo.models import Familia

    hoy = datetime.now(ZONA)
    caso([], entro=hoy - timedelta(days=1))
    entrar(crear_persona(catalogo, 'sole@lab-a.test', [Rol.SUPERVISION]))
    assert cliente.get('/api/vistas/indicadores').json()['titulares']['ingresados'] == 1
    entrar(crear_persona(otro_laboratorio, 'olga@lab-b.test', [Rol.SUPERVISION]))
    assert cliente.get('/api/vistas/indicadores').json()['titulares']['ingresados'] == 0
    ajena = Familia.objects.filter(laboratorio=catalogo).first()
    assert cliente.get(f'/api/vistas/indicadores?familia={ajena.pk}').status_code == 404


def test_la_jornada_se_configura_y_abre_antes_de_cerrar(cliente, entrar, admin, laboratorio):
    entrar(admin)
    ruta, horarios = '/api/laboratorio/despacho', {'horarios': ['09:00']}
    r = cliente.put(ruta, {**horarios, 'inicio_de_jornada': '07:30'}, format='json')
    assert r.json()['inicio_de_jornada'] == '07:30'
    assert cliente.put(ruta, {**horarios, 'inicio_de_jornada': '19:00'}, format='json').status_code == 400
    laboratorio.refresh_from_db()
    assert laboratorio.inicio_de_jornada == time(7, 30)

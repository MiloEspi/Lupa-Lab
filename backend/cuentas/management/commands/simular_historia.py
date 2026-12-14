"""
Inventa meses de trabajo de un laboratorio para poder mostrar los indicadores: con los casos de
la demo no hay historia que analizar. Crea un laboratorio aparte ("Laboratorio simulado") y no toca
ningún otro. Nada de lo que genera es real, y el tablero lo avisa en la pantalla.

No escribe los indicadores: simula el taller (cada caja espera a que se libere alguien que sepa
hacer esa etapa, y las máquinas hacen de a una) y guarda las mismas etapas y eventos que deja el uso
diario. Lo que el tablero encuentra sale de ahí.
"""

import heapq
import itertools
import math
import os
import random
from collections import defaultdict
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from archivos.models import VersionEscaneo
from auditoria.models import Evento
from casos.models import (
    CAMPOS_DE_FICHA,
    Caso,
    ConfirmacionLectura,
    ContadorCasos,
    EtapaTrabajo,
    RevisionFicha,
    RevisionTecnica,
    Trabajo,
)
from casos.plazos import es_habil, momento_de_despacho, restar_dias_habiles
from catalogo.models import ItemCatalogo
from catalogo.semilla import cargar_catalogo
from cuentas.models import Laboratorio, Membresia, Rol, Usuario
from directorio.models import Cliente, Profesional
from hilo.models import Mensaje
from reclamos.models import Reclamo

NOMBRE = 'Laboratorio simulado'
DOMINIO = '@simulado.lupalab.local'

#: (mail, nombre, apellido, rol, etapas que sabe hacer; None = todas las de su rol)
EQUIPO = [
    ('rosa', 'Rosa', 'Vega', Rol.RECEPCION, None),
    ('dario', 'Darío', 'Luna', Rol.RECEPCION, None),
    ('irene', 'Irene', 'Sosa', Rol.REVISION, None),
    ('bruno', 'Bruno', 'Paz', Rol.CAD, None),
    ('celia', 'Celia', 'Ríos', Rol.CAD, None),
    ('mateo', 'Mateo', 'Gil', Rol.PRODUCCION, {'Fresado', 'Sinterizado', 'Terminación y pulido'}),
    ('nadia', 'Nadia', 'Roca', Rol.PRODUCCION, {'Fresado', 'Sinterizado', 'Modelos', 'Terminación y pulido'}),
    ('elsa', 'Elsa', 'Mora', Rol.PRODUCCION, {'Maquillaje y glaseado', 'Estratificado cerámico'}),
    ('hugo', 'Hugo', 'Cano', Rol.PRODUCCION, {'Modelos', 'Enfilado', 'Acrilizado', 'Terminación', 'Sinterizado'}),
    ('ines', 'Inés', 'Duarte', Rol.PRODUCCION, {'Enfilado', 'Acrilizado', 'Terminación', 'Modelos'}),
    ('omar', 'Omar', 'Bravo', Rol.CONTROL, None),
]

#: Horas de trabajo típicas de cada etapa.
DURACION = {
    'Recepción': 0.12,
    'Revisión técnica': 0.2,
    'Diseño exocad': 1.0,
    'Fresado': 0.385,
    'Sinterizado': 0.25,
    'Estratificado cerámico': 1.1,
    'Maquillaje y glaseado': 0.47,
    'Terminación y pulido': 0.5,
    'Modelos': 0.45,
    'Enfilado': 0.9,
    'Acrilizado': 0.8,
    'Terminación': 0.5,
    'Control final': 0.15,
    'Control': 0.15,
}
#: Etapas que además necesitan una máquina, y cuántas hay.
MAQUINAS = {'Fresado': 1}

#: Qué se pide: código del catálogo y peso. Coronas sobre todo, con algo de cada familia.
MEZCLA = [
    ('COR-ZM', 40),
    ('COR-DS', 10),
    ('COR-ZE', 8),
    ('COR-PRV', 7),
    ('INC-DS', 8),
    ('INC-ZR', 4),
    ('CAR-MON', 5),
    ('ACR-PAR', 10),
    ('ACR-COM', 5),
    ('PLA-BRU', 3),
]
MOTIVOS = [('Color', 46), ('Ajuste', 30), ('Fractura', 14), ('Otro', 10)]
FALTAS = [
    ('Orden firmada', 30),
    ('Color del muñón', 26),
    ('Antagonista', 18),
    ('Registro de mordida alineado', 14),
    ('Márgenes visibles y nítidos', 12),
]
PROBLEMAS = [('Fresado', 'Se partió la pieza en la fresadora'), ('Maquillaje y glaseado', 'Cambió el tono al hornear')]

#: Nombre, peso de pedidos, manda escaneo, le faltan datos, cambia la ficha, reclama.
ODONTOLOGOS = [
    ('Alicia', 'Ferrer', 16, 0.95, 0.06, 0.04, 0.02),
    ('Jorge', 'Medina', 13, 0.9, 0.1, 0.06, 0.03),
    ('Paula', 'Quiroga', 11, 0.1, 0.42, 0.1, 0.05),
    ('Ramiro', 'Costa', 9, 0.85, 0.12, 0.28, 0.04),
    ('Silvia', 'Ledesma', 8, 0.15, 0.36, 0.08, 0.06),
    ('Andrés', 'Molina', 8, 0.95, 0.08, 0.05, 0.02),
    ('Vera', 'Ibarra', 7, 0.7, 0.14, 0.1, 0.12),
    ('Emilio', 'Toledo', 6, 0.2, 0.3, 0.12, 0.05),
    ('Carmen', 'Rojas', 6, 0.9, 0.05, 0.04, 0.02),
    ('Nicolás', 'Arce', 5, 0.8, 0.1, 0.06, 0.03),
    ('Marta', 'Benítez', 4, 0.1, 0.33, 0.1, 0.05),
    ('Iván', 'Salas', 4, 0.85, 0.07, 0.05, 0.02),
    ('Laura', 'Peralta', 3, 0.75, 0.12, 0.08, 0.04),
]

POSTERIORES = ['14', '15', '16', '17', '24', '25', '26', '27', '34', '35', '36', '37', '44', '45', '46', '47']
ANTERIORES = ['11', '12', '13', '21', '22', '23']
COLORES = [('A1', 14), ('A2', 34), ('A3', 24), ('A3.5', 8), ('B1', 8), ('B2', 5), ('C2', 4), ('BL2', 3)]
#: Lo que escribe el odontólogo en el pedido; la mayoría no aclara nada.
INDICACIONES = [
    'Que no quede alta: el paciente es bruxista.',
    'Contacto proximal bien ajustado.',
    'Copiar la forma de la pieza vecina.',
    'Textura suave, sin caracterizaciones.',
]
DETALLE_RECLAMO = {
    'Color': 'En boca se ve más claro que el diente vecino.',
    'Ajuste': 'Quedó alto en oclusión y hubo que desgastar.',
    'Fractura': 'Se fracturó una cúspide a las pocas semanas.',
    'Otro': 'El paciente pidió cambiar la forma.',
}


def ficha_de(item, azar):
    """Una ficha que tenga sentido para ese trabajo: una carilla va adelante y una parcial repone piezas."""
    tipo = item.codigo.split('-')[0]
    color = azar.choices([c for c, _ in COLORES], [p for _, p in COLORES])[0]
    ficha = {'material': item.materiales[0] if item.materiales else '', 'color': color, 'soporte': ''}
    ficha['observaciones'] = azar.choice(INDICACIONES) if azar.random() < 0.35 else ''
    if tipo == 'PLA':
        return {**ficha, 'piezas': {}, 'color': '', 'observaciones': ''}
    if item.codigo == 'ACR-COM':
        cuadrantes = azar.choice([(1, 2), (3, 4)])
        return {**ficha, 'piezas': {f'{c}{p}': {'toothSelection': 'none'} for c in cuadrantes for p in range(1, 8)}}
    if tipo == 'ACR':
        faltan = sorted(azar.sample(azar.choice([POSTERIORES[:8], POSTERIORES[8:]]), azar.randint(2, 5)))
        return {**ficha, 'piezas': {p: {'toothSelection': 'none'} for p in faltan}}
    restauracion = {'COR': 'crown', 'INC': 'inlay', 'CAR': 'veneer'}.get(tipo, 'crown')
    if tipo == 'CAR':
        piezas = azar.choice([['11'], ['11', '21'], ['11', '21'], ['12', '11', '21', '22']])
    else:
        piezas = [azar.choice(POSTERIORES if tipo == 'INC' or azar.random() < 0.75 else ANTERIORES)]
    datos = {'toothSelection': 'tooth-base', 'toothSubstrate': 'crownprep', 'restorationType': restauracion}
    lupa = {'Zirconio': 'zircon', 'Disilicato': 'emax'}.get(ficha['material'])
    if lupa:
        datos['restorationMaterial'] = lupa
    return {**ficha, 'piezas': {p: dict(datos) for p in piezas}, 'soporte': 'munon'}


def foto_de(trabajo):
    """Como `casos.models.foto_de_trabajos`, sin ir a la base: el trabajo todavía no se guardó."""
    return [{'id': str(trabajo.pk), 'item': trabajo.item.nombre, **{c: getattr(trabajo, c) for c in CAMPOS_DE_FICHA}}]


class Calendario:
    """Pasa de horas de jornada (el eje de la simulación) a fechas, y al revés con los días."""

    def __init__(self, laboratorio, desde, dias):
        self.zona = ZoneInfo(laboratorio.zona_horaria)
        self.apertura = laboratorio.inicio_de_jornada
        self.por_dia = (
            datetime.combine(desde, laboratorio.fin_de_jornada) - datetime.combine(desde, laboratorio.inicio_de_jornada)
        ).total_seconds() / 3600
        feriados = set(laboratorio.feriados)
        self.dias = [d for d in (desde + timedelta(days=i) for i in range(dias + 60)) if es_habil(d, feriados)]

    def fecha(self, hora):
        dia, resto = divmod(hora, self.por_dia)
        apertura = datetime.combine(self.dias[int(dia)], self.apertura, tzinfo=self.zona)
        return apertura + timedelta(hours=resto)

    def hora(self, indice, hora_del_dia):
        base = self.apertura.hour + self.apertura.minute / 60
        return indice * self.por_dia + max(hora_del_dia - base, 0)


class Caja:
    """Un caso en la simulación: su ruta y lo que le fue pasando."""

    def __init__(self, entra, item, doctor, digital, promesa):
        self.entra, self.item, self.doctor, self.digital, self.promesa = entra, item, doctor, digital, promesa
        self.pasos = [
            {'paso': p, 'inicio': None, 'iniciada': None, 'fin': None, 'quien': None, 'mide': True}
            for p in item.plantilla_etapas.pasos.all()
        ]
        self.k = 0
        self.eventos = []
        self.pidio = self.cambio = False
        self.revisiones, self.vuelta, self.entregado = [], None, None

    def etapa_en(self, t):
        """Nombre y posición de la etapa en la que estaba en ese momento (para ubicar un mensaje)."""
        k = max((i for i, p in enumerate(self.pasos) if p['inicio'] is not None and p['inicio'] < t), default=0)
        return self.pasos[k]['paso'].nombre, k


class Command(BaseCommand):
    help = 'Genera historia simulada en un laboratorio aparte, para mostrar los indicadores (solo en desarrollo).'
    #: Lo que cambia otra semilla que parte de esta (ver semilla_presentacion).
    nombre, dominio, equipo = NOMBRE, DOMINIO, EQUIPO
    apellido_admin = 'Administración'

    def add_arguments(self, parser):
        parser.add_argument('--dias', type=int, default=200, help='Días de historia hacia atrás.')
        parser.add_argument('--por-dia', type=float, default=21, help='Casos que entran por día hábil.')
        parser.add_argument('--semilla', type=int, default=7, help='El mismo número repite la misma historia.')

    @transaction.atomic
    def handle(self, *args, dias, por_dia, semilla, **opciones):
        if not settings.DEBUG:
            raise CommandError('Solo en desarrollo (DEBUG activo): son datos inventados.')
        password = os.environ.get('SEMILLA_PASSWORD')
        if not password:
            raise CommandError('Definí SEMILLA_PASSWORD con la contraseña de los usuarios de prueba.')
        if Laboratorio.objects.filter(nombre=self.nombre).exists():
            raise CommandError(f'Esta base ya tiene "{self.nombre}".')
        self.azar = random.Random(semilla)
        self.ahora = timezone.now()
        hoy = timezone.localdate()
        self.desde = hoy - timedelta(days=dias)
        self.laboratorio = Laboratorio.objects.create(nombre=self.nombre, capacidad_diaria=math.ceil(por_dia * 1.2))
        self.calendario = Calendario(self.laboratorio, self.desde, dias)
        cargar_catalogo(self.laboratorio)
        self._personas(password)
        self._odontologos()
        cajas = self._simular(self._pedidos(por_dia, hoy))
        self._guardar(cajas)
        self.stdout.write(
            self.style.SUCCESS(
                f'"{self.nombre}": {len(cajas)} casos en {dias} días. '
                'Entrá con admin@demo.lupalab.local y elegí ese laboratorio.'
            )
        )

    # --- Quiénes -------------------------------------------------------------------------------

    def _personas(self, password):
        alta = datetime.combine(self.desde, time(8), tzinfo=self.calendario.zona)
        self.gente = []
        for mail, nombre, apellido, rol, sabe in self.equipo:
            usuario, _ = Usuario.objects.get_or_create(
                email=mail + self.dominio, defaults={'nombre': nombre, 'apellido': apellido}
            )
            usuario.set_password(password)
            usuario.save()
            membresia = Membresia.objects.create(usuario=usuario, laboratorio=self.laboratorio, roles=[rol.value])
            self.gente.append({'m': membresia, 'rol': rol.value, 'sabe': sabe, 'libre': 0.0})
        admin, creado = Usuario.objects.get_or_create(
            email='admin@demo.lupalab.local', defaults={'nombre': 'Ada', 'apellido': self.apellido_admin}
        )
        if creado:
            admin.set_password(password)
            admin.save()
        self.admin = Membresia.objects.create(
            usuario=admin, laboratorio=self.laboratorio, roles=[Rol.ADMINISTRACION.value, Rol.SUPERVISION.value]
        )
        # Trabajan desde el primer día de la historia, no desde que corrió el comando.
        Membresia.objects.filter(laboratorio=self.laboratorio).update(creado=alta)

    def _odontologos(self):
        self.doctores = []
        for nombre, apellido, peso, digital, falta, cambia, reclama in ODONTOLOGOS:
            cliente = Cliente.objects.create(laboratorio=self.laboratorio, razon_social=f'Consultorio {apellido}')
            p = Profesional.objects.create(laboratorio=self.laboratorio, nombre=nombre, apellido=apellido)
            p.clientes.add(cliente)
            self.doctores.append(
                {
                    'p': p,
                    'c': cliente,
                    'peso': peso,
                    'digital': digital,
                    'falta': falta,
                    'cambia': cambia,
                    'reclama': reclama,
                }
            )

    # --- Lo que entra --------------------------------------------------------------------------

    def _pedidos(self, por_dia, hoy):
        """Entran más los lunes y a media mañana."""
        items = {
            i.codigo: i
            for i in ItemCatalogo.objects.filter(laboratorio=self.laboratorio, codigo__in=[c for c, _ in MEZCLA])
            .select_related('familia')
            .prefetch_related('plantilla_etapas__pasos')
        }
        tipos, pesos = zip(*[(items[c], peso) for c, peso in MEZCLA], strict=True)
        habiles = [d for d in self.calendario.dias if d <= hoy]
        cajas = []
        for indice, dia in enumerate(habiles):
            # La demanda sube de a poco: es lo que hace crecer la fila de quien ya venía justo.
            media = por_dia * (0.88 + 0.16 * indice / len(habiles)) * (1.25 if dia.weekday() == 0 else 0.94)
            for _ in range(max(round(self.azar.gauss(media, media**0.5)), 0)):
                entra = self.calendario.hora(indice, min(max(self.azar.gauss(11, 2), 8.1), 17.5))
                if self.calendario.fecha(entra) >= self.ahora:
                    continue
                doctor = self.azar.choices(self.doctores, [d['peso'] for d in self.doctores])[0]
                item = self.azar.choices(tipos, pesos)[0]
                # Lo que se promete sale del mínimo del catálogo, con lo que se negocia por teléfono.
                promesa = indice + item.dias_minimos + self.azar.choice([0, 0, 1, 1, 2])
                cajas.append(Caja(entra, item, doctor, self.azar.random() < doctor['digital'], promesa))
        return cajas

    # --- El taller -----------------------------------------------------------------------------

    def _simular(self, cajas):
        """Simulación por eventos sobre horas de jornada: cada etapa la toma, por orden de llegada,
        la primera persona libre que sabe hacerla; si lleva máquina, además tiene que haber una libre."""
        self.limite = self._hora_actual()
        orden = itertools.count()
        eventos = [(c.entra, next(orden), 'llega', c) for c in cajas]
        heapq.heapify(eventos)
        filas = defaultdict(list)
        maquinas = {k: [0.0] * n for k, n in MAQUINAS.items()}

        def repartir(t):
            # Se recorre en el orden en que llegaron, sin que una etapa trabada frene a las demás.
            for nombre in sorted(filas, key=lambda n: filas[n][0][0] if filas[n] else math.inf):
                while filas[nombre]:
                    paso = filas[nombre][0][2].pasos[filas[nombre][0][2].k]['paso']
                    libres = [
                        g
                        for g in self.gente
                        if g['rol'] == paso.rol and g['libre'] <= t and (g['sabe'] is None or nombre in g['sabe'])
                    ]
                    maquina = maquinas.get(nombre)
                    libre = None if maquina is None else next((i for i, x in enumerate(maquina) if x <= t), -1)
                    if not libres or libre == -1:
                        break
                    _, _, caja = heapq.heappop(filas[nombre])
                    quien = min(libres, key=lambda g: g['libre'])
                    dura = DURACION.get(nombre, 0.4) * self.azar.lognormvariate(0, 0.35)
                    actual = caja.pasos[caja.k]
                    if actual['iniciada'] is None:
                        actual['iniciada'], actual['quien'] = t, quien['m']
                    quien['libre'] = t + dura
                    if maquina is not None:
                        # La máquina sigue ocupada más que la persona: carga, fresa y se limpia sola.
                        maquina[libre] = t + dura * 1.25
                        heapq.heappush(eventos, (t + dura * 1.25, next(orden), 'libera', None))
                    heapq.heappush(eventos, (t + dura, next(orden), 'termina', caja))

        while eventos:
            t = eventos[0][0]
            if t > self.limite:
                break
            while eventos and eventos[0][0] == t:
                _, _, tipo, caja = heapq.heappop(eventos)
                siguiente = self._mover(tipo, caja, t) if caja is not None else None
                if siguiente is not None:
                    cuando, que = siguiente
                    if que == 'fila':
                        heapq.heappush(filas[caja.pasos[caja.k]['paso'].nombre], (t, next(orden), caja))
                    else:
                        heapq.heappush(eventos, (cuando, next(orden), que, caja))
            repartir(t)
        return cajas

    def _hora_actual(self):
        """Dónde está "ahora" sobre el eje (si está cerrado, el último cierre)."""
        bajo, alto = 0.0, len(self.calendario.dias) * self.calendario.por_dia - 0.01
        for _ in range(50):
            medio = (bajo + alto) / 2
            bajo, alto = (medio, alto) if self.calendario.fecha(medio) <= self.ahora else (bajo, medio)
        return bajo

    def _entrar(self, caja, t):
        """La caja llega a su etapa: a la fila, al consultorio o a esperar el despacho."""
        paso = caja.pasos[caja.k]
        paso['inicio'] = t
        if paso['paso'].en_consultorio:
            return t + self.azar.uniform(12, 45), 'termina'
        if caja.k == len(caja.pasos) - 1 and paso['paso'].rol == Rol.RECEPCION:
            return self._proximo_despacho(t), 'sale'
        return t, 'fila'

    def _proximo_despacho(self, t):
        dia, resto = divmod(t, self.calendario.por_dia)
        hora = next((h for h in (1, 2, 3) if h > resto), None)
        return dia * self.calendario.por_dia + hora if hora else (dia + 1) * self.calendario.por_dia + 1

    def _mover(self, tipo, caja, t):
        if tipo == 'llega':
            return self._entrar(caja, t)
        paso = caja.pasos[caja.k]
        nombre = paso['paso'].nombre
        if tipo == 'llego':
            caja.eventos.append(('espera_resuelta', t, None, None))
            return t, 'fila'
        if tipo == 'leido':
            volver = self.azar.random() < 0.3
            caja.vuelta[2:] = [t, volver]
            caja.eventos.append(('cambio_confirmado', t, {'rehacer': volver}, None))
            if not volver:
                return self._cerrar(caja, t)
            caja.k = next(i for i, p in enumerate(caja.pasos) if p['paso'].rol == Rol.CAD)
            for p in caja.pasos[caja.k :]:
                p.update(inicio=None, iniciada=None, fin=None, quien=None)
            return self._entrar(caja, t)
        if tipo == 'sale':
            paso['fin'], paso['quien'] = t, self.gente[0]['m']
            caja.entregado = t
            return None
        if tipo == 'despacha':
            caja.entregado = t
            return None
        # Termina una etapa.
        if paso['paso'].rol == Rol.REVISION:
            if not caja.pidio and self.azar.random() < caja.doctor['falta'] * (0.8 if caja.digital else 1.3):
                caja.pidio = True
                falta = self.azar.choices([f for f, _ in FALTAS], [w for _, w in FALTAS])[0]
                caja.revisiones.append((t, 'pedir', falta))
                caja.eventos.append(('revision_tecnica', t, {'decision': 'pedir', 'faltan': [falta]}, paso['quien']))
                return t + self.azar.lognormvariate(math.log(11), 0.7), 'llego'
            caja.revisiones.append((t, 'aprobar', None))
            caja.eventos.append(('revision_tecnica', t, {'decision': 'aprobar'}, paso['quien']))
        despues_del_diseno = nombre == 'Fresado'
        if despues_del_diseno and not caja.cambio and self.azar.random() < caja.doctor['cambia']:
            caja.cambio = True
            campo = self.azar.choices(['color', 'observaciones', 'material'], [60, 28, 12])[0]
            caja.vuelta = [t, campo, None, None]
            cambios = [{'campo': campo, 'antes': 'A2', 'despues': 'A3'}]
            caja.eventos.append(('cambio_registrado', t, {'version': 2, 'cambios': cambios}, self.gente[0]['m']))
            return t + self.azar.lognormvariate(math.log(1.2), 0.6), 'leido'
        for etapa, texto in PROBLEMAS:
            if nombre == etapa and self.azar.random() < 0.025:
                caja.eventos.append(('problema_reportado', t, {'etapa': etapa, 'texto': texto}, paso['quien']))
        return self._cerrar(caja, t)

    def _cerrar(self, caja, t):
        paso = caja.pasos[caja.k]
        paso['fin'] = t
        # Al principio muchos se olvidan de tocar "Iniciar"; con los meses se hace costumbre.
        avance = t / self.limite
        paso['mide'] = self.azar.random() < 0.62 + 0.34 * avance
        siguiente = caja.pasos[caja.k + 1]['paso'].nombre if caja.k + 1 < len(caja.pasos) else None
        caja.eventos.append(
            ('etapa_terminada', t, {'etapa': paso['paso'].nombre, 'siguiente': siguiente}, paso['quien'])
        )
        if siguiente is None:
            return self._proximo_despacho(t), 'despacha'
        caja.k += 1
        return self._entrar(caja, t)

    # --- A la base -----------------------------------------------------------------------------

    def _guardar(self, cajas):
        fecha = self.calendario.fecha
        casos, trabajos, etapas, eventos, escaneos, revisiones = [], [], [], [], [], []
        fichas, lecturas, reclamos, mensajes, creados = [], [], [], [], {}
        cajas.sort(key=lambda c: c.entra)
        usuario = self.admin.usuario

        def evento(accion, cuando, caso, despues=None, quien=None):
            e = Evento(
                laboratorio=self.laboratorio,
                usuario=(quien or self.gente[0]['m']).usuario,
                nombre_usuario=(quien or self.gente[0]['m']).usuario.nombre_visible,
                accion=accion,
                objeto_tipo='caso',
                objeto_id=str(caso.pk),
                despues=despues,
            )
            eventos.append((e, cuando))

        def con_fecha(lista, objeto, cuando):
            creados[objeto.pk] = cuando
            lista.append(objeto)

        def mensaje(caja, caso, t, texto, *, etapa=None, **extra):
            nombre, posicion = etapa or caja.etapa_en(t)
            extra.setdefault('tipo', Mensaje.Tipo.SISTEMA)
            m = Mensaje(caso=caso, texto=texto, etapa=nombre, etapa_orden=posicion, **extra)
            con_fecha(mensajes, m, fecha(t))

        for numero, caja in enumerate(cajas, start=1):
            entro = fecha(caja.entra)
            prometida = self.calendario.dias[caja.promesa]
            caso = Caso(
                laboratorio=self.laboratorio,
                numero=numero,
                cliente=caja.doctor['c'],
                profesional=caja.doctor['p'],
                paciente=f'{self.azar.choice("ABCDEFGHJLMNPRS")}{self.azar.choice("ABCDEFGHJLMNPRS")}',
                fecha_ingreso=entro.date(),
                fecha_prometida=prometida,
                hora_despacho=time(11),
                estado=Caso.Estado.ENTREGADO if caja.entregado else Caso.Estado.ABIERTO,
                creado_por=usuario,
                llega_impresion=not caja.digital,
                segundos_carga=self.azar.randint(70, 240),
                version_ficha=2 if caja.cambio else 1,
            )
            con_fecha(casos, caso, entro)
            evento('caso_creado', entro, caso, {'numero': numero, 'trabajos': 1})
            trabajo = Trabajo(caso=caso, item=caja.item, **ficha_de(caja.item, self.azar))
            trabajos.append(trabajo)
            ficha = RevisionFicha(caso=caso, version=1, trabajos=foto_de(trabajo), creada_por=usuario)
            con_fecha(fichas, ficha, entro)
            cambios = self._cambio(caja, trabajo) if caja.vuelta else []
            self._etapas_de(caja, caso, trabajo, etapas)
            if caja.digital:
                escaneos.append(
                    VersionEscaneo(caso=caso, numero=1, origen=VersionEscaneo.Origen.INICIAL, creada_por=usuario)
                )
            for t, decision, falta in caja.revisiones:
                puntos = [f for f, _ in FALTAS]
                r = RevisionTecnica(
                    caso=caso,
                    items=[{'texto': p, 'marca': 'falta' if p == falta else 'ok'} for p in puntos],
                    decision=decision,
                    mensaje=f'Nos falta: {falta}' if falta else '',
                    por=self.gente[2]['m'],
                )
                con_fecha(revisiones, r, fecha(t))
                if falta:
                    texto = (
                        f'Hola {caja.doctor["p"].nombre}, para el trabajo de {caso.paciente} nos falta: '
                        f'{falta.lower()}. ¿Nos lo podés mandar? El caso queda en espera hasta que llegue.'
                    )
                    nota = 'Pedido por WhatsApp desde la revisión técnica'
                    tipo = Mensaje.Tipo.ODONTOLOGO
                    mensaje(caja, caso, t, texto, autor=self.gente[2]['m'], tipo=tipo, nota=nota)
                else:
                    mensaje(caja, caso, t, 'Revisión técnica: aprobado.')
            for accion, t, despues, quien in caja.eventos:
                if accion == 'cambio_registrado':
                    despues = {**despues, 'cambios': cambios}
                elif accion == 'espera_resuelta':
                    recibio = self.gente[0]['m'].usuario.nombre_visible
                    mensaje(caja, caso, t, f'Llegó lo que se le pidió al odontólogo (lo marcó {recibio}).')
                elif accion == 'problema_reportado':
                    nota, tipo = 'Problema en producción', Mensaje.Tipo.EQUIPO
                    mensaje(caja, caso, t, despues['texto'], autor=quien, tipo=tipo, nota=nota)
                evento(accion, fecha(t), caso, despues, quien)
            abiertos = {a for a, _, _, _ in caja.eventos}
            pedidos = sum(1 for a, _, d, _ in caja.eventos if a == 'revision_tecnica' and d['decision'] == 'pedir')
            if pedidos and 'espera_resuelta' not in abiertos:
                caso.en_espera, caso.espera_desde = True, fecha(caja.revisiones[-1][0])
            if caja.vuelta:
                t, _, leido, volver = caja.vuelta
                ficha = RevisionFicha(
                    caso=caso,
                    version=2,
                    trabajos=foto_de(trabajo),
                    cambios=cambios,
                    motivo='Lo pidió por teléfono',
                    creada_por=usuario,
                )
                con_fecha(fichas, ficha, fecha(t))
                c = cambios[0]
                detalle = f'{c["campo"]} {c["antes"] or "—"} a {c["despues"]}'
                texto = f'Cambio registrado: {detalle}. Motivo: {ficha.motivo}'
                nota = f'Lo registró {self.gente[0]["m"].usuario.nombre_visible}'
                # Al rehacer, las etapas se vuelven a fechar: el cambio siempre llegó en el fresado.
                k = next(i for i, p in enumerate(caja.pasos) if p['paso'].nombre == 'Fresado')
                mensaje(caja, caso, t, texto, etapa=('Fresado', k), version_ficha=2, nota=nota)
                if leido is None:
                    caso.cambio_pendiente = ficha
                else:
                    c = ConfirmacionLectura(revision=ficha, membresia=self.gente[5]['m'], rehacer=bool(volver))
                    con_fecha(lecturas, c, fecha(leido))
            if caja.entregado:
                evento('caso_entregado', fecha(caja.entregado), caso)
                vuelve = caja.entregado + self.azar.uniform(20, 90)
                if self.azar.random() < caja.doctor['reclama'] and vuelve < self.limite:
                    motivo = self.azar.choices([m for m, _ in MOTIVOS], [w for _, w in MOTIVOS])[0]
                    r = Reclamo(
                        laboratorio=self.laboratorio,
                        caso=caso,
                        motivo=motivo,
                        detalle=DETALLE_RECLAMO[motivo],
                        registrado_por=self.gente[0]['m'],
                    )
                    con_fecha(reclamos, r, fecha(vuelve))

        pendientes = {c.pk: c.cambio_pendiente for c in casos if c.cambio_pendiente_id}
        for c in casos:
            c.cambio_pendiente = None
        for lista in (casos, trabajos, etapas, escaneos, revisiones, fichas, lecturas, reclamos, mensajes):
            if lista:
                type(lista[0]).objects.bulk_create(lista, batch_size=2000)
        Evento.objects.bulk_create([e for e, _ in eventos], batch_size=2000)
        # `auto_now_add` pone la hora de ahora: las fechas de la historia se escriben después.
        for e, cuando in eventos:
            e.cuando = cuando
        Evento.objects.bulk_update([e for e, _ in eventos], ['cuando'], batch_size=2000)
        for lista in (casos, revisiones, fichas, lecturas, reclamos, mensajes):
            for o in lista:
                o.creado = creados[o.pk]
            if lista:
                type(lista[0]).objects.bulk_update(lista, ['creado'], batch_size=2000)
        ultimos = {}
        for e, cuando in eventos:
            ultimos[e.objeto_id] = max(cuando, ultimos.get(e.objeto_id, cuando))
        for c in casos:
            c.actualizado, c.cambio_pendiente = ultimos[str(c.pk)], pendientes.get(c.pk)
        Caso.objects.bulk_update(casos, ['actualizado', 'cambio_pendiente'], batch_size=2000)
        ContadorCasos.objects.create(laboratorio=self.laboratorio, ultimo=len(casos))
        Evento.objects.create(
            laboratorio=self.laboratorio,
            accion='historia_simulada',
            despues={'casos': len(casos), 'desde': str(self.desde)},
        )

    def _cambio(self, caja, trabajo):
        """Deja el trabajo como lo pidió el odontólogo y devuelve qué cambió, con los datos de esa ficha."""
        campo = caja.vuelta[1]
        if campo == 'color':
            nuevo = {'A1': 'BL2', 'A2': 'A3', 'A3': 'A2', 'A3.5': 'A3', 'B1': 'A1'}.get(trabajo.color, 'A2')
        elif campo == 'material':
            nuevo = 'Disilicato HT' if trabajo.material == 'Disilicato' else f'{trabajo.material} multicapa'
        else:
            nuevo = 'Contacto proximal más firme en mesial'
        antes = getattr(trabajo, campo)
        setattr(trabajo, campo, nuevo)
        return [{'trabajo': str(trabajo.pk), 'campo': campo, 'antes': antes, 'despues': nuevo}]

    def _etapas_de(self, caja, caso, trabajo, etapas):
        fecha, Estado = self.calendario.fecha, EtapaTrabajo.Estado
        # Los vencimientos, con la misma cuenta que `plazos.calcular_vencimientos`.
        vence, vencimientos = momento_de_despacho(caso), []
        for p in reversed(caja.pasos):
            vencimientos.append(vence)
            vence = restar_dias_habiles(vence, p['paso'].dias)
        for p, vence in zip(caja.pasos, reversed(vencimientos), strict=True):
            hecha, llego = p['fin'] is not None, p['inicio'] is not None
            mide = p['iniciada'] is not None and (p['mide'] or not hecha)
            etapas.append(
                EtapaTrabajo(
                    trabajo=trabajo,
                    orden=p['paso'].orden,
                    nombre=p['paso'].nombre,
                    rol=p['paso'].rol,
                    en_consultorio=p['paso'].en_consultorio,
                    dias=p['paso'].dias,
                    estado=Estado.HECHA if hecha else Estado.EN_CURSO if llego else Estado.PENDIENTE,
                    inicio=fecha(p['inicio']) if llego else None,
                    iniciada_en=fecha(p['iniciada']) if mide else None,
                    iniciada_por=p['quien'] if mide else None,
                    fin=fecha(p['fin']) if hecha else None,
                    hecha_por=(p['quien'] or self.gente[0]['m']) if hecha else None,
                    vence=vence,
                )
            )

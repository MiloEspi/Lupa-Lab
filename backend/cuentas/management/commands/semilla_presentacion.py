"""
El laboratorio para mostrar la app en una reunión: meses de historia para el tablero y, además,
un día de trabajo en marcha (cajas tomadas con su hora, urgentes, pausas, cambios sin leer,
pizarrón, menciones y escaneos 3D). Todo inventado.

La historia sale de `simular_historia`. Lo del día se hace con los mismos servicios que usa la app,
así respeta sus reglas. Las fechas se cuentan desde hoy: hay que correrla el día de la reunión. Si ya
había una presentación cargada la reemplaza entera, y no toca ningún otro laboratorio.
"""

import hashlib
import os
import random
import shutil
from contextlib import contextmanager
from datetime import time, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from django.conf import settings
from django.core.management.base import CommandError
from django.db import transaction
from django.utils import timezone

from archivos.models import Archivo, NotaEscaneo, VersionEscaneo
from auditoria.models import Evento
from avisos.models import Aviso
from avisos.servicios import avisar_menciones
from casos import plan, rapida, servicios
from casos.models import Caso, ConfirmacionLectura, ContadorCasos, EtapaTrabajo, RevisionFicha, RevisionTecnica
from casos.plazos import es_habil
from catalogo.models import Familia, ItemCatalogo, PlantillaChecklist, PlantillaEtapas
from cuentas.models import Laboratorio, Membresia, Rol
from directorio.models import Cliente, Profesional
from hilo.models import Mensaje
from hilo.servicios import etapa_del_caso
from pizarron import servicios as pizarron
from pizarron.models import NotaDelDia
from reclamos.models import Reclamo

from . import simular_historia
from .claves_demo import DOMINIO_DEMO

NOMBRE = 'Laboratorio de muestra'
#: La marca que deja esta semilla en la auditoría: solo se reemplaza un laboratorio que la tenga.
MARCA = 'presentacion_cargada'
MODELOS_3D = Path(settings.BASE_DIR).parent / 'frontend' / 'public' / 'ejemplos'

#: Los mails de la demo de siempre (`recepcion@`, `cad@`…) para entrar como cada rol.
MAILS = {'rosa': 'recepcion', 'irene': 'revision', 'bruno': 'cad', 'mateo': 'produccion', 'omar': 'control'}

CLINICAS = ['Clínica Dental del Parque', 'Centro Odontológico Avenida']
CALLES = ['Calle 7', 'Calle 12', 'Av. 44', 'Diagonal 74', 'Calle 50', 'Av. 13']

URGENTES = [
    ('Viaja el viernes y lo necesita colocado antes', True),
    ('Se le salió el provisorio', True),
    ('Tiene un evento familiar', False),
]
PAUSAS = ['El paciente reprogramó el turno', 'El odontólogo quiere revisar el color en persona']
#: (entre quiénes, qué se dijeron): `@` es a quién se etiqueta.
CHARLAS = [
    (
        'cad',
        'admin',
        'El espacio oclusal es justo, queda en 0,8 mm. ¿Seguimos o le avisamos al doctor?',
        'Seguí así, ya lo hablé con él.',
    ),
    (
        'produccion',
        'cad',
        'El margen en distal me queda fino para fresar. ¿Lo podés engrosar un poco?',
        'Listo, lo subí 0,1 mm.',
    ),
    ('recepcion', 'admin', 'Llamó el consultorio: preguntan si puede salir un día antes.', None),
    (
        'revision',
        'recepcion',
        'La mordida llegó, pero sin la orden firmada. ¿La pedís?',
        'Ya se la pedí, me la manda hoy.',
    ),
    ('control', 'admin', 'El contacto mesial quedó un poco flojo. ¿Lo mando así o vuelve a glaseado?', None),
    (
        'produccion',
        'control',
        'Esta sale al mediodía, te la dejo en la bandeja de la derecha.',
        'Perfecto, la miro apenas llegue.',
    ),
    ('cad', 'produccion', 'Diseño listo. Usá el disco A2, el A3 está por terminarse.', None),
    ('admin', 'recepcion', 'Este odontólogo prefiere que le avisen cuando sale el cadete.', 'Anotado.'),
]
DEL_ODONTOLOGO = [
    ('Te mando el escaneo. El paciente es bruxista, que no quede alta.', 'Recibido, lo dejo anotado para diseño.'),
    ('¿Me confirmás si llega para el día que hablamos?', 'Sí, viene en fecha.'),
    ('Prefiero el contacto bien ajustado, le molesta el hilo dental.', 'Perfecto, se lo paso al equipo.'),
]
#: Lo que entró recién: trabajo, pieza, material, color, y si ya pasó a Revisión técnica.
RECIEN_LLEGADOS = [
    ('COR-ZM', ['36'], 'Zirconio', 'A2', True),
    ('COR-DS', ['21'], 'Disilicato', 'A1', True),
    ('INC-DS', ['46'], 'Disilicato', 'A3', True),
    ('CAR-MON', ['11', '21'], 'Disilicato', 'BL2', True),
    ('COR-ZM', ['16'], 'Zirconio', 'A3', False),
]
#: Cuántos casos muestran la corona diseñada sobre el escaneo.
CON_CORONA = 4
NOTAS_3D = [
    ((-6.9, -10.47, 0.46), [-0.07, 0.25, 0.97], 'Margen distal poco nítido: mirarlo antes de diseñar.'),
    ((-4.9, -12.07, 0.51), [-0.19, -0.41, 0.89], 'Acá la línea de terminación se lee bien.'),
]
#: (hora, tipo, texto, para quién: un rol, o una persona por su mail)
PIZARRON = [
    (time(9, 0), 'retiro', 'El cadete pasa por la caja de impresiones', 'recepcion'),
    (time(10, 30), 'visita', 'Viene a elegir color con el paciente', 'produccion'),
    (time(12, 0), 'llamada', 'Llamar para confirmar el color de la carilla', 'recepcion'),
    (time(15, 0), 'consulta', 'Consulta por un caso sobre implantes', 'cad'),
    (time(16, 30), 'visita', 'El técnico revisa la fresadora', 'mateo'),
    (None, 'otro', 'Pedir discos de zirconio A2 y A3', 'admin'),
]


@contextmanager
def a_las(momento):
    """Lo que pase adentro queda con esa hora: no todo puede haber pasado en el minuto de la carga."""
    with mock.patch.object(timezone, 'now', return_value=momento):
        yield


class Command(simular_historia.Command):
    help = 'Carga (o rehace) el laboratorio para mostrar la app: historia, tablero y un día en marcha.'
    dominio = DOMINIO_DEMO
    apellido_admin = 'Ferreyra'
    equipo = [(MAILS.get(mail, mail), *resto) for mail, *resto in simular_historia.EQUIPO]

    def add_arguments(self, parser):
        super().add_arguments(parser)
        parser.add_argument('--nombre', default=NOMBRE, help='Cómo se llama el laboratorio en la pantalla.')

    @transaction.atomic
    def handle(self, *args, nombre, semilla, **opciones):
        if not settings.DEBUG:
            raise CommandError('Solo en desarrollo (DEBUG activo): son datos inventados.')
        if settings.ARCHIVOS_BACKEND != 'local':
            raise CommandError('Los escaneos de muestra van a la carpeta local, no a la nube.')
        if not os.environ.get('SEMILLA_PASSWORD'):
            raise CommandError('Definí SEMILLA_PASSWORD con la contraseña de los usuarios de prueba.')
        self.nombre = nombre.strip() or NOMBRE
        anteriores = self._borrar_anteriores()
        super().handle(*args, semilla=semilla, **opciones)
        # Aparte del azar de la historia: sumar algo al día no cambia los meses anteriores.
        self.azar = random.Random(semilla + 1)
        self.por_mail = {g['m'].usuario.email.split('@')[0]: g['m'] for g in self.gente}
        self.por_mail['admin'] = self.admin
        self._directorio()
        self._dia_en_marcha()
        self._escaneos()
        self._charlas()
        self._pizarron()
        Evento.objects.create(laboratorio=self.laboratorio, accion=MARCA)
        # Los archivos no se deshacen con la transacción: los viejos se sacan cuando ya quedó guardada.
        transaction.on_commit(lambda: self._borrar_carpetas(anteriores))
        self.stdout.write(self.style.SUCCESS(f'Presentación lista en "{self.nombre}". Entrá con admin{DOMINIO_DEMO}.'))
        # Los números cambian con el día: se dicen acá para saber cuál abrir.
        self.stdout.write(f'Con el diseño 3D puesto: {", ".join(c.codigo for c in self.con_diseno) or "ninguno"}.')

    # --- Rehacer -------------------------------------------------------------------------------

    def _borrar_anteriores(self):
        ids = list(Evento.objects.filter(accion=MARCA).values_list('laboratorio_id', flat=True))
        for lab in Laboratorio.objects.filter(pk__in=ids):
            # En este orden porque casi todo se protege entre sí (nada de esto se borra en el uso real).
            Aviso.objects.filter(laboratorio=lab).delete()
            NotaDelDia.objects.filter(laboratorio=lab).delete()
            Reclamo.objects.filter(laboratorio=lab).delete()
            Mensaje.objects.filter(caso__laboratorio=lab).delete()
            NotaEscaneo.objects.filter(version__caso__laboratorio=lab).delete()
            Archivo.objects.filter(laboratorio=lab).delete()
            VersionEscaneo.objects.filter(caso__laboratorio=lab).delete()
            RevisionTecnica.objects.filter(caso__laboratorio=lab).delete()
            ConfirmacionLectura.objects.filter(revision__caso__laboratorio=lab).delete()
            Caso.objects.filter(laboratorio=lab).update(cambio_pendiente=None)
            RevisionFicha.objects.filter(caso__laboratorio=lab).delete()
            for modelo in (Caso, Profesional, Cliente, ItemCatalogo, PlantillaEtapas, PlantillaChecklist, Familia):
                modelo.objects.filter(laboratorio=lab).delete()
            for modelo in (Evento, ContadorCasos, Membresia):
                modelo.objects.filter(laboratorio=lab).delete()
            lab.delete()
        return ids

    @staticmethod
    def _borrar_carpetas(ids):
        for pk in ids:
            shutil.rmtree(Path(settings.ARCHIVOS_DIR) / str(pk), ignore_errors=True)

    # --- Quién pide ----------------------------------------------------------------------------

    def _directorio(self):
        """Datos de contacto que no son de nadie: la característica 000 no existe y el WhatsApp queda
        vacío, para que en medio de una reunión no se le escriba a un desconocido."""
        clinicas = [Cliente.objects.create(laboratorio=self.laboratorio, razon_social=c) for c in CLINICAS]
        for i, d in enumerate(self.doctores):
            p, c = d['p'], d['c']
            p.matricula, p.telefono = f'MP {4100 + i * 37}', f'221 000-{100 + i:04d}'
            p.email = f'consultorio{i + 1}@ejemplo.invalid'
            p.clientes.add(clinicas[i % 2]) if i % 3 == 0 else None
            c.telefono, c.email = p.telefono, p.email
            c.direccion = f'{self.azar.choice(CALLES)} N.º {self.azar.randint(200, 1500)}, La Plata'
            c.save()
        S = Profesional.Prioridad
        notas = {
            0: (S.ALTA, 'Pide mucho y manda todo completo', 'Prefiere los contactos bien ajustados.'),
            3: (S.NORMAL, '', 'Suele cambiar el color después de mandar el pedido: confirmarlo antes de fresar.'),
            5: (S.ALTA, 'Trabaja con turnos muy seguidos', ''),
            6: (S.BAJA, 'Acordó plazos más largos', 'Pide ver una foto antes del despacho.'),
        }
        for i, (prioridad, motivo, nota) in notas.items():
            p = self.doctores[i]['p']
            p.prioridad, p.prioridad_motivo, p.nota_interna = prioridad, motivo, nota
            if motivo:
                p.prioridad_por, p.prioridad_desde = self.admin, self.ahora - timedelta(days=40)
            if nota:
                p.nota_interna_por, p.nota_interna_en = self.admin, self.ahora - timedelta(days=25)
        for d in self.doctores:
            d['p'].save()

    # --- El día --------------------------------------------------------------------------------

    def _como(self, quien):
        """El pedido mínimo que necesitan los servicios: quién es."""
        return SimpleNamespace(user=quien.usuario, membresia=quien, META={})

    def _hace(self, minimo, maximo):
        return self.ahora - timedelta(minutes=self.azar.randint(minimo, maximo))

    def _en_horas(self, horas):
        """Esa cantidad de horas de jornada desde ahora, a la media hora: nadie dice "a las 14:07"."""
        t = self.calendario.fecha(self.limite + horas)
        falta = -(t.minute * 60 + t.second + t.microsecond / 1e6) % 1800
        return max(t + timedelta(seconds=falta), self.ahora + timedelta(minutes=30))

    def _en_curso(self, *nombres):
        """Las etapas en curso de casos que nada frena, en un orden al azar."""
        etapas = EtapaTrabajo.objects.filter(
            trabajo__caso__laboratorio=self.laboratorio,
            trabajo__caso__estado=Caso.Estado.ABIERTO,
            trabajo__caso__en_espera=False,
            trabajo__caso__pausado=False,
            trabajo__caso__cambio_pendiente=None,
            estado=EtapaTrabajo.Estado.EN_CURSO,
            en_consultorio=False,
        ).select_related('trabajo__caso__laboratorio', 'trabajo__item', 'iniciada_por__usuario')
        if nombres:
            etapas = etapas.filter(nombre__in=nombres)
        etapas = list(etapas.order_by('trabajo__caso__numero'))
        self.azar.shuffle(etapas)
        return etapas

    def _dia_en_marcha(self):
        self._recien_llegados()
        self._molares_de_muestra()
        self._horarios()
        self._tomar_etapas()
        taller = [e for e in self._en_curso() if e.rol in (Rol.CAD, Rol.PRODUCCION)]
        recepcion = self._como(self.por_mail['recepcion'])
        for etapa, (motivo, recargo) in zip(taller, URGENTES, strict=False):
            with a_las(self._hace(20, 150)):
                servicios.marcar_urgente(recepcion, etapa.trabajo.caso, motivo, recargo)
        sin_urgentes = taller[len(URGENTES) :]
        for etapa, motivo in zip(sin_urgentes, PAUSAS, strict=False):
            with a_las(self._hace(60, 300)):
                servicios.pausar(recepcion, etapa.trabajo.caso, motivo)
        con_color = [
            e.trabajo for e in sin_urgentes[len(PAUSAS) :] if e.trabajo.color and e.trabajo.item.codigo[:3] != 'ACR'
        ]
        for trabajo in con_color[:2]:
            nuevo = 'A2' if trabajo.color != 'A2' else 'A3'
            with a_las(self._hace(10, 90)):
                servicios.registrar_cambio(recepcion, trabajo.caso, trabajo, {'color': nuevo}, 'Lo pidió por WhatsApp')

    def _recien_llegados(self):
        """En la simulación Recepción y Revisión van al día: sin esto, sus bandejas se verían vacías."""
        recepcion = self._como(self.por_mail['recepcion'])
        habiles = [d for d in self.calendario.dias if d > timezone.localdate(self.ahora)]
        items = {
            i.codigo: i for i in ItemCatalogo.objects.filter(laboratorio=self.laboratorio).select_related('familia')
        }
        restauracion = {'COR': 'crown', 'INC': 'inlay', 'CAR': 'veneer'}
        for i, (codigo, piezas, material, color, a_revision) in enumerate(RECIEN_LLEGADOS):
            item, doctor = items[codigo], self.doctores[i]
            datos = {
                'toothSelection': 'tooth-base',
                'toothSubstrate': 'crownprep',
                'restorationType': restauracion[codigo[:3]],
                'restorationMaterial': 'zircon' if material == 'Zirconio' else 'emax',
            }
            trabajo = {
                'item': item,
                'piezas': {p: datos for p in piezas},
                'material': material,
                'color': color,
                'soporte': 'munon',
            }
            with a_las(self._hace(10, 100)):
                caso = servicios.crear_caso(
                    recepcion,
                    trabajos=[trabajo],
                    pasar_a_revision=a_revision,
                    cliente=doctor['c'],
                    profesional=doctor['p'],
                    paciente=self.azar.choice(['M. R.', 'L. P.', 'S. G.', 'F. D.', 'C. B.']),
                    fecha_prometida=habiles[item.dias_minimos],
                    segundos_carga=self.azar.randint(70, 240),
                )
                VersionEscaneo.objects.create(
                    caso=caso, numero=1, origen=VersionEscaneo.Origen.INICIAL, creada_por=recepcion.user
                )
        # Un alta rápida: entró con lo mínimo y Recepción la completa cuando llega la impresión.
        with a_las(self._hace(10, 60)):
            rapida.alta_rapida(
                recepcion,
                profesional=self.doctores[2]['p'],
                cliente=self.doctores[2]['c'],
                item=items['COR-ZM'],
                piezas=['26'],
                fecha_prometida=habiles[4],
            )

    def _molares_de_muestra(self):
        """El único diseño 3D de muestra es la corona de la 36. Para que haya casos que abrir con el
        diseño puesto, algunas coronas que ya pasaron por CAD son de esa pieza."""
        coronas = [
            e.trabajo
            for e in self._en_curso()
            if e.trabajo.item.codigo.startswith('COR')
            and e.trabajo.caso.versiones.exists()
            and e.trabajo.etapas.filter(nombre='Diseño exocad', estado=EtapaTrabajo.Estado.HECHA).exists()
        ]
        for trabajo in coronas[:CON_CORONA]:
            datos = next(iter(trabajo.piezas.values()))
            trabajo.piezas = {'36': datos}
            trabajo.save(update_fields=['piezas'])
            for ficha in trabajo.caso.fichas.all():
                ficha.trabajos = [{**t, 'piezas': trabajo.piezas} for t in ficha.trabajos]
                ficha.save(update_fields=['trabajos'])

    def _horarios(self):
        """La historia sale toda a las 11; lo que falta entregar se reparte entre los tres horarios."""
        abiertos = Caso.objects.filter(laboratorio=self.laboratorio, estado=Caso.Estado.ABIERTO)
        for caso in abiertos.select_related('laboratorio').order_by('numero'):
            caso.hora_despacho = self.azar.choice(self.laboratorio.horarios_despacho)
            caso.save(update_fields=['hora_despacho'])
            servicios.calcular_vencimientos(caso)

    def _tomar_etapas(self):
        """Lo empezado ya tiene dueño y hora; de lo que espera, una parte la tomó alguien y el resto
        queda libre, que es lo que se ve en "para tomar"."""
        ventana = plan.ventana(self.laboratorio, self.ahora)
        turno = {g['m'].pk: 0.0 for g in self.gente}
        tomadas = []
        for etapa in sorted(self._en_curso(), key=lambda e: e.iniciada_en is None):
            if etapa.iniciada_por_id is None and self.azar.random() < 0.5:
                continue
            saben = [
                g['m'] for g in self.gente if g['rol'] == etapa.rol and (g['sabe'] is None or etapa.nombre in g['sabe'])
            ]
            quien = etapa.iniciada_por or (min(saben, key=lambda m: turno[m.pk]) if saben else None)
            if quien is None:
                continue
            # Cada uno promete lo suyo en fila, una cosa después de la otra.
            turno[quien.pk] += self.azar.choice([0.5, 1, 1, 1.5])
            para = self._en_horas(turno[quien.pk])
            if para > ventana:
                continue
            with a_las(self._hace(5, 180)):
                plan.tomar(self._como(quien), etapa, para=para)
            tomadas.append((etapa, quien))
        for etapa, quien in [t for t in tomadas if t[0].rol == Rol.PRODUCCION][:2]:
            otro = next(g['m'] for g in self.gente if g['rol'] == Rol.PRODUCCION and g['m'].pk != quien.pk)
            plan.sumar_colaborador(self._como(quien), etapa, otro)

    # --- Escaneos ------------------------------------------------------------------------------

    def _escaneos(self):
        """Las arcadas en todo caso digital abierto, y la corona diseñada donde CAD ya terminó."""
        modelos = {
            n: (MODELOS_3D / n).read_bytes() for n in ('arcada-inferior.ply', 'arcada-superior.ply', 'corona.ply')
        }
        huellas = {n: hashlib.sha256(b).hexdigest() for n, b in modelos.items()}

        def subir(version, nombre, tipo, categoria, quien, etapa):
            archivo = Archivo(
                laboratorio=self.laboratorio,
                caso=version.caso,
                tipo=tipo,
                nombre=nombre,
                formato='ply',
                tamano=len(modelos[nombre]),
                sha256=huellas[nombre],
                estado=Archivo.Estado.LISTO,
                subido_por=quien.usuario,
                categoria=categoria,
                etapa=etapa,
                version=version,
            )
            archivo.clave = f'{self.laboratorio.pk}/{version.caso_id}/{archivo.pk}/{nombre}'
            destino = Path(settings.ARCHIVOS_DIR) / archivo.clave
            destino.parent.mkdir(parents=True, exist_ok=True)
            try:
                # Un enlace al mismo archivo: son decenas de casos con los mismos tres modelos.
                os.link(MODELOS_3D / nombre, destino)
            except OSError:
                destino.write_bytes(modelos[nombre])
            archivo.save()

        iniciales = VersionEscaneo.objects.filter(
            caso__laboratorio=self.laboratorio, caso__estado=Caso.Estado.ABIERTO, origen=VersionEscaneo.Origen.INICIAL
        ).select_related('caso')
        Tipo = Archivo.Tipo
        self.con_diseno = []
        for version in iniciales.order_by('caso__numero'):
            caso = version.caso
            version.descripcion = 'Escaneo del odontólogo'
            version.save(update_fields=['descripcion'])
            with a_las(caso.creado):
                for nombre, categoria in (
                    ('arcada-inferior.ply', 'Arcada inferior'),
                    ('arcada-superior.ply', 'Arcada superior'),
                ):
                    subir(version, nombre, Tipo.ESCANEO, categoria, self.por_mail['recepcion'], 'Recepción')
            trabajo = caso.trabajos.select_related('item__familia').first()
            diseno = trabajo.etapas.filter(nombre='Diseño exocad', estado=EtapaTrabajo.Estado.HECHA).first()
            # El único diseño de muestra es la corona de la 36: en otra pieza quedaría fuera de lugar.
            if diseno is None or not trabajo.item.codigo.startswith('COR') or set(trabajo.piezas) != {'36'}:
                continue
            with a_las(diseno.fin):
                cad = VersionEscaneo.objects.create(
                    caso=caso,
                    numero=2,
                    origen=VersionEscaneo.Origen.CAD,
                    descripcion='Diseño con prótesis',
                    creada_por=diseno.hecha_por.usuario,
                )
                subir(cad, 'corona.ply', Tipo.DISENO, 'Prótesis', diseno.hecha_por, 'Diseño exocad')
                for numero, ((x, y, z), normal, texto) in enumerate(NOTAS_3D, start=1):
                    NotaEscaneo.objects.create(
                        version=version,
                        numero=numero,
                        x=x,
                        y=y,
                        z=z,
                        normal=normal,
                        texto=texto,
                        autor=self.por_mail['revision'],
                        etapa='Revisión técnica',
                    )
            self.con_diseno.append(caso)

    # --- Lo que se dice ------------------------------------------------------------------------

    def _charlas(self):
        abiertos = list(
            Caso.objects.filter(laboratorio=self.laboratorio, estado=Caso.Estado.ABIERTO).order_by('numero')
        )
        self.azar.shuffle(abiertos)
        # Primero los que tienen el 3D completo: son los que se abren en una reunión.
        casos = self.con_diseno + [c for c in abiertos if c not in self.con_diseno]

        def decir(caso, autor, texto, minutos, **extra):
            etapa, orden = etapa_del_caso(caso)
            with a_las(self.ahora - timedelta(minutes=minutos)):
                return Mensaje.objects.create(
                    caso=caso, autor=autor, texto=texto, etapa=etapa, etapa_orden=orden, **extra
                )

        # Escribe alguien de la etapa en la que está la caja; Recepción y Supervisión, en cualquiera.
        roles = dict(
            EtapaTrabajo.objects.filter(trabajo__caso__in=casos, estado=EtapaTrabajo.Estado.EN_CURSO).values_list(
                'trabajo__caso_id', 'rol'
            )
        )
        libres = list(casos)
        for de, para, texto, respuesta in CHARLAS:
            caso = next((c for c in libres if de in ('admin', 'recepcion', roles.get(c.pk))), None)
            if caso is None:
                continue
            libres.remove(caso)
            minutos = self.azar.randint(30, 200)
            de, para = self.por_mail[de], self.por_mail[para]
            m = decir(caso, de, f'@{para.usuario.nombre_visible} {texto}', minutos)
            m.menciones.add(para)
            with a_las(m.creado):
                avisar_menciones(m, [para])
            if respuesta:
                decir(caso, para, respuesta, minutos - self.azar.randint(5, 25), respuesta_a=m)
                Aviso.objects.filter(mensaje=m).update(leido_en=self.ahora - timedelta(minutes=5))
        for i, caso in enumerate(casos[:24]):
            pregunta, respuesta = DEL_ODONTOLOGO[i % len(DEL_ODONTOLOGO)]
            minutos, quien = self.azar.randint(60, 240), self.por_mail['recepcion']
            nota = f'Copiado del WhatsApp por {quien.usuario.nombre}'
            tipo = Mensaje.Tipo.ODONTOLOGO
            decir(caso, quien, pregunta, minutos, tipo=tipo, nota=nota)
            decir(caso, quien, respuesta, minutos - 12, tipo=tipo)

    def _pizarron(self):
        hoy = timezone.localdate(self.ahora)
        siguiente = next(
            d for d in (hoy + timedelta(days=i) for i in range(1, 30)) if es_habil(d, self.laboratorio.feriados)
        )
        recepcion = self._como(self.por_mail['recepcion'])
        ahora = timezone.localtime(self.ahora).time()
        for i, (hora, tipo, texto, para) in enumerate(PIZARRON):
            datos = {'fecha': hoy, 'hora': hora, 'tipo': tipo, 'texto': texto}
            if tipo in ('visita', 'consulta', 'llamada') and para != 'mateo':
                datos['profesional'] = self.doctores[i]['p']
            if para in Rol.values:
                datos['para_rol'] = para
            else:
                datos['para_membresia'] = self.por_mail[MAILS.get(para, para)]
            nota = pizarron.crear(recepcion, datos)
            if hora is not None and hora < ahora:
                pizarron.marcar_hecha(recepcion, nota, True)
        for hora, texto in ((time(9, 30), 'Entrega de insumos'), (time(11, 0), 'Reunión corta del equipo')):
            pizarron.crear(recepcion, {'fecha': siguiente, 'hora': hora, 'tipo': 'otro', 'texto': texto})

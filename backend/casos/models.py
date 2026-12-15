"""
El caso: un pedido con uno o más trabajos. Todo cuelga de acá.

Decisión de modelo (docs/13-plan-de-trabajo.md, puntos abiertos): las ETAPAS cuelgan del
TRABAJO, no del caso. Si en un caso con una corona y una prótesis cada trabajo avanza a su
ritmo, cada uno tiene su ruta. Para una corona sola (el piloto) es lo mismo: el caso
muestra la etapa de su único trabajo. Pasar de esto a "una ruta por caso" es fácil; al
revés, no.

La ruta se COPIA de la plantilla del catálogo al crear el trabajo y queda congelada: si el
laboratorio cambia la plantilla mañana, los casos en curso siguen con la suya.
"""

from django.conf import settings
from django.db import models
from django.utils import timezone

from comun.modelos import ModeloBase, ModeloDeLaboratorio
from cuentas.models import Rol


class ContadorCasos(models.Model):
    """Último número usado por laboratorio. Se bloquea la fila al numerar: dos recepcionistas
    creando casos a la vez nunca reciben el mismo número."""

    laboratorio = models.OneToOneField('cuentas.Laboratorio', on_delete=models.CASCADE, primary_key=True)
    ultimo = models.PositiveIntegerField(default=0)

    def __str__(self):
        return f'{self.laboratorio_id}: {self.ultimo}'


class Caso(ModeloDeLaboratorio):
    class Estado(models.TextChoices):
        # Dónde está el trabajo lo dicen las etapas; esto es solo el ciclo de vida.
        ABIERTO = 'abierto', 'Abierto'
        ENTREGADO = 'entregado', 'Entregado'
        CANCELADO = 'cancelado', 'Cancelado'

    numero = models.PositiveIntegerField(editable=False)
    cliente = models.ForeignKey('directorio.Cliente', on_delete=models.PROTECT, related_name='casos')
    profesional = models.ForeignKey('directorio.Profesional', on_delete=models.PROTECT, related_name='casos')
    #: Solo iniciales: son datos de salud (Ley 25.326) y el laboratorio no necesita más.
    paciente = models.CharField(max_length=12, blank=True)
    fecha_ingreso = models.DateField(default=timezone.localdate)
    fecha_prometida = models.DateField(null=True, blank=True)
    #: Horario del despacho de ese día (uno de `laboratorio.horarios_despacho`). Sin horario,
    #: el caso vence al fin de la jornada.
    hora_despacho = models.TimeField(null=True, blank=True)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.ABIERTO)
    observaciones = models.TextField(blank=True)
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='+')
    motivo_cancelacion = models.CharField(max_length=200, blank=True)
    version_ficha = models.PositiveIntegerField(default=1)

    class OrigenOrden(models.TextChoices):
        PENDIENTE = '', 'Sin indicar'
        PAPEL = 'papel', 'Llegó en papel'
        CAJA = 'caja', 'Viene con la caja'
        DIGITAL = 'digital', 'La cargó el odontólogo'

    #: La orden firmada no frena el alta del caso (D20): la foto se suma después, en Revisión
    #: y con el celular, como archivo de tipo "orden".
    orden_origen = models.CharField(max_length=10, choices=OrigenOrden.choices, blank=True, default='')
    orden_numero = models.CharField(max_length=30, blank=True)
    orden_fecha = models.DateField(null=True, blank=True)
    orden_firmada = models.BooleanField(default=False)
    #: No hay escaneo: llega una impresión física con el cadete.
    llega_impresion = models.BooleanField(default=False)
    #: Cuánto tardó recepción en cargarlo: métrica del piloto (P12).
    segundos_carga = models.PositiveIntegerField(null=True, blank=True)
    #: Alta rápida (S14e): entró con lo mínimo (odontólogo, trabajo, pieza, día) y falta el resto de
    #: la ficha. No frena: Recepción la completa cuando llega la impresión (`rapida.completar_ficha`).
    ficha_por_completar = models.BooleanField(default=False)
    #: Lo cargó el odontólogo (D30) y Recepción todavía no lo confirmó: no avanza hasta entonces.
    por_confirmar = models.BooleanField(default=False)
    #: Para cuándo lo necesita el odontólogo. No es un compromiso: la fecha prometida la pone el
    #: laboratorio al confirmar, mirando su carga.
    fecha_pedida = models.DateField(null=True, blank=True)
    #: La última versión que nadie confirmó todavía. Mientras haya una, el caso no avanza
    #: ("cambio sin confirmar" no es un estado: es una marca que frena en cualquier etapa).
    cambio_pendiente = models.ForeignKey(
        'casos.RevisionFicha',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='+',
    )
    #: Revisión técnica pidió algo al odontólogo: el caso no avanza hasta que llegue (S12).
    #: Como el cambio sin confirmar, es una marca que frena, no un estado del caso.
    en_espera = models.BooleanField(default=False)
    espera_desde = models.DateTimeField(null=True, blank=True)
    #: Pausa manual de Recepción o Supervisión (falta definir algo, el paciente reprograma, etc.).
    #: También es una marca que frena, no un estado: el caso sigue abierto y no avanza hasta reanudarlo.
    pausado = models.BooleanField(default=False)
    pausa_desde = models.DateTimeField(null=True, blank=True)
    pausa_motivo = models.CharField(max_length=200, blank=True)
    #: Urgente (S14e): el odontólogo pidió la pieza con prioridad, y paga un recargo. Es una marca
    #: del caso, como la pausa, pero al revés: no frena, adelanta. Lupa Lab no maneja plata (D7):
    #: `urgente_con_recargo` solo deja constancia; el cobro es del ERP.
    urgente = models.BooleanField(default=False)
    urgente_desde = models.DateTimeField(null=True, blank=True)
    urgente_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    urgente_motivo = models.CharField(max_length=200, blank=True)
    urgente_con_recargo = models.BooleanField(default=False)

    class Meta:
        ordering = ['-numero']
        constraints = [models.UniqueConstraint(fields=['laboratorio', 'numero'], name='numero_unico_por_laboratorio')]
        indexes = [
            models.Index(fields=['laboratorio', 'estado']),
            models.Index(fields=['laboratorio', 'fecha_prometida']),
        ]

    def __str__(self):
        return self.codigo

    @property
    def codigo(self) -> str:
        """Lo que se ve (C-0412). La letra sale de la familia del primer trabajo: hipótesis
        de diseño hasta confirmar cómo numera el laboratorio. Nunca va en una URL."""
        primero = next(iter(self.trabajos.all()), None)
        letra = primero.item.familia.letra if primero is not None else 'C'
        return f'{letra}-{self.numero:04d}'


class Arcada(models.TextChoices):
    NINGUNA = '', 'No aplica'
    SUPERIOR = 'superior', 'Superior'
    INFERIOR = 'inferior', 'Inferior'
    AMBAS = 'ambas', 'Las dos'


#: Cómo se nombra la arcada donde hay poco lugar (tarjetas, el plan del día).
ARCADA_CORTA = {'superior': 'arcada sup.', 'inferior': 'arcada inf.', 'ambas': 'las dos arcadas'}


class Trabajo(ModeloBase):
    class Soporte(models.TextChoices):
        NINGUNO = '', 'No aplica'
        MUNON = 'munon', 'Muñón'
        IMPLANTE = 'implante', 'Implante'

    caso = models.ForeignKey(Caso, on_delete=models.CASCADE, related_name='trabajos')
    orden = models.PositiveSmallIntegerField(default=1)
    item = models.ForeignKey('catalogo.ItemCatalogo', on_delete=models.PROTECT, related_name='trabajos')
    #: Piezas en el formato del odontograma de Lupa v2.10 (docs/07): {"36": {"toothSelection":
    #: "tooth-base", "toothSubstrate": "crownprep", "restorationType": "crown", ...}}.
    piezas = models.JSONField(default=dict, blank=True)
    #: Para lo que va en una arcada entera (completa, placa, híbrida): las piezas quedan vacías.
    arcada = models.CharField(max_length=10, choices=Arcada.choices, blank=True, default='')
    material = models.CharField(max_length=60, blank=True)
    color = models.CharField(max_length=10, blank=True)
    soporte = models.CharField(max_length=10, choices=Soporte.choices, blank=True, default=Soporte.NINGUNO)
    implante_marca = models.CharField(max_length=60, blank=True)
    implante_diametro = models.CharField(max_length=20, blank=True)
    implante_conexion = models.CharField(max_length=40, blank=True)
    observaciones = models.TextField(blank=True)

    class Meta:
        ordering = ['orden']

    def __str__(self):
        return f'{self.caso_id} · {self.item}'

    def donde(self, tope=3) -> str:
        """Las piezas ("36", "11, 21, 22…") o, si va en una arcada entera, cuál."""
        claves = list((self.piezas or {}).keys())
        if not claves:
            return ARCADA_CORTA.get(self.arcada, '')
        return ', '.join(claves[:tope]) + ('…' if len(claves) > tope else '')

    @property
    def etapa_actual(self):
        """La etapa en curso, o None si terminó todas."""
        return next((e for e in self.etapas.all() if e.estado == EtapaTrabajo.Estado.EN_CURSO), None)

    @property
    def terminado(self) -> bool:
        return all(e.estado == EtapaTrabajo.Estado.HECHA for e in self.etapas.all())


class EtapaTrabajo(models.Model):
    class Estado(models.TextChoices):
        PENDIENTE = 'pendiente', 'Pendiente'
        EN_CURSO = 'en_curso', 'En curso'
        HECHA = 'hecha', 'Hecha'

    trabajo = models.ForeignKey(Trabajo, on_delete=models.CASCADE, related_name='etapas')
    orden = models.PositiveSmallIntegerField()
    nombre = models.CharField(max_length=80)
    rol = models.CharField(max_length=20, choices=Rol.choices)
    en_consultorio = models.BooleanField(default=False)
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PENDIENTE)
    inicio = models.DateTimeField(null=True, blank=True)
    fin = models.DateTimeField(null=True, blank=True)
    hecha_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    #: `inicio` es cuándo la etapa llegó a quien la tiene; esto es cuándo esa persona
    #: tocó "Iniciar" (S13). La diferencia es la espera en la fila, que es lo que mide el piloto.
    iniciada_en = models.DateTimeField(null=True, blank=True)
    iniciada_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    #: Copia de `PasoPlantilla.dias`: cuántos días hábiles lleva esta etapa.
    dias = models.PositiveSmallIntegerField(default=0)
    #: Para cuándo tiene que estar hecha (casos/plazos.py). Pasado esto, en curso, es una
    #: pieza demorada. Vacío si el caso no tiene fecha prometida.
    vence = models.DateTimeField(null=True, blank=True)
    #: Supervisión lo fijó a mano: cambiar el despacho no lo recalcula.
    vence_a_mano = models.BooleanField(default=False)
    #: A qué hora dice que la termina quien la tiene ("el exocad lo termino a las 14"). Lo ve la
    #: etapa siguiente para organizarse. Al terminar la etapa queda como historia.
    compromiso = models.DateTimeField(null=True, blank=True)
    compromiso_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    compromiso_en = models.DateTimeField(null=True, blank=True)
    #: Plan del día (S14f): quién la tomó. Tomar una etapa es comprometerse con una hora ("lista
    #: para", en `compromiso`), también antes de que empiece; Supervisión asigna o reasigna.
    asignada_a = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    asignada_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    asignada_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['orden']
        constraints = [
            models.UniqueConstraint(fields=['trabajo', 'orden'], name='etapa_orden_unico'),
            # Nunca dos etapas en curso a la vez en un mismo trabajo.
            models.UniqueConstraint(
                fields=['trabajo'],
                condition=models.Q(estado='en_curso'),
                name='una_etapa_en_curso',
            ),
        ]

    def __str__(self):
        return f'{self.orden}. {self.nombre} ({self.get_estado_display()})'


class CompromisoEtapa(models.Model):
    """La historia de los compromisos de una etapa (S14f): cada vez que alguien la toma o cambia
    la hora queda una fila. Sirve para comparar lo primero que se dijo con cuándo se terminó; la
    etapa guarda solo el último. Si el trabajo vuelve a una etapa anterior, lo de esa vuelta deja de
    estar vigente."""

    etapa = models.ForeignKey(EtapaTrabajo, on_delete=models.CASCADE, related_name='compromisos')
    #: Quién queda comprometido (puede no ser quien lo registró: Supervisión asigna).
    membresia = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    para = models.DateTimeField()
    registrado_por = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    creado = models.DateTimeField(auto_now_add=True)
    vigente = models.BooleanField(default=True)

    class Meta:
        ordering = ['creado']

    def __str__(self):
        return f'{self.etapa} para {self.para:%d/%m %H:%M}'


class ColaboradorEtapa(models.Model):
    """Quien ayuda en una etapa que tiene otro (S14f): el Fresado lo hacen Juan y Mercedes. El
    responsable sigue siendo uno (`asignada_a`): promete la hora y en él se mide el cumplimiento. Qué
    hizo cada uno se cuenta en el comentario de la etapa. Lo suma el responsable o Supervisión."""

    etapa = models.ForeignKey(EtapaTrabajo, on_delete=models.CASCADE, related_name='colaboraciones')
    membresia = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    sumado_por = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    creado = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['creado']
        constraints = [models.UniqueConstraint(fields=['etapa', 'membresia'], name='colaborador_unico_por_etapa')]

    def __str__(self):
        return f'{self.membresia} en {self.etapa}'


#: Lo que se puede cambiar de un trabajo con un cambio de ficha.
CAMPOS_DE_FICHA = [
    'piezas',
    'arcada',
    'material',
    'color',
    'soporte',
    'implante_marca',
    'implante_diametro',
    'implante_conexion',
    'observaciones',
]


def foto_de_trabajos(caso):
    """Copia de los datos de ficha de cada trabajo, tal como están ahora."""
    return [
        {'id': str(t.pk), 'item': t.item.nombre, **{c: getattr(t, c) for c in CAMPOS_DE_FICHA}}
        for t in caso.trabajos.select_related('item').order_by('orden')
    ]


class RevisionFicha(ModeloBase):
    """
    Una versión de la ficha. Nunca se edita: un cambio crea la siguiente. La versión 1 es
    la del alta; cada cambio guarda la copia completa y, aparte, qué campos cambiaron.
    Única excepción: en un alta rápida la versión 1 se termina de escribir al completar la ficha
    (completar no es un cambio del odontólogo; mientras falte, no se registran cambios).
    """

    caso = models.ForeignKey(Caso, on_delete=models.CASCADE, related_name='fichas')
    version = models.PositiveIntegerField()
    trabajos = models.JSONField()
    #: [{"trabajo": id, "campo": "color", "antes": "A2", "despues": "A3"}]
    cambios = models.JSONField(default=list, blank=True)
    motivo = models.CharField(max_length=300, blank=True)
    creada_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='+')

    class Meta:
        ordering = ['-version']
        constraints = [models.UniqueConstraint(fields=['caso', 'version'], name='version_unica_por_caso')]

    def __str__(self):
        return f'{self.caso_id} v{self.version}'


class ConfirmacionLectura(ModeloBase):
    """Quién leyó el cambio y qué decidió (seguir o rehacer desde una etapa)."""

    revision = models.ForeignKey(RevisionFicha, on_delete=models.CASCADE, related_name='confirmaciones')
    membresia = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    rehacer = models.BooleanField(default=False)
    volver_a = models.CharField(max_length=80, blank=True)
    comentario = models.CharField(max_length=300, blank=True)

    def __str__(self):
        return f'{self.revision} leída por {self.membresia_id}'


class RevisionTecnica(ModeloBase):
    """
    Una pasada de la revisión técnica (S12): el checklist marcado y qué se decidió. Los
    puntos se guardan con su texto copiado, así una edición de la plantilla no cambia
    revisiones viejas. Nunca se edita: si llega lo que faltaba, se revisa de nuevo.
    """

    class Decision(models.TextChoices):
        APROBAR = 'aprobar', 'Aprobado'
        CONSULTA = 'consulta', 'Aprobado con nota técnica'
        PEDIR = 'pedir', 'Pedido al odontólogo'

    class Marca(models.TextChoices):
        OK = 'ok', 'Bien'
        FALTA = 'falta', 'Falta'
        DUDA = 'duda', 'Con duda'

    caso = models.ForeignKey(Caso, on_delete=models.CASCADE, related_name='revisiones_tecnicas')
    #: [{"texto": "Márgenes de la preparación", "marca": "duda"}]
    items = models.JSONField()
    decision = models.CharField(max_length=10, choices=Decision.choices)
    #: Lo que se le pidió al odontólogo, tal cual salió por WhatsApp.
    mensaje = models.TextField(blank=True)
    por = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')

    class Meta:
        ordering = ['-creado']

    def __str__(self):
        return f'{self.caso_id}: {self.decision}'

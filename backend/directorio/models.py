"""
Clientes y profesionales. Quien paga (cliente: un odontólogo o una clínica) no es lo
mismo que quien pide y firma (profesional). Una clínica agrupa a varios profesionales y
un profesional puede pedir para más de una clínica.

No se borran: se desactivan. Un caso viejo tiene que seguir diciendo de quién era.
"""

from django.db import models

from comun.modelos import ModeloDeLaboratorio


class Cliente(ModeloDeLaboratorio):
    razon_social = models.CharField('razón social o nombre', max_length=160)
    cuit = models.CharField('CUIT', max_length=11, blank=True, help_text='Solo números.')
    telefono = models.CharField(max_length=40, blank=True)
    whatsapp = models.CharField(max_length=40, blank=True)
    email = models.EmailField(blank=True)
    direccion = models.CharField('dirección', max_length=200, blank=True)
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ['razon_social']
        constraints = [
            models.UniqueConstraint(
                fields=['laboratorio', 'cuit'],
                condition=~models.Q(cuit=''),
                name='cliente_cuit_unico_por_laboratorio',
            ),
        ]

    def __str__(self):
        return self.razon_social


class Profesional(ModeloDeLaboratorio):
    class Prioridad(models.TextChoices):
        ALTA = 'alta', 'Alta'
        NORMAL = 'normal', 'Normal'
        BAJA = 'baja', 'Baja'

    nombre = models.CharField(max_length=80)
    apellido = models.CharField(max_length=80)
    matricula = models.CharField('matrícula', max_length=30, blank=True)
    telefono = models.CharField(max_length=40, blank=True)
    whatsapp = models.CharField(max_length=40, blank=True)
    email = models.EmailField(blank=True)
    clientes = models.ManyToManyField(Cliente, related_name='profesionales', blank=True)
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True)
    #: Lo decide Supervisión (S14e): desempata dentro de un mismo vencimiento (casos/prioridad.py).
    #: Es del laboratorio, nunca la ve el odontólogo.
    prioridad = models.CharField(max_length=10, choices=Prioridad.choices, default=Prioridad.NORMAL)
    prioridad_motivo = models.CharField(max_length=200, blank=True)
    prioridad_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    prioridad_desde = models.DateTimeField(null=True, blank=True)
    #: Lo que el equipo tiene que saber de este odontólogo ("siempre pide A2 y después cambia a
    #: A3"). Se lee en el caso y en Revisión; no va en el directorio, que es de contacto, y nunca la
    #: ve el odontólogo.
    nota_interna = models.TextField(blank=True)
    nota_interna_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    nota_interna_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['apellido', 'nombre']

    def __str__(self):
        return self.nombre_completo

    @property
    def nombre_completo(self) -> str:
        return f'{self.nombre} {self.apellido}'.strip()

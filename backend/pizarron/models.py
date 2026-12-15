"""
El pizarrón del día (S14d): lo que hoy se anota en el pizarrón del taller y que no es un pedido,
como alguien que viene a hacer una consulta, una visita o un retiro de cajas.

Una nota es de un día, con hora o sin ella. Puede nombrar al odontólogo, a la clínica y al caso, y
puede ser "para" una persona o para un rol (así aparece en el "mi día" de quien corresponde). Los
tipos (visita, consulta...) los define el laboratorio: `Laboratorio.tipos_de_nota`.
"""

from django.db import models
from django.utils import timezone

from comun.modelos import ModeloDeLaboratorio


class NotaDelDia(ModeloDeLaboratorio):
    fecha = models.DateField(default=timezone.localdate)
    hora = models.TimeField(null=True, blank=True)
    #: Uno de `laboratorio.tipos_de_nota` al crearla. Si el laboratorio saca ese tipo después, la
    #: nota vieja lo conserva.
    tipo = models.CharField(max_length=40)
    texto = models.CharField(max_length=300)
    # SET_NULL: la nota es del día y no tiene que frenar un cambio en el directorio o el caso.
    profesional = models.ForeignKey(
        'directorio.Profesional', on_delete=models.SET_NULL, null=True, blank=True, related_name='+'
    )
    cliente = models.ForeignKey(
        'directorio.Cliente', on_delete=models.SET_NULL, null=True, blank=True, related_name='+'
    )
    caso = models.ForeignKey('casos.Caso', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    #: Para una persona o para un rol, nunca los dos.
    para_membresia = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    # NULL quiere decir sin rol: así lo guardan la API y el servicio, y pasarlo a '' pediría migrar datos.
    para_rol = models.CharField(max_length=20, blank=True, null=True)  # noqa: DJ001
    creada_por = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    hecha_por = models.ForeignKey(
        'cuentas.Membresia', on_delete=models.PROTECT, null=True, blank=True, related_name='+'
    )
    hecha_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['fecha', 'hora', 'creado']
        indexes = [models.Index(fields=['laboratorio', 'fecha'])]

    def __str__(self):
        return f'{self.fecha} · {self.tipo}: {self.texto[:40]}'

    @property
    def hecha(self) -> bool:
        return self.hecha_en is not None

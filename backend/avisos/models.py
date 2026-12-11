"""
Avisos internos: la "Entrada" de cada persona del equipo. Por ahora nacen de las menciones con
"@" en la conversación del caso. No hay push: la persona los ve al abrir la app (contador en el
menú y la pantalla Entrada). El push de la S15 va a salir de esta misma tabla.
"""

from django.db import models

from comun.modelos import ModeloDeLaboratorio


class Aviso(ModeloDeLaboratorio):
    class Tipo(models.TextChoices):
        MENCION = 'mencion', 'Te mencionaron'

    para = models.ForeignKey('cuentas.Membresia', on_delete=models.CASCADE, related_name='avisos')
    tipo = models.CharField(max_length=20, choices=Tipo.choices, default=Tipo.MENCION)
    caso = models.ForeignKey('casos.Caso', on_delete=models.CASCADE, related_name='+')
    mensaje = models.ForeignKey('hilo.Mensaje', on_delete=models.CASCADE, null=True, blank=True, related_name='avisos')
    #: Quién lo generó (el que escribió el mensaje). Vacío si fue el sistema.
    de = models.ForeignKey('cuentas.Membresia', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    leido_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-creado']
        indexes = [models.Index(fields=['para', 'leido_en'])]

    def __str__(self):
        return f'{self.tipo} para {self.para_id} ({self.caso_id})'

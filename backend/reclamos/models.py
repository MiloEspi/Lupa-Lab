"""
Reclamos después de entregar (S14e, docs/14 §7): un odontólogo vuelve con una pieza ("no ajusta",
"el color no es"). Es dato de producción, no del ERP: sale en el perfil del odontólogo y, si hay
que rehacerla, enlaza el caso nuevo con el que volvió.

Vive en su propia app para no tocar el modelo del caso: un reclamo cuelga de un caso entregado y no
cambia nada de él.
"""

from django.db import models

from comun.modelos import ModeloDeLaboratorio


class Reclamo(ModeloDeLaboratorio):
    # PROTECT: un caso con reclamos es historia del odontólogo y no se borra.
    caso = models.ForeignKey('casos.Caso', on_delete=models.PROTECT, related_name='reclamos')
    #: Uno de `laboratorio.motivos_de_reclamo` al registrarlo; si el laboratorio lo saca de la lista
    #: después, el reclamo viejo lo conserva.
    motivo = models.CharField(max_length=40)
    detalle = models.CharField(max_length=500, blank=True)
    registrado_por = models.ForeignKey('cuentas.Membresia', on_delete=models.PROTECT, related_name='+')
    #: El caso nuevo que se abrió para rehacer la pieza, si hizo falta.
    caso_rehecho = models.OneToOneField(
        'casos.Caso', on_delete=models.PROTECT, null=True, blank=True, related_name='rehace'
    )

    class Meta:
        ordering = ['-creado']
        indexes = [models.Index(fields=['laboratorio', 'caso'])]

    def __str__(self):
        return f'{self.caso_id}: {self.motivo}'

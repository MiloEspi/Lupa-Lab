"""
Vuelve a poner SEMILLA_PASSWORD a los usuarios de demo (@demo.lupalab.local) de la base actual.

Cada sesión de desarrollo usa su propia base (lupalab_s14e, lupalab_chatdev…) y con el tiempo
las contraseñas de prueba quedan distintas entre ellas. Con esto se entra a cualquiera con la
misma contraseña del .env, sin borrar datos. Solo corre con DEBUG: nunca en producción.
"""

import os

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from cuentas.models import Usuario

DOMINIO_DEMO = '@demo.lupalab.local'


class Command(BaseCommand):
    help = 'Pone SEMILLA_PASSWORD a los usuarios de demo de esta base (solo en desarrollo).'

    def handle(self, *args, **opciones):
        if not settings.DEBUG:
            raise CommandError('Solo en desarrollo (DEBUG activo).')
        password = os.environ.get('SEMILLA_PASSWORD')
        if not password:
            raise CommandError('Definí SEMILLA_PASSWORD con la contraseña de los usuarios de prueba.')
        usuarios = list(Usuario.objects.filter(email__iendswith=DOMINIO_DEMO))
        for usuario in usuarios:
            usuario.set_password(password)
            usuario.save(update_fields=['password'])
        self.stdout.write(
            self.style.SUCCESS(f'{len(usuarios)} usuarios de demo con la contraseña de SEMILLA_PASSWORD.')
        )

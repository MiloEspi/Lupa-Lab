"""
Entrar sin contraseña, solo en desarrollo: con `SIN_LOGIN=admin@demo.lupalab.local` en el
entorno, la primera pantalla que se abre ya queda adentro como esa persona.

Está apagado por defecto y tiene varias trabas, porque sin ellas sería una puerta abierta:
- config/settings.py no arranca si está puesto sin DEBUG;
- solo sirve para usuarios de demo (@demo.lupalab.local);
- solo contesta a esta misma computadora, no a otra de la red.
"""

import ipaddress

from django.conf import settings
from django.core.exceptions import MiddlewareNotUsed

from .models import Usuario

DOMINIO_DEMO = '@demo.lupalab.local'


def _es_local(ip: str) -> bool:
    try:
        direccion = ipaddress.ip_address(ip.strip())
    except ValueError:
        return False
    return (getattr(direccion, 'ipv4_mapped', None) or direccion).is_loopback


def _desde_esta_pc(request) -> bool:
    # El proxy de Vite siempre llega desde 127.0.0.1: quién pidió de verdad viene en X-Forwarded-For.
    reenviado = request.META.get('HTTP_X_FORWARDED_FOR', '')
    ips = [request.META.get('REMOTE_ADDR', ''), *(reenviado.split(',') if reenviado else [])]
    return all(_es_local(ip) for ip in ips)


class SinLoginMiddleware:
    def __init__(self, get_response):
        self.email = settings.SIN_LOGIN.lower()
        if not settings.DEBUG or not self.email.endswith(DOMINIO_DEMO):
            raise MiddlewareNotUsed
        self.get_response = get_response

    def __call__(self, request):
        # Solo al leer: los POST siguen exigiendo sesión y CSRF como siempre.
        if request.method == 'GET' and not request.user.is_authenticated and _desde_esta_pc(request):
            usuario = Usuario.objects.filter(email__iexact=self.email, is_active=True).first()
            if usuario is not None:
                from .views import _abrir_sesion  # acá: views importa los middlewares

                _abrir_sesion(request, usuario)
        return self.get_response(request)

"""
Ingreso del odontólogo (D30), en su versión básica: su mail y un código de un solo uso.

No es un usuario del laboratorio y nunca queda como `request.user`: la sesión guarda solo qué
odontólogo es, así ninguna vista del laboratorio lo reconoce. Qué más se guarda de cada uno se
define con el laboratorio; por eso hoy no hay tablas propias.
"""

import secrets
import time

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from rest_framework.exceptions import APIException, ValidationError

from cuentas.models import SesionDispositivo, Usuario
from cuentas.sin_login import _desde_esta_pc
from directorio.models import Profesional

CLAVE = 'portal_profesional'
CODIGO = 'portal_codigo'
VIGENCIA = 10 * 60
INTENTOS = 5


class SinIngreso(APIException):
    status_code = 401
    default_detail = 'Entrá con tu mail para seguir.'
    default_code = 'sin_ingreso'


def pedir_codigo(request, email):
    """Manda el código al mail del odontólogo. Se contesta igual exista o no, para no decir
    quién trabaja con el laboratorio. Devuelve el código solo en la demo local."""
    email = email.strip().lower()
    profesional = Profesional.objects.filter(email__iexact=email, activo=True).order_by('creado').first()
    codigo = f'{secrets.randbelow(10**6):06d}'
    request.session[CODIGO] = {
        'profesional': str(profesional.pk) if profesional else None,
        'hash': make_password(codigo),
        'vence': time.time() + VIGENCIA,
        'intentos': 0,
    }
    if profesional is None:
        return None
    send_mail(
        f'Tu código para entrar: {codigo}',
        f'Tu código para cargar pedidos es {codigo}. Vale por 10 minutos.',
        None,
        [email],
    )
    # La demo no manda mails de verdad: el código se muestra en pantalla, con las mismas trabas
    # que SIN_LOGIN (solo desarrollo y solo desde esta computadora).
    return codigo if settings.DEBUG and settings.SIN_LOGIN and _desde_esta_pc(request) else None


def entrar(request, codigo):
    """Devuelve el odontólogo, o None si el código no sirve (sin excepción: con ATOMIC_REQUESTS
    la cuenta de intentos tiene que quedar guardada en la sesión)."""
    pedido = request.session.get(CODIGO)
    if not pedido or pedido['vence'] < time.time() or pedido['intentos'] >= INTENTOS:
        request.session.pop(CODIGO, None)
        return None
    pedido['intentos'] += 1
    request.session[CODIGO] = pedido
    if not pedido['profesional'] or not check_password(codigo.strip(), pedido['hash']):
        return None
    del request.session[CODIGO]
    # Identificador de sesión nuevo al entrar, contra la fijación de sesión.
    anterior = request.session.session_key
    request.session.cycle_key()
    # Si en este navegador hay además alguien del laboratorio, su sesión se sigue por ese
    # identificador: sin moverlo, la daría por cerrada y borraría también este ingreso.
    SesionDispositivo.objects.filter(clave_sesion=anterior).update(clave_sesion=request.session.session_key)
    request.session[CLAVE] = pedido['profesional']
    return Profesional.objects.get(pk=pedido['profesional'])


def salir(request):
    request.session.pop(CLAVE, None)


def odontologo(request) -> Profesional:
    pk = request.session.get(CLAVE)
    profesional = Profesional.objects.select_related('laboratorio').filter(pk=pk, activo=True).first() if pk else None
    if profesional is None:
        raise SinIngreso()
    return profesional


def autor_de(profesional) -> Usuario:
    """Con quién quedan firmados sus pedidos y archivos (`creado_por` pide un usuario). Es una
    ficha sin contraseña ni laboratorio, con un mail que no existe: no sirve para entrar."""
    email = f'portal+{profesional.pk}@portal.invalid'
    usuario = Usuario.objects.filter(email=email).first()
    if usuario is None:
        usuario = Usuario.objects.create_user(email, None, nombre=profesional.nombre, apellido=profesional.apellido)
    return usuario


def exigir_codigo_valido(profesional):
    if profesional is None:
        raise ValidationError({'codigo': ['El código no es correcto o venció. Pedí uno nuevo.']})

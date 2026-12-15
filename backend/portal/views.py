"""
La API del odontólogo (/api/portal). Ninguna vista usa la sesión del laboratorio: todas sacan
el odontólogo de `portal.sesion` y filtran por él. Con `authentication_classes = []` DRF no
revisa CSRF, así que se exige a mano.
"""

from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.utils.text import get_valid_filename
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from archivos.almacen import AlmacenLocal, almacen, sha256_de
from archivos.models import Archivo
from archivos.views import (
    TIPOS_CONTENIDO,
    ArchivoConSubidaSerializer,
    ArchivoSerializer,
    PedidoSubidaSerializer,
    _Binario,
)
from auditoria.servicios import registrar
from casos.models import Caso, Trabajo
from casos.views import TrabajoNuevoSerializer
from catalogo.models import Familia, ItemCatalogo
from catalogo.views import FamiliaSerializer, ItemSerializer
from directorio.models import Cliente

from . import servicios, sesion

SUBIBLES = {Archivo.Tipo.ESCANEO, Archivo.Tipo.FOTO, Archivo.Tipo.ORDEN}


@method_decorator(csrf_protect, name='dispatch')
class _Portal(APIView):
    authentication_classes: list = []
    permission_classes = [AllowAny]

    def pedido(self, request, pk):
        """Solo lo suyo y solo mientras el laboratorio no lo tomó."""
        profesional = sesion.odontologo(request)
        caso = get_object_or_404(
            Caso,
            pk=pk,
            profesional=profesional,
            creado_por=sesion.autor_de(profesional),
            por_confirmar=True,
            estado=Caso.Estado.ABIERTO,
        )
        return profesional, caso


class CodigoSerializer(serializers.Serializer):
    email = serializers.EmailField()


class CodigoEnviadoSerializer(serializers.Serializer):
    codigo_demo = serializers.CharField(allow_null=True, help_text='Solo en la demo local, que no manda mails.')


class EntrarSerializer(serializers.Serializer):
    codigo = serializers.CharField(max_length=10)


class CodigoView(_Portal):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'portal_codigo'

    @extend_schema(request=CodigoSerializer, responses=CodigoEnviadoSerializer)
    def post(self, request):
        datos = CodigoSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        return Response({'codigo_demo': sesion.pedir_codigo(request, datos.validated_data['email'])})


class EntrarView(_Portal):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'portal_entrar'

    @extend_schema(request=EntrarSerializer, responses={204: None, 400: None})
    def post(self, request):
        datos = EntrarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        profesional = sesion.entrar(request, datos.validated_data['codigo'])
        if profesional is None:
            # Respuesta y no excepción: así queda guardado el intento.
            return Response({'codigo': ['El código no es correcto o venció. Pedí uno nuevo.']}, status=400)
        registrar(
            request,
            'portal_ingreso',
            profesional,
            usuario=sesion.autor_de(profesional),
            laboratorio=profesional.laboratorio,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class SalirView(_Portal):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        sesion.salir(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ClinicaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Cliente
        fields = ['id', 'razon_social']


class OdontologoSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    nombre = serializers.CharField()
    apellido = serializers.CharField()
    nombre_completo = serializers.CharField()
    email = serializers.CharField()
    clientes_detalle = ClinicaSerializer(many=True)


class PortalYoSerializer(serializers.Serializer):
    """Todo lo que el formulario necesita, y nada del laboratorio que el odontólogo no deba ver."""

    profesional = OdontologoSerializer()
    laboratorio = serializers.CharField()
    familias = FamiliaSerializer(many=True)
    items = ItemSerializer(many=True)
    feriados = serializers.ListField(child=serializers.DateField())
    frecuentes = serializers.ListField(child=serializers.UUIDField())


@method_decorator(ensure_csrf_cookie, name='get')
class YoView(_Portal):
    @extend_schema(responses=PortalYoSerializer)
    def get(self, request):
        profesional = sesion.odontologo(request)
        laboratorio = profesional.laboratorio
        frecuentes = (
            Trabajo.objects.filter(caso__profesional=profesional)
            .values('item')
            .annotate(veces=Count('id'))
            .order_by('-veces')[:6]
        )
        return Response(
            PortalYoSerializer(
                {
                    'profesional': {
                        'id': profesional.pk,
                        'nombre': profesional.nombre,
                        'apellido': profesional.apellido,
                        'nombre_completo': profesional.nombre_completo,
                        'email': profesional.email,
                        'clientes_detalle': profesional.clientes.filter(activo=True),
                    },
                    'laboratorio': laboratorio.nombre,
                    'familias': Familia.objects.filter(laboratorio=laboratorio, activa=True),
                    'items': ItemCatalogo.objects.filter(laboratorio=laboratorio, activo=True),
                    'feriados': laboratorio.feriados,
                    'frecuentes': [f['item'] for f in frecuentes],
                }
            ).data
        )


class PedidoNuevoSerializer(serializers.Serializer):
    cliente = serializers.PrimaryKeyRelatedField(queryset=Cliente.objects.all())
    paciente = serializers.CharField(max_length=12, help_text='Solo iniciales: son datos de salud.')
    fecha_pedida = serializers.DateField(required=False, allow_null=True, default=None)
    observaciones = serializers.CharField(required=False, allow_blank=True, default='', max_length=2000)
    llega_impresion = serializers.BooleanField(required=False, default=False)
    trabajos = TrabajoNuevoSerializer(many=True, allow_empty=False, max_length=10)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        profesional = self.context.get('profesional')
        if profesional is not None:
            self.fields['cliente'].queryset = profesional.clientes.filter(activo=True)

    def validate_paciente(self, valor):
        return valor.strip().upper()


class PedidoCreadoSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    codigo = serializers.CharField()


class PedidosView(_Portal):
    @extend_schema(request=PedidoNuevoSerializer, responses={201: PedidoCreadoSerializer})
    def post(self, request):
        profesional = sesion.odontologo(request)
        datos = PedidoNuevoSerializer(
            data=request.data, context={'profesional': profesional, 'laboratorio': profesional.laboratorio}
        )
        datos.is_valid(raise_exception=True)
        caso = servicios.crear_pedido(request, profesional, **datos.validated_data)
        return Response(PedidoCreadoSerializer(caso).data, status=status.HTTP_201_CREATED)


class CerrarSerializer(serializers.Serializer):
    firma = serializers.UUIDField(
        required=False, allow_null=True, default=None, help_text='Imagen de la orden firmada.'
    )


class CerrarView(_Portal):
    @extend_schema(request=CerrarSerializer, responses={204: None})
    def post(self, request, pk):
        profesional, caso = self.pedido(request, pk)
        datos = CerrarSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        servicios.cerrar_pedido(request, profesional, caso, **datos.validated_data)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ArchivosView(_Portal):
    @extend_schema(request=PedidoSubidaSerializer, responses={201: ArchivoConSubidaSerializer})
    def post(self, request, pk):
        profesional, caso = self.pedido(request, pk)
        datos = PedidoSubidaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        d = datos.validated_data
        if d['tipo'] not in SUBIBLES or caso.archivos.count() >= 40:
            raise serializers.ValidationError({'detail': 'No se puede subir este archivo.'})
        archivo = Archivo(
            laboratorio=caso.laboratorio,
            caso=caso,
            tipo=d['tipo'],
            nombre=d['nombre'],
            formato=d['formato'],
            tamano=d['tamano'],
            sha256=d['sha256'],
            subido_por=sesion.autor_de(profesional),
            categoria=d['categoria'],
            comentario=d['comentario'],
        )
        archivo.clave = f'{caso.laboratorio_id}/{caso.pk}/{archivo.pk}/{get_valid_filename(d["nombre"])[:120]}'
        archivo.save()
        tipo_contenido = TIPOS_CONTENIDO.get(d['formato'], 'application/octet-stream')
        subida = almacen().subida(archivo.clave, archivo.tamano, archivo.sha256, tipo_contenido).__dict__
        # En desarrollo la subida local pide sesión del laboratorio: el odontólogo tiene la suya.
        subida['url'] = subida['url'].replace('/api/archivos/local/', '/api/portal/subida/')
        return Response({'archivo': ArchivoSerializer(archivo).data, 'subida': subida}, status=status.HTTP_201_CREATED)


class ArchivoListoView(_Portal):
    @extend_schema(request=None, responses=ArchivoSerializer)
    def post(self, request, pk, archivo):
        profesional, caso = self.pedido(request, pk)
        archivo = get_object_or_404(caso.archivos, pk=archivo)
        if archivo.estado != Archivo.Estado.LISTO:
            if almacen().tamano(archivo.clave) != archivo.tamano:
                raise serializers.ValidationError({'detail': 'El archivo no llegó entero. Probá de nuevo.'})
            archivo.estado = Archivo.Estado.LISTO
            archivo.save(update_fields=['estado', 'actualizado'])
            registrar(
                request,
                'archivo_subido',
                caso,
                despues={'archivo': archivo.nombre, 'tipo': archivo.tipo},
                usuario=sesion.autor_de(profesional),
                laboratorio=caso.laboratorio,
            )
        return Response(ArchivoSerializer(archivo).data)


class SubidaLocalView(APIView):
    """Solo en desarrollo: hace de R2. La firma del enlace ya dice qué archivo es; además se pide
    el ingreso del odontólogo y que el pedido sea suyo. No pide CSRF: el enlace firmado vence."""

    authentication_classes: list = []
    permission_classes = [AllowAny]
    parser_classes = [_Binario]

    @extend_schema(exclude=True)
    def put(self, request, token):
        profesional = sesion.odontologo(request)
        try:
            datos = AlmacenLocal.leer_token_subida(token)
        except Exception as e:
            raise serializers.ValidationError({'detail': 'El enlace de subida venció.'}) from e
        if not Archivo.objects.filter(clave=datos['clave'], caso__profesional=profesional).exists():
            raise serializers.ValidationError({'detail': 'Ese archivo no es de un pedido tuyo.'})
        contenido = request.body
        if len(contenido) != datos['tamano'] or sha256_de(contenido) != datos['sha256']:
            raise serializers.ValidationError({'detail': 'El archivo no coincide con lo declarado.'})
        AlmacenLocal().guardar(datos['clave'], contenido)
        return Response(status=status.HTTP_200_OK)

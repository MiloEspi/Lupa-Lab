from django.core.exceptions import ValidationError as ErrorDjango
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from auditoria.servicios import registrar
from comun.vistas import DetalleDeLaboratorio, ListaDeLaboratorio, SerializerDeLaboratorio
from cuentas.permisos import Accion, LaboratorioScopedMixin, exigir

from .models import Cliente, Profesional
from .validadores import normalizar_cuit, validar_cuit


class ClienteSerializer(SerializerDeLaboratorio):
    # Más largo que el campo: llega con guiones o espacios y se guarda solo con números.
    cuit = serializers.CharField(max_length=20, required=False, allow_blank=True)

    class Meta:
        model = Cliente
        fields = ['id', 'razon_social', 'cuit', 'telefono', 'whatsapp', 'email', 'direccion', 'notas', 'activo']

    def validate_cuit(self, valor):
        cuit = normalizar_cuit(valor)
        try:
            validar_cuit(cuit)
        except ErrorDjango as e:
            raise serializers.ValidationError(e.messages[0]) from e
        laboratorio = self.context['laboratorio']
        repetido = Cliente.objects.filter(laboratorio=laboratorio, cuit=cuit).exclude(
            pk=getattr(self.instance, 'pk', None)
        )
        if cuit and repetido.exists():
            raise serializers.ValidationError(f'Ese CUIT ya es de {repetido.first().razon_social}.')
        return cuit


class ClienteResumenSerializer(serializers.ModelSerializer):
    class Meta:
        model = Cliente
        fields = ['id', 'razon_social']


class ProfesionalSerializer(SerializerDeLaboratorio):
    clientes = serializers.PrimaryKeyRelatedField(queryset=Cliente.objects.all(), many=True, required=False)
    clientes_detalle = ClienteResumenSerializer(source='clientes', many=True, read_only=True)
    nombre_completo = serializers.CharField(read_only=True)

    class Meta:
        model = Profesional
        fields = [
            'id',
            'nombre',
            'apellido',
            'nombre_completo',
            'matricula',
            'telefono',
            'whatsapp',
            'email',
            'clientes',
            'clientes_detalle',
            'notas',
            'activo',
        ]


_Q = OpenApiParameter('q', str, required=False, description='Busca sin importar tildes ni mayúsculas')
_ACTIVOS = OpenApiParameter('activos', bool, required=False, description='Por defecto solo los activos')


def buscar(queryset, request, campos):
    """Busca cada palabra en alguno de los campos: "gomez juli" encuentra a Julián Gómez."""
    if request.query_params.get('activos', 'true').lower() != 'false':
        queryset = queryset.filter(activo=True)
    texto = request.query_params.get('q', '').strip()
    for palabra in texto.split()[:5]:
        condicion = Q()
        for campo in campos:
            condicion |= Q(**{f'{campo}__unaccent__icontains': palabra})
        queryset = queryset.filter(condicion)
    return queryset


@extend_schema_view(get=extend_schema(parameters=[_Q, _ACTIVOS]))
class ClientesView(ListaDeLaboratorio):
    modelo = Cliente
    serializer_class = ClienteSerializer
    accion_escritura = Accion.GESTIONAR_CLIENTES
    campos_auditados = ['razon_social', 'cuit', 'telefono', 'whatsapp', 'email', 'activo']

    def get_queryset(self):
        return buscar(super().get_queryset(), self.request, ['razon_social', 'cuit', 'email'])[:100]


class ClienteView(DetalleDeLaboratorio):
    modelo = Cliente
    serializer_class = ClienteSerializer
    accion_escritura = Accion.GESTIONAR_CLIENTES
    campos_auditados = ClientesView.campos_auditados


@extend_schema_view(
    get=extend_schema(parameters=[_Q, _ACTIVOS, OpenApiParameter('cliente', str, required=False)]),
)
class ProfesionalesView(ListaDeLaboratorio):
    modelo = Profesional
    serializer_class = ProfesionalSerializer
    accion_escritura = Accion.GESTIONAR_CLIENTES
    campos_auditados = ['nombre', 'apellido', 'matricula', 'telefono', 'whatsapp', 'email', 'clientes', 'activo']

    def get_queryset(self):
        queryset = super().get_queryset().prefetch_related('clientes')
        if self.request.query_params.get('cliente'):
            queryset = queryset.filter(clientes=self.request.query_params['cliente'])
        return buscar(queryset, self.request, ['nombre', 'apellido', 'matricula', 'email'])[:100]


class ProfesionalView(DetalleDeLaboratorio):
    modelo = Profesional
    serializer_class = ProfesionalSerializer
    accion_escritura = Accion.GESTIONAR_CLIENTES
    campos_auditados = ProfesionalesView.campos_auditados

    def get_queryset(self):
        return super().get_queryset().prefetch_related('clientes')


# --- Lo interno: prioridad y nota (S14e, docs/14 §7) ---------------------------------------------
# Va aparte del directorio a propósito: el directorio es de contacto y lo puede leer cualquiera con
# sesión en el laboratorio; esto lo lee solo quien puede ver perfiles (el equipo), así una cuenta de
# odontólogo (Etapa 2) nunca lo recibe.


class InternoSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    prioridad = serializers.ChoiceField(choices=Profesional.Prioridad.choices)
    prioridad_motivo = serializers.CharField(allow_blank=True)
    prioridad_por = serializers.CharField(source='prioridad_por.usuario.nombre_visible', default=None, allow_null=True)
    prioridad_desde = serializers.DateTimeField(allow_null=True)
    nota_interna = serializers.CharField(allow_blank=True)
    nota_interna_por = serializers.CharField(
        source='nota_interna_por.usuario.nombre_visible', default=None, allow_null=True
    )
    nota_interna_en = serializers.DateTimeField(allow_null=True)


class PrioridadSerializer(serializers.Serializer):
    prioridad = serializers.ChoiceField(choices=Profesional.Prioridad.choices)
    motivo = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')

    def validate(self, datos):
        datos['motivo'] = datos['motivo'].strip()
        if datos['prioridad'] != Profesional.Prioridad.NORMAL and not datos['motivo']:
            raise serializers.ValidationError({'motivo': ['Contá por qué: lo lee el equipo.']})
        if datos['prioridad'] == Profesional.Prioridad.NORMAL:
            datos['motivo'] = ''
        return datos


class NotaInternaSerializer(serializers.Serializer):
    texto = serializers.CharField(max_length=2000, allow_blank=True, trim_whitespace=True)


class _Interno(LaboratorioScopedMixin, APIView):
    def _profesional(self, request, pk):
        queryset = self.scoped_queryset(request, Profesional).select_related(
            'prioridad_por__usuario', 'nota_interna_por__usuario'
        )
        return get_object_or_404(queryset, pk=pk)

    def _respuesta(self, request, pk):
        return Response(InternoSerializer(self._profesional(request, pk)).data)


class InternoView(_Interno):
    """La prioridad y la nota interna: para la tira del caso y de Revisión."""

    @extend_schema(responses=InternoSerializer)
    def get(self, request, pk):
        exigir(self.get_membresia(request), Accion.VER_PERFILES, 'Esto es del equipo del laboratorio.')
        return self._respuesta(request, pk)


class PrioridadView(_Interno):
    @extend_schema(request=PrioridadSerializer, responses=InternoSerializer)
    def post(self, request, pk):
        exigir(self.get_membresia(request), Accion.CAMBIAR_PRIORIDAD_ODONTOLOGO, 'La prioridad la decide Supervisión.')
        profesional = self._profesional(request, pk)
        datos = PrioridadSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        antes = {'prioridad': profesional.prioridad, 'motivo': profesional.prioridad_motivo}
        profesional.prioridad = datos.validated_data['prioridad']
        profesional.prioridad_motivo = datos.validated_data['motivo']
        profesional.prioridad_por = request.membresia
        profesional.prioridad_desde = timezone.now()
        profesional.save(
            update_fields=['prioridad', 'prioridad_motivo', 'prioridad_por', 'prioridad_desde', 'actualizado']
        )
        registrar(
            request,
            'prioridad_cambiada',
            profesional,
            antes=antes,
            despues={'prioridad': profesional.prioridad, 'motivo': profesional.prioridad_motivo},
        )
        return self._respuesta(request, pk)


class NotaInternaView(_Interno):
    @extend_schema(request=NotaInternaSerializer, responses=InternoSerializer)
    def post(self, request, pk):
        exigir(self.get_membresia(request), Accion.EDITAR_NOTA_INTERNA, 'La nota interna la escribe el equipo.')
        profesional = self._profesional(request, pk)
        datos = NotaInternaSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        antes = {'texto': profesional.nota_interna}
        texto = datos.validated_data['texto']
        profesional.nota_interna = texto
        profesional.nota_interna_por = request.membresia if texto else None
        profesional.nota_interna_en = timezone.now() if texto else None
        profesional.save(update_fields=['nota_interna', 'nota_interna_por', 'nota_interna_en', 'actualizado'])
        registrar(request, 'nota_interna_cambiada', profesional, antes=antes, despues={'texto': texto})
        return self._respuesta(request, pk)
